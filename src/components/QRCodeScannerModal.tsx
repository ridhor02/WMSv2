import React, { useState, useEffect, useRef } from 'react';
import { Cylinder } from '../types';
import { getCylinderByNumber } from '../services/cylinderService';
import { getCylinderById } from '../services/cylinderDbService';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  X,
  QrCode,
  Camera,
  Search,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Upload,
  Zap,
  ZapOff,
  FlipHorizontal,
  Keyboard,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSelectCylinder: (cylinder: Cylinder) => void;
  availableCylinders: Cylinder[];
}

/**
 * Robust parser to extract Cylinder Number / Cylinder ID from various QR formats
 * (e.g., Raw ID, JSON structure, or Deep-link URL)
 */
export function extractCylinderIdFromQr(qrText: string): string {
  if (!qrText) return '';
  const trimmed = qrText.trim();

  // 1. Check if JSON payload (e.g. { "cyl": "CYL-OX-101", "id": "CYL-OX-101" })
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.cylinderNumber) return String(parsed.cylinderNumber).trim().toUpperCase();
      if (parsed.cylinderId) return String(parsed.cylinderId).trim().toUpperCase();
      if (parsed.cyl) return String(parsed.cyl).trim().toUpperCase();
      if (parsed.id) return String(parsed.id).trim().toUpperCase();
    } catch {
      // not valid json, proceed to next checks
    }
  }

  // 2. Check if URL with query parameters (e.g. ?cyl=CYL-OX-101)
  if (trimmed.includes('?') || trimmed.includes('/')) {
    try {
      const url = new URL(trimmed, window.location.origin);
      const cylParam =
        url.searchParams.get('cyl') ||
        url.searchParams.get('cylinder') ||
        url.searchParams.get('id') ||
        url.searchParams.get('cylinderNumber');
      if (cylParam) return cylParam.trim().toUpperCase();

      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        const last = segments[segments.length - 1];
        if (last.toUpperCase().startsWith('CYL-') || last.length >= 4) {
          return last.trim().toUpperCase();
        }
      }
    } catch {
      // not valid url, continue
    }
  }

  // 3. Raw text string (e.g., CYL-OX-101)
  return trimmed.toUpperCase();
}

export const QRCodeScannerModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSelectCylinder,
  availableCylinders,
}) => {
  // Mode: 'CAMERA' | 'MANUAL' | 'FILE'
  const [activeMode, setActiveMode] = useState<'CAMERA' | 'MANUAL' | 'FILE'>('CAMERA');

  // Scanner status
  const [isInitializing, setIsInitializing] = useState(false);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);

  // Search/Lookup state
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scannedInput, setScannedInput] = useState('');
  const [lastScannedText, setLastScannedText] = useState<string | null>(null);

  // References
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerContainerId = 'qr-camera-stream-box';
  const isHandlingScanRef = useRef(false);

  // Audio & haptic feedback on successful QR detection
  const triggerSuccessFeedback = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(987.77, ctx.currentTime); // B5 note
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.16);
      }
    } catch {
      // Audio playback silently caught
    }

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([60, 40, 60]);
      } catch {
        // Vibrate not allowed or supported
      }
    }
  };

  // Main lookup function to resolve scanned cylinder and open Cylinder Detail immediately
  const handleResolveCylinder = async (rawQrText: string) => {
    if (isHandlingScanRef.current) return;
    isHandlingScanRef.current = true;

    const cylinderQuery = extractCylinderIdFromQr(rawQrText);
    if (!cylinderQuery) {
      isHandlingScanRef.current = false;
      return;
    }

    setLastScannedText(cylinderQuery);
    setIsSearching(true);
    setErrorMessage(null);

    try {
      // 1. Try finding in loaded cylinders cache first for instant opening
      let matched = availableCylinders.find(
        (c) =>
          c.cylinderNumber.toUpperCase() === cylinderQuery ||
          (c.cylinderId && c.cylinderId.toUpperCase() === cylinderQuery) ||
          (c.id && c.id.toUpperCase() === cylinderQuery)
      );

      // 2. Query Firestore by ID
      if (!matched) {
        matched = (await getCylinderById(cylinderQuery)) || undefined;
      }

      // 3. Query Firestore by Number
      if (!matched) {
        matched = (await getCylinderByNumber(cylinderQuery)) || undefined;
      }

      if (matched) {
        triggerSuccessFeedback();

        // Stop camera stream safely
        await stopCameraScanner();

        // Directly open Cylinder Detail as requested!
        onSelectCylinder(matched);
        onClose();
      } else {
        setErrorMessage(
          `Tabung dengan nomor atau ID "${cylinderQuery}" tidak ditemukan di database. Pastikan tabung sudah terdaftar di master data.`
        );
      }
    } catch (err: any) {
      console.error('Error resolving scanned cylinder:', err);
      setErrorMessage(err.message || 'Gagal mencari data tabung.');
    } finally {
      setIsSearching(false);
      // Allow re-scanning after small cooldown if not matched
      setTimeout(() => {
        isHandlingScanRef.current = false;
      }, 1200);
    }
  };

  // Stop camera scanner helper
  const stopCameraScanner = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch (err) {
        console.warn('Error stopping scanner:', err);
      } finally {
        scannerRef.current = null;
        setIsCameraActive(false);
        setTorchOn(false);
        setHasTorch(false);
      }
    }
  };

  // Start live camera scanner
  const startCameraScanner = async (targetFacing: 'environment' | 'user') => {
    if (!isOpen || activeMode !== 'CAMERA') return;

    setIsInitializing(true);
    setCameraError(null);

    // Stop any existing instance first
    await stopCameraScanner();

    // Small delay to ensure DOM container is mounted
    await new Promise((resolve) => setTimeout(resolve, 150));

    try {
      const html5Qr = new Html5Qrcode(scannerContainerId, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.EAN_13,
        ],
        verbose: false,
      });

      scannerRef.current = html5Qr;

      const config = {
        fps: 14,
        qrbox: { width: 240, height: 240 },
        aspectRatio: 1.0,
      };

      await html5Qr.start(
        { facingMode: targetFacing },
        config,
        (decodedText) => {
          // Success scan detected!
          handleResolveCylinder(decodedText);
        },
        () => {
          // Scan frame without QR code - silent noop
        }
      );

      setIsCameraActive(true);
      setIsInitializing(false);

      // Check if camera supports torch
      try {
        const capabilities = (html5Qr as any).getRunningTrackCapabilities?.();
        if (capabilities && 'torch' in capabilities) {
          setHasTorch(true);
        }
      } catch {
        setHasTorch(false);
      }
    } catch (err: any) {
      console.error('Camera QR scanner init error:', err);
      setIsInitializing(false);
      setIsCameraActive(false);

      let msg = 'Tidak dapat mengakses kamera smartphone.';
      if (err?.name === 'NotAllowedError' || String(err).includes('Permission')) {
        msg = 'Izin kamera ditolak oleh browser. Mohon izinkan akses kamera di pengaturan browser Anda.';
      } else if (err?.name === 'NotFoundError' || String(err).includes('device not found')) {
        msg = 'Kamera tidak terdeteksi pada perangkat Anda.';
      } else if (String(err).includes('secure context') || !window.isSecureContext) {
        msg = 'Akses kamera membutuhkan koneksi HTTPS.';
      }
      setCameraError(msg);
    }
  };

  // Toggle Torch/Flashlight
  const toggleTorch = async () => {
    if (!scannerRef.current || !hasTorch) return;
    try {
      const nextState = !torchOn;
      await (scannerRef.current as any).applyVideoConstraints({
        advanced: [{ torch: nextState }],
      });
      setTorchOn(nextState);
    } catch (e) {
      console.warn('Torch toggle not supported:', e);
    }
  };

  // Flip Camera (rear <-> front)
  const flipCamera = async () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    await startCameraScanner(nextFacing);
  };

  // Handle image file scan
  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsSearching(true);
    setErrorMessage(null);

    try {
      const tempScanner = new Html5Qrcode('qr-temp-file-scan-sandbox');
      const decoded = await tempScanner.scanFile(file, true);
      tempScanner.clear();

      if (decoded) {
        handleResolveCylinder(decoded);
      } else {
        setErrorMessage('QR Code tidak dapat terbaca dari gambar yang diunggah. Pastikan gambar jelas dan fokus.');
      }
    } catch (err: any) {
      console.warn('File scan error:', err);
      setErrorMessage('Tidak ditemukan QR Code yang valid pada gambar tersebut.');
    } finally {
      setIsSearching(false);
      e.target.value = '';
    }
  };

  // Lifecycle on modal open / mode switch
  useEffect(() => {
    if (!isOpen) {
      stopCameraScanner();
      setErrorMessage(null);
      setScannedInput('');
      setLastScannedText(null);
      isHandlingScanRef.current = false;
      return;
    }

    if (activeMode === 'CAMERA') {
      startCameraScanner(facingMode);
    } else {
      stopCameraScanner();
    }

    return () => {
      stopCameraScanner();
    };
  }, [isOpen, activeMode]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col text-slate-100">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-950 border border-cyan-800 text-cyan-400">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                <span>Scan QR Code Cylinder</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono font-bold">
                  AUTO-DETAIL
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                Pindai QR unik untuk langsung membuka Cylinder Detail & Aksi Transaksi
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopCameraScanner();
              onClose();
            }}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition"
            title="Tutup Scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-4 pt-3 pb-1 border-b border-slate-800/80 bg-slate-950 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveMode('CAMERA');
              setErrorMessage(null);
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition ${
              activeMode === 'CAMERA'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Kamera Smartphone</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveMode('FILE');
              setErrorMessage(null);
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition ${
              activeMode === 'FILE'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Upload Foto QR</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveMode('MANUAL');
              setErrorMessage(null);
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition ${
              activeMode === 'MANUAL'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            <span>Barcode Gun / Input</span>
          </button>
        </div>

        {/* Hidden sandbox for file scan */}
        <div id="qr-temp-file-scan-sandbox" className="hidden" />

        {/* Content Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* ========================================================= */}
          {/* 1. CAMERA STREAM SCANNER VIEW                             */}
          {/* ========================================================= */}
          {activeMode === 'CAMERA' && (
            <div className="space-y-3">
              {/* Camera Stream Viewport Container */}
              <div className="relative w-full aspect-square max-h-[300px] sm:max-h-[320px] bg-black rounded-2xl overflow-hidden border-2 border-slate-700 flex items-center justify-center shadow-inner">
                {/* HTML5 QR Camera Element */}
                <div
                  id={scannerContainerId}
                  className="w-full h-full object-cover [&_video]:w-full [&_video]:h-full [&_video]:object-cover"
                />

                {/* Initializing Spinner */}
                {isInitializing && (
                  <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center gap-2.5 z-20">
                    <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
                    <span className="text-xs font-semibold text-slate-200">
                      Menghubungkan Kamera Smartphone...
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Pastikan izin kamera diaktifkan
                    </span>
                  </div>
                )}

                {/* Searching / Resolving Overlay */}
                {isSearching && (
                  <div className="absolute inset-0 bg-cyan-950/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2.5 z-30 animate-fade-in">
                    <CheckCircle2 className="w-10 h-10 text-cyan-400 animate-bounce" />
                    <span className="text-sm font-bold text-white">
                      QR Terdeteksi: {lastScannedText || '...'}
                    </span>
                    <span className="text-xs text-cyan-200 animate-pulse">
                      Membuka Cylinder Detail...
                    </span>
                  </div>
                )}

                {/* Laser Scanning Line Animation when active */}
                {isCameraActive && !isSearching && (
                  <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
                    {/* Targeting Box */}
                    <div className="relative w-48 h-48 border-2 border-cyan-400/80 rounded-2xl shadow-[0_0_20px_rgba(6,182,212,0.5)] flex items-center justify-center overflow-hidden">
                      {/* Laser Line */}
                      <div className="absolute w-full h-0.5 bg-cyan-400 shadow-[0_0_12px_#22d3ee] animate-pulse top-1/2 -translate-y-1/2" />
                      {/* Corner Accents */}
                      <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-cyan-300" />
                      <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-cyan-300" />
                      <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-cyan-300" />
                      <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-cyan-300" />
                    </div>
                    <span className="mt-3 text-[11px] font-semibold text-cyan-200 bg-black/75 px-3 py-1 rounded-full border border-cyan-500/40">
                      Arahkan kamera ke QR Code tabung
                    </span>
                  </div>
                )}

                {/* Camera Error / Permission Denied Fallback */}
                {cameraError && !isInitializing && (
                  <div className="absolute inset-0 bg-slate-950/95 p-6 flex flex-col items-center justify-center text-center gap-3 z-20">
                    <div className="p-3 rounded-full bg-rose-950/80 border border-rose-600 text-rose-400">
                      <AlertTriangle className="w-8 h-8" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-rose-200 mb-1">
                        Kendala Akses Kamera
                      </h4>
                      <p className="text-xs text-slate-400 max-w-xs">{cameraError}</p>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startCameraScanner(facingMode)}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Coba Kamera Lagi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveMode('FILE')}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
                      >
                        <span>Gunakan Upload Foto</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Camera Controls Bar (Torch, Flip Camera, Restart) */}
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
                <div className="flex items-center gap-1.5">
                  {hasTorch && (
                    <button
                      type="button"
                      onClick={toggleTorch}
                      className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-medium transition ${
                        torchOn
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                      title="Senter Kamera (Torch)"
                    >
                      {torchOn ? <Zap className="w-3.5 h-3.5 text-amber-400" /> : <ZapOff className="w-3.5 h-3.5" />}
                      <span>{torchOn ? 'Senter Aktif' : 'Senter'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={flipCamera}
                    disabled={!isCameraActive}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-300 border border-slate-700 text-xs font-medium transition"
                    title="Ganti Kamera Belakang / Depan"
                  >
                    <FlipHorizontal className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{facingMode === 'environment' ? 'Kamera Belakang' : 'Kamera Depan'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => startCameraScanner(facingMode)}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700 transition"
                  title="Muat ulang kamera"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 2. FILE / PHOTO UPLOAD SCANNER VIEW                       */}
          {/* ========================================================= */}
          {activeMode === 'FILE' && (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center w-full h-44 border-2 border-dashed border-slate-700 hover:border-cyan-500 rounded-2xl cursor-pointer bg-slate-950 hover:bg-slate-900/60 transition p-4 text-center">
                <div className="p-3 bg-cyan-950/80 rounded-2xl text-cyan-400 mb-2 border border-cyan-800">
                  <Upload className="w-8 h-8" />
                </div>
                <p className="text-xs text-slate-200 font-bold mb-1">
                  Ambil Foto Kamera atau Pilih Gambar QR
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs">
                  Sistem otomatis mendeteksi QR Code dan langsung membuka detail tabung
                </p>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileScan}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* ========================================================= */}
          {/* 3. BARCODE GUN / MANUAL INPUT VIEW                        */}
          {/* ========================================================= */}
          {activeMode === 'MANUAL' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 flex items-start gap-2">
                <QrCode className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>
                  Arahkan barcode scanner gun (USB / Bluetooth) atau ketik Cylinder ID / Nomor tabung di bawah ini:
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleResolveCylinder(scannedInput);
                }}
                className="space-y-2"
              >
                <div className="relative">
                  <input
                    type="text"
                    autoFocus
                    value={scannedInput}
                    onChange={(e) => setScannedInput(e.target.value.toUpperCase())}
                    placeholder="Contoh: CYL-OX-101 atau ID tabung"
                    className="w-full pl-3.5 pr-11 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono text-cyan-300 uppercase tracking-wider focus:outline-none focus:border-cyan-500 font-semibold"
                  />
                  <button
                    type="submit"
                    disabled={isSearching || !scannedInput.trim()}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white transition"
                    title="Cari & Buka Detail"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Error Banner if not found or lookup failed */}
          {errorMessage && (
            <div className="p-3 bg-rose-950/70 border border-rose-600/80 rounded-xl text-rose-200 text-xs flex items-start gap-2.5 animate-shake">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-semibold block">Pencarian Tabung Gagal:</span>
                <p className="text-[11px] leading-relaxed text-rose-300">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Quick Select Tabung Terdaftar Terakhir (Shortcut for testing & convenience) */}
          <div className="pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Tabung Aktif di Sistem (Klik Cepat):
              </span>
              <span className="text-[10px] text-slate-500 font-mono">
                {availableCylinders.length} Tabung
              </span>
            </div>

            <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1 divide-y divide-slate-800/40">
              {availableCylinders.slice(0, 5).map((cyl) => (
                <button
                  key={cyl.id || cyl.cylinderNumber}
                  type="button"
                  onClick={() => {
                    handleResolveCylinder(cyl.cylinderNumber);
                  }}
                  className="w-full flex items-center justify-between p-2 rounded-lg bg-slate-950/70 hover:bg-slate-800 text-xs text-left transition group border border-slate-800/60"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-cyan-300 font-mono">
                      {cyl.cylinderNumber}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {cyl.gasType} • WH {cyl.currentWarehouse}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-500 group-hover:text-cyan-400 transition">
                    <span className="text-[10px] font-medium font-mono uppercase">
                      {cyl.currentStatus || cyl.status}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1 text-[11px]">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
            <span>Pindai QR → Buka Detail Instan</span>
          </span>
          <button
            type="button"
            onClick={() => {
              stopCameraScanner();
              onClose();
            }}
            className="text-xs text-slate-400 hover:text-white transition font-medium"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
