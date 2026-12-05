import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Building2,
  Truck,
  RotateCcw,
  Layers,
  ArrowRight,
  ShieldCheck,
  FileText,
  Filter,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { VendorModel } from '../types';
import {
  validateReceiveExcelFile,
  executeBulkReceiveTransaction,
  BulkValidationResult,
  BulkImportExecutionResult,
} from '../services/bulkReceiveService';
import {
  generateReceiveExcelTemplate,
  exportValidationErrorReport,
  exportImportResultReport,
  ValidatedReceiveRow,
} from '../utils/excelReceiveTemplate';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  vendors?: VendorModel[];
}

type TabFilter = 'ALL' | 'VALID' | 'INVALID';

export const ReceiveExcelImportModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  vendors = [],
}) => {
  const { userProfile, currentRole, selectedWarehouse } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Workflow states: 'UPLOAD' -> 'PREVIEW' -> 'IMPORTING' -> 'RESULT'
  const [step, setStep] = useState<'UPLOAD' | 'PREVIEW' | 'IMPORTING' | 'RESULT'>('UPLOAD');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [validationResult, setValidationResult] = useState<BulkValidationResult | null>(null);

  // Preview filtering
  const [tabFilter, setTabFilter] = useState<TabFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Import execution state
  const [importProgress, setImportProgress] = useState({ processed: 0, total: 0 });
  const [importResult, setImportResult] = useState<BulkImportExecutionResult | null>(null);

  if (!isOpen) return null;

  // Reset form
  const handleReset = () => {
    setStep('UPLOAD');
    setSelectedFile(null);
    setIsValidating(false);
    setValidationError(null);
    setValidationResult(null);
    setTabFilter('ALL');
    setSearchQuery('');
    setImportProgress({ processed: 0, total: 0 });
    setImportResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  // Download official template
  const handleDownloadTemplate = () => {
    generateReceiveExcelTemplate(vendors, ['IDMG', 'LBCT', 'SPCT']);
  };

  // Handle file selection and immediate validation preview
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setValidationError('Format file tidak didukung! Harap unggah file spreadsheet berekstensi .xlsx.');
      return;
    }

    setSelectedFile(file);
    setValidationError(null);
    setIsValidating(true);

    try {
      const performer = {
        uid: userProfile?.uid || 'user-default',
        email: userProfile?.email || 'storeman@company.com',
        displayName: userProfile?.displayName || userProfile?.email || 'Storeman',
        role: currentRole,
        assignedWarehouse: userProfile?.assignedWarehouse,
      };

      const result = await validateReceiveExcelFile(file, {
        currentUser: performer,
        cachedVendors: vendors,
      });

      setValidationResult(result);
      setStep('PREVIEW');
    } catch (err: any) {
      console.error('Validation error:', err);
      setValidationError(err.message || 'Gagal memproses dan memvalidasi file Excel.');
      setStep('UPLOAD');
    } finally {
      setIsValidating(false);
    }
  };

  // Drag and drop handler
  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setValidationError('Format file tidak didukung! Harap unggah file spreadsheet berekstensi .xlsx.');
      return;
    }

    setSelectedFile(file);
    setValidationError(null);
    setIsValidating(true);

    try {
      const performer = {
        uid: userProfile?.uid || 'user-default',
        email: userProfile?.email || 'storeman@company.com',
        displayName: userProfile?.displayName || userProfile?.email || 'Storeman',
        role: currentRole,
        assignedWarehouse: userProfile?.assignedWarehouse,
      };

      const result = await validateReceiveExcelFile(file, {
        currentUser: performer,
        cachedVendors: vendors,
      });

      setValidationResult(result);
      setStep('PREVIEW');
    } catch (err: any) {
      console.error('Validation error:', err);
      setValidationError(err.message || 'Gagal memproses dan memvalidasi file Excel.');
      setStep('UPLOAD');
    } finally {
      setIsValidating(false);
    }
  };

  // Execute bulk import
  const handleConfirmImport = async () => {
    if (!validationResult || validationResult.validCount === 0) return;

    setStep('IMPORTING');
    setImportProgress({ processed: 0, total: validationResult.validCount });

    try {
      const performer = {
        uid: userProfile?.uid || 'user-default',
        email: userProfile?.email || 'storeman@company.com',
        displayName: userProfile?.displayName || userProfile?.email || 'Storeman',
        role: currentRole,
        assignedWarehouse: userProfile?.assignedWarehouse,
      };

      const res = await executeBulkReceiveTransaction(
        validationResult.validRows,
        performer,
        (processed, total) => {
          setImportProgress({ processed, total });
        }
      );

      setImportResult(res);
      setStep('RESULT');
    } catch (err: any) {
      console.error('Execution error:', err);
      setValidationError(err.message || 'Terjadi kesalahan saat memproses penyimpanan ke database.');
      setStep('PREVIEW');
    }
  };

  // Filter preview rows
  const getFilteredRows = (): ValidatedReceiveRow[] => {
    if (!validationResult) return [];
    let list = validationResult.allRows;

    if (tabFilter === 'VALID') {
      list = list.filter((r) => r.isValid);
    } else if (tabFilter === 'INVALID') {
      list = list.filter((r) => !r.isValid);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (r) =>
          r.data.cylinderNumber.toLowerCase().includes(q) ||
          r.data.documentNumber.toLowerCase().includes(q) ||
          r.data.gasType.toLowerCase().includes(q) ||
          r.data.vendorName.toLowerCase().includes(q) ||
          r.data.warehouse.toLowerCase().includes(q)
      );
    }

    return list;
  };

  const filteredRows = getFilteredRows();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-5xl max-h-[94vh] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* ========================================================================= */}
        {/* HEADER                                                                    */}
        {/* ========================================================================= */}
        <div className="px-5 py-4 border-b border-[#CBD5E1] flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-600 rounded-xl shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">
                  BULK IMPORT EXCEL — RECEIVE FROM VENDOR
                </h3>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono">
                  Penerimaan Massal
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                Download template resmi, validasi kelayakan data, dan simpan penerimaan tabung secara massal.
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={step === 'IMPORTING'}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition disabled:opacity-50"
            title="Tutup Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ========================================================================= */}
        {/* BODY                                                                      */}
        {/* ========================================================================= */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#F8FAFC]">
          {/* Top Error Alert (if any) */}
          {validationError && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-3 shadow-xs">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span className="font-bold block text-rose-900 mb-0.5">Kesalahan Validasi:</span>
                <span>{validationError}</span>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* STEP 1: UPLOAD & DOWNLOAD TEMPLATE                                    */}
          {/* --------------------------------------------------------------------- */}
          {step === 'UPLOAD' && (
            <div className="space-y-5">
              {/* Template Download Card */}
              <div className="p-5 bg-white border border-[#CBD5E1] rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="p-2.5 bg-blue-50 border border-blue-200 text-[#2563EB] rounded-xl shrink-0 mt-0.5">
                    <Download className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-[#0F172A]">
                      1. Unduh Template Excel Resmi (.xlsx)
                    </h4>
                    <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                      Template dilengkapi 3 sheet: <b>Petunjuk</b>, <b>Receive Data</b>, dan <b>Referensi</b> (daftar Master Warehouse, Vendor, dan Jenis Gas aktif).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition shrink-0"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Download Excel Template</span>
                </button>
              </div>

              {/* Upload Dropzone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="p-8 sm:p-12 bg-white border-2 border-dashed border-[#CBD5E1] hover:border-[#2563EB] rounded-2xl flex flex-col items-center justify-center text-center cursor-pointer transition group shadow-xs"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                />
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 group-hover:bg-emerald-100 border border-emerald-200 text-emerald-600 flex items-center justify-center mb-4 transition shadow-xs">
                  {isValidating ? (
                    <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Upload className="w-6 h-6" />
                  )}
                </div>
                <h4 className="text-sm font-bold text-[#0F172A] mb-1">
                  {isValidating
                    ? 'Memeriksa & Memvalidasi File Excel...'
                    : '2. Klik atau Drag & Drop File Excel (.xlsx) di Sini'}
                </h4>
                <p className="text-xs text-[#64748B] max-w-md">
                  Pilih file template yang sudah diisi data penerimaan tabung. Sistem akan memverifikasi header, nomor tabung, vendor, dan hak akses gudang secara otomatis.
                </p>
              </div>

              {/* Guidelines Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
                <div className="p-4 bg-white border border-[#CBD5E1] rounded-xl space-y-1">
                  <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#2563EB]" /> Hak Akses Storeman
                  </span>
                  <p className="text-[#64748B] text-[11px] leading-relaxed">
                    Storeman hanya dapat mengimpor data ke gudang wewenangnya. Nilai 'Received By' diambil dari sesi autentikasi.
                  </p>
                </div>
                <div className="p-4 bg-white border border-[#CBD5E1] rounded-xl space-y-1">
                  <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Deduplikasi Tabung
                  </span>
                  <p className="text-[#64748B] text-[11px] leading-relaxed">
                    Sistem mendeteksi tabung ganda dalam file dan database. Tabung berstatus RETURNED_TO_VENDOR diizinkan diterima kembali.
                  </p>
                </div>
                <div className="p-4 bg-white border border-[#CBD5E1] rounded-xl space-y-1">
                  <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-purple-600" /> Transaksi Atomik
                  </span>
                  <p className="text-[#64748B] text-[11px] leading-relaxed">
                    Mencakup update Master Tabung, Transaksi RECEIVE, History, dan Audit Log dalam batch Firestore terenkripsi.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* STEP 2: PREVIEW & VALIDATION RESULTS                                  */}
          {/* --------------------------------------------------------------------- */}
          {step === 'PREVIEW' && validationResult && (
            <div className="space-y-4">
              {/* Top Metrics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 bg-white border border-[#CBD5E1] rounded-xl shadow-xs">
                  <span className="text-[11px] font-semibold text-[#64748B] block uppercase tracking-wider">
                    Total Baris
                  </span>
                  <span className="text-xl font-black text-[#0F172A] mt-0.5 block font-mono">
                    {validationResult.totalRows}
                  </span>
                  <span className="text-[10px] text-[#64748B] mt-0.5 block truncate">
                    File: {validationResult.fileName}
                  </span>
                </div>

                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl shadow-xs">
                  <span className="text-[11px] font-bold text-emerald-800 block uppercase tracking-wider flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Siap Import
                  </span>
                  <span className="text-xl font-black text-emerald-700 mt-0.5 block font-mono">
                    {validationResult.validCount} Tabung
                  </span>
                  <span className="text-[10px] text-emerald-600 mt-0.5 block">
                    Valid & Sesuai Aturan
                  </span>
                </div>

                <div className="p-4 bg-rose-50/70 border border-rose-200 rounded-xl shadow-xs">
                  <span className="text-[11px] font-bold text-rose-800 block uppercase tracking-wider flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> Baris Bermasalah
                  </span>
                  <span className="text-xl font-black text-rose-700 mt-0.5 block font-mono">
                    {validationResult.invalidCount} Baris
                  </span>
                  <span className="text-[10px] text-rose-600 mt-0.5 block">
                    {validationResult.invalidCount > 0 ? 'Dilewati / Tidak Diimpor' : 'Nihil Error'}
                  </span>
                </div>

                <div className="p-4 bg-white border border-[#CBD5E1] rounded-xl shadow-xs">
                  <span className="text-[11px] font-semibold text-[#64748B] block uppercase tracking-wider">
                    No. Dokumen
                  </span>
                  <span className="text-base font-black text-[#2563EB] mt-0.5 block font-mono truncate">
                    {validationResult.documentNumbers[0] || '-'}
                  </span>
                  <span className="text-[10px] text-[#64748B] mt-0.5 block">
                    {validationResult.documentNumbers.length > 1
                      ? `+${validationResult.documentNumbers.length - 1} Dokumen Lain`
                      : 'Dokumen Tunggal'}
                  </span>
                </div>
              </div>

              {/* Control Toolbar & Filters */}
              <div className="p-3 bg-white border border-[#CBD5E1] rounded-xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 text-xs shadow-xs">
                {/* Tabs */}
                <div className="flex items-center gap-1.5 p-1 bg-[#F1F5F9] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setTabFilter('ALL')}
                    className={`px-3 py-1.5 rounded-md font-semibold transition ${
                      tabFilter === 'ALL'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Semua ({validationResult.totalRows})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTabFilter('VALID')}
                    className={`px-3 py-1.5 rounded-md font-semibold transition ${
                      tabFilter === 'VALID'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-700 hover:text-emerald-900'
                    }`}
                  >
                    Hanya Valid ({validationResult.validCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTabFilter('INVALID')}
                    className={`px-3 py-1.5 rounded-md font-semibold transition ${
                      tabFilter === 'INVALID'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-rose-700 hover:text-rose-900'
                    }`}
                  >
                    Hanya Error ({validationResult.invalidCount})
                  </button>
                </div>

                {/* Search & Export Error */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Cari tabung, dokumen, vendor..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="px-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] w-48 sm:w-56"
                  />
                  {validationResult.invalidCount > 0 && (
                    <button
                      type="button"
                      onClick={() => exportValidationErrorReport(validationResult.invalidRows.flatMap(r => r.errors), 'Receive_Upload.xlsx')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition shrink-0"
                      title="Download file Excel berisi daftar baris invalid beserta penyebab kesalahannya"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh Laporan Error</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Data Table Preview */}
              <div className="bg-white border border-[#CBD5E1] rounded-xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto max-h-[360px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F8FAFC] border-b border-[#CBD5E1] sticky top-0 z-10 text-[11px] text-[#475569] font-bold uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3 w-16">Baris</th>
                        <th className="py-2.5 px-3 w-24">Status</th>
                        <th className="py-2.5 px-3">Cylinder Number</th>
                        <th className="py-2.5 px-3">Warehouse</th>
                        <th className="py-2.5 px-3">Vendor</th>
                        <th className="py-2.5 px-3">No. Dokumen</th>
                        <th className="py-2.5 px-3">Gas & Ukuran</th>
                        <th className="py-2.5 px-3">Kondisi</th>
                        <th className="py-2.5 px-3">Tgl Terima</th>
                        <th className="py-2.5 px-3 min-w-[220px]">Catatan / Error Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-8 text-center text-xs text-[#64748B]">
                            Tidak ada baris data yang cocok dengan kriteria filter saat ini.
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={`transition hover:bg-slate-50/80 ${
                              !row.isValid ? 'bg-rose-50/40' : ''
                            }`}
                          >
                            <td className="py-2 px-3 font-mono font-semibold text-[#64748B]">
                              #{row.rowNumber}
                            </td>
                            <td className="py-2 px-3">
                              {row.isValid ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" /> VALID
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                  <XCircle className="w-3 h-3" /> INVALID
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-[#0F172A]">
                              {row.data.cylinderNumber || '-'}
                            </td>
                            <td className="py-2 px-3 font-semibold text-[#0F172A]">
                              {row.data.warehouse}
                            </td>
                            <td className="py-2 px-3 text-[#475569] truncate max-w-[140px]" title={row.data.vendorName}>
                              {row.data.vendorName || row.data.vendorId}
                            </td>
                            <td className="py-2 px-3 font-mono text-[#0F172A] truncate max-w-[140px]">
                              {row.data.documentNumber}
                            </td>
                            <td className="py-2 px-3 text-[#475569]">
                              {row.data.gasType} ({row.data.cylinderSize})
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  row.data.condition === 'GOOD'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {row.data.condition}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono text-[#64748B]">
                              {row.data.receiveDate}
                            </td>
                            <td className="py-2 px-3">
                              {row.isValid ? (
                                <span className="text-[11px] text-[#64748B] italic">
                                  {row.data.remarks || 'Siap diimpor'}
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  {row.errors.map((e, idx) => (
                                    <div key={idx} className="text-[11px] font-semibold text-rose-700 flex items-start gap-1">
                                      <span className="text-rose-500">•</span>
                                      <span>{e.message}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Warning note if invalid rows exist */}
              {validationResult.invalidCount > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Perhatian: Terdapat <strong>{validationResult.invalidCount}</strong> baris yang tidak memenuhi validasi. Sistem <strong>hanya akan mengimpor {validationResult.validCount} tabung valid</strong>.
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* STEP 3: IMPORTING PROGRESS                                            */}
          {/* --------------------------------------------------------------------- */}
          {step === 'IMPORTING' && (
            <div className="py-12 px-6 text-center space-y-4 bg-white rounded-2xl border border-[#CBD5E1]">
              <div className="w-16 h-16 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
                <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-black text-[#0F172A]">
                  Menyimpan Transaksi Penerimaan ke Firestore...
                </h4>
                <p className="text-xs text-[#64748B] max-w-md mx-auto">
                  Memproses pencatatan Master Cylinder, Transaksi RECEIVE, Riwayat Tabung, dan Audit Trail dalam batch atomik.
                </p>
              </div>

              <div className="max-w-md mx-auto space-y-1.5 pt-2">
                <div className="w-full bg-[#E2E8F0] h-3 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-600 h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        importProgress.total > 0
                          ? Math.round((importProgress.processed / importProgress.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono text-[#64748B]">
                  <span>
                    Proses: {importProgress.processed} dari {importProgress.total} tabung
                  </span>
                  <span>
                    {importProgress.total > 0
                      ? Math.round((importProgress.processed / importProgress.total) * 100)
                      : 0}
                    %
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* STEP 4: IMPORT EXECUTION RESULT                                       */}
          {/* --------------------------------------------------------------------- */}
          {step === 'RESULT' && importResult && (
            <div className="space-y-5 bg-white p-6 rounded-2xl border border-[#CBD5E1] shadow-xs">
              {/* Hero */}
              <div className="text-center space-y-2">
                <div className="w-14 h-14 bg-emerald-100 border border-emerald-300 rounded-full flex items-center justify-center mx-auto text-emerald-600 shadow-sm">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h4 className="text-lg font-black text-[#0F172A]">
                  Bulk Import Penerimaan Selesai!
                </h4>
                <p className="text-xs text-[#475569] max-w-lg mx-auto leading-relaxed">
                  Data penerimaan tabung berhasil diproses. Master Cylinder telah dibuat/diperbarui dengan status <strong className="text-emerald-700 font-bold">AVAILABLE</strong> dan tercatat pada ledger transaksi.
                </p>
              </div>

              {/* Result Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 max-w-2xl mx-auto">
                <div className="p-4 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-center">
                  <span className="text-[11px] font-bold text-[#64748B] uppercase block">Total Diproses</span>
                  <span className="text-2xl font-black text-[#0F172A] font-mono mt-0.5 block">
                    {importResult.totalProcessed}
                  </span>
                </div>
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-center">
                  <span className="text-[11px] font-bold text-emerald-800 uppercase block">Berhasil Masuk Stok</span>
                  <span className="text-2xl font-black text-emerald-600 font-mono mt-0.5 block">
                    {importResult.successCount}
                  </span>
                </div>
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-center">
                  <span className="text-[11px] font-bold text-rose-800 uppercase block">Gagal Disimpan</span>
                  <span className="text-2xl font-black text-rose-600 font-mono mt-0.5 block">
                    {importResult.failedCount}
                  </span>
                </div>
              </div>

              {/* Documents Reference */}
              <div className="p-4 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs space-y-1.5">
                <span className="font-bold text-[#0F172A] block uppercase text-[11px] text-[#64748B]">
                  Nomor Dokumen Penerimaan Terkait:
                </span>
                <div className="flex flex-wrap gap-2">
                  {importResult.documentNumbers.map((docNo, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold text-[#2563EB]"
                    >
                      {docNo}
                    </span>
                  ))}
                </div>
              </div>

              {/* Failures list if any */}
              {importResult.failedCount > 0 && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-2 text-xs">
                  <span className="font-bold text-rose-900 block flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" /> Rincian Kegagalan:
                  </span>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {importResult.failedItems.map((fi, idx) => (
                      <div key={idx} className="text-rose-800 font-mono text-[11px]">
                        • Baris #{fi.row.rowNumber} ({fi.row.data.cylinderNumber}): {fi.reason}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* FOOTER ACTIONS                                                            */}
        {/* ========================================================================= */}
        <div className="px-5 py-3.5 bg-white border-t border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            {step === 'PREVIEW' && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Pilih File Lain</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {step === 'UPLOAD' && (
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#475569] font-semibold text-xs border border-[#CBD5E1] transition"
              >
                Batal
              </button>
            )}

            {step === 'PREVIEW' && (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#475569] font-semibold text-xs border border-[#CBD5E1] transition"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={!validationResult || validationResult.validCount === 0}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 disabled:opacity-50 transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Konfirmasi & Import {validationResult?.validCount || 0} Tabung Valid
                  </span>
                </button>
              </>
            )}

            {step === 'RESULT' && importResult && (
              <>
                <button
                  type="button"
                  onClick={() => exportImportResultReport(importResult)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#0F172A] font-semibold text-xs border border-[#CBD5E1] transition"
                >
                  <Download className="w-4 h-4 text-[#2563EB]" />
                  <span>Download Laporan Hasil Import (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onSuccess();
                  }}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition"
                >
                  Selesai & Tutup
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
