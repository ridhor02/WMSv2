import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { X, QrCode, Camera, AlertTriangle, ArrowRight, RefreshCw, Keyboard, CheckCircle2 } from 'lucide-react';
import { InventorySparepart } from '../../types';

interface QRCodeScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (stockCode: string) => void;
  spareparts: InventorySparepart[];
}

export function extractStockCodeFromQr(qrText: string): string {
  if (!qrText) return '';
  const trimmed = qrText.trim();
  
  // Check for SP: prefix format (e.g. SP:SP-VALVE-01)
  if (trimmed.toUpperCase().startsWith('SP:')) {
    return trimmed.slice(3).trim().toUpperCase();
  }

  // Fallback: direct stock code
  return trimmed.toUpperCase();
}

export const QRCodeScanner: React.FC<QRCodeScannerProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
  spareparts,
}) => {
  const [activeMode, setActiveMode] = useState<'CAMERA' | 'MANUAL'>('CAMERA');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerId = 'inventory-qr-reader-container';
  const isHandlingRef = useRef(false);

  const triggerFeedback = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
      }
    } catch {
      // Audio fallback
    }
  };

  const handleScanResult = (decodedText: string) => {
    if (isHandlingRef.current) return;
    isHandlingRef.current = true;

    const code = extractStockCodeFromQr(decodedText);
    const found = spareparts.find((s) => s.stockCode.toUpperCase() === code);

    if (found) {
      triggerFeedback();
      stopCamera().then(() => {
        isHandlingRef.current = false;
        onScanSuccess(found.stockCode);
        onClose();
      });
    } else {
      setErrorMessage(`Stock Code "${code}" tidak ditemukan dalam Master Sparepart.`);
      setTimeout(() => {
        isHandlingRef.current = false;
      }, 2500);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setErrorMessage(null);
    try {
      const scanner = new Html5Qrcode(containerId, {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false,
      });
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => handleScanResult(decodedText),
        () => {}
      );
      setIsCameraActive(true);
    } catch (err: any) {
      console.error('Camera start error:', err);
      setCameraError('Gagal mengakses kamera. Pastikan izin kamera diberikan atau gunakan input manual.');
      setIsCameraActive(false);
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // cleanup ignore
      }
      scannerRef.current = null;
    }
    setIsCameraActive(false);
  };

  useEffect(() => {
    if (isOpen && activeMode === 'CAMERA') {
      setTimeout(() => {
        startCamera();
      }, 300);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, activeMode]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    const code = manualInput.trim().toUpperCase();
    if (!code) {
      setErrorMessage('Masukkan Stock Code terlebih dahulu.');
      return;
    }
    const found = spareparts.find((s) => s.stockCode.toUpperCase() === code);
    if (!found) {
      setErrorMessage(`Stock Code "${code}" tidak ditemukan dalam Master.`);
      return;
    }
    triggerFeedback();
    onScanSuccess(found.stockCode);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-200 animate-fade-in flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-900 flex items-center justify-center font-bold">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">QR Scanner Sparepart</h3>
              <p className="text-[10px] text-slate-400">Pindai QR label berformat SP:&lt;STOCK_CODE&gt;</p>
            </div>
          </div>
          <button
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Selector */}
        <div className="flex border-b border-slate-200 bg-slate-50 p-1.5 gap-1.5">
          <button
            onClick={() => setActiveMode('CAMERA')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
              activeMode === 'CAMERA' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:bg-white/50'
            }`}
          >
            <Camera className="w-3.5 h-3.5 text-amber-600" />
            <span>Kamera Scanner</span>
          </button>
          <button
            onClick={() => {
              stopCamera();
              setActiveMode('MANUAL');
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
              activeMode === 'MANUAL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:bg-white/50'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5 text-amber-600" />
            <span>Input Manual</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {activeMode === 'CAMERA' ? (
            <div className="space-y-4">
              {cameraError ? (
                <div className="p-6 text-center space-y-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
                  <p className="text-xs text-slate-700 font-medium">{cameraError}</p>
                  <button
                    onClick={() => setActiveMode('MANUAL')}
                    className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold shadow-md"
                  >
                    Gunakan Input Manual
                  </button>
                </div>
              ) : (
                <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-square flex items-center justify-center">
                  <div id={containerId} className="w-full h-full" />
                  {!isCameraActive && (
                    <div className="absolute inset-0 flex items-center justify-center text-white text-xs font-bold">
                      Menyiapkan kamera...
                    </div>
                  )}
                </div>
              )}
              <p className="text-center text-[11px] text-slate-500">
                Arahkan kamera ke QR Code label sparepart (format <code className="font-mono text-amber-600">SP:STOCK_CODE</code>).
              </p>
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Masukkan Stock Code</label>
                <input
                  type="text"
                  required
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value.toUpperCase())}
                  placeholder="Contoh: SP-VALVE-01"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                />
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition shadow-md flex items-center justify-center gap-2"
              >
                <span>Cari & Pilih Sparepart</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
