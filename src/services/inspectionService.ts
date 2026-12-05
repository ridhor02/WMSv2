import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, authenticatedBackendPost, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { checkUserPermission, checkUserWarehouseAccess } from '../lib/permissions';
import { buildAuditLogObject, removeUndefinedRecursively } from './auditService';
import type {
  Cylinder,
  CylinderHistory,
  CylinderInspection,
  CylinderStatus,
  InspectionAreaCoverage,
  InspectionAreaKey,
  InspectionCategoryFinding,
  InspectionCategoryKey,
  InspectionRecommendation,
  InspectionRiskLevel,
  LiveInspectionUsage,
  SupervisorDecision,
  Transaction,
  UserProfile,
  Warehouse,
} from '../types';

export const INSPECTION_ZONES: Array<{
  area: InspectionAreaKey;
  order: number;
  label: string;
  shortLabel: string;
  instruction: string;
}> = [
  {
    area: 'FRONT_BODY',
    order: 1,
    label: '1. Badan Depan (Front Body)',
    shortLabel: 'Front Body',
    instruction: 'Arahkan kamera ke bagian depan badan tabung dari jarak ±60–90 cm dengan pencahayaan merata.',
  },
  {
    area: 'LEFT_BODY',
    order: 2,
    label: '2. Badan Kiri (Left Body)',
    shortLabel: 'Left Body',
    instruction: 'Geser kamera perlahan ke sisi kiri tabung untuk memeriksa karat, penyok, atau goresan dalam.',
  },
  {
    area: 'RIGHT_BODY',
    order: 3,
    label: '3. Badan Kanan (Right Body)',
    shortLabel: 'Right Body',
    instruction: 'Geser perlahan ke sisi kanan badan tabung dan jaga posisi tetap stabil.',
  },
  {
    area: 'REAR_BODY',
    order: 4,
    label: '4. Badan Belakang (Rear Body)',
    shortLabel: 'Rear Body',
    instruction: 'Periksa bagian belakang tabung untuk memastikan tidak ada korosi atau kerusakan tersembunyi.',
  },
  {
    area: 'VALVE',
    order: 5,
    label: '5. Katup & Pelindung (Valve)',
    shortLabel: 'Valve',
    instruction: 'Fokuskan kamera ke area katup (valve), handwheel, fitting, dan pelindung katup.',
  },
  {
    area: 'SHOULDER_AND_MARKINGS',
    order: 6,
    label: '6. Bahu, Label & Stamping (Shoulder)',
    shortLabel: 'Shoulder & Label',
    instruction: 'Arahkan kamera ke area bahu tabung, label gas/bahaya, serta kode stamping.',
  },
];

export function createInitialFindings(): Record<InspectionCategoryKey, InspectionCategoryFinding> {
  return {
    CORROSION: {
      category: 'CORROSION',
      label: 'Corrosion / Surface Rust',
      status: 'NOT_ASSESSABLE',
      severity: 'LOW',
      confidence: 0,
      summary: 'Belum dinilai dari frame kamera langsung.',
      details: [],
      areasObserved: [],
    },
    PHYSICAL_DAMAGE: {
      category: 'PHYSICAL_DAMAGE',
      label: 'Physical Damage / Dent / Deformation',
      status: 'NOT_ASSESSABLE',
      severity: 'LOW',
      confidence: 0,
      summary: 'Belum dinilai dari frame kamera langsung.',
      details: [],
      areasObserved: [],
    },
    VALVE: {
      category: 'VALVE',
      label: 'Valve & Protection / Fitting',
      status: 'NOT_ASSESSABLE',
      severity: 'LOW',
      confidence: 0,
      summary: 'Belum dinilai dari frame kamera langsung.',
      details: [],
      areasObserved: [],
    },
    IDENTIFICATION: {
      category: 'IDENTIFICATION',
      label: 'Label & Gas Identification Markings',
      status: 'NOT_ASSESSABLE',
      severity: 'LOW',
      confidence: 0,
      summary: 'Belum dinilai dari frame kamera langsung.',
      details: [],
      areasObserved: [],
    },
    GENERAL_CONDITION: {
      category: 'GENERAL_CONDITION',
      label: 'General External Condition / Contamination',
      status: 'NOT_ASSESSABLE',
      severity: 'LOW',
      confidence: 0,
      summary: 'Belum dinilai dari frame kamera langsung.',
      details: [],
      areasObserved: [],
    },
  };
}

export function createInitialAreaCoverage(): Record<InspectionAreaKey, InspectionAreaCoverage> {
  const coverage = {} as Record<InspectionAreaKey, InspectionAreaCoverage>;
  for (const zone of INSPECTION_ZONES) {
    coverage[zone.area] = {
      area: zone.area,
      label: zone.label,
      assessed: false,
      qualityOk: false,
    };
  }
  return coverage;
}

export function calculateCompletionPercentage(
  areaCoverage: Record<InspectionAreaKey, InspectionAreaCoverage>
): number {
  const total = INSPECTION_ZONES.length;
  const completed = INSPECTION_ZONES.filter((z) => areaCoverage[z.area]?.assessed).length;
  return Math.round((completed / total) * 100);
}

const FORBIDDEN_IMAGE_KEYS = new Set([
  'photoUrl',
  'imageBase64',
  'frameBase64',
  'frameData',
  'videoUrl',
  'snapshot',
  'imageData',
  'blob',
  'dataUrl',
]);

function stripForbiddenImageKeys<T>(input: T): T {
  if (input === null || typeof input !== 'object') {
    if (typeof input === 'string' && input.trim().toLowerCase().startsWith('data:image/')) {
      throw new Error('Kebijakan Keamanan: Payload inspeksi dilarang mengandung data gambar/base64.');
    }
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => stripForbiddenImageKeys(item)) as unknown as T;
  }
  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_IMAGE_KEYS.has(key) || val === undefined) {
      continue;
    }
    output[key] = stripForbiddenImageKeys(val);
  }
  return output as T;
}

function normalizeDocId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
}

export function isCylinderBlockedBySafetyHold(cylinder?: Cylinder | null): {
  blocked: boolean;
  reason: string;
} {
  if (!cylinder) return { blocked: false, reason: '' };
  const status = (cylinder.currentStatus || cylinder.status || '').toUpperCase();
  if (cylinder.safetyHold) {
    return {
      blocked: true,
      reason:
        cylinder.safetyHoldReason ||
        `Tabung ${cylinder.cylinderNumber} berada dalam SAFETY HOLD berdasarkan hasil Live AI Inspection dan memerlukan pemeriksaan fisik & persetujuan Supervisor.`,
    };
  }
  if (status === 'INSPECTION' || cylinder.requiresSupervisorReview) {
    return {
      blocked: true,
      reason: `Tabung ${cylinder.cylinderNumber} berstatus ${status || 'INSPECTION'} dan menunggu keputusan fisik dari Supervisor.`,
    };
  }
  return { blocked: false, reason: '' };
}

export interface SubmitInspectionInput {
  cylinder: Cylinder;
  findings: Record<InspectionCategoryKey, InspectionCategoryFinding>;
  areaCoverage: Record<InspectionAreaKey, InspectionAreaCoverage>;
  riskLevel: InspectionRiskLevel;
  confidenceScore: number;
  aiRecommendation: InspectionRecommendation;
  aiSummary: string;
  cameraGuidance?: string | null;
  usageMetrics?: LiveInspectionUsage;
  operatorNotes?: string;
  wsSessionId?: string;
}

interface EvaluateInspectionResponse {
  evaluatedByServer: boolean;
  photoStored: false;
  inspectionMethod: 'LIVE_CAMERA';
  findings: Record<InspectionCategoryKey, InspectionCategoryFinding>;
  areaCoverage: Record<InspectionAreaKey, InspectionAreaCoverage>;
  completionPercentage: number;
  riskLevel: InspectionRiskLevel;
  confidenceScore: number;
  aiRecommendation: InspectionRecommendation;
}

function computeLocalDeterministicEvaluation(input: SubmitInspectionInput): EvaluateInspectionResponse {
  const RISK_ORDER: Record<InspectionRiskLevel, number> = {
    LOW: 1,
    MEDIUM: 2,
    HIGH: 3,
    CRITICAL: 4,
  };
  let risk: InspectionRiskLevel = 'LOW';
  let detectedCount = 0;

  for (const cat of Object.keys(input.findings || {}) as InspectionCategoryKey[]) {
    const f = input.findings[cat];
    if (f?.status === 'DETECTED') {
      detectedCount += 1;
      const candidate: InspectionRiskLevel =
        cat === 'VALVE' || cat === 'PHYSICAL_DAMAGE' || cat === 'GENERAL_CONDITION' || cat === 'IDENTIFICATION'
          ? RISK_ORDER[f.severity] >= RISK_ORDER.HIGH
            ? f.severity
            : 'HIGH'
          : RISK_ORDER[f.severity] >= RISK_ORDER.MEDIUM
          ? f.severity
          : 'MEDIUM';
      if (RISK_ORDER[candidate] > RISK_ORDER[risk]) {
        risk = candidate;
      }
    }
  }
  if (detectedCount >= 2 && RISK_ORDER[risk] < RISK_ORDER.HIGH) {
    risk = 'HIGH';
  }
  const completionPercentage = calculateCompletionPercentage(input.areaCoverage);
  if (completionPercentage === 0 && RISK_ORDER[risk] < RISK_ORDER.MEDIUM) {
    risk = 'MEDIUM';
  }

  return {
    evaluatedByServer: false,
    photoStored: false,
    inspectionMethod: 'LIVE_CAMERA',
    findings: input.findings,
    areaCoverage: input.areaCoverage,
    completionPercentage,
    riskLevel: RISK_ORDER[input.riskLevel] > RISK_ORDER[risk] ? input.riskLevel : risk,
    confidenceScore: Math.max(0, Math.min(100, Math.round(input.confidenceScore || 0))),
    aiRecommendation:
      risk === 'HIGH' || risk === 'CRITICAL'
        ? 'SUPERVISOR_HOLD_REQUIRED'
        : input.aiRecommendation || 'REQUIRES_SUPERVISOR_REVIEW',
  };
}

export async function submitLiveInspectionReport(
  input: SubmitInspectionInput,
  user: UserProfile
): Promise<CylinderInspection> {
  if (!user?.uid && !auth.currentUser) {
    throw new Error('Autentikasi pengguna tidak aktif. Silakan login ulang terlebih dahulu.');
  }

  if (!checkUserPermission(user, 'LIVE_INSPECTION', 'create') && !checkUserPermission(user, 'LIVE_INSPECTION', 'view')) {
    throw new Error('Akses Ditolak: Anda tidak memiliki izin untuk menyimpan laporan inspeksi.');
  }

  const targetWh = input.cylinder.currentWarehouse;
  if (targetWh && !checkUserWarehouseAccess(user, targetWh)) {
    throw new Error(`Akses Ditolak: Anda tidak memiliki otorisasi gudang untuk ${targetWh}.`);
  }

  const sanitizedInput = stripForbiddenImageKeys({
    findings: input.findings,
    areaCoverage: input.areaCoverage,
    aiRecommendation: input.aiRecommendation,
    aiSummary: input.aiSummary,
    cameraGuidance: input.cameraGuidance || null,
    usageMetrics: input.usageMetrics,
    operatorNotes: input.operatorNotes,
    wsSessionId: input.wsSessionId,
  });

  // Evaluate risk & strip image fields via stateless backend endpoint (Starter Tier compatible)
  let evaluated: EvaluateInspectionResponse;
  try {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (auth.currentUser) {
      evaluated = await authenticatedBackendPost<EvaluateInspectionResponse>(
        '/api/inspection/evaluate',
        sanitizedInput as Record<string, unknown>
      );
    } else {
      const activeSessionId =
        typeof window !== 'undefined' ? (sessionStorage.getItem('cylinder_active_session_id') || '').trim() : '';
      if (!activeSessionId) {
        throw new Error('No active session header available');
      }
      const res = await fetch('/api/inspection/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Active-Session-Id': activeSessionId,
          'X-Active-Username': user.username || user.email || '',
        },
        body: JSON.stringify(sanitizedInput),
      });
      if (!res.ok) {
        throw new Error(`Evaluation failed (${res.status})`);
      }
      evaluated = (await res.json()) as EvaluateInspectionResponse;
    }
  } catch {
    evaluated = computeLocalDeterministicEvaluation(input);
  }

  const cylDocId = input.cylinder.id || input.cylinder.cylinderId || normalizeDocId(input.cylinder.cylinderNumber);
  const nowIso = new Date().toISOString();
  const inspectionId = `INSP-${normalizeDocId(input.cylinder.cylinderNumber)}-${Date.now()}`;
  const auditId = `AUD-INSP-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const authUid = auth.currentUser?.uid || user.uid;
  const isHighOrCritical = evaluated.riskLevel === 'HIGH' || evaluated.riskLevel === 'CRITICAL';
  const reviewStatus: CylinderInspection['reviewStatus'] = isHighOrCritical
    ? 'HOLD_ACTIVE'
    : 'PENDING_SUPERVISOR_REVIEW';

  let savedInspection: CylinderInspection | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const cylRef = doc(db, 'cylinders', cylDocId);
      const cylSnap = await tx.get(cylRef);
      if (!cylSnap.exists()) {
        throw new Error(`Data master tabung '${input.cylinder.cylinderNumber}' tidak ditemukan di Firestore.`);
      }

      const freshCyl = cylSnap.data() as Cylinder;
      const freshWarehouse = (freshCyl.currentWarehouse || targetWh || 'IDMG') as Warehouse;
      if (!checkUserWarehouseAccess(user, freshWarehouse)) {
        throw new Error(`Akses Ditolak: Anda tidak memiliki otorisasi gudang untuk ${freshWarehouse}.`);
      }

      const prevStatus = (freshCyl.currentStatus || freshCyl.status || 'AVAILABLE') as CylinderStatus;
      const underlyingStatus: CylinderStatus =
        prevStatus === 'INSPECTION' ? (freshCyl.underlyingStatus || 'AVAILABLE') : prevStatus;

      const inspectionDoc: CylinderInspection = removeUndefinedRecursively({
        id: inspectionId,
        inspectionId,
        cylinderId: cylDocId,
        cylinderNumber: freshCyl.cylinderNumber,
        gasType: freshCyl.gasType,
        cylinderSize: freshCyl.cylinderSize || freshCyl.capacity || '',
        warehouse: freshWarehouse,
        inspectorId: authUid,
        inspectorName: user.displayName || user.username || user.email,
        inspectorRole: user.role,
        inspectionTimestamp: nowIso,
        inspectionMethod: 'LIVE_CAMERA',
        photoStored: false,
        findings: evaluated.findings,
        areaCoverage: evaluated.areaCoverage,
        completionPercentage: evaluated.completionPercentage,
        riskLevel: evaluated.riskLevel,
        confidenceScore: evaluated.confidenceScore,
        aiRecommendation: evaluated.aiRecommendation,
        aiSummary: String(sanitizedInput.aiSummary || 'Ringkasan inspeksi live kamera.'),
        cameraGuidance: sanitizedInput.cameraGuidance || null,
        reviewStatus,
        safetyHoldTriggered: isHighOrCritical,
        supervisorDecision: 'PENDING',
        physicalInspectionVerified: false,
        usageMetrics: sanitizedInput.usageMetrics,
        operatorNotes: sanitizedInput.operatorNotes?.trim() || '',
        auditTrail: [
          {
            timestamp: nowIso,
            action: isHighOrCritical
              ? 'LIVE_INSPECTION_HOLD_REQUESTED'
              : 'LIVE_INSPECTION_SUBMITTED',
            actorId: authUid,
            actorUid: authUid,
            actorName: user.displayName || user.email,
            actorRole: user.role,
            notes: `Live Camera Inspection (Risk: ${evaluated.riskLevel}, photoStored: false)`,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const auditLog = buildAuditLogObject({
        logId: auditId,
        action: isHighOrCritical ? 'LIVE_INSPECTION_HOLD_REQUESTED' : 'LIVE_INSPECTION_SUBMITTED',
        module: 'LIVE_INSPECTION',
        recordId: inspectionId,
        entityType: 'CYLINDER_INSPECTION',
        entityId: inspectionId,
        user: {
          uid: authUid,
          email: user.email,
          displayName: user.displayName || user.username || user.email,
          role: user.role,
        },
        details: {
          cylinderId: cylDocId,
          cylinderNumber: freshCyl.cylinderNumber,
          warehouse: freshWarehouse,
          riskLevel: evaluated.riskLevel,
          reviewStatus,
          photoStored: false,
          inspectionMethod: 'LIVE_CAMERA',
        },
      });

      // Security Boundary: Storeman updates cylinder to INSPECTION + requiresSupervisorReview: true
      // and NEVER directly sets or clears `safetyHold`, `safetyHoldReason`, or `supervisorDecision`.
      tx.set(doc(db, 'cylinder_inspections', inspectionId), inspectionDoc);
      tx.update(
        cylRef,
        removeUndefinedRecursively({
          currentStatus: 'INSPECTION',
          status: 'INSPECTION',
          underlyingStatus,
          latestInspectionId: inspectionId,
          latestInspectionAt: nowIso,
          latestRiskLevel: evaluated.riskLevel,
          requiresSupervisorReview: true,
          updatedAt: nowIso,
          updatedBy: user.email,
        })
      );
      tx.set(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));

      savedInspection = inspectionDoc;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `cylinder_inspections/${inspectionId}`);
  }

  if (!savedInspection) {
    throw new Error('Gagal menyimpan metadata laporan inspeksi.');
  }
  return savedInspection;
}

export function subscribeToCylinderInspections(
  callback: (inspections: CylinderInspection[]) => void,
  warehouseFilter?: Warehouse | 'ALL',
  maxLimit: number = 150
): Unsubscribe {
  const colRef = collection(db, 'cylinder_inspections');
  const q =
    warehouseFilter && warehouseFilter !== 'ALL'
      ? query(colRef, where('warehouse', '==', warehouseFilter), limit(maxLimit))
      : query(colRef, limit(maxLimit));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CylinderInspection[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CylinderInspection;
        list.push({
          ...data,
          id: docSnap.id,
          inspectionMethod: 'LIVE_CAMERA',
          photoStored: false,
        });
      });
      list.sort(
        (a, b) =>
          new Date(b.inspectionTimestamp || b.createdAt || 0).getTime() -
          new Date(a.inspectionTimestamp || a.createdAt || 0).getTime()
      );
      callback(list);
    },
    (error) => {
      console.error('Cylinder inspections listener error:', error);
    }
  );
}

export interface SupervisorReviewParams {
  inspection: CylinderInspection;
  cylinder?: Cylinder | null;
  decision: Exclude<SupervisorDecision, 'PENDING'>;
  supervisorNotes: string;
  physicalInspectionVerified: boolean;
  restoreStatus?: CylinderStatus;
  supervisor: UserProfile;
}

export async function submitSupervisorInspectionDecision(
  params: SupervisorReviewParams
): Promise<void> {
  const { inspection, decision, supervisorNotes, physicalInspectionVerified, supervisor, restoreStatus } = params;

  if (!supervisor?.uid && !auth.currentUser) {
    throw new Error('Autentikasi pengguna tidak aktif. Silakan login ulang terlebih dahulu.');
  }

  if (supervisor.role !== 'SUPERVISOR' && supervisor.role !== 'ADMIN') {
    throw new Error('Akses Ditolak: Hanya Supervisor atau Admin yang berwenang memutuskan hasil inspeksi.');
  }

  if (!checkUserPermission(supervisor, 'LIVE_INSPECTION', 'approve')) {
    throw new Error('Akses Ditolak: Akun Anda tidak memiliki hak Approve untuk keputusan inspeksi.');
  }

  if (!physicalInspectionVerified) {
    throw new Error('Verifikasi wajib: Supervisor harus mencentang konfirmasi pemeriksaan fisik tabung.');
  }

  if (!supervisorNotes.trim()) {
    throw new Error('Catatan hasil pemeriksaan fisik Supervisor wajib diisi untuk Audit Trail.');
  }

  const nowIso = new Date().toISOString();
  const authUid = auth.currentUser?.uid || supervisor.uid;
  const inspDocId = inspection.id || inspection.inspectionId;
  const auditId = `AUD-SUP-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;

  try {
    await runTransaction(db, async (tx) => {
      const inspRef = doc(db, 'cylinder_inspections', inspDocId);
      const inspSnap = await tx.get(inspRef);
      if (!inspSnap.exists()) {
        throw new Error(`Dokumen inspeksi '${inspDocId}' tidak ditemukan.`);
      }

      const freshInsp = inspSnap.data() as CylinderInspection;
      if (freshInsp.reviewStatus !== 'HOLD_ACTIVE' && freshInsp.reviewStatus !== 'PENDING_SUPERVISOR_REVIEW') {
        throw new Error(
          `Inspeksi '${inspDocId}' sudah difinalisasi dengan status '${freshInsp.reviewStatus}' dan tidak dapat diubah ulang.`
        );
      }

      const cylDocId = freshInsp.cylinderId || normalizeDocId(freshInsp.cylinderNumber);
      const cylRef = doc(db, 'cylinders', cylDocId);
      const cylSnap = await tx.get(cylRef);
      if (!cylSnap.exists()) {
        throw new Error(`Master tabung '${freshInsp.cylinderNumber}' tidak ditemukan.`);
      }

      const freshCyl = cylSnap.data() as Cylinder;

      let nextReviewStatus: CylinderInspection['reviewStatus'] = 'HOLD_ACTIVE';
      let nextCylStatus: CylinderStatus = 'INSPECTION';
      let nextSafetyHold = true;
      let nextRequiresReview = true;
      let nextSafetyHoldReason: string | null =
        freshCyl.safetyHoldReason || `Safety HOLD aktif berdasarkan keputusan Supervisor (${decision}).`;

      if (decision === 'CLEARED_FOR_SERVICE') {
        nextReviewStatus = 'SUPERVISOR_CLEARED';
        nextCylStatus =
          restoreStatus && ['AVAILABLE', 'EMPTY'].includes(restoreStatus)
            ? restoreStatus
            : freshCyl.underlyingStatus && ['AVAILABLE', 'EMPTY'].includes(freshCyl.underlyingStatus)
            ? freshCyl.underlyingStatus
            : 'AVAILABLE';
        nextSafetyHold = false;
        nextRequiresReview = false;
        nextSafetyHoldReason = null;
      } else if (decision === 'KEEP_ON_HOLD') {
        nextReviewStatus = 'HOLD_ACTIVE';
        nextCylStatus = 'INSPECTION';
        nextSafetyHold = true;
        nextRequiresReview = true;
        nextSafetyHoldReason = `KEEP ON HOLD oleh Supervisor: ${supervisorNotes.trim()}`;
      } else if (decision === 'SEND_TO_REPAIR_OR_VENDOR') {
        nextReviewStatus = 'CONDEMNED_OR_REPAIR';
        nextCylStatus = 'DAMAGED';
        nextSafetyHold = true;
        nextRequiresReview = true;
        nextSafetyHoldReason = `SEND TO REPAIR/VENDOR: ${supervisorNotes.trim()}`;
      } else if (decision === 'QUARANTINE_DAMAGED') {
        nextReviewStatus = 'CONDEMNED_OR_REPAIR';
        nextCylStatus = 'DAMAGED';
        nextSafetyHold = true;
        nextRequiresReview = true;
        nextSafetyHoldReason = `QUARANTINE DAMAGED: ${supervisorNotes.trim()}`;
      }

      const existingTrail = Array.isArray(freshInsp.auditTrail) ? freshInsp.auditTrail : [];
      const updatedTrail = [
        ...existingTrail,
        {
          timestamp: nowIso,
          action: `SUPERVISOR_DECISION_${decision}`,
          actorUid: authUid,
          actorName: supervisor.displayName || supervisor.username || supervisor.email,
          actorRole: supervisor.role,
          notes: supervisorNotes.trim(),
        },
      ];

      tx.update(
        inspRef,
        removeUndefinedRecursively({
          inspectionMethod: 'LIVE_CAMERA',
          photoStored: false,
          reviewStatus: nextReviewStatus,
          supervisorDecision: decision,
          supervisorDecisionBy: supervisor.displayName || supervisor.username || supervisor.email,
          supervisorDecisionById: authUid,
          supervisorDecisionAt: nowIso,
          supervisorNotes: supervisorNotes.trim(),
          physicalInspectionVerified: true,
          safetyHoldTriggered: nextSafetyHold,
          auditTrail: updatedTrail,
          updatedAt: nowIso,
        })
      );

      tx.update(
        cylRef,
        removeUndefinedRecursively({
          currentStatus: nextCylStatus,
          status: nextCylStatus,
          safetyHold: nextSafetyHold,
          safetyHoldReason: nextSafetyHoldReason,
          safetyHoldTriggeredAt: nextSafetyHold ? (freshCyl.safetyHoldTriggeredAt || nowIso) : null,
          requiresSupervisorReview: nextRequiresReview,
          supervisorDecision: decision,
          underlyingStatus: nextCylStatus === 'INSPECTION' ? (freshCyl.underlyingStatus || 'AVAILABLE') : null,
          updatedAt: nowIso,
          updatedBy: supervisor.email,
        })
      );

      const auditLog = buildAuditLogObject({
        logId: auditId,
        action: `SUPERVISOR_INSPECTION_${decision}`,
        module: 'LIVE_INSPECTION',
        recordId: inspDocId,
        entityType: 'CYLINDER_INSPECTION',
        entityId: inspDocId,
        user: {
          uid: authUid,
          email: supervisor.email,
          displayName: supervisor.displayName || supervisor.username || supervisor.email,
          role: supervisor.role,
        },
        oldValue: {
          reviewStatus: freshInsp.reviewStatus,
          safetyHold: Boolean(freshCyl.safetyHold),
          currentStatus: freshCyl.currentStatus,
        },
        newValue: {
          reviewStatus: nextReviewStatus,
          supervisorDecision: decision,
          safetyHold: nextSafetyHold,
          currentStatus: nextCylStatus,
        },
        details: {
          cylinderId: cylDocId,
          cylinderNumber: freshInsp.cylinderNumber,
          warehouse: freshInsp.warehouse,
          physicalInspectionVerified: true,
          supervisorNotes: supervisorNotes.trim(),
        },
      });

      tx.set(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cylinder_inspections/${inspDocId}`);
  }
}

export async function dispatchCylinderForRepair(params: {
  cylinderNumber: string;
  vendorId?: string;
  vendorName?: string;
  documentNumber: string;
  notes: string;
  supervisor?: UserProfile;
}): Promise<void> {
  const actor = params.supervisor;
  if (!actor?.uid && !auth.currentUser) {
    throw new Error('Autentikasi pengguna tidak aktif. Silakan login ulang terlebih dahulu.');
  }
  if (actor && actor.role !== 'SUPERVISOR' && actor.role !== 'ADMIN') {
    throw new Error('Akses Ditolak: Hanya Supervisor atau Admin yang diizinkan mengirim tabung HOLD untuk repair/vendor.');
  }
  if (!params.documentNumber?.trim()) {
    throw new Error('Nomor dokumen Surat Jalan wajib diisi.');
  }

  const cylDocId = normalizeDocId(params.cylinderNumber);
  const authUid = auth.currentUser?.uid || actor?.uid || 'supervisor';
  const nowIso = new Date().toISOString();
  const trxId = `TRX-RPR-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-RPR-${cylDocId}-${Date.now().toString().slice(-5)}`;
  const auditId = `AUD-RPR-${Date.now().toString().slice(-6)}`;

  try {
    await runTransaction(db, async (tx) => {
      const cylRef = doc(db, 'cylinders', cylDocId);
      const cylSnap = await tx.get(cylRef);
      if (!cylSnap.exists()) {
        throw new Error(`Tabung '${params.cylinderNumber}' tidak ditemukan.`);
      }

      const freshCyl = cylSnap.data() as Cylinder;
      if (!freshCyl.latestInspectionId) {
        throw new Error('Repair dispatch ditolak: Tabung belum memiliki keputusan Supervisor SEND_TO_REPAIR_OR_VENDOR.');
      }

      const inspSnap = await tx.get(doc(db, 'cylinder_inspections', freshCyl.latestInspectionId));
      if (!inspSnap.exists()) {
        throw new Error('Data inspeksi terkait tidak ditemukan.');
      }

      const insp = inspSnap.data() as CylinderInspection;
      if (
        insp.reviewStatus !== 'CONDEMNED_OR_REPAIR' ||
        insp.supervisorDecision !== 'SEND_TO_REPAIR_OR_VENDOR'
      ) {
        throw new Error(
          'Repair dispatch ditolak: Supervisor wajib menetapkan keputusan SEND_TO_REPAIR_OR_VENDOR terlebih dahulu.'
        );
      }

      const actorEmail = actor?.email || auth.currentUser?.email || 'supervisor@system';
      const actorName = actor?.displayName || actorEmail;

      // Safety HOLD MUST NOT be auto-cleared upon repair dispatch.
      tx.update(
        cylRef,
        removeUndefinedRecursively({
          currentStatus: 'RETURNED_TO_VENDOR',
          status: 'RETURNED_TO_VENDOR',
          returnToVendorId: params.vendorId || freshCyl.vendorId || null,
          returnToVendorDate: nowIso,
          returnDocumentNumber: params.documentNumber.trim(),
          safetyHold: true,
          requiresSupervisorReview: true,
          lastMovementDate: nowIso,
          updatedAt: nowIso,
          updatedBy: actorEmail,
        })
      );

      const trxDoc: Transaction = removeUndefinedRecursively({
        transactionId: trxId,
        transactionType: 'RETURN_TO_VENDOR',
        cylinderId: cylDocId,
        cylinderNumber: freshCyl.cylinderNumber,
        fromWarehouse: freshCyl.currentWarehouse,
        toWarehouse: null,
        vendorId: params.vendorId || freshCyl.vendorId || null,
        vendorName: params.vendorName || freshCyl.vendorName || undefined,
        documentNumber: params.documentNumber.trim(),
        transactionDate: nowIso,
        timestamp: nowIso,
        previousStatus: freshCyl.currentStatus,
        newStatus: 'RETURNED_TO_VENDOR',
        notes: params.notes.trim() || `Authorized repair dispatch (${params.documentNumber.trim()})`,
        performedBy: actorName,
        performedByUid: authUid,
        createdBy: actorEmail,
        createdAt: nowIso,
      });

      const histDoc: CylinderHistory = {
        historyId: histId,
        cylinderId: cylDocId,
        cylinderNumber: freshCyl.cylinderNumber,
        transactionId: trxId,
        transactionType: 'RETURN_TO_VENDOR',
        previousState: {
          status: freshCyl.currentStatus,
          warehouse: freshCyl.currentWarehouse,
          safetyHold: Boolean(freshCyl.safetyHold),
        },
        newState: {
          status: 'RETURNED_TO_VENDOR',
          vendorId: params.vendorId || freshCyl.vendorId || null,
          safetyHoldPreserved: true,
        },
        recordedAt: nowIso,
        recordedBy: actorEmail,
      };

      const auditLog = buildAuditLogObject({
        logId: auditId,
        action: 'AUTHORIZED_REPAIR_DISPATCH',
        module: 'TRANSACTIONS',
        recordId: trxId,
        entityType: 'TRANSACTION',
        entityId: trxId,
        user: {
          uid: authUid,
          email: actorEmail,
          displayName: actorName,
          role: actor?.role || 'SUPERVISOR',
        },
        details: {
          cylinderNumber: freshCyl.cylinderNumber,
          documentNumber: params.documentNumber.trim(),
          safetyHoldPreserved: true,
        },
      });

      tx.set(doc(db, 'transactions', trxId), trxDoc);
      tx.set(doc(db, 'cylinder_history', histId), removeUndefinedRecursively(histDoc));
      tx.set(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `cylinders/${cylDocId}`);
  }
}
