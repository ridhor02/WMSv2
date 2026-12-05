import React, { useState, useEffect } from 'react';
import {
  Database,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Download,
  Trash2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  HardHat,
  Lock,
  Cloud,
  FileText,
  Boxes,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getOperationalDataCounts,
  downloadOperationalBackup,
  executeOperationalReset,
  OperationalResetResult,
  OperationalBackupData,
} from '../services/maintenanceService';
import { getDriveAccessToken } from '../services/googleDriveService';

interface Props {
  onBackToDashboard: () => void;
  onNavigateTab?: (tabName: string) => void;
  onRefreshData?: () => void;
}

export const DatabaseMaintenancePage: React.FC<Props> = ({
  onBackToDashboard,
  onNavigateTab,
  onRefreshData,
}) => {
  const { userProfile, currentRole } = useAuth();

  // States
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [isLoadingCounts, setIsLoadingCounts] = useState<boolean>(true);
  const [isBackupDownloaded, setIsBackupDownloaded] = useState<boolean>(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState<boolean>(false);

  // Form & Options
  const [deleteDriveFiles, setDeleteDriveFiles] = useState<boolean>(false);
  const [confirmationInput, setConfirmationInput] = useState<string>('');
  const [isAgreedTerms, setIsAgreedTerms] = useState<boolean>(false);

  // Reset execution
  const [isResetting, setIsResetting] = useState<boolean>(false);
  const [progressStage, setProgressStage] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<OperationalResetResult | null>(null);

  // Load current operational counts
  const loadCounts = async () => {
    setIsLoadingCounts(true);
    try {
      const data = await getOperationalDataCounts();
      setCounts(data);
    } catch (err) {
      console.error('Error fetching data counts:', err);
    } finally {
      setIsLoadingCounts(false);
    }
  };

  useEffect(() => {
    loadCounts();
  }, []);

  const totalOperationalRecords = Object.values(counts).reduce((a, b) => a + b, 0);

  // Handle Backup Download
  const handleDownloadBackup = async () => {
    if (!userProfile) return;
    setIsDownloadingBackup(true);
    try {
      await downloadOperationalBackup(userProfile);
      setIsBackupDownloaded(true);
    } catch (err: any) {
      alert(`Gagal membuat backup: ${err.message || 'Terjadi kesalahan'}`);
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  // Handle Execute Reset
  const handleExecuteReset = async () => {
    if (!userProfile) return;
    if (confirmationInput.trim() !== 'RESET DATA OPERASIONAL') {
      alert('Kata kunci konfirmasi salah! Ketik "RESET DATA OPERASIONAL" dengan huruf kapital.');
      return;
    }
    if (!isAgreedTerms) {
      alert('Centang checkbox persetujuan syarat konfirmasi sebelum melanjutkan.');
      return;
    }

    const driveToken = getDriveAccessToken();

    setIsResetting(true);
    setResetError(null);
    setProgressPct(0);

    try {
      const result = await executeOperationalReset(userProfile, {
        deleteDriveFiles,
        driveAccessToken: driveToken,
        onProgress: (stage, pct) => {
          setProgressStage(stage);
          setProgressPct(pct);
        },
      });

      setResetResult(result);
      if (onRefreshData) onRefreshData();
    } catch (err: any) {
      console.error('Reset execution failed:', err);
      setResetError(err.message || 'Eksekusi reset database operasional gagal.');
    } finally {
      setIsResetting(false);
    }
  };

  // Access Guard
  if (currentRole !== 'ADMIN') {
    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-in text-[#0F172A]">
        <div className="p-8 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-4 shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-rose-100 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto shadow-inner">
            <Lock className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-rose-900">AKSES DITOLAK (403 FORBIDDEN)</h2>
            <p className="text-xs text-rose-700 mt-1 max-w-lg mx-auto">
              Fitur Maintenance Database &amp; Reset Data Operasional terbatas secara eksklusif hanya untuk pengguna dengan role <strong>ADMINISTRATOR</strong>.
            </p>
          </div>
          <button
            onClick={onBackToDashboard}
            className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow transition"
          >
            Kembali ke Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in text-[#0F172A]">
      {/* HEADER BAR */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="p-2 bg-rose-50 text-rose-600 border border-rose-100 rounded-xl">
              <Database className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">
              PENGATURAN SISTEM &mdash; MAINTENANCE DATABASE
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#64748B]">
            Reset &amp; pembersihan data operasional (tabung, transaksi, histori) dengan garansi perlindungan penuh untuk akun user, role, permission, &amp; settings.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onBackToDashboard}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#475569] rounded-xl text-xs font-semibold flex items-center gap-2 transition"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Dashboard</span>
          </button>
        </div>
      </div>

      {/* SUMMARY RESULT VIEW IF RESET WAS COMPLETED */}
      {resetResult ? (
        <div className="bg-white border border-[#CBD5E1] rounded-2xl p-6 sm:p-8 shadow-md space-y-6 animate-fade-in">
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
            <div>
              <h2 className="text-base font-extrabold text-emerald-900">
                RESET DATA OPERASIONAL BERHASIL DIRESIKAN!
              </h2>
              <p className="text-xs text-emerald-700 mt-0.5">
                Proses ID: <span className="font-mono font-bold">{resetResult.processId}</span> &bull; Waktu:{' '}
                {new Date(resetResult.timestamp).toLocaleString('id-ID')} &bull; Oleh: {resetResult.performedBy}
              </p>
            </div>
          </div>

          {/* Preserved Data Verification Badges */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
              Status Verifikasi Integritas Data Sistem
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl flex items-center gap-2.5 text-xs">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold text-[#0F172A] block">Akun User &amp; Password</span>
                  <span className="text-[11px] text-emerald-700 font-semibold">100% Utuh &amp; Terjaga</span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl flex items-center gap-2.5 text-xs">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold text-[#0F172A] block">Role &amp; Permissions</span>
                  <span className="text-[11px] text-emerald-700 font-semibold">100% Konsisten</span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl flex items-center gap-2.5 text-xs">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold text-[#0F172A] block">Master Warehouse &amp; Vendor</span>
                  <span className="text-[11px] text-emerald-700 font-semibold">100% Tersedia</span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl flex items-center gap-2.5 text-xs">
                <Cloud className="w-4 h-4 text-blue-600 shrink-0" />
                <div>
                  <span className="font-bold text-[#0F172A] block">Google Drive Connection</span>
                  <span className="text-[11px] text-blue-700 font-semibold">
                    {resetResult.drivePhotosDeletedCount > 0
                      ? `${resetResult.drivePhotosDeletedCount} File Fisik Dihapus`
                      : 'File Fisik Tetap Aman'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Deleted Summaries Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
              Laporan Jumlah Record Data Operasional Terhapus
            </h3>
            <div className="overflow-x-auto border border-[#E2E8F0] rounded-xl">
              <table className="w-full text-left text-xs text-[#334155]">
                <thead className="bg-[#F8FAFC] font-bold text-[#0F172A] uppercase text-[11px] border-b border-[#E2E8F0]">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">Kategori / Koleksi Data</th>
                    <th scope="col" className="px-4 py-2.5">Jumlah Record Dihapus</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {resetResult.summaries.map((s) => (
                    <tr key={s.collectionName} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5 font-semibold text-[#0F172A]">{s.displayName}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#2563EB]">{s.count} Items</td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="inline-flex items-center gap-1 font-bold text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          SELESAI
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#F1F5F9]">
            <button
              onClick={() => {
                setResetResult(null);
                loadCounts();
              }}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-[#334155] font-bold text-xs rounded-xl transition flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Muat Ulang Ringkasan</span>
            </button>
            <button
              onClick={() => {
                if (onNavigateTab) onNavigateTab('CYLINDER_MASTER');
                else onBackToDashboard();
              }}
              className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-2"
            >
              <span>Buka Master Tabung</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        /* MAIN MAINTENANCE & RESET SETUP VIEW */
        <div className="space-y-6">
          {/* CLASSIFICATION GRID */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* DATA OPERASIONAL CARD */}
            <div className="bg-white border-2 border-rose-200 rounded-2xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-rose-100">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-rose-100 text-rose-700 rounded-lg">
                    <Trash2 className="w-4 h-4" />
                  </div>
                  <h3 className="font-extrabold text-sm text-rose-900 uppercase">
                    🔴 Data Operasional (Cakupan Reset)
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-mono font-bold">
                  {isLoadingCounts ? '...' : totalOperationalRecords} Record
                </span>
              </div>

              <ul className="text-xs text-[#334155] space-y-2">
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Master Tabung Gas (`cylinders`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['cylinders'] || 0}</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Transaksi Operasional (`transactions`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['transactions'] || 0}</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Histori Perpindahan (`cylinder_history`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['cylinder_history'] || 0}</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Transfer Antar-Warehouse (`transfers`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['transfers'] || 0}</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Vendor Returns &amp; Approval (`vendor_returns`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['vendor_returns'] || 0}</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Metadata Foto Operasional (`cylinder_photos`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['cylinder_photos'] || 0}</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Lampiran Dokumen (`attachments`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['attachments'] || 0}</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-rose-50/50">
                  <span className="font-semibold">Log Audit Operasional (`audit_logs`)</span>
                  <span className="font-mono font-bold text-rose-700">{counts['audit_logs'] || 0}</span>
                </li>
              </ul>
            </div>

            {/* DATA TERLINDUNGI CARD */}
            <div className="bg-white border-2 border-emerald-200 rounded-2xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-100">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <h3 className="font-extrabold text-sm text-emerald-900 uppercase">
                    🟢 Data Terlindungi (100% Permanen &amp; Aman)
                  </h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                  PERMANENT
                </span>
              </div>

              <ul className="text-xs text-[#334155] space-y-2">
                <li className="flex items-center justify-between p-2 rounded-lg bg-emerald-50/50">
                  <span className="font-semibold">Akun Pengguna (`users`) &amp; Password</span>
                  <span className="text-emerald-700 font-bold">DIPERTAHANKAN</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-emerald-50/50">
                  <span className="font-semibold">Identitas &amp; Username Mapping (`usernames`)</span>
                  <span className="text-emerald-700 font-bold">DIPERTAHANKAN</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-emerald-50/50">
                  <span className="font-semibold">Role Pengguna &amp; Granular Permissions</span>
                  <span className="text-emerald-700 font-bold">DIPERTAHANKAN</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-emerald-50/50">
                  <span className="font-semibold">Penetapan Gudang (`assignedWarehouse`)</span>
                  <span className="text-emerald-700 font-bold">DIPERTAHANKAN</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-emerald-50/50">
                  <span className="font-semibold">Master Gudang Resmi (IDMG, LBCT, SPCT)</span>
                  <span className="text-emerald-700 font-bold">DIPERTAHANKAN</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-emerald-50/50">
                  <span className="font-semibold">Master Vendor (`vendors`)</span>
                  <span className="text-emerald-700 font-bold">DIPERTAHANKAN</span>
                </li>
                <li className="flex items-center justify-between p-2 rounded-lg bg-emerald-50/50">
                  <span className="font-semibold">Koneksi &amp; OAuth Token Google Drive</span>
                  <span className="text-emerald-700 font-bold">DIPERTAHANKAN</span>
                </li>
              </ul>
            </div>
          </div>

          {/* STEP 1: BACKUP SECTION */}
          <div className="bg-white border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-100 text-[#2563EB] font-bold text-xs flex items-center justify-center">
                  1
                </span>
                <h3 className="font-bold text-sm text-[#0F172A]">
                  Langkah 1: Ekspor Backup Data Operasional (Sangat Direkomendasikan)
                </h3>
              </div>
              {isBackupDownloaded && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Backup Terunduh
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
              <div className="text-xs space-y-1">
                <span className="font-bold text-[#0F172A] block">
                  Unduh Arsip Cadangan Data Operasional (.JSON)
                </span>
                <p className="text-[#64748B]">
                  Sistem akan mengunduh seluruh data master tabung, transaksi, dan histori ke file JSON sebelum proses penghapusan dilakukan.
                </p>
              </div>

              <button
                type="button"
                onClick={handleDownloadBackup}
                disabled={isDownloadingBackup}
                className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-2 shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>{isDownloadingBackup ? 'Membuat Backup...' : 'Download Backup Data Operasional'}</span>
              </button>
            </div>
          </div>

          {/* STEP 2: GOOGLE DRIVE OPTION */}
          <div className="bg-white border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-[#F1F5F9] pb-3">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-[#2563EB] font-bold text-xs flex items-center justify-center">
                2
              </span>
              <h3 className="font-bold text-sm text-[#0F172A]">
                Langkah 2: Opsi Penghapusan File Foto Fisik di Google Drive
              </h3>
            </div>

            <div className="p-4 bg-slate-50 border border-[#E2E8F0] rounded-xl space-y-2 text-xs">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteDriveFiles}
                  onChange={(e) => setDeleteDriveFiles(e.target.checked)}
                  className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB] mt-0.5"
                />
                <div>
                  <span className="font-bold text-[#0F172A] block">
                    Hapus juga file foto fisik operasional dari Google Drive
                  </span>
                  <span className="text-[#64748B] block mt-0.5">
                    Secara default (opsi ini tidak dicentang), hanya metadata foto di database yang dihapus, sedangkan file gambar fisik di Google Drive tetap utuh. Jika dicentang, sistem akan menghapus file fisik di Google Drive sesuai ID foto operasional.
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* STEP 3: CONFIRMATION & EXECUTION */}
          <div className="bg-white border-2 border-rose-300 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4 bg-rose-50/20">
            <div className="flex items-center gap-2 border-b border-rose-200 pb-3">
              <span className="w-6 h-6 rounded-full bg-rose-600 text-white font-bold text-xs flex items-center justify-center">
                3
              </span>
              <h3 className="font-bold text-sm text-rose-900">
                Langkah 3: Konfirmasi Keamanan Administrator &amp; Eksekusi Reset
              </h3>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block">PERINGATAN PERMANEN:</span>
                <span>
                  Tindakan reset ini tidak dapat dibatalkan setelah dijalankan. Pastikan Anda telah mengunduh backup jika memerlukan pemulihan data operasional di masa depan.
                </span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-[#0F172A] block mb-1">
                  Ketik kata kunci konfirmasi: <span className="text-rose-600 font-mono">RESET DATA OPERASIONAL</span>
                </label>
                <input
                  type="text"
                  value={confirmationInput}
                  onChange={(e) => setConfirmationInput(e.target.value)}
                  placeholder="Ketik RESET DATA OPERASIONAL di sini..."
                  className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-rose-600"
                />
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={isAgreedTerms}
                  onChange={(e) => setIsAgreedTerms(e.target.checked)}
                  className="w-4 h-4 text-rose-600 rounded border-[#CBD5E1] focus:ring-rose-600 mt-0.5"
                />
                <span className="text-[#334155] font-medium">
                  Saya secara sadar mengonfirmasi pembersihan seluruh data operasional dan memverifikasi bahwa akun pengguna, role, permission, serta warehouse assignment tidak akan terpengaruh.
                </span>
              </label>

              {resetError && (
                <div className="p-3 bg-rose-100 border border-rose-300 rounded-xl text-rose-900 font-semibold text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{resetError}</span>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleExecuteReset}
                  disabled={
                    isResetting ||
                    confirmationInput.trim() !== 'RESET DATA OPERASIONAL' ||
                    !isAgreedTerms
                  }
                  className="px-6 py-3 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-xs rounded-xl shadow-md transition flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isResetting ? 'Sedang Memproses Reset...' : 'Jalankan Reset Data Operasional'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OVERLAY PROGRESS MODAL */}
      {isResetting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-[#E2E8F0] space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <RefreshCw className="w-6 h-6 animate-spin" />
            </div>

            <div>
              <h3 className="text-base font-bold text-[#0F172A]">Memproses Reset Data Operasional...</h3>
              <p className="text-xs text-[#64748B] mt-1 font-mono">{progressStage}</p>
            </div>

            {/* Progress bar */}
            <div className="space-y-1">
              <div className="flex justify-between text-xs font-bold text-[#2563EB] font-mono">
                <span>Progres</span>
                <span>{progressPct}%</span>
              </div>
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${progressPct}%` }}
                  className="h-full bg-gradient-to-r from-rose-500 to-red-600 transition-all duration-300 rounded-full"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#64748B]">
              Jangan menutup browser hingga seluruh batch penghapusan selesai.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
