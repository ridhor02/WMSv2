import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  Eye,
  FlipHorizontal,
  Pause,
  Play,
  QrCode,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  Sun,
  UserCheck,
  Video,
  VideoOff,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { QRCodeScannerModal } from './QRCodeScannerModal';
import { StatusBadge } from './StatusBadge';
import {
  INSPECTION_ZONES,
  calculateCompletionPercentage,
  createInitialAreaCoverage,
  createInitialFindings,
  submitLiveInspectionReport,
  submitSupervisorInspectionDecision,
} from '../services/inspectionService';
import type {
  Cylinder,
  CylinderInspection,
  CylinderStatus,
  InspectionAreaCoverage,
  InspectionAreaKey,
  InspectionCategoryFinding,
  InspectionCategoryKey,
  InspectionFindingStatus,
  InspectionRecommendation,
  InspectionRiskLevel,
  LiveInspectionUsage,
  SupervisorDecision,
  Warehouse,
} from '../types';

interface Props {
  cylinders: Cylinder[];
  inspections: CylinderInspection[];
  selectedWarehouse: Warehouse | 'ALL';
  initialCylinder?: Cylinder | null;
  onClearInitialCylinder?: () => void;
  onBackToDashboard: () => void;
  onViewCylinderDetail?: (cylinder: Cylinder) => void;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

type CameraState = 'IDLE' | 'REQUESTING' | 'ACTIVE' | 'PAUSED' | 'ERROR';
type AiConnectionState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR';

const MAX_FRAME_DIM = 768;
const FRAME_INTERVAL_MS = 1000; // max 1 FPS
const DUPLICATE_DIFF_THRESHOLD = 2.2;
const MAX_DUPLICATE_SKIP_MS = 5000;

export const LiveCylinderInspectionPage: React.FC<Props> = ({
  cylinders,
  inspections,
  selectedWarehouse,
  initialCylinder,
  onClearInitialCylinder,
  onBackToDashboard,
  onViewCylinderDetail,
  showToast,
}) => {
  const { userProfile, currentRole, hasPermission } = useAuth();
  const canCreateInspection = hasPermission('LIVE_INSPECTION', 'create') || hasPermission('LIVE_INSPECTION', 'view');
  const canApproveInspection =
    (currentRole === 'SUPERVISOR' || currentRole === 'ADMIN') && hasPermission('LIVE_INSPECTION', 'approve');

  // View Tab: LIVE | QUEUE
  const [activeSubTab, setActiveSubTab] = useState<'LIVE' | 'QUEUE'>('LIVE');

  // Target Cylinder selection
  const [selectedCylinder, setSelectedCylinder] = useState<Cylinder | null>(initialCylinder || null);
  const [cylinderSearchQuery, setCylinderSearchQuery] = useState('');
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);

  // Sync if launched from CylinderDetailModal or Notification
  useEffect(() => {
    if (initialCylinder) {
      setSelectedCylinder(initialCylinder);
      setActiveSubTab('LIVE');
      if (onClearInitialCylinder) onClearInitialCylinder();
    }
  }, [initialCylinder, onClearInitialCylinder]);

  // Camera & Volatile Frame Extraction refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsSessionIdRef = useRef<string | null>(null);
  const frameIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevLumaRef = useRef<Uint8Array | null>(null);
  const lastFrameSentAtRef = useRef<number>(0);
  const missingFrameTicksRef = useRef<number>(0);

  // Camera UI State
  const [cameraState, setCameraState] = useState<CameraState>('IDLE');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  // AI Live Inspection State
  const [aiState, setAiState] = useState<AiConnectionState>('DISCONNECTED');
  const [aiError, setAiError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [activeZoneIndex, setActiveZoneIndex] = useState(0);
  const [findings, setFindings] = useState<Record<InspectionCategoryKey, InspectionCategoryFinding>>(() =>
    createInitialFindings()
  );
  const [areaCoverage, setAreaCoverage] = useState<Record<InspectionAreaKey, InspectionAreaCoverage>>(() =>
    createInitialAreaCoverage()
  );
  const [riskLevel, setRiskLevel] = useState<InspectionRiskLevel>('MEDIUM');
  const [confidenceScore, setConfidenceScore] = useState<number>(0);
  const [aiRecommendation, setAiRecommendation] = useState<InspectionRecommendation>('REQUIRES_SUPERVISOR_REVIEW');
  const [aiSummary, setAiSummary] = useState<string>(
    'Arahkan kamera secara perlahan mengelilingi tabung untuk memulai analisis visual real-time.'
  );
  const [cameraGuidance, setCameraGuidance] = useState<string | null>(null);
  const [identificationReadable, setIdentificationReadable] = useState<boolean | undefined>(undefined);
  const [transcripts, setTranscripts] = useState<Array<{ id: string; text: string; time: string }>>([]);
  const [operatorNotes, setOperatorNotes] = useState('');
  const [usageMetrics, setUsageMetrics] = useState<LiveInspectionUsage>({
    framesSent: 0,
    framesSkippedDuplicate: 0,
    promptTokens: 0,
    responseTokens: 0,
    totalTokens: 0,
    sessionDurationSec: 0,
    estimatedCostUsd: 0,
  });

  // Report submission state
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [submittedReport, setSubmittedReport] = useState<CylinderInspection | null>(null);

  // Supervisor review queue state
  const [queueFilter, setQueueFilter] = useState<'PENDING' | 'ALL' | 'CLEARED' | 'CONDEMNED'>('PENDING');
  const [reviewTarget, setReviewTarget] = useState<CylinderInspection | null>(null);
  const [reviewDecision, setReviewDecision] = useState<Exclude<SupervisorDecision, 'PENDING'>>('CLEARED_FOR_SERVICE');
  const [restoreStatus, setRestoreStatus] = useState<CylinderStatus>('AVAILABLE');
  const [reviewPhysicalChecked, setReviewPhysicalChecked] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const activeZone = INSPECTION_ZONES[activeZoneIndex] || INSPECTION_ZONES[0];
  const completionPercentage = useMemo(() => calculateCompletionPercentage(areaCoverage), [areaCoverage]);

  const filteredCylinders = useMemo(() => {
    const q = cylinderSearchQuery.trim().toLowerCase();
    return cylinders
      .filter((c) => {
        if (selectedWarehouse !== 'ALL' && c.currentWarehouse !== selectedWarehouse) return false;
        const st = (c.currentStatus || c.status || '').toUpperCase();
        if (st === 'RETURNED_TO_VENDOR' || st === 'LOST' || st === 'RETIRED') return false;
        if (!q) return true;
        return (
          (c.cylinderNumber || '').toLowerCase().includes(q) ||
          (c.gasType || '').toLowerCase().includes(q) ||
          (c.serialNumber || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 20);
  }, [cylinders, selectedWarehouse, cylinderSearchQuery]);

  // Clear volatile image canvases & buffers immediately
  const clearVolatileBuffers = useCallback(() => {
    prevLumaRef.current = null;
    if (captureCanvasRef.current) {
      const ctx = captureCanvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, captureCanvasRef.current.width, captureCanvasRef.current.height);
      captureCanvasRef.current.width = 0;
      captureCanvasRef.current.height = 0;
    }
    if (diffCanvasRef.current) {
      const dCtx = diffCanvasRef.current.getContext('2d');
      dCtx?.clearRect(0, 0, diffCanvasRef.current.width, diffCanvasRef.current.height);
      diffCanvasRef.current.width = 0;
      diffCanvasRef.current.height = 0;
    }
  }, []);

  const stopFrameTimer = useCallback(() => {
    if (frameIntervalRef.current) {
      clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
  }, []);

  const stopCameraTracks = useCallback(() => {
    stopFrameTimer();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    clearVolatileBuffers();
    setCameraState('IDLE');
  }, [clearVolatileBuffers, stopFrameTimer]);

  const closeAiWebSocket = useCallback(() => {
    stopFrameTimer();
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'STOP_SESSION' }));
        }
        ws.close();
      } catch {
        // ignore
      }
    }
    setAiState('DISCONNECTED');
    setIsPaused(false);
  }, [stopFrameTimer]);

  const stopAllInspectionResources = useCallback(() => {
    closeAiWebSocket();
    stopCameraTracks();
  }, [closeAiWebSocket, stopCameraTracks]);

  // Ensure complete resource release on unmount / tab switch
  useEffect(() => {
    return () => {
      stopAllInspectionResources();
    };
  }, [stopAllInspectionResources]);

  const refreshVideoDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      setVideoDevices(cams);
    } catch {
      // ignore enumeration failures
    }
  }, []);

  // Request Capacitor permission if running on native Android/iOS WebView, then open live MediaDevices stream
  const startLiveCamera = useCallback(
    async (overrideFacing?: 'environment' | 'user', overrideDeviceId?: string) => {
      setCameraError(null);
      setCameraState('REQUESTING');

      // Stop any existing stream first
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }

      try {
        const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
        if (cap?.isNativePlatform?.()) {
          try {
            const { Camera: CapCamera } = await import('@capacitor/camera');
            await CapCamera.requestPermissions({ permissions: ['camera'] });
          } catch {
            // Fall through to standard MediaDevices permission prompt
          }
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Browser atau perangkat ini tidak mendukung akses kamera live (MediaDevices API).');
        }

        const targetFacing = overrideFacing || facingMode;
        const deviceConstraint = overrideDeviceId
          ? { deviceId: { exact: overrideDeviceId } }
          : { facingMode: { ideal: targetFacing } };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...deviceConstraint,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        mediaStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        setCameraState('ACTIVE');
        refreshVideoDevices();
        return true;
      } catch (err: unknown) {
        stopCameraTracks();
        setCameraState('ERROR');
        const errName = (err as { name?: string })?.name || '';
        const errMsg = err instanceof Error ? err.message : String(err);

        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraError(
            'Izin kamera ditolak. Mohon aktifkan izin kamera pada browser / perangkat Anda untuk melakukan Live AI Inspection.'
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraError('Tidak ada perangkat kamera yang terdeteksi pada perangkat ini.');
        } else if (errName === 'NotReadableError') {
          setCameraError('Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi lain lalu coba lagi.');
        } else if (!window.isSecureContext) {
          setCameraError('Akses kamera langsung memerlukan konteks aman (HTTPS).');
        } else {
          setCameraError(errMsg || 'Gagal membuka kamera live.');
        }
        return false;
      }
    },
    [facingMode, refreshVideoDevices, stopCameraTracks]
  );

  const handleToggleCameraFacing = async () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    setSelectedDeviceId('');
    if (cameraState === 'ACTIVE' || cameraState === 'PAUSED') {
      await startLiveCamera(nextFacing, '');
    }
  };

  const resetFindingsForNewInspection = () => {
    setFindings(createInitialFindings());
    setAreaCoverage(createInitialAreaCoverage());
    setRiskLevel('MEDIUM');
    setConfidenceScore(0);
    setAiRecommendation('REQUIRES_SUPERVISOR_REVIEW');
    setAiSummary('Memulai analisis visual real-time. Arahkan kamera perlahan mengelilingi tabung.');
    setCameraGuidance(null);
    setIdentificationReadable(undefined);
    setTranscripts([]);
    setSubmittedReport(null);
    setActiveZoneIndex(0);
    setUsageMetrics({
      framesSent: 0,
      framesSkippedDuplicate: 0,
      promptTokens: 0,
      responseTokens: 0,
      totalTokens: 0,
      sessionDurationSec: 0,
      estimatedCostUsd: 0,
    });
  };

  // Apply structured live updates returned by Gemini Live via WebSocket gateway
  const handleServerInspectionUpdate = useCallback(
    (payload: Record<string, unknown>) => {
      const nowIso = new Date().toISOString();
      const observedArea = String(payload.currentObservedArea || 'FRONT_BODY').toUpperCase() as InspectionAreaKey;
      const qualityOk = payload.cameraQualityOk !== false;
      const assessedList = Array.isArray(payload.assessedAreas)
        ? payload.assessedAreas.map((a) => String(a).toUpperCase() as InspectionAreaKey)
        : [];

      const areasToMark = new Set<InspectionAreaKey>(assessedList);
      if (qualityOk && INSPECTION_ZONES.some((z) => z.area === observedArea)) {
        areasToMark.add(observedArea);
      }

      setAreaCoverage((prev) => {
        const next = { ...prev };
        areasToMark.forEach((areaKey) => {
          if (next[areaKey]) {
            next[areaKey] = {
              ...next[areaKey],
              assessed: qualityOk,
              qualityOk,
              lightingOrAngleNote: !qualityOk ? String(payload.cameraGuidance || '') : undefined,
              lastUpdatedAt: nowIso,
            };
          }
        });
        return next;
      });

      const nextRisk = (String(payload.riskLevel || 'MEDIUM').toUpperCase() as InspectionRiskLevel) || 'MEDIUM';
      const corrStatus = String(payload.corrosionStatus || 'NOT_ASSESSABLE') as InspectionFindingStatus;
      const dmgStatus = String(payload.physicalDamageStatus || 'NOT_ASSESSABLE') as InspectionFindingStatus;
      const valStatus = String(payload.valveStatus || 'NOT_ASSESSABLE') as InspectionFindingStatus;
      const idStatus = String(payload.identificationStatus || 'NOT_ASSESSABLE') as InspectionFindingStatus;
      const genStatus = String(payload.generalConditionStatus || 'NOT_ASSESSABLE') as InspectionFindingStatus;

      if (typeof payload.identificationReadable === 'boolean') {
        setIdentificationReadable(payload.identificationReadable);
      }

      setFindings((prev) => ({
        CORROSION: {
          ...prev.CORROSION,
          status: corrStatus,
          severity: corrStatus === 'DETECTED' ? nextRisk : prev.CORROSION.severity,
          summary: String(payload.corrosionNotes || prev.CORROSION.summary),
          areasObserved: corrStatus !== 'NOT_ASSESSABLE' ? Array.from(new Set([...prev.CORROSION.areasObserved, observedArea])) : prev.CORROSION.areasObserved,
        },
        PHYSICAL_DAMAGE: {
          ...prev.PHYSICAL_DAMAGE,
          status: dmgStatus,
          severity: dmgStatus === 'DETECTED' ? nextRisk : prev.PHYSICAL_DAMAGE.severity,
          summary: String(payload.physicalDamageNotes || prev.PHYSICAL_DAMAGE.summary),
          areasObserved: dmgStatus !== 'NOT_ASSESSABLE' ? Array.from(new Set([...prev.PHYSICAL_DAMAGE.areasObserved, observedArea])) : prev.PHYSICAL_DAMAGE.areasObserved,
        },
        VALVE: {
          ...prev.VALVE,
          status: valStatus,
          severity: valStatus === 'DETECTED' ? nextRisk : prev.VALVE.severity,
          summary: String(payload.valveNotes || prev.VALVE.summary),
          areasObserved: valStatus !== 'NOT_ASSESSABLE' ? Array.from(new Set([...prev.VALVE.areasObserved, observedArea])) : prev.VALVE.areasObserved,
        },
        IDENTIFICATION: {
          ...prev.IDENTIFICATION,
          status: idStatus,
          severity:
            payload.identificationReadable === false && idStatus === 'DETECTED'
              ? nextRisk
              : prev.IDENTIFICATION.severity,
          summary: String(payload.identificationNotes || prev.IDENTIFICATION.summary),
          areasObserved: idStatus !== 'NOT_ASSESSABLE' ? Array.from(new Set([...prev.IDENTIFICATION.areasObserved, observedArea])) : prev.IDENTIFICATION.areasObserved,
        },
        GENERAL_CONDITION: {
          ...prev.GENERAL_CONDITION,
          status: genStatus,
          severity: genStatus === 'DETECTED' ? nextRisk : prev.GENERAL_CONDITION.severity,
          summary: String(payload.generalConditionNotes || prev.GENERAL_CONDITION.summary),
          areasObserved: genStatus !== 'NOT_ASSESSABLE' ? Array.from(new Set([...prev.GENERAL_CONDITION.areasObserved, observedArea])) : prev.GENERAL_CONDITION.areasObserved,
        },
      }));

      setRiskLevel(nextRisk);
      setConfidenceScore(Math.max(0, Math.min(100, Math.round(Number(payload.confidenceScore ?? 0) || 0))));
      setAiRecommendation(
        (String(payload.recommendation || 'REQUIRES_SUPERVISOR_REVIEW') as InspectionRecommendation) ||
          'REQUIRES_SUPERVISOR_REVIEW'
      );
      if (payload.summary) setAiSummary(String(payload.summary));
      setCameraGuidance(payload.cameraGuidance ? String(payload.cameraGuidance) : null);
    },
    []
  );

  // Extract a single volatile JPEG frame (<= 768x768) and stream only if changed
  const sampleAndSendVolatileFrame = useCallback(() => {
    const video = videoRef.current;
    const ws = wsRef.current;
    const stream = mediaStreamRef.current;
    if (!video || !ws || ws.readyState !== WebSocket.OPEN || isPaused) return;

    const hasLiveTrack = Boolean(
      stream && stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)
    );
    if (!hasLiveTrack || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      missingFrameTicksRef.current += 1;
      if (missingFrameTicksRef.current === 6) {
        setAiError(
          'Tidak ada frame kamera yang diterima dari perangkat. Pastikan kamera aktif, tidak tertutup aplikasi lain, lalu coba lagi.'
        );
      }
      return;
    }
    missingFrameTicksRef.current = 0;

    // 1. Check subtle scene motion on tiny 16x16 luma canvas to skip duplicate frames
    if (!diffCanvasRef.current) {
      diffCanvasRef.current = document.createElement('canvas');
    }
    const diffCanvas = diffCanvasRef.current;
    diffCanvas.width = 16;
    diffCanvas.height = 16;
    const dCtx = diffCanvas.getContext('2d', { willReadFrequently: true });
    if (dCtx) {
      dCtx.drawImage(video, 0, 0, 16, 16);
      const imgData = dCtx.getImageData(0, 0, 16, 16).data;
      const curLuma = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        const idx = i * 4;
        curLuma[i] = Math.round(0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2]);
      }

      const prevLuma = prevLumaRef.current;
      const elapsedSinceLast = Date.now() - lastFrameSentAtRef.current;
      if (prevLuma && elapsedSinceLast < MAX_DUPLICATE_SKIP_MS) {
        let diffSum = 0;
        for (let i = 0; i < 256; i++) {
          diffSum += Math.abs(curLuma[i] - prevLuma[i]);
        }
        const mae = diffSum / 256;
        if (mae < DUPLICATE_DIFF_THRESHOLD) {
          setUsageMetrics((prev) => ({
            ...prev,
            framesSkippedDuplicate: prev.framesSkippedDuplicate + 1,
          }));
          return;
        }
      }
      prevLumaRef.current = curLuma;
    }

    // 2. Resize proportionally to <= 768x768 on volatile offscreen canvas
    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas');
    }
    const canvas = captureCanvasRef.current;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const scale = Math.min(1, MAX_FRAME_DIM / Math.max(vw, vh));
    const targetW = Math.max(1, Math.round(vw * scale));
    const targetH = Math.max(1, Math.round(vh * scale));
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    let base64Frame = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
    dataUrl = ''; // clear immediately
    ctx.clearRect(0, 0, targetW, targetH);

    if (!base64Frame) return;

    lastFrameSentAtRef.current = Date.now();
    ws.send(
      JSON.stringify({
        type: 'VIDEO_FRAME',
        frameBase64: base64Frame,
        mimeType: 'image/jpeg',
        activeArea: activeZone.area,
        capturedAt: new Date().toISOString(),
      })
    );
    base64Frame = ''; // dereference volatile frame buffer
  }, [activeZone.area, isPaused]);

  // Manage 1 FPS volatile frame extraction timer
  useEffect(() => {
    stopFrameTimer();
    if (cameraState === 'ACTIVE' && aiState === 'CONNECTED' && !isPaused) {
      // Send initial frame immediately after connection
      const warmTimer = setTimeout(() => sampleAndSendVolatileFrame(), 250);
      frameIntervalRef.current = setInterval(() => {
        sampleAndSendVolatileFrame();
      }, FRAME_INTERVAL_MS);
      return () => {
        clearTimeout(warmTimer);
        stopFrameTimer();
      };
    }
    return undefined;
  }, [aiState, cameraState, isPaused, sampleAndSendVolatileFrame, stopFrameTimer]);

  const handleStartLiveInspection = async () => {
    if (!selectedCylinder) {
      setAiError('Pilih atau scan QR tabung terlebih dahulu sebelum memulai inspeksi.');
      return;
    }

    setAiError(null);
    resetFindingsForNewInspection();

    const camOk = cameraState === 'ACTIVE' ? true : await startLiveCamera(facingMode, selectedDeviceId);
    if (!camOk) return;

    setAiState('CONNECTING');
    setIsPaused(false);

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    try {
      // Wait for Firebase Auth initialization to finish before inspecting auth.currentUser
      if (typeof auth.authStateReady === 'function') {
        await auth.authStateReady();
      }

      let wsAuthPayload: { firebaseIdToken?: string; sessionId?: string; username?: string } | null = null;

      if (auth.currentUser) {
        let idToken = '';
        try {
          idToken = await auth.currentUser.getIdToken();
        } catch {
          try {
            idToken = await auth.currentUser.getIdToken(true);
          } catch {
            throw new Error(
              'Token autentikasi Firebase tidak valid atau kedaluwarsa. Silakan login ulang sebelum memulai Live AI Inspection.'
            );
          }
        }
        if (!idToken) {
          throw new Error('Token autentikasi Firebase tidak tersedia. Silakan login ulang.');
        }
        wsAuthPayload = { firebaseIdToken: idToken };
      } else {
        const isSessionActive = sessionStorage.getItem('cylinder_session_active') === 'true';
        const activeSessionId = (sessionStorage.getItem('cylinder_active_session_id') || '').trim();
        if (isSessionActive && activeSessionId && userProfile) {
          wsAuthPayload = {
            sessionId: activeSessionId,
            username: userProfile.username || userProfile.email,
          };
        }
      }

      if (!wsAuthPayload) {
        throw new Error(
          'Sesi autentikasi Firebase belum aktif. Silakan login ulang sebelum memulai Live AI Inspection.'
        );
      }

      missingFrameTicksRef.current = 0;
      wsSessionIdRef.current = null;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-inspection`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'START_SESSION',
            auth: wsAuthPayload,
            cylinder: {
              cylinderId: selectedCylinder.id || selectedCylinder.cylinderId || selectedCylinder.cylinderNumber,
              cylinderNumber: selectedCylinder.cylinderNumber,
              gasType: selectedCylinder.gasType,
              cylinderSize: selectedCylinder.cylinderSize || selectedCylinder.capacity,
              currentWarehouse: selectedCylinder.currentWarehouse,
              currentStatus: selectedCylinder.currentStatus || selectedCylinder.status,
            },
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || '{}')) as {
            type?: string;
            code?: string;
            wsSessionId?: string;
            framesSent?: number;
            sessionDurationSec?: number;
            payload?: Record<string, unknown>;
            text?: string;
            message?: string;
            usage?: Partial<LiveInspectionUsage>;
          };

          if (msg.type === 'SESSION_CONNECTING' && msg.wsSessionId) {
            wsSessionIdRef.current = msg.wsSessionId;
          } else if (msg.type === 'SESSION_READY') {
            if (msg.wsSessionId) wsSessionIdRef.current = msg.wsSessionId;
            setAiState('CONNECTED');
            setAiError(null);
          } else if (msg.type === 'FRAME_ACK') {
            setUsageMetrics((prev) => ({
              ...prev,
              framesSent: typeof msg.framesSent === 'number' ? msg.framesSent : prev.framesSent + 1,
              sessionDurationSec:
                typeof msg.sessionDurationSec === 'number' ? msg.sessionDurationSec : prev.sessionDurationSec,
            }));
          } else if (msg.type === 'INSPECTION_UPDATE' && msg.payload) {
            handleServerInspectionUpdate(msg.payload);
          } else if (msg.type === 'AI_TRANSCRIPT' && msg.text) {
            setTranscripts((prev) => [
              {
                id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                text: msg.text || '',
                time: new Date().toLocaleTimeString('id-ID'),
              },
              ...prev.slice(0, 14),
            ]);
          } else if (msg.type === 'USAGE_UPDATE' && msg.usage) {
            setUsageMetrics((prev) => ({
              ...prev,
              framesSent: msg.usage?.framesSent ?? prev.framesSent,
              promptTokens: msg.usage?.promptTokens ?? prev.promptTokens,
              responseTokens: msg.usage?.responseTokens ?? prev.responseTokens,
              totalTokens: msg.usage?.totalTokens ?? prev.totalTokens,
              sessionDurationSec: msg.usage?.sessionDurationSec ?? prev.sessionDurationSec,
              estimatedCostUsd: msg.usage?.estimatedCostUsd ?? prev.estimatedCostUsd,
            }));
          } else if (msg.type === 'ERROR') {
            const codePrefix = msg.code ? `[${msg.code}] ` : '';
            setAiError(`${codePrefix}${msg.message || 'Terjadi kendala pada sesi Live AI Inspection.'}`);
            if (msg.code !== 'GEMINI_RESPONSE_TIMEOUT') {
              setAiState('ERROR');
            }
          } else if (msg.type === 'SESSION_CLOSED') {
            setAiState((prev) => (prev === 'ERROR' ? 'ERROR' : 'DISCONNECTED'));
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setAiError('[WS_CONNECTION_FAILED] Koneksi WebSocket ke server Live AI Inspection gagal atau terputus.');
        setAiState('ERROR');
      };

      ws.onclose = () => {
        stopFrameTimer();
        setAiState((prev) => (prev === 'ERROR' ? 'ERROR' : 'DISCONNECTED'));
      };
    } catch (err: unknown) {
      setAiState('ERROR');
      setAiError(err instanceof Error ? err.message : 'Gagal membuka sesi WebSocket.');
    }
  };

  const handleTogglePause = () => {
    const nextPaused = !isPaused;
    setIsPaused(nextPaused);
    setCameraState(nextPaused ? 'PAUSED' : 'ACTIVE');
    if (aiState === 'CONNECTED' && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: nextPaused ? 'PAUSE_INSPECTION' : 'RESUME_INSPECTION' }));
    }
  };

  const handleSelectZone = (idx: number) => {
    setActiveZoneIndex(idx);
    const zone = INSPECTION_ZONES[idx];
    if (zone && aiState === 'CONNECTED' && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'SET_ACTIVE_AREA',
          area: zone.area,
          label: zone.label,
        })
      );
    }
  };

  const handleSubmitInspectionReport = async () => {
    if (!selectedCylinder || !userProfile) return;

    // Immediately terminate camera & volatile buffers before persisting metadata
    stopAllInspectionResources();
    setIsSubmittingReport(true);
    setAiError(null);

    try {
      const saved = await submitLiveInspectionReport(
        {
          cylinder: selectedCylinder,
          findings,
          areaCoverage,
          riskLevel,
          confidenceScore,
          aiRecommendation,
          aiSummary,
          cameraGuidance,
          usageMetrics,
          operatorNotes,
          wsSessionId: wsSessionIdRef.current || undefined,
        },
        userProfile
      );

      setSubmittedReport(saved);
      if (showToast) {
        showToast(
          saved.safetyHoldTriggered
            ? `SAFETY HOLD AKTIF untuk ${saved.cylinderNumber} (${saved.riskLevel}). Notifikasi dikirim ke Supervisor.`
            : `Laporan Live AI Inspection ${saved.cylinderNumber} berhasil disimpan (photoStored = false).`
        );
      }
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Gagal menyimpan laporan inspeksi.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const handleSubmitSupervisorReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || !userProfile) return;

    setReviewError(null);
    setIsSubmittingReview(true);
    try {
      const targetCyl =
        cylinders.find(
          (c) => c.id === reviewTarget.cylinderId || c.cylinderNumber === reviewTarget.cylinderNumber
        ) || null;

      await submitSupervisorInspectionDecision({
        inspection: reviewTarget,
        cylinder: targetCyl,
        decision: reviewDecision,
        supervisorNotes: reviewNotes,
        physicalInspectionVerified: reviewPhysicalChecked,
        restoreStatus,
        supervisor: userProfile,
      });

      if (showToast) {
        showToast(`Keputusan Supervisor (${reviewDecision}) untuk ${reviewTarget.cylinderNumber} berhasil dicatat.`);
      }
      setReviewTarget(null);
      setReviewNotes('');
      setReviewPhysicalChecked(false);
    } catch (err: unknown) {
      setReviewError(err instanceof Error ? err.message : 'Gagal menyimpan keputusan Supervisor.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const pendingReviewCount = useMemo(
    () =>
      inspections.filter(
        (i) => i.reviewStatus === 'HOLD_ACTIVE' || i.reviewStatus === 'PENDING_SUPERVISOR_REVIEW'
      ).length,
    [inspections]
  );

  const filteredInspections = useMemo(() => {
    return inspections.filter((i) => {
      if (selectedWarehouse !== 'ALL' && i.warehouse && i.warehouse !== selectedWarehouse) return false;
      if (queueFilter === 'PENDING') {
        return i.reviewStatus === 'HOLD_ACTIVE' || i.reviewStatus === 'PENDING_SUPERVISOR_REVIEW';
      }
      if (queueFilter === 'CLEARED') return i.reviewStatus === 'SUPERVISOR_CLEARED';
      if (queueFilter === 'CONDEMNED') return i.reviewStatus === 'CONDEMNED_OR_REPAIR';
      return true;
    });
  }, [inspections, queueFilter, selectedWarehouse]);

  const getFindingStyle = (status: InspectionFindingStatus) => {
    if (status === 'DETECTED') {
      return 'bg-rose-50 text-rose-700 border-rose-200';
    }
    if (status === 'NOT_DETECTED') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    return 'bg-slate-100 text-slate-600 border-slate-300';
  };

  const getRiskBadge = (risk: InspectionRiskLevel) => {
    switch (risk) {
      case 'CRITICAL':
        return 'bg-rose-600 text-white border-rose-700';
      case 'HIGH':
        return 'bg-orange-600 text-white border-orange-700';
      case 'MEDIUM':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'LOW':
        return 'bg-blue-50 text-blue-700 border-blue-200';
    }
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Header Card */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                stopAllInspectionResources();
                onBackToDashboard();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
              NO PERMANENT PHOTO STORAGE (photoStored = false)
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
            REAL-TIME AI CYLINDER SAFETY INSPECTION
          </h1>
          <p className="text-xs text-[#64748B]">
            Inspeksi visual kamera langsung tanpa menyimpan foto atau rekaman video. Hasil AI bersifat pendukung keputusan — sertifikasi aman tetap memerlukan verifikasi fisik Supervisor.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('LIVE')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
              activeSubTab === 'LIVE'
                ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-slate-50'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>Live Camera AI</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopAllInspectionResources();
              setActiveSubTab('QUEUE');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
              activeSubTab === 'QUEUE'
                ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                : 'bg-white text-slate-700 border-[#CBD5E1] hover:bg-slate-50'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Supervisor Review</span>
            {pendingReviewCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                {pendingReviewCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Privacy & Safety Policy Notice */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
          <span>
            <strong>Zero Image Persistence:</strong> Frame kamera sementara (≤768px, max 1 FPS) diproses di memori volatil dan langsung dihapus. Data gambar tidak pernah disimpan di Firestore, Storage, maupun log aplikasi.
          </span>
        </div>
        <span className="text-[11px] font-mono text-blue-700">
          Live Stream Only • Supervisor Verification Gate
        </span>
      </div>

      {activeSubTab === 'LIVE' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* LEFT COLUMN: CYLINDER TARGET + LIVE CAMERA + ZONE GUIDE */}
          <div className="xl:col-span-7 space-y-4">
            {/* Step 1: Select / Scan Target Cylinder */}
            <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Langkah 1 • Identifikasi Tabung Target
                  </span>
                  <h2 className="text-sm font-bold text-[#0F172A]">
                    Scan QR Code atau Pilih Nomor Tabung
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    stopAllInspectionResources();
                    setIsQrScannerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition shadow-xs"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Scan QR Tabung</span>
                </button>
              </div>

              {selectedCylinder ? (
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-black font-mono text-[#2563EB]">
                        {selectedCylinder.cylinderNumber}
                      </span>
                      <StatusBadge
                        status={selectedCylinder.currentStatus || selectedCylinder.status || 'AVAILABLE'}
                        size="sm"
                      />
                      {selectedCylinder.safetyHold && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-extrabold">
                          SAFETY HOLD AKTIF
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#475569]">
                      Gas: <strong>{selectedCylinder.gasType}</strong> • Kapasitas:{' '}
                      <strong>{selectedCylinder.cylinderSize || selectedCylinder.capacity || '-'}</strong> • Warehouse:{' '}
                      <strong>{selectedCylinder.currentWarehouse || '-'}</strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {onViewCylinderDetail && (
                      <button
                        type="button"
                        onClick={() => onViewCylinderDetail(selectedCylinder)}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-[#CBD5E1] text-xs font-semibold text-slate-700 transition"
                      >
                        Detail
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        stopAllInspectionResources();
                        setSelectedCylinder(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition"
                    >
                      Ganti Tabung
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={cylinderSearchQuery}
                      onChange={(e) => setCylinderSearchQuery(e.target.value)}
                      placeholder="Cari nomor tabung, SN, atau jenis gas..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#CBD5E1] text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-[#2563EB]"
                    />
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {filteredCylinders.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-500">
                        Tidak ada tabung yang cocok di scope warehouse saat ini.
                      </div>
                    ) : (
                      filteredCylinders.map((cyl) => (
                        <button
                          key={cyl.id || cyl.cylinderNumber}
                          type="button"
                          onClick={() => {
                            setSelectedCylinder(cyl);
                            resetFindingsForNewInspection();
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-blue-50/70 flex items-center justify-between text-xs transition"
                        >
                          <div>
                            <span className="font-bold font-mono text-[#0F172A]">{cyl.cylinderNumber}</span>
                            <span className="text-slate-500 ml-2">
                              {cyl.gasType} • {cyl.currentWarehouse || '-'}
                            </span>
                          </div>
                          <StatusBadge status={cyl.currentStatus || cyl.status || 'AVAILABLE'} size="sm" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Live Camera Viewport */}
            <div className="bg-white border border-[#CBD5E1] rounded-2xl overflow-hidden shadow-xs">
              <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 bg-slate-50">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
                  <Camera className="w-4 h-4 text-[#2563EB]" />
                  <span>LIVE CAMERA STREAM</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      cameraState === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : cameraState === 'PAUSED'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : cameraState === 'ERROR'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}
                  >
                    {cameraState}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {videoDevices.length > 1 && (
                    <select
                      value={selectedDeviceId}
                      onChange={async (e) => {
                        const devId = e.target.value;
                        setSelectedDeviceId(devId);
                        if (cameraState === 'ACTIVE' || cameraState === 'PAUSED') {
                          await startLiveCamera(facingMode, devId);
                        }
                      }}
                      className="px-2 py-1 rounded-lg border border-[#CBD5E1] bg-white text-[11px] text-slate-700 max-w-[150px]"
                      title="Pilih perangkat kamera"
                    >
                      <option value="">Otomatis ({facingMode === 'environment' ? 'Belakang' : 'Depan'})</option>
                      {videoDevices.map((d, i) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || `Kamera ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleCameraFacing}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-[#CBD5E1] text-[11px] font-semibold text-slate-700 transition"
                    title="Ganti kamera depan / belakang"
                  >
                    <FlipHorizontal className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>{facingMode === 'environment' ? 'Belakang' : 'Depan'}</span>
                  </button>
                </div>
              </div>

              {/* Video Canvas Container */}
              <div className="relative bg-slate-950 aspect-video w-full flex items-center justify-center overflow-hidden">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraState === 'IDLE' || cameraState === 'ERROR' ? 'hidden' : 'block'}`}
                />

                {/* Top Live Telemetry HUD Overlay */}
                {(cameraState === 'ACTIVE' || cameraState === 'PAUSED') && (
                  <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                    <div className="px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-mono flex items-center gap-2 border border-white/15">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          cameraState === 'ACTIVE' && !isPaused ? 'bg-rose-500 animate-pulse' : 'bg-amber-400'
                        }`}
                      />
                      <span>
                        LIVE AI • {selectedCylinder?.cylinderNumber || '-'} • {activeZone.shortLabel}
                      </span>
                    </div>

                    <div className="px-2.5 py-1 rounded-lg bg-slate-950/75 text-emerald-300 text-[10px] font-mono border border-white/15">
                      VOLATILE MEMORY ONLY • NO SAVE
                    </div>
                  </div>
                )}

                {/* Bottom Active Zone Guidance Overlay */}
                {cameraState === 'ACTIVE' && (
                  <div className="absolute bottom-3 left-3 right-3 pointer-events-none">
                    <div className="p-2.5 rounded-xl bg-slate-950/80 text-white text-xs border border-white/15 backdrop-blur-xs">
                      <div className="font-bold text-blue-300 text-[11px]">{activeZone.label}</div>
                      <div className="text-[11px] text-slate-200 mt-0.5">{activeZone.instruction}</div>
                    </div>
                  </div>
                )}

                {cameraState === 'IDLE' && (
                  <div className="text-center p-6 space-y-2 text-slate-300">
                    <VideoOff className="w-10 h-10 mx-auto text-slate-500" />
                    <div className="text-sm font-bold text-white">Kamera Siap Diaktifkan</div>
                    <p className="text-xs text-slate-400 max-w-sm">
                      Pilih tabung target di atas, lalu tekan <strong>Start Inspection</strong> untuk membuka kamera live dan memulai analisis AI real-time.
                    </p>
                  </div>
                )}

                {cameraState === 'REQUESTING' && (
                  <div className="text-center p-6 space-y-2 text-slate-200">
                    <div className="w-8 h-8 border-2 border-blue-400 border-t-transparent rounded-full animate-spin mx-auto" />
                    <div className="text-xs font-semibold">Meminta izin akses kamera perangkat...</div>
                  </div>
                )}

                {cameraState === 'ERROR' && cameraError && (
                  <div className="p-6 text-center space-y-3 max-w-md">
                    <AlertTriangle className="w-9 h-9 text-rose-400 mx-auto" />
                    <div className="text-sm font-bold text-rose-200">Kendala Akses Kamera</div>
                    <p className="text-xs text-slate-300">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => startLiveCamera(facingMode, selectedDeviceId)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition"
                    >
                      Coba Aktifkan Kamera Lagi
                    </button>
                  </div>
                )}
              </div>

              {/* Camera & Session Controls */}
              <div className="p-3.5 border-t border-[#E2E8F0] bg-white flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canCreateInspection || !selectedCylinder || aiState === 'CONNECTING' || aiState === 'CONNECTED'}
                    onClick={handleStartLiveInspection}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold transition shadow-xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start Inspection</span>
                  </button>

                  <button
                    type="button"
                    disabled={cameraState !== 'ACTIVE' && cameraState !== 'PAUSED'}
                    onClick={handleTogglePause}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-xs font-bold transition"
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    <span>{isPaused ? 'Resume' : 'Pause'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={cameraState === 'IDLE' && aiState === 'DISCONNECTED'}
                    onClick={stopAllInspectionResources}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold transition"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                </div>

                {/* Cost & Telemetry Strip */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#475569]">
                  <span>Frames: <strong>{usageMetrics.framesSent}</strong></span>
                  <span>Skipped: <strong>{usageMetrics.framesSkippedDuplicate}</strong></span>
                  <span>Tokens: <strong>{usageMetrics.totalTokens}</strong></span>
                  <span>Est: <strong>${usageMetrics.estimatedCostUsd.toFixed(4)}</strong></span>
                </div>
              </div>
            </div>

            {/* Guided 6-Area Checklist */}
            <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    Panduan Area Inspeksi Bertahap (6 Zona)
                  </h3>
                  <p className="text-[11px] text-[#64748B]">
                    Gerakkan kamera perlahan dari depan, kiri, kanan, belakang, katup, hingga bahu tabung. Area yang belum terlihat tetap bertanda NOT_ASSESSABLE.
                  </p>
                </div>
                <span className="text-sm font-black font-mono text-[#2563EB]">{completionPercentage}%</span>
              </div>

              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-300"
                  style={{ width: `${completionPercentage}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {INSPECTION_ZONES.map((z, idx) => {
                  const cov = areaCoverage[z.area];
                  const isFocused = idx === activeZoneIndex;
                  return (
                    <button
                      key={z.area}
                      type="button"
                      onClick={() => handleSelectZone(idx)}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        isFocused
                          ? 'bg-blue-50 border-[#2563EB] ring-2 ring-blue-500/20'
                          : cov?.assessed
                          ? 'bg-emerald-50/70 border-emerald-300'
                          : 'bg-[#F8FAFC] border-[#CBD5E1] hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-[#0F172A] truncate">{z.shortLabel}</span>
                        {cov?.assessed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                      </div>
                      <div className="text-[10px] text-[#64748B] mt-0.5">
                        {cov?.assessed ? 'Terobservasi' : isFocused ? 'Sedang Fokus' : 'Belum Dinilai'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: REAL-TIME AI HUD, FINDINGS & REPORT SUBMISSION */}
          <div className="xl:col-span-5 space-y-4">
            {/* Connection & Error Banner */}
            {aiError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
                <AlertOctagon className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Status / Error Live AI</div>
                  <p className="mt-0.5">{aiError}</p>
                </div>
              </div>
            )}

            {/* Camera Repositioning / Poor Lighting Banner */}
            {cameraGuidance && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                <Sun className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Panduan Kualitas Kamera / Pencahayaan</div>
                  <p className="mt-0.5">{cameraGuidance}</p>
                </div>
              </div>
            )}

            {/* Live AI Inspection Summary Panel */}
            <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    LIVE AI INSPECTION HUD
                  </div>
                  <div className="text-base font-black font-mono text-[#0F172A]">
                    {selectedCylinder ? selectedCylinder.cylinderNumber : 'PILIH TABUNG'}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      aiState === 'CONNECTED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : aiState === 'CONNECTING'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : aiState === 'ERROR'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}
                  >
                    {aiState === 'CONNECTED' ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                    <span>AI: {aiState}</span>
                  </span>
                </div>
              </div>

              {/* Risk, Confidence, Completion Metrics */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1]">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Risk Level</span>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded text-xs font-extrabold border ${getRiskBadge(riskLevel)}`}>
                    {riskLevel}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1]">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Confidence</span>
                  <div className="text-lg font-black font-mono text-[#0F172A] mt-0.5">{confidenceScore}%</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1]">
                  <span className="text-[10px] text-[#64748B] font-bold uppercase block">Coverage</span>
                  <div className="text-lg font-black font-mono text-[#2563EB] mt-0.5">{completionPercentage}%</div>
                </div>
              </div>

              {/* Findings List (A-E) */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  Temuan Inspeksi Visual Real-Time
                </div>
                {(Object.keys(findings) as InspectionCategoryKey[]).map((key) => {
                  const item = findings[key];
                  const statusLabel =
                    key === 'IDENTIFICATION' && item.status === 'DETECTED'
                      ? identificationReadable === false
                        ? 'DETECTED / UNREADABLE_OR_MISMATCH'
                        : 'DETECTED / READABLE'
                      : item.status;

                  return (
                    <div
                      key={key}
                      className="p-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A]">{item.label}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border font-mono ${getFindingStyle(
                            key === 'IDENTIFICATION' && item.status === 'DETECTED' && identificationReadable !== false
                              ? 'NOT_DETECTED'
                              : item.status
                          )}`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#475569] leading-snug">{item.summary}</p>
                    </div>
                  );
                })}
              </div>

              {/* Overall Result Banner — NEVER certifies safe */}
              <div
                className={`p-3 rounded-xl border space-y-1 ${
                  riskLevel === 'HIGH' || riskLevel === 'CRITICAL'
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    HASIL KESELURUHAN:{' '}
                    {riskLevel === 'HIGH' || riskLevel === 'CRITICAL'
                      ? 'SUPERVISOR SAFETY HOLD REQUIRED'
                      : aiRecommendation.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-xs leading-relaxed">{aiSummary}</p>
                <p className="text-[10px] font-semibold opacity-80">
                  Catatan Kebijakan: AI tidak pernah menerbitkan sertifikasi aman secara mandiri. Keputusan kelayakan akhir wajib ditetapkan Supervisor.
                </p>
              </div>

              {/* Operator Notes & Submit Button */}
              <div className="space-y-2.5 pt-1">
                <textarea
                  rows={2}
                  value={operatorNotes}
                  onChange={(e) => setOperatorNotes(e.target.value)}
                  placeholder="Catatan tambahan operator gudang (opsional, tanpa lampiran gambar)..."
                  className="w-full p-2.5 rounded-xl border border-[#CBD5E1] text-xs text-[#0F172A] resize-none focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />

                <button
                  type="button"
                  disabled={!canCreateInspection || !selectedCylinder || isSubmittingReport}
                  onClick={handleSubmitInspectionReport}
                  className={`w-full py-2.5 px-4 rounded-xl text-xs font-extrabold text-white transition shadow-sm disabled:opacity-40 flex items-center justify-center gap-2 ${
                    riskLevel === 'HIGH' || riskLevel === 'CRITICAL'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#2563EB] hover:bg-blue-700'
                  }`}
                >
                  <ClipboardCheck className="w-4 h-4" />
                  <span>
                    {isSubmittingReport
                      ? 'Menyimpan Metadata Inspeksi...'
                      : riskLevel === 'HIGH' || riskLevel === 'CRITICAL'
                      ? 'Submit Report & Trigger Safety HOLD'
                      : 'Submit Inspection Report untuk Review Supervisor'}
                  </span>
                </button>
              </div>

              {submittedReport && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Laporan Tersimpan: {submittedReport.inspectionId}</span>
                  </div>
                  <div>
                    Method: <code className="font-mono">{submittedReport.inspectionMethod}</code> •{' '}
                    <code>photoStored: {String(submittedReport.photoStored)}</code> • Status:{' '}
                    <strong>{submittedReport.reviewStatus}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Live AI Text Observations Stream */}
            {transcripts.length > 0 && (
              <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <Radio className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Log Narasi Observasi AI (Teks Saja)</span>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1.5 text-[11px] text-[#475569]">
                  {transcripts.map((t) => (
                    <div key={t.id} className="p-2 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">{t.time}</span>
                      <span>{t.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* SUPERVISOR REVIEW & SAFETY HOLD LEDGER TAB */
        <div className="space-y-4">
          <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['PENDING', 'ALL', 'CLEARED', 'CONDEMNED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setQueueFilter(tab)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    queueFilter === tab
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-[#F8FAFC] text-slate-700 border-[#CBD5E1] hover:bg-slate-100'
                  }`}
                >
                  {tab === 'PENDING'
                    ? `Menunggu Review / HOLD (${pendingReviewCount})`
                    : tab === 'CLEARED'
                    ? 'Disetujui Supervisor'
                    : tab === 'CONDEMNED'
                    ? 'Damaged / Repair'
                    : `Semua (${inspections.length})`}
                </button>
              ))}
            </div>
            <span className="text-xs text-[#64748B]">
              Total Rekaman Metadata: <strong>{filteredInspections.length}</strong> (photoStored = false)
            </span>
          </div>

          {filteredInspections.length === 0 ? (
            <div className="bg-white border border-[#CBD5E1] rounded-2xl p-10 text-center text-xs text-[#64748B]">
              Belum ada laporan inspeksi untuk filter ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredInspections.map((insp) => (
                <div
                  key={insp.inspectionId}
                  className={`bg-white border rounded-2xl p-4 shadow-xs space-y-3 ${
                    insp.reviewStatus === 'HOLD_ACTIVE' ? 'border-rose-300' : 'border-[#CBD5E1]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black font-mono text-base text-[#0F172A]">
                          {insp.cylinderNumber}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${getRiskBadge(insp.riskLevel)}`}>
                          {insp.riskLevel}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            insp.reviewStatus === 'HOLD_ACTIVE'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : insp.reviewStatus === 'SUPERVISOR_CLEARED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : insp.reviewStatus === 'CONDEMNED_OR_REPAIR'
                              ? 'bg-orange-50 text-orange-800 border-orange-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {insp.reviewStatus}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-1">
                        {insp.gasType || '-'} • WH {insp.warehouse || '-'} • Inspector: <strong>{insp.inspectorName}</strong>
                      </div>
                      <div className="text-[10px] font-mono text-[#64748B]">
                        {new Date(insp.inspectionTimestamp).toLocaleString('id-ID')} • Method: {insp.inspectionMethod} • photoStored: {String(insp.photoStored)}
                      </div>
                    </div>

                    <div className="text-right text-xs font-mono">
                      <div className="font-bold text-[#2563EB]">{insp.completionPercentage}% area</div>
                      <div className="text-[11px] text-[#64748B]">Conf: {insp.confidenceScore}%</div>
                    </div>
                  </div>

                  {/* Category Pills */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]">
                    {(Object.keys(insp.findings || {}) as InspectionCategoryKey[]).map((k) => {
                      const f = insp.findings[k];
                      return (
                        <div
                          key={k}
                          className={`px-2 py-1 rounded-lg border font-mono truncate ${getFindingStyle(f.status)}`}
                          title={`${f.label}: ${f.summary}`}
                        >
                          {k}: {f.status}
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-xs text-[#334155] bg-[#F8FAFC] p-2.5 rounded-xl border border-[#E2E8F0]">
                    {insp.aiSummary}
                  </p>

                  {insp.supervisorNotes && (
                    <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900">
                      <div className="font-bold text-[11px]">
                        Keputusan Supervisor ({insp.supervisorDecision}) • oleh {insp.supervisorDecisionBy}:
                      </div>
                      <p className="mt-0.5">{insp.supervisorNotes}</p>
                    </div>
                  )}

                  {canApproveInspection &&
                    (insp.reviewStatus === 'HOLD_ACTIVE' || insp.reviewStatus === 'PENDING_SUPERVISOR_REVIEW') && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewTarget(insp);
                          setReviewDecision(insp.safetyHoldTriggered ? 'KEEP_ON_HOLD' : 'CLEARED_FOR_SERVICE');
                          setRestoreStatus('AVAILABLE');
                          setReviewPhysicalChecked(false);
                          setReviewNotes('');
                          setReviewError(null);
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
                      >
                        <UserCheck className="w-4 h-4" />
                        <span>Verifikasi Fisik & Tetapkan Keputusan Supervisor</span>
                      </button>
                    )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Supervisor Physical Verification Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSubmitSupervisorReview}
            className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-black text-[#0F172A]">
                  Keputusan Fisik Supervisor • {reviewTarget.cylinderNumber}
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  ID Inspeksi: {reviewTarget.inspectionId} • Risk AI: {reviewTarget.riskLevel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {reviewError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                  {reviewError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-bold text-[#0F172A] block">Keputusan Supervisor *</label>
                <select
                  value={reviewDecision}
                  onChange={(e) => setReviewDecision(e.target.value as Exclude<SupervisorDecision, 'PENDING'>)}
                  className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold"
                >
                  <option value="CLEARED_FOR_SERVICE">CLEARED FOR SERVICE (Cabut HOLD & Aktifkan Tabung)</option>
                  <option value="KEEP_ON_HOLD">KEEP ON HOLD (Pertahankan Safety HOLD / Inspeksi Lanjutan)</option>
                  <option value="SEND_TO_REPAIR_OR_VENDOR">SEND TO REPAIR / RETURN VENDOR (Tandai DAMAGED & Izinkan Retur)</option>
                  <option value="QUARANTINE_DAMAGED">QUARANTINE DAMAGED (Kunci Tabung Rusak)</option>
                </select>
              </div>

              {reviewDecision === 'CLEARED_FOR_SERVICE' && (
                <div className="space-y-1.5">
                  <label className="font-bold text-[#0F172A] block">Kembalikan Status Tabung Ke *</label>
                  <select
                    value={restoreStatus}
                    onChange={(e) => setRestoreStatus(e.target.value as CylinderStatus)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold"
                  >
                    <option value="AVAILABLE">AVAILABLE (Siap Pakai)</option>
                    <option value="EMPTY">EMPTY (Tabung Kosong)</option>
                  </select>
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={reviewPhysicalChecked}
                  onChange={(e) => setReviewPhysicalChecked(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400"
                />
                <span className="text-amber-900 font-semibold leading-snug">
                  Saya menyatakan telah melakukan pemeriksaan fisik secara langsung terhadap kondisi badan, katup, dan label tabung {reviewTarget.cylinderNumber}.
                </span>
              </label>

              <div className="space-y-1.5">
                <label className="font-bold text-[#0F172A] block">Catatan Pemeriksaan Fisik (Audit Trail) *</label>
                <textarea
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Tuliskan hasil verifikasi fisik di lapangan..."
                  className="w-full p-2.5 rounded-xl border border-[#CBD5E1] text-xs resize-none"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E8F0] bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-3.5 py-2 rounded-xl bg-white border border-[#CBD5E1] text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingReview}
                className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>{isSubmittingReview ? 'Menyimpan...' : 'Simpan Keputusan Supervisor'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Code Scanner Modal integration */}
      <QRCodeScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        availableCylinders={cylinders}
        onSelectCylinder={(cyl) => {
          setSelectedCylinder(cyl);
          resetFindingsForNewInspection();
          setIsQrScannerOpen(false);
        }}
      />
    </div>
  );
};
