import React, { useState, useEffect, useMemo } from 'react';
import { Warehouse, VendorModel, Cylinder, CylinderSizeModel } from '../types';
import { useAuth } from '../context/AuthContext';
import { executeReceiveTransaction, executeBulkReceiveTransaction, ReceiveCylinderResult, BulkReceiveResult } from '../services/cylinderService';
import { getVendors, checkCylinderNumberExists } from '../services/cylinderDbService';
import { CylinderPhotoUploader } from './CylinderPhotoUploader';
import { ReceiveExcelImportModal } from './ReceiveExcelImportModal';
import { generateReceiveExcelTemplate } from '../utils/excelReceiveTemplate';
import {
  X,
  PackagePlus,
  Truck,
  Building2,
  Calendar,
  FileText,
  Camera,
  Upload,
  AlertTriangle,
  CheckCircle2,
  Copy,
  QrCode,
  ArrowRight,
  ShieldAlert,
  MapPin,
  RefreshCw,
  Download,
  FileSpreadsheet,
  Plus,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onViewQrCode?: (cylinder: Cylinder) => void;
  onOpenExcelImport?: () => void;
  cylinderSizes?: CylinderSizeModel[];
}

export const ReceiveTransactionModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  onViewQrCode,
  onOpenExcelImport,
  cylinderSizes = [],
}) => {
  const { userProfile, currentRole, selectedWarehouse } = useAuth();

  // Bulk Excel Import modal state
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);

  const handleDownloadTemplate = () => {
    generateReceiveExcelTemplate(vendorsList, ['IDMG', 'LBCT', 'SPCT']);
  };

  // Form Fields as specified in requirements:
  // Date, Warehouse, Vendor, Document Number, Cylinder Number, Gas Type, Size, Photo, Notes
  const [transactionDate, setTransactionDate] = useState<string>('');
  const [warehouse, setWarehouse] = useState<Warehouse>('IDMG');
  const [vendorId, setVendorId] = useState<string>('');
  const [vendorName, setVendorName] = useState<string>('');
  const [customVendor, setCustomVendor] = useState<string>('');
  const [documentNumber, setDocumentNumber] = useState<string>('');
  const [cylinderNumbersInput, setCylinderNumbersInput] = useState<string>('');
  const [serialNumbersInput, setSerialNumbersInput] = useState<string>('');
  const [gasType, setGasType] = useState<string>('Oxygen (O2)');
  const [cylinderSize, setCylinderSize] = useState<string>('6 m³ (40L)');
  const [receiveStatus, setReceiveStatus] = useState<'AVAILABLE' | 'EMPTY'>('AVAILABLE');
  const [locationDetail, setLocationDetail] = useState<string>('Main Storage Rack');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoMetadataId, setPhotoMetadataId] = useState<string | null>(null);
  const [photoStoragePath, setPhotoStoragePath] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');

  const activeSizes = useMemo(() => {
    const list = (cylinderSizes || []).filter((s) => s.isActive !== false).map((s) => s.sizeName);
    return list.length > 0 ? list : ['6 m³ (40L)', '7 m³ (50L)', '10 m³', '40 L', '50 L', '25 kg', '50 kg'];
  }, [cylinderSizes]);
  const [vendorsList, setVendorsList] = useState<VendorModel[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Success Confirmation State
  const [successResult, setSuccessResult] = useState<ReceiveCylinderResult | null>(null);
  const [bulkSuccessResult, setBulkSuccessResult] = useState<BulkReceiveResult | null>(null);

  const parsedCylinderItems = useMemo(() => {
    const linesNo = cylinderNumbersInput.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const linesSn = serialNumbersInput.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    const items: { cylinderNumber: string; serialNumber: string }[] = [];

    linesNo.forEach((line, idx) => {
      let num = line;
      let sn = linesSn[idx] || '';

      // Auto split if line contains comma, pipe, tab, or semicolon
      if (line.includes(',') || line.includes('|') || line.includes('\t') || line.includes(';')) {
        const parts = line.split(/[,|\t;]+/).map((p) => p.trim());
        if (parts.length >= 2) {
          num = parts[0];
          sn = parts[1];
        }
      }

      const cleanNum = num.toUpperCase();
      const cleanSn = sn.toUpperCase();

      if (cleanNum) {
        items.push({
          cylinderNumber: cleanNum,
          serialNumber: cleanSn,
        });
      }
    });

    return items;
  }, [cylinderNumbersInput, serialNumbersInput]);

  const parsedCylinderNumbersCount = parsedCylinderItems.length;

  // Complete Form Reset
  const resetForm = () => {
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setTransactionDate(localIso);
    setCylinderNumbersInput('');
    setSerialNumbersInput('');
    setDocumentNumber('');
    setCustomVendor('');
    setNotes('');
    setPhotoUrl('');
    setPhotoMetadataId(null);
    setPhotoStoragePath(null);
    setGasType('Oxygen (O2)');
    setCylinderSize('6 m³ (40L)');
    setReceiveStatus('AVAILABLE');
    setLocationDetail('Main Storage Rack');
    setErrorMessage(null);
    setDuplicateWarning(null);
    setSuccessResult(null);
    setBulkSuccessResult(null);

    const activeOnly = vendorsList.filter((v) => v.status === 'ACTIVE' || (v.status === undefined && v.isActive !== false));
    if (activeOnly.length > 0) {
      setVendorId(activeOnly[0].vendorId);
      setVendorName(activeOnly[0].vendorName);
    } else {
      setVendorId('');
      setVendorName('');
    }
  };

  const handleCloseModal = () => {
    resetForm();
    onClose();
  };

  // Initialize defaults on open
  useEffect(() => {
    if (!isOpen) {
      resetForm();
      return;
    }

    // Set default transaction date to current local datetime
    const now = new Date();
    // format YYYY-MM-DDTHH:mm
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setTransactionDate(localIso);

    // Default warehouse based on active or assigned warehouse
    if (userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      setWarehouse(userProfile.assignedWarehouse);
    } else if (selectedWarehouse && selectedWarehouse !== 'ALL') {
      setWarehouse(selectedWarehouse);
    } else {
      setWarehouse('IDMG');
    }

    // Load registered vendors
    getVendors()
      .then((vList) => {
        setVendorsList(vList);
        const activeOnly = vList.filter((v) => v.status === 'ACTIVE' || (v.status === undefined && v.isActive !== false));
        if (activeOnly.length > 0 && !vendorId) {
          setVendorId(activeOnly[0].vendorId);
          setVendorName(activeOnly[0].vendorName);
        }
      })
      .catch((err) => console.warn('Could not load vendors:', err));
  }, [isOpen, selectedWarehouse, userProfile]);

  if (!isOpen) return null;

  // Handle Vendor select
  const handleVendorSelect = (val: string) => {
    setVendorId(val);
    if (val === 'CUSTOM') {
      setVendorName(customVendor);
    } else {
      const found = vendorsList.find((v) => v.vendorId === val);
      setVendorName(found?.vendorName || val);
    }
  };

  // Check duplicate cylinder on blur or typing
  const handleCheckDuplicate = async (num: string) => {
    const clean = num.trim().toUpperCase();
    if (!clean || clean.length < 2) {
      setDuplicateWarning(null);
      return;
    }

    try {
      const exists = await checkCylinderNumberExists(clean);
      if (exists) {
        setDuplicateWarning(`Nomor tabung "${clean}" sudah terdaftar di sistem! Gunakan nomor lain.`);
      } else {
        setDuplicateWarning(null);
      }
    } catch {
      // Ignore network hiccup on check
    }
  };

  // Handle Submit RECEIVE (Bulk)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setDuplicateWarning(null);

    if (parsedCylinderItems.length === 0) {
      setErrorMessage('Masukkan minimal 1 Nomor Tabung (Cylinder Number / Barcode)!');
      return;
    }

    const activeVendorId = vendorId === 'CUSTOM' ? (customVendor.trim() || 'VND-MANUAL') : vendorId;
    const activeVendorName = vendorId === 'CUSTOM' ? customVendor.trim() : vendorName;

    if (!activeVendorId) {
      setErrorMessage('Vendor wajib dipilih!');
      return;
    }

    if (!documentNumber.trim()) {
      setErrorMessage('Nomor dokumen / Surat Jalan / DO wajib diisi!');
      return;
    }

    setIsSubmitting(true);

    try {
      const performer = {
        uid: userProfile?.uid || 'operator',
        email: userProfile?.email || 'operator@cylinder.system',
        displayName: userProfile?.displayName || `${currentRole} Storeman`,
        role: currentRole,
        assignedWarehouse: userProfile?.assignedWarehouse,
      };

      const bulkRes = await executeBulkReceiveTransaction({
        transactionDate: transactionDate || new Date().toISOString(),
        warehouse,
        vendorId: activeVendorId,
        vendorName: activeVendorName,
        documentNumber: documentNumber.trim(),
        cylinderNumbers: parsedCylinderItems.map((i) => i.cylinderNumber),
        serialNumbers: parsedCylinderItems.map((i) => i.serialNumber),
        cylinderItems: parsedCylinderItems,
        gasType: gasType.trim(),
        cylinderSize: cylinderSize.trim(),
        receiveStatus,
        locationDetail: locationDetail.trim() || 'Main Storage Rack',
        photoUrl: photoUrl.trim() || null,
        photoMetadataId: photoMetadataId || null,
        photoStoragePath: photoStoragePath || null,
        notes: notes.trim(),
        user: performer,
      });

      if (bulkRes.successCount === 0 && bulkRes.failedCount > 0) {
        setErrorMessage(`Gagal memproses seluruh tabung: ${bulkRes.errors.map(e => `${e.cylinderNumber}: ${e.error}`).join('; ')}`);
        setIsSubmitting(false);
        return;
      }

      setBulkSuccessResult(bulkRes);
      onSuccess();
    } catch (err: any) {
      console.error('Bulk RECEIVE Transaction Failed:', err);
      setErrorMessage(err.message || 'Terjadi kesalahan saat memproses transaksi RECEIVE.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Action to receive another cylinder with clean form
  const handleReceiveAnother = () => {
    resetForm();
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const commonGases = [
    'Oxygen (O2)',
    'Acetylene (C2H2)',
    'Argon (Ar)',
    'Nitrogen (N2)',
    'CO2 Carbon Dioxide',
    'Helium (He)',
    'Hydrogen (H2)',
    'LPG Industrial',
  ];

  const commonSizes = [
    '6 m³ (40L)',
    '7 m³ (50L)',
    '10 m³',
    '40 L',
    '50 L',
    '25 kg',
    '50 kg',
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-[760px] max-h-[calc(100dvh-32px)] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Modal Header - Compact */}
        <div className="px-4 py-3 border-b border-[#CBD5E1] flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-50 border border-emerald-200 text-emerald-600 rounded-xl shadow-xs">
              <PackagePlus className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm text-[#0F172A]">
                  Transaksi Penerimaan (RECEIVE)
                </h3>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Vendor Delivery
                </span>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Penerimaan tabung dari Vendor masuk ke inventaris Warehouse
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseModal}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Transaction Flow Diagram Banner & Excel Import Actions */}
        <div className="bg-[#F8FAFC] px-4 py-2.5 border-b border-[#CBD5E1] flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
          <div className="flex items-center gap-2 text-[#475569] font-medium text-[11px]">
            <span className="flex items-center gap-1 text-emerald-700 font-bold">
              <Truck className="w-3.5 h-3.5" /> VENDOR
            </span>
            <ArrowRight className="w-3 h-3 text-[#94A3B8]" />
            <span className="flex items-center gap-1 text-[#2563EB] font-bold">
              <Building2 className="w-3.5 h-3.5" /> WAREHOUSE
            </span>
            <ArrowRight className="w-3 h-3 text-[#94A3B8]" />
            <span className="flex items-center gap-1 text-emerald-700 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" /> AVAILABLE
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#0F172A] text-xs font-semibold shadow-xs transition"
              title="Download Template Excel Resmi (.xlsx)"
            >
              <Download className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Download Excel Template</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (onOpenExcelImport) {
                  onOpenExcelImport();
                } else {
                  setIsExcelImportOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
              title="Upload file Excel yang sudah diisi untuk import massal"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Import Excel</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4">
          {/* Error message */}
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-rose-900">Transaksi Gagal</span>
                {errorMessage}
              </div>
            </div>
          )}

          {/* ------------------------------------------------------------- */}
          {/* SUCCESS CONFIRMATION VIEW (When Receive succeeds)             */}
          {/* ------------------------------------------------------------- */}
          {bulkSuccessResult ? (
            <div className="space-y-4 py-2">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-2">
                <div className="w-12 h-12 bg-emerald-600 text-white rounded-full flex items-center justify-center mx-auto shadow-md">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-emerald-900">Penerimaan Tabung Berhasil (Bulk Receive)!</h3>
                <p className="text-xs text-emerald-700">
                  Berhasil mendaftarkan/menerima <strong className="font-bold text-emerald-900">{bulkSuccessResult.successCount} tabung</strong> di warehouse <strong className="font-bold text-emerald-900">{warehouse}</strong> dengan No. Dokumen: <span className="font-mono">{documentNumber}</span>.
                </p>
                {bulkSuccessResult.failedCount > 0 && (
                  <div className="mt-2 p-2 bg-rose-50 border border-rose-200 rounded-xl text-left text-xs text-rose-800">
                    <p className="font-semibold">⚠️ Beberapa tabung gagal diproses ({bulkSuccessResult.failedCount}):</p>
                    <ul className="list-disc pl-4 mt-1 space-y-0.5 max-h-24 overflow-y-auto">
                      {bulkSuccessResult.errors.map((err, idx) => (
                        <li key={idx}><strong>{err.cylinderNumber}</strong>: {err.error}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleReceiveAnother}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-xs shadow-md flex items-center justify-center gap-1.5 transition"
                >
                  <RefreshCw className="w-4 h-4" />
                  Terima Batch Lain (Input Baru)
                </button>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="py-2.5 px-5 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#475569] font-semibold text-xs border border-[#CBD5E1] transition text-center"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : successResult ? (
            <div className="space-y-5">
              {/* Success Hero */}
              <div className="text-center space-y-2">
                <div className="w-12 h-12 bg-emerald-100 border border-emerald-300 rounded-full flex items-center justify-center mx-auto text-emerald-600 shadow-sm">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h4 className="text-base font-black text-[#0F172A]">
                  Transaksi RECEIVE Berhasil!
                </h4>
                <p className="text-xs text-[#475569] max-w-md mx-auto">
                  Tabung telah resmi diterima dari Vendor dan dicatat ke dalam database inventaris warehouse dengan status <strong className={successResult.cylinder.currentStatus === 'EMPTY' ? 'text-amber-700 font-bold' : 'text-emerald-700 font-bold'}>{successResult.cylinder.currentStatus || 'AVAILABLE'}</strong>.
                </p>
              </div>

              {/* Confirmation Key Details Card */}
              <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl p-3.5 space-y-3">
                {/* Cylinder ID & Number */}
                <div className="flex items-center justify-between pb-2.5 border-b border-[#CBD5E1]">
                  <div>
                    <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
                      Cylinder ID
                    </span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-base font-mono font-black text-[#2563EB]">
                        {successResult.cylinder.cylinderId}
                      </span>
                      <button
                        onClick={() => copyToClipboard(successResult.cylinder.cylinderId)}
                        className="p-1 text-[#64748B] hover:text-[#0F172A] rounded hover:bg-[#E2E8F0] transition"
                        title="Salin Cylinder ID"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {copiedId && (
                        <span className="text-[10px] text-emerald-600 font-medium">Tersalin!</span>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider block">
                      No. Tabung Fisik
                    </span>
                    <span className="text-sm font-mono font-bold text-[#0F172A]">
                      {successResult.cylinder.cylinderNumber}
                    </span>
                  </div>
                </div>

                {/* Current Location & Status */}
                <div className="grid grid-cols-2 gap-3 py-0.5">
                  <div>
                    <span className="text-[11px] text-[#64748B] flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#2563EB]" /> Current Location
                    </span>
                    <span className="font-bold text-xs text-[#0F172A] block mt-0.5">
                      Warehouse {successResult.cylinder.currentWarehouse}
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      {successResult.cylinder.locationDetail || 'Main Storage Rack'}
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] text-[#64748B] flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Current Status
                    </span>
                    <span className={`inline-block mt-1 px-2 py-0.5 rounded font-bold text-[11px] ${
                      successResult.cylinder.currentStatus === 'EMPTY'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}>
                      {successResult.cylinder.currentStatus || 'AVAILABLE'}
                    </span>
                  </div>
                </div>

                {/* Vendor & Document No */}
                <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#CBD5E1] text-xs">
                  <div>
                    <span className="text-[#64748B] block text-[10px]">Vendor Pengirim:</span>
                    <span className="font-semibold text-[#0F172A] truncate block">
                      {successResult.transaction.vendorName || successResult.transaction.vendorId || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px]">No. Dokumen / DO:</span>
                    <span className="font-mono font-semibold text-[#0F172A] truncate block">
                      {successResult.transaction.documentNumber || '-'}
                    </span>
                  </div>
                </div>

                {/* Gas & Size */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[#64748B] block text-[10px]">Jenis Gas:</span>
                    <span className="font-semibold text-[#2563EB]">
                      {successResult.cylinder.gasType}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[10px]">Kapasitas / Ukuran:</span>
                    <span className="font-semibold text-[#0F172A]">
                      {successResult.cylinder.cylinderSize || successResult.cylinder.capacity}
                    </span>
                  </div>
                </div>

                {/* Atomic Ledger Details */}
                <div className="pt-2 border-t border-[#CBD5E1] flex items-center justify-between text-[10px] text-[#64748B]">
                  <span>History: <strong className="text-[#0F172A]">VENDOR → WAREHOUSE</strong></span>
                  <span className="font-mono text-[#64748B]">
                    {successResult.auditLog.logId}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                {onViewQrCode && (
                  <button
                    type="button"
                    onClick={() => {
                      onViewQrCode(successResult.cylinder);
                      handleCloseModal();
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#2563EB] font-semibold text-xs border border-[#CBD5E1] flex items-center justify-center gap-1.5 transition"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#2563EB]" />
                    Cetak / Tampilkan QR Code
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleReceiveAnother}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-semibold text-xs shadow-md flex items-center justify-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Terima Tabung Lain (Input Baru)
                </button>

                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="py-2 px-4 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#475569] font-semibold text-xs border border-[#CBD5E1] transition text-center"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : (
            /* ------------------------------------------------------------- */
            /* TRANSACTION RECEIVE FORM (2-Column Grid as Requested)         */
            /* ------------------------------------------------------------- */
            <form onSubmit={handleSubmit} id="receive-form" className="space-y-3.5">
              {/* Grid 2 Columns for Form Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Baris 1: Tanggal Penerimaan */}
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                    Tanggal Penerimaan (Date) <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={transactionDate}
                    onChange={(e) => setTransactionDate(e.target.value)}
                    className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                  />
                </div>

                {/* Baris 1: Warehouse Penerima */}
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                    Warehouse Penerima <span className="text-[#DC2626]">*</span>
                  </label>
                  <select
                    value={warehouse}
                    onChange={(e) => setWarehouse(e.target.value as Warehouse)}
                    className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                  >
                    <option value="IDMG">IDMG - Central Inventory Warehouse</option>
                    <option value="LBCT">LBCT - Offshore Staging Hub</option>
                    <option value="SPCT">SPCT - Port Yard & Maintenance</option>
                  </select>
                </div>

                {/* Baris 2: Vendor Pengirim */}
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-emerald-600" />
                    Vendor Pengirim <span className="text-[#DC2626]">*</span>
                  </label>
                  <select
                    value={vendorId}
                    onChange={(e) => handleVendorSelect(e.target.value)}
                    className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                  >
                    {vendorsList
                      .filter((v) => v.status === 'ACTIVE' || (v.status === undefined && v.isActive !== false))
                      .map((v) => (
                        <option key={v.vendorId} value={v.vendorId}>
                          {v.vendorName} ({v.vendorCode || v.vendorId})
                        </option>
                      ))}
                    <option value="CUSTOM">+ Vendor Lainnya (Input Manual)</option>
                  </select>

                  {vendorId === 'CUSTOM' && (
                    <input
                      type="text"
                      required
                      placeholder="Masukkan nama vendor pengirim..."
                      value={customVendor}
                      onChange={(e) => {
                        setCustomVendor(e.target.value);
                        setVendorName(e.target.value);
                      }}
                      className="mt-1.5 w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                    />
                  )}
                </div>

                {/* Baris 2: Document Number / Surat Jalan */}
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 text-amber-600" />
                    Document Number / Surat Jalan <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: DO/SMT/2026/10/881"
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value)}
                    className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-mono"
                  />
                </div>
              </div>

              {/* Baris 3: Input Banyak Sekaligus (No. Barcode Tabung & SN Tabung Saling Berhubungan) */}
              <div className="bg-slate-50 border border-[#CBD5E1] rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                    <PackagePlus className="w-4 h-4 text-[#2563EB]" />
                    <span>Identifikasi Tabung (Barcode & SN Tabung) — Input Sekaligus</span>
                    <span className="text-[#DC2626]">*</span>
                  </label>
                  <span className="text-[10px] text-[#2563EB] font-bold bg-blue-100/80 px-2.5 py-0.5 rounded-full border border-blue-200">
                    {parsedCylinderNumbersCount} Tabung Terdeteksi
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Kolom Kiri: Nomor Tabung / Barcode */}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1 flex items-center justify-between">
                      <span>1. No. Barcode / No. Tabung <span className="text-[#DC2626]">*</span></span>
                      <span className="text-[10px] text-[#64748B] font-mono">(1 per baris)</span>
                    </label>
                    <textarea
                      required
                      rows={4}
                      placeholder="Contoh:&#10;CYL-OX-101&#10;CYL-OX-102&#10;CYL-OX-103"
                      value={cylinderNumbersInput}
                      onChange={(e) => setCylinderNumbersInput(e.target.value)}
                      className="w-full bg-white border border-[#CBD5E1] rounded-xl p-2.5 text-xs text-[#0F172A] font-mono focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] placeholder:text-[#94A3B8]"
                    />
                  </div>

                  {/* Kolom Kanan: SN Tabung / Serial Number */}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155] mb-1 flex items-center justify-between">
                      <span>2. SN Tabung (Serial Number)</span>
                      <span className="text-[10px] text-[#64748B] font-mono">(sejajar per baris)</span>
                    </label>
                    <textarea
                      rows={4}
                      placeholder="Contoh (Sejajar baris):&#10;SN-88001&#10;SN-88002&#10;SN-88003"
                      value={serialNumbersInput}
                      onChange={(e) => setSerialNumbersInput(e.target.value)}
                      className="w-full bg-white border border-[#CBD5E1] rounded-xl p-2.5 text-xs text-[#0F172A] font-mono focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] placeholder:text-[#94A3B8]"
                    />
                  </div>
                </div>

                {/* Live Row Preview Indicator */}
                {parsedCylinderItems.length > 0 && (
                  <div className="pt-2 border-t border-[#CBD5E1]/70 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#334155] flex items-center justify-between">
                      <span>Preview Relasi No. Barcode ↔ SN Tabung:</span>
                      <span className="text-[10px] font-normal text-[#64748B]">Sesuai urutan baris di atas</span>
                    </div>
                    <div className="max-h-24 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                      {parsedCylinderItems.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-[11px] bg-white px-2.5 py-1 rounded-lg border border-[#E2E8F0] font-mono"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-5 text-[10px] font-bold text-[#64748B] text-right">{idx + 1}.</span>
                            <span className="font-bold text-[#0F172A]">{item.cylinderNumber}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <ArrowRight className="w-3 h-3 text-[#2563EB]" />
                            <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              SN: {item.serialNumber || '(Tanpa SN)'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-[10px] text-[#64748B] leading-normal">
                  💡 <strong>Petunjuk:</strong> Anda dapat mengetik No Tabung dan SN Tabung pada 2 kotak terpisah di atas (satu per baris). Atau paste langsung dari Excel format: <code className="bg-white px-1 py-0.5 rounded border text-[#0F172A]">CYL-01, SN-01</code> pada kotak kiri.
                </p>
              </div>

              {/* Baris 4: Jenis Gas & Ukuran Tabung */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Jenis Gas (Gas Type) <span className="text-[#DC2626]">*</span>
                  </label>
                  <select
                    value={gasType}
                    onChange={(e) => setGasType(e.target.value)}
                    className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  >
                    {commonGases.map((gas) => (
                      <option key={gas} value={gas}>
                        {gas}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[#0F172A]">
                      Ukuran Tabung (Size) <span className="text-[#DC2626]">*</span>
                    </label>
                  </div>
                  <select
                    value={cylinderSize}
                    onChange={(e) => setCylinderSize(e.target.value)}
                    className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  >
                    {activeSizes.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Status Tabung Diterima (AVAILABLE vs EMPTY) */}
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#2563EB]" />
                  Status Tabung saat Diterima (Receive Status) <span className="text-[#DC2626]">*</span>
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setReceiveStatus('AVAILABLE')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                      receiveStatus === 'AVAILABLE'
                        ? 'bg-emerald-50/90 border-emerald-500 ring-1 ring-emerald-500 shadow-xs'
                        : 'bg-white border-[#CBD5E1] hover:border-slate-400'
                    }`}
                  >
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition ${
                        receiveStatus === 'AVAILABLE'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300'
                      }`}
                    >
                      {receiveStatus === 'AVAILABLE' && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 font-extrabold">
                          AVAILABLE
                        </span>
                        <span>Tabung Berisi (Full / Ready)</span>
                      </div>
                      <p className="text-[10px] text-[#64748B] mt-0.5">
                        Tabung berisi gas penuh, siap diterbitkan atau dipakai oleh departemen/unit.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReceiveStatus('EMPTY')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                      receiveStatus === 'EMPTY'
                        ? 'bg-amber-50/90 border-amber-500 ring-1 ring-amber-500 shadow-xs'
                        : 'bg-white border-[#CBD5E1] hover:border-slate-400'
                    }`}
                  >
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition ${
                        receiveStatus === 'EMPTY'
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-slate-300'
                      }`}
                    >
                      {receiveStatus === 'EMPTY' && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 font-extrabold">
                          EMPTY
                        </span>
                        <span>Tabung Kosong (Empty)</span>
                      </div>
                      <p className="text-[10px] text-[#64748B] mt-0.5">
                        Tabung diterima dalam keadaan kosong (siap diisi ulang atau proses pemeliharaan).
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Location Detail */}
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                  Detail Lokasi Penyimpanan di Warehouse
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Rack A-1, Pallet Bay B, Outdoor Staging Zone"
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {/* Photo Upload */}
              <CylinderPhotoUploader
                cylinderNumber={cylinderNumbersInput.split(/[\n,\s;]+/)[0] || documentNumber || 'TEMP-RECEIVE'}
                photoType="RECEIVE"
                existingPhotoUrl={photoUrl}
                label="Foto Dokumentasi Penerimaan Tabung / Segel Valve"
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
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Catatan Penerimaan (Notes)
                </label>
                <textarea
                  rows={2}
                  placeholder="Catatan kondisi fisik, segel penutup, nomor lot batch, atau instruksi handling..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] placeholder-[#94A3B8] resize-none"
                />
              </div>
            </form>
          )}
        </div>

        {/* Modal Footer (Sticky Footer for Form Actions) */}
        {!successResult && (
          <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleCloseModal}
              className="px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-xs font-medium text-[#475569] transition"
            >
              Batal
            </button>
            <button
              type="submit"
              form="receive-form"
              disabled={isSubmitting || !!duplicateWarning}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-xs font-bold text-white shadow-md flex items-center gap-2 transition"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Menyimpan Transaksi...
                </>
              ) : (
                <>
                  <PackagePlus className="w-3.5 h-3.5" />
                  Simpan Transaksi RECEIVE
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Bulk Excel Import Modal */}
      <ReceiveExcelImportModal
        isOpen={isExcelImportOpen}
        onClose={() => setIsExcelImportOpen(false)}
        onSuccess={() => {
          setIsExcelImportOpen(false);
          onSuccess();
          handleCloseModal();
        }}
        vendors={vendorsList}
      />
    </div>
  );
};
