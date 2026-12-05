import React, { useEffect, useState } from 'react';
import { Cylinder, Transaction, calculateAging, CylinderPhotoMetadata, VendorModel } from '../types';
import { getCylinderHistory } from '../services/cylinderService';
import { getCylinderPhotos } from '../services/storageService';
import { getVendors, cancelReceiveCylinder } from '../services/cylinderDbService';
import { isCylinderBlockedBySafetyHold } from '../services/inspectionService';
import { getVendorName } from '../utils/vendorUtils';
import {
  isCancellationTransaction,
  getCancellationLabel,
  getCancellationReason,
} from '../utils/cancellationUtils';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from './StatusBadge';
import { AgingBadge } from './AgingBadge';
import QRCode from 'qrcode';
import {
  X,
  MapPin,
  User,
  HardHat,
  Clock,
  History,
  QrCode,
  Download,
  AlertTriangle,
  Building2,
  FileText,
  Calendar,
  Edit3,
  Image as ImageIcon,
  ExternalLink,
  PlayCircle,
  RotateCcw,
  Truck,
  ShieldCheck,
  ShieldAlert,
  Flame,
  Printer,
  Copy,
  Check,
  CheckCircle2,
  Sliders,
  Ban,
  Video,
} from 'lucide-react';

interface Props {
  cylinder: Cylinder | null;
  onClose: () => void;
  onOpenTransaction?: (cylinder: Cylinder, type?: any) => void;
  onOpenIssueModal?: (cylinder: Cylinder) => void;
  onOpenReturnModal?: (cylinder: Cylinder) => void;
  onOpenTransferModal?: (cylinder: Cylinder, mode?: 'DISPATCH' | 'RECEIVE') => void;
  onOpenHistoryModal?: (cylinder: Cylinder) => void;
  onOpenQrCode?: (cylinder: Cylinder) => void;
  onOpenEdit?: (cylinder: Cylinder) => void;
  onOpenAdjustStatus?: (cylinder: Cylinder) => void;
  onPreviewPhoto?: (url: string, title: string) => void;
  onOpenLiveInspection?: (cylinder: Cylinder) => void;
  vendors?: VendorModel[];
}

export const CylinderDetailModal: React.FC<Props> = ({
  cylinder,
  onClose,
  onOpenTransaction,
  onOpenIssueModal,
  onOpenReturnModal,
  onOpenTransferModal,
  onOpenHistoryModal,
  onOpenQrCode,
  onOpenEdit,
  onOpenAdjustStatus,
  onPreviewPhoto,
  onOpenLiveInspection,
  vendors: externalVendors,
}) => {
  const { currentRole, userProfile } = useAuth();

  const [history, setHistory] = useState<Transaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [photos, setPhotos] = useState<CylinderPhotoMetadata[]>([]);
  const [copiedId, setCopiedId] = useState(false);
  const [actionAlert, setActionAlert] = useState<{ type: 'ERROR' | 'INFO'; message: string } | null>(null);
  const [internalVendors, setInternalVendors] = useState<VendorModel[]>([]);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const handleExecuteCancelReceive = async () => {
    if (!cancelReason.trim()) {
      setCancelError('Alasan pembatalan (Cancel Receive) wajib diisi.');
      return;
    }
    try {
      setIsCancelling(true);
      setCancelError(null);
      await cancelReceiveCylinder(cylinderId, cancelReason.trim(), {
        uid: userProfile?.uid || 'user',
        email: userProfile?.email || 'storeman@company.com',
        displayName: userProfile?.displayName || 'Storeman',
        role: currentRole,
      });
      setIsCancelling(false);
      setIsCancelModalOpen(false);
      onClose();
    } catch (err: any) {
      console.error('Cancel receive error:', err);
      setCancelError(err?.message || 'Gagal membatalkan penerimaan.');
      setIsCancelling(false);
    }
  };

  useEffect(() => {
    if (!externalVendors || externalVendors.length === 0) {
      getVendors()
        .then((list) => {
          if (list && list.length > 0) setInternalVendors(list);
        })
        .catch(() => {});
    }
  }, [externalVendors]);

  const allVendors = (externalVendors && externalVendors.length > 0) ? externalVendors : internalVendors;

  const cylinderId = cylinder?.cylinderId || cylinder?.id || cylinder?.cylinderNumber || '';

  useEffect(() => {
    if (!cylinder) {
      setActionAlert(null);
      return;
    }

    setActionAlert(null);

    // Load QR Code based on unique Cylinder ID
    QRCode.toDataURL(
      cylinderId,
      {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      },
      (err, url) => {
        if (!err && url) {
          setQrDataUrl(url);
        }
      }
    );

    // Load photos from Firebase Storage metadata
    getCylinderPhotos(cylinder.cylinderNumber)
      .then((p) => setPhotos(p))
      .catch((err) => console.warn('Could not load photos:', err));

    // Fetch complete movement history
    setLoadingHistory(true);
    getCylinderHistory(cylinder.cylinderNumber)
      .then((records) => {
        setHistory(records || []);
      })
      .catch((err) => {
        console.error('Error fetching cylinder history:', err);
      })
      .finally(() => {
        setLoadingHistory(false);
      });
  }, [cylinder, cylinderId]);

  if (!cylinder) return null;

  const currentStatus = cylinder.currentStatus || cylinder.status || 'AVAILABLE';
  const aging = calculateAging(cylinder.holdingStartDate || cylinder.statusChangedAt);

  // Vendor resolution: check vendorId against master vendors or cylinder.vendorName
  const resolvedVendorName = getVendorName(cylinder.vendorId, cylinder.vendorName, allVendors);

  const matchedVendor = cylinder.vendorId
    ? allVendors.find(
        (v) =>
          v.vendorId === cylinder.vendorId ||
          (v.vendorCode && v.vendorCode.toUpperCase() === cylinder.vendorId?.toUpperCase())
      )
    : null;

  const resolvedVendorCode = cylinder.vendorId || matchedVendor?.vendorCode || matchedVendor?.vendorId;

  const handleCopyId = () => {
    navigator.clipboard.writeText(cylinderId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const safetyHoldCheck = isCylinderBlockedBySafetyHold(cylinder);

  // =========================================================================
  // AUTHORIZATION & VALIDATION CHECKS FOR OPERATIONAL ACTIONS
  // =========================================================================

  const validateAndHandleIssue = () => {
    setActionAlert(null);

    if (safetyHoldCheck.blocked) {
      setActionAlert({
        type: 'ERROR',
        message:
          safetyHoldCheck.reason ||
          `SAFETY HOLD AKTIF: Tabung ${cylinder.cylinderNumber} diblokir hingga verifikasi fisik oleh Supervisor selesai.`,
      });
      return;
    }

    if (currentRole === 'SUPERVISOR') {
      setActionAlert({
        type: 'ERROR',
        message: 'Akses Dibatasi: Role Supervisor hanya memiliki hak akses pemantauan (Read-Only) dan approval.',
      });
      return;
    }

    if (currentStatus === 'IN_USE') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Tabung ${cylinder.cylinderNumber} sedang digunakan (IN_USE)${
          cylinder.currentPIC || cylinder.currentUser ? ` oleh ${cylinder.currentPIC || cylinder.currentUser}` : ''
        }${cylinder.currentEquipment ? ` di unit ${cylinder.currentEquipment}` : ''}. Tidak boleh issue tabung yang sedang digunakan!`,
      });
      return;
    }

    if (currentStatus === 'TRANSFER') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Tabung ${cylinder.cylinderNumber} sedang dalam status TRANSFER antar-gudang. Selesaikan penerimaan di gudang tujuan terlebih dahulu.`,
      });
      return;
    }

    if (currentStatus === 'DAMAGED') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Tabung ${cylinder.cylinderNumber} berstatus DAMAGED (Rusak). Harus melalui perbaikan dan uji kelayakan sebelum dapat di-issue.`,
      });
      return;
    }

    if (currentStatus !== 'AVAILABLE') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Status tabung adalah "${currentStatus}". Hanya tabung dengan status AVAILABLE yang dapat dikeluarkan untuk pemakaian.`,
      });
      return;
    }

    if (
      currentRole === 'STOREMAN' &&
      userProfile?.assignedWarehouse &&
      userProfile.assignedWarehouse !== 'ALL' &&
      userProfile.assignedWarehouse !== cylinder.currentWarehouse
    ) {
      setActionAlert({
        type: 'ERROR',
        message: `Akses Gudang Ditolak: Anda bertugas di Warehouse ${userProfile.assignedWarehouse}, sedangkan tabung ini berada di Warehouse ${cylinder.currentWarehouse}.`,
      });
      return;
    }

    onClose();
    if (onOpenIssueModal) {
      onOpenIssueModal(cylinder);
    } else if (onOpenTransaction) {
      onOpenTransaction(cylinder, 'ISSUE');
    }
  };

  const validateAndHandleReturn = () => {
    setActionAlert(null);

    if (currentRole === 'SUPERVISOR') {
      setActionAlert({
        type: 'ERROR',
        message: 'Akses Dibatasi: Role Supervisor hanya memiliki hak akses pemantauan (Read-Only) dan approval.',
      });
      return;
    }

    if (currentStatus === 'AVAILABLE') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Tabung ${cylinder.cylinderNumber} saat ini sudah berstatus "AVAILABLE" di gudang. Transaksi RETURN hanya berlaku untuk tabung yang sedang dipakai (IN_USE).`,
      });
      return;
    }

    if (currentStatus === 'TRANSFER') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Tabung sedang dalam status TRANSFER. Selesaikan proses penerimaan di gudang tujuan.`,
      });
      return;
    }

    onClose();
    if (onOpenReturnModal) {
      onOpenReturnModal(cylinder);
    } else if (onOpenTransaction) {
      onOpenTransaction(cylinder, 'RETURN');
    }
  };

  const validateAndHandleTransfer = () => {
    setActionAlert(null);

    if (safetyHoldCheck.blocked) {
      setActionAlert({
        type: 'ERROR',
        message:
          safetyHoldCheck.reason ||
          `SAFETY HOLD AKTIF: Tabung ${cylinder.cylinderNumber} tidak boleh ditransfer antar-gudang sebelum verifikasi Supervisor.`,
      });
      return;
    }

    if (currentRole === 'SUPERVISOR') {
      setActionAlert({
        type: 'ERROR',
        message: 'Akses Dibatasi: Role Supervisor hanya memiliki hak akses pemantauan (Read-Only) dan approval.',
      });
      return;
    }

    if (currentStatus === 'IN_USE') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Tabung ${cylinder.cylinderNumber} sedang digunakan (IN_USE). Harus di-Return ke gudang terlebih dahulu sebelum dapat ditransfer antar-warehouse.`,
      });
      return;
    }

    if (currentStatus === 'DAMAGED') {
      setActionAlert({
        type: 'ERROR',
        message: `Validasi Gagal: Tabung ${cylinder.cylinderNumber} berstatus DAMAGED. Tabung rusak tidak dapat ditransfer antar-gudang.`,
      });
      return;
    }

    if (
      currentStatus === 'AVAILABLE' &&
      currentRole === 'STOREMAN' &&
      userProfile?.assignedWarehouse &&
      userProfile.assignedWarehouse !== 'ALL' &&
      userProfile.assignedWarehouse !== cylinder.currentWarehouse
    ) {
      setActionAlert({
        type: 'ERROR',
        message: `Akses Ditolak: Anda bertugas di Warehouse ${userProfile.assignedWarehouse}. Tidak dapat melakukan pengiriman transfer dari Warehouse ${cylinder.currentWarehouse}.`,
      });
      return;
    }

    onClose();
    if (onOpenTransferModal) {
      const mode = currentStatus === 'TRANSFER' ? 'RECEIVE' : 'DISPATCH';
      onOpenTransferModal(cylinder, mode);
    } else if (onOpenTransaction) {
      onOpenTransaction(cylinder, currentStatus === 'TRANSFER' ? 'RECEIVE_TRANSFER' : 'TRANSFER');
    }
  };

  const handleOpenHistory = () => {
    setActionAlert(null);
    onClose();
    if (onOpenHistoryModal) {
      onOpenHistoryModal(cylinder);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-[1100px] max-h-[calc(100dvh-32px)] shadow-2xl overflow-hidden flex flex-col my-auto text-[#0F172A]">
        
        {/* ========================================================= */}
        {/* MODAL HEADER: CYLINDER NUMBER & STATUS                    */}
        {/* ========================================================= */}
        <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 sm:p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[#2563EB] shrink-0">
              <QrCode className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-[#0F172A] font-mono tracking-wide">
                  {cylinder.cylinderNumber}
                </h2>
                <StatusBadge status={currentStatus} cylinder={cylinder} />
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                {cylinder.gasType} • Kapasitas {cylinder.cylinderSize || cylinder.capacity || '-'} • Warehouse {cylinder.currentWarehouse}
                {resolvedVendorName && (
                  <> • Vendor: <strong className="text-purple-700">{resolvedVendorName}</strong>{resolvedVendorCode ? ` (${resolvedVendorCode})` : ''}</>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenLiveInspection && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLiveInspection(cylinder);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition"
                title="Buka Live Camera AI Safety Inspection (Tanpa Simpan Foto Permanen)"
              >
                <Video className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Live AI Inspect</span>
              </button>
            )}

            {onOpenQrCode && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQrCode(cylinder);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] text-[#2563EB] text-xs font-semibold border border-[#CBD5E1] transition"
                title="Tampilkan & Cetak Label QR Code"
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cetak QR</span>
              </button>
            )}

            {onOpenAdjustStatus && currentRole === 'ADMIN' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdjustStatus(cylinder);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold border border-amber-300 transition shadow-xs"
                title="Admin Adjust Status"
              >
                <Sliders className="w-3.5 h-3.5 text-amber-600" />
                <span className="hidden sm:inline">Adjust Status</span>
              </button>
            )}

            {onOpenEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenEdit(cylinder);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] text-[#334155] text-xs font-semibold border border-[#CBD5E1] transition"
                title="Edit Data Tabung"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Edit Data</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A] border border-[#CBD5E1] transition"
              title="Tutup Modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* MODAL BODY                                                */}
        {/* ========================================================= */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 bg-[#F8FAFC]">
          
          {/* Validation / Authorization Alert Banner */}
          {actionAlert && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                actionAlert.type === 'ERROR'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold block uppercase tracking-wider text-[10px] text-rose-800">
                  Validasi & Otorisasi Transaksi
                </span>
                <p className="leading-relaxed">{actionAlert.message}</p>
              </div>
            </div>
          )}

          {/* Safety HOLD Warning Banner */}
          {safetyHoldCheck.blocked && (
            <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-rose-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-extrabold text-rose-800 uppercase tracking-wider block">
                    SAFETY HOLD AKTIF — TRANSAKSI DIBLOKIR
                    {cylinder.latestRiskLevel ? ` (${cylinder.latestRiskLevel})` : ''}
                  </span>
                  <p className="text-rose-900 leading-relaxed">
                    {cylinder.safetyHoldReason ||
                      safetyHoldCheck.reason ||
                      'Tabung ditahan untuk pemeriksaan fisik dan keputusan Supervisor.'}
                  </p>
                  {cylinder.latestInspectionAt && (
                    <p className="text-[11px] text-rose-700 font-medium">
                      Waktu inspeksi terakhir: {new Date(cylinder.latestInspectionAt).toLocaleString('id-ID')}
                    </p>
                  )}
                </div>
              </div>
              {onOpenLiveInspection && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLiveInspection(cylinder);
                  }}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition"
                >
                  Buka Review / Inspeksi
                </button>
              )}
            </div>
          )}

          {/* Overdue Alert banner if >90 days */}
          {aging.category === 'OVERDUE' && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 animate-pulse" />
              <div>
                <span className="font-bold text-amber-900 uppercase">Warning Overdue &gt;90 Hari:</span>{' '}
                Tabung ini telah berada dalam status {currentStatus} selama {aging.days} hari. Harap prioritaskan penarikan kembali ke gudang.
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* PRIMARY DETAIL CARD: REQ. CYLINDER INFO                   */}
          {/* ========================================================= */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#CBD5E1] space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
              <div className="space-y-1">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider block">
                  Informasi Utama Tabung (Scanned Cylinder)
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xl sm:text-2xl font-black font-mono text-[#2563EB] tracking-wider">
                    {cylinder.cylinderNumber}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="p-1 rounded bg-white border border-[#CBD5E1] text-[#64748B] hover:text-[#2563EB] transition"
                    title="Salin Cylinder Number"
                  >
                    {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="text-[11px] text-[#64748B] font-mono">
                  ID: <span className="text-[#0F172A] font-semibold">{cylinderId}</span>
                </div>
              </div>

              {/* Status & Aging Badges */}
              <div className="flex flex-col items-end gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#64748B] uppercase font-semibold">Status:</span>
                  <StatusBadge status={currentStatus} />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[#64748B] uppercase font-semibold">Aging:</span>
                  <AgingBadge statusChangedAt={cylinder.holdingStartDate || cylinder.statusChangedAt} size="sm" />
                </div>
              </div>
            </div>

            {/* 6 Core Fields Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              {/* 1. Cylinder Number & Serial Number */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-1">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider flex items-center justify-between">
                  <span>No. Barcode / No. Tabung</span>
                  <span className="font-mono text-[9px] text-[#2563EB]">ID: {cylinderId}</span>
                </span>
                <div className="flex items-center justify-between">
                  <div className="text-base sm:text-lg font-black font-mono text-[#2563EB] tracking-wider">
                    {cylinder.cylinderNumber}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="p-1 rounded bg-white border border-[#CBD5E1] text-[#64748B] hover:text-[#2563EB] transition"
                    title="Salin Nomor Tabung"
                  >
                    {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="text-[11px] text-[#334155] font-semibold flex items-center gap-1 mt-1">
                  <span>SN Tabung:</span>
                  <span className="font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    {cylinder.serialNumber || cylinder.snNumber || '(Tidak Ada)'}
                  </span>
                </div>
              </div>

              {/* 2. Gas Type */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-1">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider flex items-center gap-1">
                  <Flame className="w-3 h-3 text-[#2563EB]" />
                  <span>Gas Type</span>
                </span>
                <div className="text-base sm:text-lg font-bold text-[#0F172A] truncate">
                  {cylinder.gasType}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Kapasitas: <strong className="text-[#0F172A]">{cylinder.cylinderSize || cylinder.capacity || '-'}</strong>
                </div>
              </div>

              {/* 3. Vendor */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-1">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-[#7C3AED]" />
                  <span>Vendor</span>
                </span>
                <div className="text-base sm:text-lg font-bold text-[#7C3AED] leading-snug break-words" title={resolvedVendorName || '-'}>
                  {resolvedVendorName ? resolvedVendorName : (cylinder.vendorId ? cylinder.vendorId : 'Milik Internal')}
                </div>
                <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-1.5">
                  {resolvedVendorCode && resolvedVendorName !== resolvedVendorCode ? (
                    <>
                      <span className="font-mono font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                        Kode: {resolvedVendorCode}
                      </span>
                      <span>• Rekanan Pengisian Gas</span>
                    </>
                  ) : cylinder.vendorId ? (
                    'Rekanan pengisian gas ke-3'
                  ) : (
                    'Aset milik perusahaan'
                  )}
                </div>
              </div>

              {/* 4. Location */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-1">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#2563EB]" />
                  <span>Location</span>
                </span>
                <div className="text-base sm:text-lg font-bold text-[#0F172A] flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200 font-mono text-xs">
                    WH {cylinder.currentWarehouse}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B] truncate" title={cylinder.locationDetail || cylinder.currentLocationDetail}>
                  Rak / Bay: {cylinder.locationDetail || cylinder.currentLocationDetail || 'Main Storage Rack'}
                </div>
              </div>

              {/* 5. Status */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-1">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-[#16A34A]" />
                  <span>Status</span>
                </span>
                <div className="pt-0.5">
                  <StatusBadge status={currentStatus} size="sm" />
                </div>
                <div className="text-[11px] text-[#64748B] truncate">
                  {currentStatus === 'AVAILABLE' && 'Tersedia di gudang'}
                  {currentStatus === 'IN_USE' && 'Sedang digunakan di unit'}
                  {currentStatus === 'TRANSFER' && 'Dalam ekspedisi antar-gudang'}
                  {currentStatus === 'DAMAGED' && 'Kondisi rusak / perbaikan'}
                </div>
              </div>

              {/* 6. Aging */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] space-y-1">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#D97706]" />
                  <span>Aging</span>
                </span>
                <div className="pt-0.5">
                  <AgingBadge statusChangedAt={cylinder.holdingStartDate || cylinder.statusChangedAt} size="sm" />
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Durasi: <strong className="text-[#0F172A]">{aging.days} hari</strong> ({aging.category})
                </div>
              </div>
            </div>

            {/* In-Use Dynamic Context */}
            {currentStatus === 'IN_USE' && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs space-y-1.5 text-[#0F172A]">
                <div className="text-[11px] font-bold text-[#2563EB] uppercase tracking-wider flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Sedang Digunakan Oleh:</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#0F172A]">
                  <div>
                    <span className="text-[#64748B] text-[11px]">PIC Pemakai:</span>{' '}
                    <strong className="text-[#2563EB]">{cylinder.currentUser || cylinder.currentPIC || '-'}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] text-[11px]">Unit / Mesin:</span>{' '}
                    <strong className="text-[#D97706]">{cylinder.currentEquipment || '-'}</strong>
                  </div>
                  {cylinder.currentDepartment && (
                    <div>
                      <span className="text-[#64748B] text-[11px]">Departemen:</span>{' '}
                      <span className="text-[#0F172A]">{cylinder.currentDepartment}</span>
                    </div>
                  )}
                  {cylinder.currentPurpose && (
                    <div>
                      <span className="text-[#64748B] text-[11px]">Tujuan:</span>{' '}
                      <span className="text-[#334155] italic">{cylinder.currentPurpose}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ========================================================= */}
          {/* PRIMARY ACTION BUTTONS REQUIRED BY USER:                  */}
          {/* ========================================================= */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#CBD5E1] space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                <span>Aksi Transaksi Operasional (Role & Status Validated)</span>
              </h3>
              <span className="text-[10px] text-[#64748B] font-mono">
                Role Anda: <strong className="text-[#2563EB]">{currentRole}</strong>
                {userProfile?.assignedWarehouse ? ` (WH ${userProfile.assignedWarehouse})` : ''}
              </span>
            </div>

            {/* Action Buttons Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {/* 1. [ ISSUE ] BUTTON */}
              <button
                type="button"
                onClick={validateAndHandleIssue}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition text-center shadow-xs ${
                  currentStatus === 'AVAILABLE' && !safetyHoldCheck.blocked
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-500 hover:shadow-amber-500/20 active:scale-95'
                    : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#64748B]'
                }`}
                title="Transaksi Pengeluaran Tabung (ISSUE: WAREHOUSE → IN USE)"
              >
                <div className={`p-2 rounded-lg ${currentStatus === 'AVAILABLE' && !safetyHoldCheck.blocked ? 'bg-amber-700/60' : 'bg-[#E2E8F0]'}`}>
                  <PlayCircle className={`w-5 h-5 ${currentStatus === 'AVAILABLE' && !safetyHoldCheck.blocked ? 'text-white' : 'text-[#64748B]'}`} />
                </div>
                <span className="font-bold text-xs uppercase tracking-wider">ISSUE</span>
                <span className="text-[10px] opacity-80">Pengeluaran Tabung</span>
              </button>

              {/* 2. [ RETURN ] BUTTON */}
              <button
                type="button"
                onClick={validateAndHandleReturn}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition text-center shadow-xs ${
                  currentStatus === 'IN_USE'
                    ? 'bg-teal-600 hover:bg-teal-500 text-white border-teal-500 hover:shadow-teal-500/20 active:scale-95'
                    : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#64748B]'
                }`}
                title="Transaksi Pengembalian Tabung (RETURN: IN USE → WAREHOUSE)"
              >
                <div className={`p-2 rounded-lg ${currentStatus === 'IN_USE' ? 'bg-teal-700/60' : 'bg-[#E2E8F0]'}`}>
                  <RotateCcw className={`w-5 h-5 ${currentStatus === 'IN_USE' ? 'text-white' : 'text-[#64748B]'}`} />
                </div>
                <span className="font-bold text-xs uppercase tracking-wider">RETURN</span>
                <span className="text-[10px] opacity-80">Pengembalian Tabung</span>
              </button>

              {/* 3. [ TRANSFER ] BUTTON */}
              <button
                type="button"
                onClick={validateAndHandleTransfer}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition text-center shadow-xs ${
                  (currentStatus === 'AVAILABLE' || currentStatus === 'TRANSFER') && !safetyHoldCheck.blocked
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500 hover:shadow-indigo-500/20 active:scale-95'
                    : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#64748B]'
                }`}
                title="Transaksi Mutasi Antar-Gudang (TRANSFER: IDMG ⇄ LBCT ⇄ SPCT)"
              >
                <div className={`p-2 rounded-lg ${(currentStatus === 'AVAILABLE' || currentStatus === 'TRANSFER') && !safetyHoldCheck.blocked ? 'bg-indigo-700/60' : 'bg-[#E2E8F0]'}`}>
                  <Truck className={`w-5 h-5 ${(currentStatus === 'AVAILABLE' || currentStatus === 'TRANSFER') && !safetyHoldCheck.blocked ? 'text-white' : 'text-[#64748B]'}`} />
                </div>
                <span className="font-bold text-xs uppercase tracking-wider">TRANSFER</span>
                <span className="text-[10px] opacity-80">
                  {currentStatus === 'TRANSFER' ? 'Terima di Gudang' : 'Kirim Antar-Gudang'}
                </span>
              </button>

              {/* 4. [ HISTORY ] BUTTON */}
              <button
                type="button"
                onClick={handleOpenHistory}
                className="p-3 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 flex flex-col items-center justify-center gap-1.5 transition text-center shadow-xs active:scale-95"
                title="Buka Alur Pergerakan & Riwayat Mutasi Tabung Lengkap"
              >
                <div className="p-2 rounded-lg bg-purple-100">
                  <History className="w-5 h-5 text-purple-700" />
                </div>
                <span className="font-bold text-xs uppercase tracking-wider">HISTORY</span>
                <span className="text-[10px] text-purple-700/80">Riwayat Mutasi</span>
              </button>

              {/* 5. [ LIVE AI INSPECT ] BUTTON */}
              {onOpenLiveInspection && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLiveInspection(cylinder);
                  }}
                  className="p-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 flex flex-col items-center justify-center gap-1.5 transition text-center shadow-xs active:scale-95"
                  title="Jalankan Live Camera AI Safety Inspection (Tanpa Simpan Foto Permanen)"
                >
                  <div className="p-2 rounded-lg bg-blue-100">
                    <Video className="w-5 h-5 text-blue-700" />
                  </div>
                  <span className="font-bold text-xs uppercase tracking-wider">AI INSPECT</span>
                  <span className="text-[10px] text-blue-700/80">Live Camera AI</span>
                </button>
              )}
            </div>
          </div>

          {/* ========================================================= */}
          {/* QR CODE LABEL CARD SECTION                                */}
          {/* ========================================================= */}
          <div className="bg-white p-4 rounded-2xl border border-[#CBD5E1] space-y-3 shadow-xs">
            {/* QR Code Card */}
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-[#2563EB]" />
                  Label QR Code Unik Tabung
                </h4>
                <span className="text-[10px] font-mono text-[#2563EB] bg-[#F8FAFC] px-2 py-0.5 rounded border border-[#CBD5E1]">
                  {cylinderId}
                </span>
              </div>

              <div className="flex items-center gap-4">
                {qrDataUrl && (
                  <div
                    onClick={() => {
                      if (onOpenQrCode) {
                        onClose();
                        onOpenQrCode(cylinder);
                      }
                    }}
                    className="p-2 bg-white rounded-lg border border-[#CBD5E1] shadow-xs shrink-0 cursor-pointer hover:opacity-90 transition"
                    title="Klik untuk perbesar & cetak QR"
                  >
                    <img src={qrDataUrl} alt={`QR Code ${cylinder.cylinderNumber}`} className="w-24 h-24" />
                  </div>
                )}
                <div className="text-xs text-[#64748B] space-y-1">
                  <p>
                    Tempelkan label QR unik ini pada leher/body tabung fisik untuk identifikasi instan di warehouse.
                  </p>
                  <p className="text-[11px] text-[#94A3B8]">
                    Kamera smartphone langsung mendeteksi QR ini dan membuka halaman detail ini.
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E2E8F0] flex items-center gap-2">
                {qrDataUrl && (
                  <a
                    href={qrDataUrl}
                    download={`QR_${cylinder.cylinderNumber}.png`}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#0F172A] text-xs font-semibold rounded-lg border border-[#CBD5E1] transition"
                  >
                    <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Download PNG</span>
                  </a>
                )}
                {onOpenQrCode && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenQrCode(cylinder);
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak Stiker</span>
                  </button>
                )}
              </div>
          </div>

          {/* Notes display if available */}
          {cylinder.notes && (
            <div className="bg-white p-3.5 rounded-2xl border border-[#CBD5E1] text-xs shadow-xs">
              <span className="font-semibold text-[#64748B] block text-[11px] mb-1">
                Catatan Kondisi / Inspeksi Tabung:
              </span>
              <p className="text-[#0F172A] italic">"{cylinder.notes}"</p>
            </div>
          )}



          {/* Recent Movement Timeline (Summary) */}
          <div className="bg-white p-4 rounded-2xl border border-[#CBD5E1] space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#2563EB]" />
                  Riwayat Transaksi & Mutasi Terakhir ({history.length})
                </h3>
                {history.some((t) => isCancellationTransaction(t)) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold">
                    <Ban className="w-3 h-3" />
                    {history.filter((t) => isCancellationTransaction(t)).length} Aktivitas Pembatalan
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleOpenHistory}
                className="text-xs text-[#7C3AED] hover:text-purple-700 font-medium flex items-center gap-1"
              >
                <span>Buka Detail Timeline Lengkap</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>

            {loadingHistory ? (
              <div className="text-center py-6 text-xs text-[#64748B]">
                Memuat riwayat mutasi tabung...
              </div>
            ) : history.length === 0 ? (
              <div className="p-4 bg-[#F8FAFC] rounded-xl border border-[#CBD5E1] text-center text-xs text-[#64748B]">
                Belum ada transaksi mutasi tercatat untuk tabung ini.
              </div>
            ) : (
              <div className="space-y-2.5">
                {history.slice(0, 3).map((trx) => {
                  const isCancel = isCancellationTransaction(trx);
                  return (
                    <div
                      key={trx.id || trx.transactionId}
                      className={`w-full p-3 rounded-xl border text-xs space-y-1.5 ${
                        isCancel
                          ? 'bg-rose-50/60 border-rose-200'
                          : 'bg-[#F8FAFC] border-[#CBD5E1]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] border font-mono inline-flex items-center gap-1 ${
                              isCancel
                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                : 'bg-blue-50 text-[#2563EB] border-blue-200'
                            }`}
                          >
                            {isCancel && <Ban className="w-3 h-3" />}
                            {isCancel ? getCancellationLabel(trx) : trx.transactionType}
                          </span>
                          <span className="font-semibold text-[#0F172A]">
                            {trx.previousStatus || 'INIT'} ➔{' '}
                            <span className={trx.newStatus === 'CANCELLED' ? 'text-rose-700' : 'text-[#2563EB]'}>
                              {trx.newStatus}
                            </span>
                          </span>
                        </div>
                        <span className="text-[11px] text-[#64748B]">
                          {new Date(trx.timestamp || trx.transactionDate || new Date().toISOString()).toLocaleString('id-ID', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>

                      {isCancel && (
                        <div className="p-2 rounded-lg bg-white/90 border border-rose-200 text-[11px] text-rose-900">
                          <span className="font-bold text-rose-700">Keterangan Pembatalan: </span>
                          <span>{getCancellationReason(trx)}</span>
                        </div>
                      )}

                      <div className="text-[11px] text-[#64748B]">
                        {trx.documentNumber ? `Dokumen: ${trx.documentNumber}` : ''}
                        {trx.PIC ? ` • PIC: ${trx.PIC}` : ''}
                        {trx.equipment ? ` • Unit: ${trx.equipment}` : ''}
                        {isCancel && (trx.performedBy || trx.createdBy)
                          ? ` • Petugas: ${trx.performedBy || trx.createdBy}`
                          : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

        </div>

        {/* ========================================================= */}
        {/* MODAL FOOTER WITH THE 4 ACTION BUTTONS                    */}
        {/* ========================================================= */}
        <div className="p-4 border-t border-[#CBD5E1] bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-[#64748B] font-mono">
            Unik ID: <span className="text-[#2563EB] font-bold">{cylinderId}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* [ ISSUE ] */}
            <button
              type="button"
              onClick={validateAndHandleIssue}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                currentStatus === 'AVAILABLE'
                  ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-xs'
                  : 'bg-[#F1F5F9] text-[#94A3B8] hover:bg-[#E2E8F0]'
              }`}
            >
              [ ISSUE ]
            </button>

            {/* [ RETURN ] */}
            <button
              type="button"
              onClick={validateAndHandleReturn}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                currentStatus === 'IN_USE'
                  ? 'bg-teal-600 hover:bg-teal-500 text-white shadow-xs'
                  : 'bg-[#F1F5F9] text-[#94A3B8] hover:bg-[#E2E8F0]'
              }`}
            >
              [ RETURN ]
            </button>

            {/* [ TRANSFER ] */}
            <button
              type="button"
              onClick={validateAndHandleTransfer}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                currentStatus === 'AVAILABLE' || currentStatus === 'TRANSFER'
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs'
                  : 'bg-[#F1F5F9] text-[#94A3B8] hover:bg-[#E2E8F0]'
              }`}
            >
              [ TRANSFER ]
            </button>

            {/* [ HISTORY ] */}
            <button
              type="button"
              onClick={handleOpenHistory}
              className="px-3.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold transition"
            >
              [ HISTORY ]
            </button>

            {/* [ CANCEL RECEIVE ] */}
            {(currentStatus === 'AVAILABLE' || currentStatus === 'VENDOR') && (
              <button
                type="button"
                onClick={() => {
                  setCancelReason('');
                  setCancelError(null);
                  setIsCancelModalOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition"
                title="Batalkan penerimaan jika salah input nomor tabung atau data"
              >
                [ CANCEL RECEIVE ]
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] text-xs font-medium transition"
            >
              Tutup
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
