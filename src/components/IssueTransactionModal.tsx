import React, { useState, useEffect, useMemo } from 'react';
import { Warehouse, Cylinder, DepartmentModel } from '../types';
import { useAuth } from '../context/AuthContext';
import {
  executeIssueTransaction,
  executeBulkIssueTransaction,
  IssueCylinderResult,
  BulkIssueResult,
} from '../services/cylinderService';
import {
  getCylinders,
  getCylinderById,
  normalizeCylinderId,
} from '../services/cylinderDbService';
import { CylinderPhotoUploader } from './CylinderPhotoUploader';
import {
  X,
  PlayCircle,
  Building2,
  Calendar,
  FileText,
  User,
  Wrench,
  Camera,
  Upload,
  AlertTriangle,
  CheckCircle2,
  Copy,
  QrCode,
  ArrowRight,
  ShieldAlert,
  Search,
  Layers,
  History,
  HardHat,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialCylinder?: Cylinder | null;
  departments?: DepartmentModel[];
  onViewDetails?: (cylinder: Cylinder) => void;
  onViewQrCode?: (cylinder: Cylinder) => void;
  onViewHistory?: (cylinder: Cylinder) => void;
}

const COMMON_DEPARTMENTS = [
  'Fabrikasi & Pengelasan (Welding & Fabrication)',
  'Maintenance & Fasilitas (Plant Maintenance)',
  'Konstruksi & Sipil (Civil & Construction)',
  'Piping & Mekanikal (Piping & Mechanical)',
  'Quality Control / NDT (Inspeksi Mutu)',
  'Operasi & Produksi (Plant Operations)',
  'K3 / HSE (Safety & Environment)',
  'Subkontraktor / Vendor Eksternal',
  'Lainnya (Custom)',
];

const PURPOSE_SUGGESTIONS = [
  'Pekerjaan Pengelasan Structure & Spool',
  'Cutting Plat Baja & Pipa',
  'Maintenance & Perbaikan Mesin Pabrik',
  'Purging Jalur Pemipaan Gas',
  'Pekerjaan Fabrikasi Tangki & Bejana',
  'Pemanasan / Preheating Pre-Weld',
];

const EQUIPMENT_SUGGESTIONS = [
  'Mesin Las SMAW / GTAW #01',
  'Cutting Torch Unit O2/LPG',
  'Workshop Fabrikasi Bay 2',
  'Furnace Maintenance Unit',
  'Mobile Welding Truck #04',
];

export const IssueTransactionModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  initialCylinder,
  departments,
  onViewDetails,
  onViewQrCode,
  onViewHistory,
}) => {
  const { userProfile, currentRole, selectedWarehouse } = useAuth();

  const departmentOptions = useMemo(() => {
    if (departments && departments.length > 0) {
      const activeDepts = departments
        .filter((d) => d.isActive !== false)
        .map((d) => `${d.departmentName} (${d.departmentCode})`);
      return [...activeDepts, 'Lainnya (Custom)'];
    }
    return COMMON_DEPARTMENTS;
  }, [departments]);

  const [warehouse, setWarehouse] = useState<Warehouse>('IDMG');
  const [cylinderNumbersInput, setCylinderNumbersInput] = useState<string>('');
  const [pic, setPic] = useState<string>('');
  const [equipment, setEquipment] = useState<string>('');
  const [department, setDepartment] = useState<string>(departmentOptions[0] || COMMON_DEPARTMENTS[0]);
  const [customDepartment, setCustomDepartment] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('');
  const [documentNumber, setDocumentNumber] = useState<string>('');
  const [transactionDate, setTransactionDate] = useState<string>('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoMetadataId, setPhotoMetadataId] = useState<string | null>(null);
  const [photoStoragePath, setPhotoStoragePath] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');

  // Parsed cylinder numbers for bulk issue (mixed gas types like O2, Acetylene, Nitrogen)
  const parsedCylinderNumbers = useMemo(() => {
    return Array.from(
      new Set(
        cylinderNumbersInput
          .split(/[\n,\s;]+/)
          .map((n) => n.trim().toUpperCase())
          .filter(Boolean)
      )
    );
  }, [cylinderNumbersInput]);

  // Live cylinder lookup & validation state
  const [availableCylinders, setAvailableCylinders] = useState<Cylinder[]>([]);
  const [matchedCylinder, setMatchedCylinder] = useState<Cylinder | null>(null);
  const [isLoadingCylinder, setIsLoadingCylinder] = useState(false);
  const [validationWarning, setValidationWarning] = useState<string | null>(null);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Success view state
  const [successResult, setSuccessResult] = useState<BulkIssueResult | null>(null);

  // Complete Form Reset
  const resetForm = () => {
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setTransactionDate(localIso);
    setCylinderNumbersInput('');
    setPic('');
    setEquipment('');
    setDepartment(COMMON_DEPARTMENTS[0]);
    setCustomDepartment('');
    setPurpose('');
    setDocumentNumber('');
    setPhotoUrl('');
    setPhotoMetadataId(null);
    setPhotoStoragePath(null);
    setNotes('');
    setMatchedCylinder(null);
    setValidationWarning(null);
    setErrorMessage(null);
    setSuccessResult(null);

    let initialWh: Warehouse = 'IDMG';
    if (userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      initialWh = userProfile.assignedWarehouse;
    } else if (selectedWarehouse && selectedWarehouse !== 'ALL') {
      initialWh = selectedWarehouse;
    }
    setWarehouse(initialWh);
    loadWarehouseCylinders(initialWh);
  };

  const handleCloseModal = () => {
    resetForm();
    onClose();
  };

  // Initialize and reset
  useEffect(() => {
    if (!isOpen) {
      resetForm();
      return;
    }

    // Default datetime to now
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setTransactionDate(localIso);

    // Default warehouse
    let initialWh: Warehouse = 'IDMG';
    if (userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      initialWh = userProfile.assignedWarehouse;
    } else if (initialCylinder?.currentWarehouse) {
      initialWh = initialCylinder.currentWarehouse;
    } else if (selectedWarehouse && selectedWarehouse !== 'ALL') {
      initialWh = selectedWarehouse;
    } else {
      initialWh = 'IDMG';
    }
    setWarehouse(initialWh);

    // If initial cylinder provided (from row quick click)
    if (initialCylinder) {
      setCylinderNumbersInput(initialCylinder.cylinderNumber);
      setMatchedCylinder(initialCylinder);
      if (initialCylinder.safetyHold || initialCylinder.currentStatus === 'INSPECTION') {
        setValidationWarning(
          `SAFETY HOLD: Tabung ${initialCylinder.cylinderNumber} sedang ditahan untuk pemeriksaan supervisor dan tidak dapat di-issue.`
        );
      }
      if (initialCylinder.currentWarehouse) {
        setWarehouse(initialCylinder.currentWarehouse);
        initialWh = initialCylinder.currentWarehouse;
      }
    } else {
      setCylinderNumbersInput('');
      setMatchedCylinder(null);
    }

    // Fetch warehouse cylinders to assist user autocomplete
    loadWarehouseCylinders(initialWh);
  }, [isOpen, initialCylinder]);

  // Load cylinders for quick picker
  const loadWarehouseCylinders = async (wh: Warehouse) => {
    try {
      const all = await getCylinders(wh);
      const avail = all.filter((c) => c.currentStatus === 'AVAILABLE' && !c.safetyHold);
      setAvailableCylinders(avail);
    } catch (e) {
      console.warn('Could not load warehouse cylinders:', e);
    }
  };

  // Bulk issue validation is handled upon submission.

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsedNumbers = parsedCylinderNumbers;
    if (parsedNumbers.length === 0) {
      setErrorMessage('Minimal 1 nomor tabung wajib diisi!');
      return;
    }
    if (!warehouse) {
      setErrorMessage('Warehouse asal wajib dipilih!');
      return;
    }
    if (!pic.trim()) {
      setErrorMessage('Nama penanggung jawab / PIC pemakai wajib diisi!');
      return;
    }
    if (!equipment.trim()) {
      setErrorMessage('Nama / Unit equipment wajib diisi!');
      return;
    }
    const finalDepartment = department === 'Lainnya (Custom)' ? customDepartment.trim() : department.trim();
    if (!finalDepartment) {
      setErrorMessage('Departemen / Divisi pemakai wajib diisi!');
      return;
    }
    if (!purpose.trim()) {
      setErrorMessage('Tujuan pemakaian (Purpose) wajib diisi!');
      return;
    }
    if (!documentNumber.trim()) {
      setErrorMessage('Nomor dokumen / Work Order / Requisition wajib diisi!');
      return;
    }

    setIsSubmitting(true);

    try {
      const activeUser = {
        uid: userProfile?.uid || 'system-user',
        email: userProfile?.email || `${currentRole.toLowerCase()}@gaspro.sys`,
        displayName: userProfile?.displayName || `${currentRole} Operator`,
        role: currentRole,
        assignedWarehouse: userProfile?.assignedWarehouse,
      };

      const result = await executeBulkIssueTransaction({
        warehouse,
        cylinderNumbers: parsedNumbers,
        PIC: pic.trim(),
        equipment: equipment.trim(),
        department: finalDepartment,
        purpose: purpose.trim(),
        documentNumber: documentNumber.trim(),
        transactionDate,
        photoUrl: photoUrl || null,
        photoMetadataId: photoMetadataId || null,
        photoStoragePath: photoStoragePath || null,
        notes: notes.trim(),
        user: activeUser,
      });

      setSuccessResult(result);
      onSuccess();
    } catch (err: any) {
      console.error('Issue transaction failed:', err);
      setErrorMessage(err.message || 'Gagal memproses transaksi ISSUE.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleResetForNextIssue = () => {
    resetForm();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white flex items-center justify-between shrink-0 shadow-md">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/20 backdrop-blur rounded-xl border border-white/20 shadow-inner">
              <PlayCircle className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight">TRANSACTION ISSUE</h2>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-white/20 uppercase tracking-wider">
                  Pengeluaran Tabung
                </span>
              </div>
              <p className="text-xs text-amber-100 font-medium flex items-center gap-1.5 mt-0.5">
                <span>WAREHOUSE</span>
                <ArrowRight className="w-3 h-3 inline text-white/80" />
                <span className="text-white font-bold bg-amber-800/50 px-1.5 py-0.5 rounded">IN USE (PEMAKAIAN)</span>
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseModal}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* ==================================================== */}
          {/* SUCCESS CONFIRMATION VIEW */}
          {/* ==================================================== */}
          {successResult ? (
            <div className="space-y-6 py-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
              {/* Success Banner */}
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500/50 rounded-2xl p-5 text-center space-y-3">
                <div className="inline-flex p-3 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400 mb-1 ring-8 ring-emerald-50 dark:ring-emerald-950/20">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-emerald-800 dark:text-emerald-200">
                    Transaksi ISSUE Berhasil (Bulk Issue)!
                  </h3>
                  <p className="text-sm text-emerald-700 dark:text-emerald-300 mt-1">
                    Berhasil mengeluarkan <strong className="font-bold text-emerald-900 dark:text-emerald-100">{successResult.successCount} tabung</strong> (berbagai jenis gas: O2, Acetylene, Nitrogen, dll) ke pemakai dengan No. Dokumen: <span className="font-mono font-bold">{documentNumber}</span>.
                  </p>
                  {successResult.failedCount > 0 && (
                    <div className="mt-2 p-2 bg-rose-50 border border-rose-200 rounded-xl text-left text-xs text-rose-800">
                      <p className="font-semibold">⚠️ Beberapa tabung gagal di-issue ({successResult.failedCount}):</p>
                      <ul className="list-disc pl-4 mt-1 space-y-0.5 max-h-24 overflow-y-auto">
                        {successResult.errors.map((err, idx) => (
                          <li key={idx}><strong>{err.cylinderNumber}</strong>: {err.error}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Flow Visual */}
                <div className="inline-flex items-center gap-2.5 px-4 py-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/80 rounded-xl text-xs font-semibold shadow-sm text-slate-700 dark:text-slate-200">
                  <span className="flex items-center gap-1 text-slate-900 dark:text-white">
                    <Building2 className="w-3.5 h-3.5 text-cyan-500" />
                    Warehouse: {warehouse}
                  </span>
                  <ArrowRight className="w-4 h-4 text-amber-500 shrink-0 font-black" />
                  <span className="flex items-center gap-1 px-2 py-0.5 bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 rounded border border-amber-300 dark:border-amber-700">
                    <HardHat className="w-3.5 h-3.5" />
                    IN USE: {pic} ({equipment})
                  </span>
                </div>
              </div>

              {/* List of successfully issued cylinders with gas types */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Daftar Tabung Berhasil Di-Issue ({successResult.results.length}):
                </div>
                <div className="max-h-60 overflow-y-auto space-y-2 border border-slate-200 dark:border-slate-700 rounded-xl p-3 bg-slate-50 dark:bg-slate-900">
                  {successResult.results.map((res, i) => (
                    <div key={i} className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-600 dark:text-amber-400">{res.cylinder.cylinderNumber}</span>
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">{res.cylinder.gasType} ({res.cylinder.cylinderSize || res.cylinder.capacity})</span>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        IN_USE (WO: {documentNumber})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Buttons in Success View */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleResetForNextIssue}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-md shadow-amber-600/20 transition"
                  >
                    <PlayCircle className="w-4 h-4" />
                    Issue Batch Lain (Input Baru)
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCloseModal}
                    className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-xs font-semibold transition"
                  >
                    Selesai & Tutup
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* ==================================================== */
            /* INPUT FORM VIEW */
            /* ==================================================== */
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Error Alert */}
              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2.5 shadow-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                  <div className="flex-1">
                    <p className="font-bold">Gagal Menyimpan Transaksi ISSUE:</p>
                    <p>{errorMessage}</p>
                  </div>
                </div>
              )}

              {/* Validation Warning Alert */}
              {validationWarning && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-2.5 shadow-sm">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <div className="flex-1">
                    <p className="font-bold">Peringatan Validasi Transaksi:</p>
                    <p>{validationWarning}</p>
                  </div>
                </div>
              )}

              {/* 1. SECTION: LOKASI & TABUNG */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  <Building2 className="w-4 h-4 text-amber-600" />
                  <span>1. Lokasi Warehouse & Identitas Tabung</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Warehouse */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Warehouse Asal <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={warehouse}
                      onChange={(e) => {
                        const newWh = e.target.value as Warehouse;
                        setWarehouse(newWh);
                        setCylinderNumbersInput('');
                        setValidationWarning(null);
                        loadWarehouseCylinders(newWh);
                      }}
                      disabled={
                        userProfile?.role === 'STOREMAN' &&
                        userProfile.assignedWarehouse !== undefined &&
                        userProfile.assignedWarehouse !== 'ALL'
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold focus:ring-2 focus:ring-amber-500 focus:outline-none transition disabled:opacity-60"
                      required
                    >
                      <option value="IDMG">IDMG - Main Gas Storage</option>
                      <option value="LBCT">LBCT - Port Terminal Station</option>
                      <option value="SPCT">SPCT - South Distribution Hub</option>
                    </select>
                    {userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse !== 'ALL' && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 font-medium">
                        Terkunci sesuai penugasan Anda: Warehouse {userProfile.assignedWarehouse}
                      </p>
                    )}
                  </div>

                  {/* Cylinder Numbers (Bulk Input for Mixed Gases: O2, Acetylene, Nitrogen, etc.) */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nomor Tabung (Cylinder Numbers) — Bisa Berbagai Jenis Gas (O2, Acetylene, Nitrogen, dll) <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={cylinderNumbersInput}
                      onChange={(e) => setCylinderNumbersInput(e.target.value.toUpperCase())}
                      placeholder="Masukkan nomor tabung (pisahkan dengan enter, koma, spasi, atau titik koma)... Contoh:&#10;CYL-O2-001&#10;CYL-AC-002&#10;CYL-N2-003"
                      className="w-full px-3 py-2 text-xs font-mono font-bold tracking-wider rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition resize-none uppercase"
                      required
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                      <span>Terdeteksi valid: <strong className="text-amber-600 dark:text-amber-400 font-bold">{parsedCylinderNumbers.length} tabung</strong></span>
                      <span>Tabung harus berstatus AVAILABLE di Warehouse {warehouse}</span>
                    </div>

                    {/* Quick Cylinder Picker from Available stock in Warehouse */}
                    {availableCylinders.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-bold">
                            Pilih cepat tabung AVAILABLE (Berisi Gas / Ready Pakai) di Warehouse {warehouse}:
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-extrabold">
                            AVAILABLE = Berisi Gas
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                          {availableCylinders.slice(0, 15).map((cyl) => (
                            <button
                              key={cyl.cylinderId}
                              type="button"
                              onClick={() => {
                                setCylinderNumbersInput((prev) => {
                                  const trimmed = prev.trim();
                                  if (!trimmed) return cyl.cylinderNumber;
                                  return `${trimmed}\n${cyl.cylinderNumber}`;
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 text-[11px] font-mono font-semibold text-emerald-800 dark:text-emerald-300 transition flex items-center gap-1"
                            >
                              <span>{cyl.cylinderNumber}</span>
                              <span className="text-[10px] opacity-80">({cyl.gasType})</span>
                              <span className="text-[9px] px-1 bg-emerald-200 dark:bg-emerald-800 text-emerald-900 dark:text-emerald-100 rounded font-bold">
                                BERISI
                              </span>
                            </button>
                          ))}
                          {availableCylinders.length > 15 && (
                            <span className="text-[11px] text-slate-400 self-center px-1">
                              +{availableCylinders.length - 15} lainnya
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. SECTION: PEMAKAI & UNIT OPERASIONAL */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  <User className="w-4 h-4 text-amber-600" />
                  <span>2. Rincian Pemakai (PIC) & Equipment Unit</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* PIC */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      PIC Pemakai / Penanggung Jawab <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={pic}
                      onChange={(e) => setPic(e.target.value)}
                      placeholder="Nama teknisi / welder / supervisor pemakai"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition font-medium"
                      required
                    />
                  </div>

                  {/* Equipment */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Unit / Mesin (Equipment) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={equipment}
                      onChange={(e) => setEquipment(e.target.value)}
                      placeholder="Contoh: Welding Machine #03, Cutting Torch B"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition font-medium"
                      required
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {EQUIPMENT_SUGGESTIONS.slice(0, 3).map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setEquipment(item)}
                          className="px-1.5 py-0.5 text-[10px] bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 rounded text-slate-700 dark:text-slate-300 transition"
                        >
                          + {item}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Department */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Departemen / Divisi <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition font-medium"
                      required
                    >
                      {departmentOptions.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>

                    {department === 'Lainnya (Custom)' && (
                      <input
                        type="text"
                        value={customDepartment}
                        onChange={(e) => setCustomDepartment(e.target.value)}
                        placeholder="Ketik nama departemen custom..."
                        className="w-full mt-2 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none"
                        required
                      />
                    )}
                  </div>

                  {/* Purpose */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tujuan Pemakaian (Purpose) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      placeholder="Contoh: Pekerjaan Pengelasan Structure Spool #21"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition font-medium"
                      required
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {PURPOSE_SUGGESTIONS.slice(0, 3).map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setPurpose(item)}
                          className="px-1.5 py-0.5 text-[10px] bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 rounded text-slate-700 dark:text-slate-300 transition"
                        >
                          + {item}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. SECTION: DOKUMEN, WAKTU & FOTO */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  <FileText className="w-4 h-4 text-amber-600" />
                  <span>3. Dokumen, Tanggal & Lampiran Foto</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Document Number */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nomor Dokumen (WO / Requisition / Issue Slip) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={documentNumber}
                      onChange={(e) => setDocumentNumber(e.target.value)}
                      placeholder="Contoh: WO-2026-0819, REQ-FAB-104"
                      className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition"
                      required
                    />
                  </div>

                  {/* Transaction Date */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Tanggal & Jam Transaksi <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={transactionDate}
                      onChange={(e) => setTransactionDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition"
                      required
                    />
                  </div>
                </div>

                {/* Photo Upload via Firebase Storage (Optional) */}
                <CylinderPhotoUploader
                  cylinderNumber={parsedCylinderNumbers[0] || 'TEMP-ISSUE'}
                  photoType="ISSUE"
                  existingPhotoUrl={photoUrl}
                  label="Foto Serah Terima / Kondisi Fisik Tabung (Opsional)"
                  onPhotoUploaded={(url, metadata) => {
                    setPhotoUrl(url);
                    setPhotoMetadataId(metadata.photoId);
                    setPhotoStoragePath(metadata.storagePath || null);
                  }}
                  onPhotoRemoved={() => {
                    setPhotoUrl('');
                    setPhotoMetadataId(null);
                    setPhotoStoragePath(null);
                  }}
                />

                {/* Notes */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan Tambahan (Notes)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Catatan kondisi tabung, instruksi keselamatan, atau keterangan tambahan..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 focus:outline-none transition resize-none"
                  />
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting || parsedCylinderNumbers.length === 0}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white text-xs font-bold shadow-lg shadow-amber-600/20 disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Memproses Issue...</span>
                    </>
                  ) : (
                    <>
                      <PlayCircle className="w-4 h-4" />
                      <span>Konfirmasi ISSUE (Keluarkan Tabung)</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
