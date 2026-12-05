import React, { useState } from 'react';
import {
  runDatabaseDiagnosticSuite,
  DatabaseDiagnosticSummary,
} from '../services/db/testDatabase';
import {
  X,
  Play,
  CheckCircle2,
  AlertTriangle,
  Database,
  Clock,
  RefreshCw,
  ShieldCheck,
  Server,
  Key,
  Lock,
  FileSearch,
  FileEdit,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onRefreshData?: () => void;
}

export const DatabaseTestModal: React.FC<Props> = ({ isOpen, onClose, onRefreshData }) => {
  const [isRunning, setIsRunning] = useState(false);
  const [diagnosticSummary, setDiagnosticSummary] = useState<DatabaseDiagnosticSummary | null>(null);

  if (!isOpen) return null;

  const handleRunTests = async () => {
    setIsRunning(true);
    try {
      const summary = await runDatabaseDiagnosticSuite();
      setDiagnosticSummary(summary);
      onRefreshData?.();
    } catch (err: any) {
      console.error('Diagnostic test suite runner error:', err);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-cyan-950 border border-cyan-800 text-cyan-400 rounded-xl">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <span>Pengujian Koneksi & Diagnostik Database Firestore</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800 font-bold">
                  ai-studio-cylinderinventor
                </span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Audit konfigurasi, inisialisasi SDK, autentikasi, reachability, izin baca/tulis, & tes integrasi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1 custom-scrollbar">
          {/* Action Trigger Box */}
          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-200">
                Jalankan Diagnostik System & 11 Skenario Uji Database
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Memeriksa 6 tahap diagnostik (Config, Init, Auth, Reachability, Read, Write) & validasi operasional tabung.
              </p>
            </div>
            <button
              onClick={handleRunTests}
              disabled={isRunning}
              className="flex items-center gap-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition shrink-0"
            >
              {isRunning ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Memeriksa Koneksi...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  <span>Mulai Pengujian Database</span>
                </>
              )}
            </button>
          </div>

          {/* SECTION 1: SEPARATE 6-STAGE DIAGNOSTIC SUMMARY STATUS */}
          {diagnosticSummary && (
            <div className="space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>1. Hasil Pemeriksaan Diagnostik Sitem & Koneksi (6-Stage Verification)</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {diagnosticSummary.diagnostics.map((diag, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      diag.passed
                        ? 'bg-slate-950/90 border-emerald-900/60 text-slate-200'
                        : 'bg-slate-950/90 border-amber-900/60 text-amber-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px] text-slate-300">{diag.title}</span>
                      {diag.passed ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 text-[9px] font-bold">
                          BERHASIL
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 text-[9px] font-bold">
                          PERIKSA
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono leading-tight">
                      {diag.message}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECTION 2: 11-STEP INTEGRATION TEST RESULTS */}
          {diagnosticSummary && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <div className="text-xs font-extrabold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                  <Database className="w-4 h-4" />
                  <span>2. Hasil Pengujian Operasional & Transaksi (11 Skenario Uji)</span>
                </div>

                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="text-slate-400">Total: <strong className="text-white">{diagnosticSummary.integrationSuite.totalTests}</strong></span>
                  <span className="text-emerald-400">Pass: <strong className="text-emerald-300">{diagnosticSummary.integrationSuite.passedTests}</strong></span>
                  <span className="text-rose-400">Fail: <strong className="text-rose-300">{diagnosticSummary.integrationSuite.failedTests}</strong></span>
                </div>
              </div>

              <div className="space-y-2">
                {diagnosticSummary.integrationSuite.results.map((res, i) => (
                  <div
                    key={i}
                    className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                      res.passed
                        ? 'bg-slate-950/80 border-slate-800 text-slate-200'
                        : 'bg-rose-950/40 border-rose-800 text-rose-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {res.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-semibold text-slate-100">{res.testName}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{res.message}</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {res.durationMs}ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!diagnosticSummary && (
            <div className="p-12 text-center text-xs text-slate-500 space-y-2">
              <Database className="w-8 h-8 text-slate-700 mx-auto" />
              <p>Klik "Mulai Pengujian Database" untuk memicu pengujian diagnostik 6-tahap dan 11 skenario integrasi Firestore.</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400 shrink-0">
          <span className="font-mono text-[11px]">Database Scope: ai-studio-cylinderinventor-4c335ef9-62ce-4f51-b5c2-d434b115c212</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
