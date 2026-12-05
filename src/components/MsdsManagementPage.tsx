import React, { useState, useEffect } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  ExternalLink,
  Search,
  ShieldCheck,
  Building2,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  X,
  FileSpreadsheet,
  HelpCircle,
  Info,
  Copy,
  Check,
  Globe,
  ShieldAlert,
  Lock,
} from 'lucide-react';
import { MsdsDocumentModel, fetchMsdsDocuments, uploadMsdsToGoogleDrive, deleteMsdsDocument } from '../services/msdsService';
import { connectGoogleDrive, getDriveAccessToken, getOrFetchDriveAccessToken } from '../services/googleDriveService';
import { useAuth } from '../context/AuthContext';

interface Props {
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const MsdsManagementPage: React.FC<Props> = ({ showToast }) => {
  const { userProfile, hasPermission } = useAuth();
  const canViewMsds = hasPermission('MSDS_MANAGEMENT', 'view');
  const canCreateMsds = hasPermission('MSDS_MANAGEMENT', 'create');
  const canDeleteMsds = hasPermission('MSDS_MANAGEMENT', 'delete');

  const [documents, setDocuments] = useState<MsdsDocumentModel[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isDriveConnected, setIsDriveConnected] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [isVercelGuideOpen, setIsVercelGuideOpen] = useState<boolean>(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Upload Modal State
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(false);
  const [gasType, setGasType] = useState<string>('Oxygen (O2)');
  const [docNumber, setDocNumber] = useState<string>('');
  const [revNumber, setRevNumber] = useState<string>('Rev.0');
  const [effectiveDate, setEffectiveDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const loadDocs = async () => {
    setIsLoading(true);
    try {
      const list = await fetchMsdsDocuments();
      setDocuments(list);
    } catch (err: any) {
      showToast(err.message || 'Gagal memuat dokumen MSDS', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDocs();
    getOrFetchDriveAccessToken().then((token) => {
      setIsDriveConnected(Boolean(token));
    });
  }, []);

  const handleConnectDrive = async () => {
    setIsConnecting(true);
    try {
      await connectGoogleDrive(userProfile?.email || 'admin@cylinder.internal');
      setIsDriveConnected(true);
      showToast('Google Drive berhasil terhubung! Anda tidak perlu menghubungkan ulang.');
    } catch (err: any) {
      showToast(err.message || 'Gagal menghubungkan Google Drive', 'error');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateMsds) {
      showToast('Akses ditolak: Anda tidak memiliki izin untuk mengunggah dokumen MSDS', 'error');
      return;
    }
    if (!selectedFile) {
      showToast('Pilih file dokumen MSDS terlebih dahulu', 'error');
      return;
    }
    if (!docNumber.trim()) {
      showToast('Nomor dokumen MSDS wajib diisi', 'error');
      return;
    }

    setIsUploading(true);
    try {
      await uploadMsdsToGoogleDrive(selectedFile, {
        gasType,
        documentNumber: docNumber.trim(),
        revisionNumber: revNumber.trim() || 'Rev.0',
        effectiveDate,
        notes,
        user: {
          email: userProfile?.email || 'admin@cylinder.internal',
          displayName: userProfile?.displayName || 'Administrator',
        },
      });

      showToast('Berhasil mengunggah dokumen MSDS ke Google Drive!');
      setIsUploadOpen(false);
      setSelectedFile(null);
      setDocNumber('');
      setNotes('');
      loadDocs();
    } catch (err: any) {
      console.error(err);
      showToast(err.message || 'Gagal upload MSDS ke Google Drive', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (docItem: MsdsDocumentModel) => {
    if (!canDeleteMsds) {
      showToast('Akses ditolak: Anda tidak memiliki izin untuk menghapus dokumen MSDS', 'error');
      return;
    }
    const confirmed = window.confirm(`Hapus dokumen MSDS ${docItem.documentNumber} (${docItem.gasType})?`);
    if (!confirmed) return;

    try {
      await deleteMsdsDocument(docItem.id, docItem.driveFileId);
      showToast('Dokumen MSDS berhasil dihapus');
      loadDocs();
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus dokumen', 'error');
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(text);
    setTimeout(() => setCopiedText(null), 2500);
  };

  const filteredDocs = documents.filter((d) =>
    d.gasType.toLowerCase().includes(searchTerm.toLowerCase()) ||
    d.documentNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
    d.fileName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Unauthorized access guard: user lacks view permission on MSDS_MANAGEMENT
  if (!canViewMsds) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 sm:p-10 bg-white rounded-3xl border border-slate-200 text-center shadow-md animate-fade-in space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto shadow-sm">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-black text-slate-900">Akses Dibatasi: Dokumen MSDS</h3>
          <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
            Akun Anda saat ini tidak memiliki hak akses untuk melihat atau mengelola Dokumen MSDS (Material Safety Data Sheet).
          </p>
        </div>
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-[11px] text-slate-600 leading-relaxed text-left space-y-1.5">
          <div className="font-bold text-slate-800 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            <span>Cara Mengaktifkan Akses:</span>
          </div>
          <p className="text-slate-500">
            Hubungi Administrator sistem untuk membuka menu <strong>Manajemen Pengguna &rarr; Hak Akses</strong>, lalu centang izin <strong>&ldquo;View (Melihat)&rdquo;</strong> pada baris <strong>Dokumen MSDS</strong>.
          </p>
          <div className="pt-1 text-[10px] font-mono text-slate-400">
            ID Menu: <code className="text-blue-600 font-bold">MSDS_MANAGEMENT</code> &bull; Action: <code className="text-slate-700">view</code>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16 animate-fade-in">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/30 border border-blue-400/30 text-blue-200 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Google Drive Cloud Storage Connected</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Manajemen Dokumen MSDS (Safety Data Sheet)</h2>
          <p className="text-xs sm:text-sm text-blue-100 max-w-xl">
            Simpan, kelola, dan akses lembar data keselamatan bahan (MSDS) tabung gas secara aman langsung di Google Drive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => setIsVercelGuideOpen(true)}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition border border-white/20 flex items-center gap-1.5"
            title="Panduan Koneksi Google Drive di Vercel & AI Studio"
          >
            <HelpCircle className="w-4 h-4 text-amber-300" />
            <span className="hidden sm:inline">Panduan Vercel & Drive</span>
            <span className="sm:hidden">Info Vercel</span>
          </button>

          {!isDriveConnected ? (
            <button
              onClick={handleConnectDrive}
              disabled={isConnecting}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md flex items-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${isConnecting ? 'animate-spin' : ''}`} />
              <span>{isConnecting ? 'Menghubungkan...' : 'Hubungkan Google Drive di Sini'}</span>
            </button>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Google Drive Aktif</span>
            </span>
          )}

          {canCreateMsds && (
            <button
              onClick={() => setIsUploadOpen(true)}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition shadow-md flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>Upload MSDS Baru</span>
            </button>
          )}
        </div>
      </div>


      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari berdasarkan jenis gas, nomor dokumen, atau nama file..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>

        <div className="text-xs text-slate-500 font-semibold">
          Total Dokumen MSDS: <strong className="text-slate-900 font-mono">{documents.length}</strong> file tersimpan
        </div>
      </div>

      {/* MSDS Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                <th className="py-3.5 px-4">No</th>
                <th className="py-3.5 px-4">Jenis Gas</th>
                <th className="py-3.5 px-4">Nomor Dokumen</th>
                <th className="py-3.5 px-4">Revisi / Tanggal Efektif</th>
                <th className="py-3.5 px-4">Nama File & Ukuran</th>
                <th className="py-3.5 px-4">Diunggah Oleh</th>
                <th className="py-3.5 px-4 text-right">Aksi Google Drive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-slate-400 font-medium">
                    Memuat dokumen MSDS dari Google Drive...
                  </td>
                </tr>
              ) : filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-slate-400 font-medium">
                    Belum ada dokumen MSDS yang diunggah. Klik tombol "Upload MSDS Baru" untuk menambahkan.
                  </td>
                </tr>
              ) : (
                filteredDocs.map((docItem, idx) => (
                  <tr key={docItem.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 text-slate-400 font-medium">{idx + 1}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-bold text-xs border border-blue-200">
                        <FileText className="w-3.5 h-3.5 text-blue-600" />
                        {docItem.gasType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      {docItem.documentNumber}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      <div className="font-semibold">{docItem.revisionNumber}</div>
                      <div className="text-[11px] text-slate-400 font-mono">Efektif: {docItem.effectiveDate}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800 truncate max-w-[200px]" title={docItem.fileName}>
                        {docItem.fileName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {(docItem.fileSizeBytes / 1024).toFixed(1)} KB • {docItem.contentType.split('/')[1]?.toUpperCase() || 'PDF'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      <div className="font-medium">{docItem.uploadedBy}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{new Date(docItem.uploadedAt).toLocaleString('id-ID')}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <a
                          href={docItem.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs transition flex items-center gap-1 border border-blue-200"
                          title="Buka file langsung di Google Drive"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Drive View</span>
                        </a>

                        {canDeleteMsds && (
                          <button
                            onClick={() => handleDelete(docItem)}
                            className="p-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 transition border border-red-200"
                            title="Hapus dokumen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upload Modal */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-fade-in">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold shadow-md">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Upload Dokumen MSDS</h3>
                  <p className="text-xs text-slate-500">Simpan otomatis ke Google Drive cloud folder</p>
                </div>
              </div>
              <button
                onClick={() => setIsUploadOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-200 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Jenis Gas / Bahan:</label>
                <select
                  value={gasType}
                  onChange={(e) => setGasType(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                >
                  <option value="Oxygen (O2)">Oxygen (O2)</option>
                  <option value="Nitrogen (N2)">Nitrogen (N2)</option>
                  <option value="Argon (Ar)">Argon (Ar)</option>
                  <option value="Acetylene (C2H2)">Acetylene (C2H2)</option>
                  <option value="Carbon Dioxide (CO2)">Carbon Dioxide (CO2)</option>
                  <option value="LPG (Propane/Butane)">LPG (Propane/Butane)</option>
                  <option value="Compressed Air">Compressed Air</option>
                  <option value="Other Gas">Other Gas</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nomor Dokumen MSDS:</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: MSDS-O2-REV2026"
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nomor Revisi:</label>
                  <input
                    type="text"
                    placeholder="Contoh: Rev.0 / Rev.2"
                    value={revNumber}
                    onChange={(e) => setRevNumber(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tanggal Efektif:</label>
                  <input
                    type="date"
                    required
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Catatan / Keterangan:</label>
                <textarea
                  rows={2}
                  placeholder="Keterangan tambahan keamanan penanganan..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Pilih File (PDF / Dokumen, maks 10MB):</label>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="w-full text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
                />
              </div>

              {/* Drive status notice */}
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {isDriveConnected
                    ? 'Google Drive terhubung. Dokumen otomatis tersimpan langsung tanpa perlu autentikasi ulang.'
                    : 'Koneksi Google Drive akan diminta 1 kali saja saat upload pertama, kemudian tersimpan permanen.'}
                </span>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsUploadOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUploading}
                  className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md shadow-blue-600/20 transition flex items-center gap-2 disabled:opacity-50"
                >
                  <Upload className={`w-4 h-4 ${isUploading ? 'animate-bounce' : ''}`} />
                  <span>{isUploading ? 'Mengunggah ke Drive...' : 'Upload & Simpan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Vercel & Drive Guide Modal */}
      {isVercelGuideOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-100 animate-scale-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900">Solusi Koneksi Google Drive di Vercel</h3>
                  <p className="text-xs text-slate-500">Penjelasan & cara agar Vercel bisa mengakses Google Drive</p>
                </div>
              </div>
              <button
                onClick={() => setIsVercelGuideOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-6 space-y-6 text-xs text-slate-700 leading-relaxed">
              {/* Box 1: Mengapa di Vercel gagal? */}
              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-amber-950 space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Mengapa Muncul Error Login Google Drive di Vercel?</span>
                </div>
                <p className="text-xs text-amber-900/90">
                  Google Drive OAuth menggunakan autentikasi Firebase/Google Cloud. Secara default, Google membatasi domain asal (origin) yang belum terdaftar. Domain Vercel seperti <code className="px-1.5 py-0.5 rounded bg-amber-200/60 font-mono font-bold text-amber-950">*.vercel.app</code> belum terdaftar dalam <strong>Authorized Domains</strong> di Firebase Console, sehingga Google menolak popup login saat dibuka di Vercel (error <code className="font-mono text-rose-700 font-bold">auth/unauthorized-domain</code>).
                </p>
              </div>

              {/* Box 2: Solusi Langsung (1-Click) */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50 to-emerald-50 border border-blue-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-black text-sm text-blue-950 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Cara Termudah: Hubungkan Langsung di Sini (Recommended)</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                    Solusi Otomatis
                  </span>
                </div>
                <p className="text-slate-600">
                  Ketika Anda mengklik tombol di bawah ini di AI Studio, token akses Google Drive akan <strong>otomatis tersimpan ke database Firestore (<code className="font-mono text-blue-700 font-bold">app_settings/google_drive</code>)</strong>.
                </p>
                <p className="text-slate-600">
                  Karena Vercel dan AI Studio terhubung ke database Firebase yang sama (<code className="font-mono font-bold text-slate-800">dynamic-anthem-18kj5</code>), <strong>aplikasi Anda di Vercel akan otomatis membaca token tersebut langsung dari Firestore</strong>. Anda <strong>tidak perlu lagi</strong> melakukan login Google Drive di Vercel!
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  {!isDriveConnected ? (
                    <button
                      onClick={handleConnectDrive}
                      disabled={isConnecting}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md flex items-center gap-2"
                    >
                      <RefreshCw className={`w-4 h-4 ${isConnecting ? 'animate-spin' : ''}`} />
                      <span>{isConnecting ? 'Menghubungkan ke Google...' : 'Hubungkan Google Drive di Sini Sekarang'}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-800 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Google Drive Sudah Terhubung & Tersimpan ke Database Firestore!</span>
                    </div>
                  )}

                  <button
                    onClick={() => {
                      loadDocs();
                      getOrFetchDriveAccessToken().then((tok) => setIsDriveConnected(Boolean(tok)));
                      showToast('Status sinkronisasi diperbarui');
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 transition"
                  >
                    Cek Ulang Status
                  </button>
                </div>
              </div>

              {/* Box 3: Langkah Jika Ingin Membuka Login Langsung di Vercel */}
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-slate-600" />
                  <span>Opsi 2: Daftarkan Domain Vercel ke Firebase & Google Cloud Console (Opsional)</span>
                </div>
                <p className="text-slate-600">
                  Jika Anda tetap ingin tombol &ldquo;Hubungkan Google Drive&rdquo; bisa diklik langsung dari website Vercel Anda, lakukan langkah-langkah berikut:
                </p>

                <div className="space-y-3 pt-1">
                  <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-1.5">
                    <div className="font-bold text-slate-800 flex items-center justify-between">
                      <span>1. Daftarkan Domain di Firebase Authentication</span>
                      <button
                        onClick={() => handleCopy('dynamic-anthem-18kj5')}
                        className="text-[11px] font-mono text-blue-600 hover:underline flex items-center gap-1"
                      >
                        {copiedText === 'dynamic-anthem-18kj5' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>Copy Project ID: dynamic-anthem-18kj5</span>
                      </button>
                    </div>
                    <p className="text-slate-500 text-[11px] leading-relaxed">
                      Buka <strong>Firebase Console</strong> (<code>console.firebase.google.com</code>) &rarr; Pilih project <code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-slate-800 font-bold">dynamic-anthem-18kj5</code> &rarr; Masuk ke menu <strong>Authentication</strong> &rarr; Tab <strong>Settings</strong> &rarr; <strong>Authorized domains</strong> &rarr; Klik <strong>Add domain</strong> &rarr; Masukkan alamat domain Vercel Anda (misal: <code className="font-mono text-blue-600">cylinder-app.vercel.app</code>).
                    </p>
                  </div>

                  <div className="p-3.5 bg-white rounded-xl border border-slate-200 space-y-1.5">
                    <div className="font-bold text-slate-800">
                      <span>2. Daftarkan di Google Cloud Console</span>
                    </div>
                    <p className="text-slate-500 text-[11px] leading-relaxed">
                      Buka <strong>Google Cloud Console</strong> (<code>console.cloud.google.com</code>) &rarr; Pilih project <strong>dynamic-anthem-18kj5</strong> &rarr; <strong>APIs & Services</strong> &rarr; <strong>Credentials</strong> &rarr; Edit <strong>OAuth 2.0 Client IDs</strong> &rarr; Tambahkan URL Vercel Anda (<code className="font-mono text-blue-600">https://nama-aplikasi.vercel.app</code>) ke bagian <strong>Authorized JavaScript origins</strong>.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-end">
              <button
                onClick={() => setIsVercelGuideOpen(false)}
                className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold transition text-xs"
              >
                Tutup Panduan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
