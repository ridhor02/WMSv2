import React, { useState, useEffect } from 'react';
import { Warehouse, Cylinder, ReturnCondition, CylinderStatus, Transaction } from '../types';
import { useAuth } from '../context/AuthContext';
import {
  executeReturnTransaction,
  ReturnCylinderResult,
  getAllTransactions,
} from '../services/cylinderService';
import {
  getCylinders,
  getCylinderById,
  normalizeCylinderId,
} from '../services/cylinderDbService';
import { CylinderPhotoUploader } from './CylinderPhotoUploader';
import { ReturnOutputPdfModal, ReturnOutputData } from './ReturnOutputPdfModal';
import { getWarehousePicName } from '../utils/vendorUtils';
import {
  X,
  RotateCcw,
  Building2,
  Calendar,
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
  Check,
  ClipboardCheck,
  Flame,
  HardHat,
  Eye,
  Info,
  Boxes,
  Printer,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialCylinder?: Cylinder | null;
  onViewDetails?: (cylinder: Cylinder) => void;
  onViewQrCode?: (cylinder: Cylinder) => void;
  onViewHistory?: (cylinder: Cylinder) => void;
}

const CONDITION_OPTIONS: {
  id: ReturnCondition;
  title: string;
  resultStatus: CylinderStatus;
  badgeClass: string;
  desc: string;
  icon: React.ElementType;
}[] = [
  {
    id: 'EMPTY',
    title: 'EMPTY (Kosong)',
    resultStatus: 'EMPTY',
    badgeClass: 'bg-orange-500/20 text-orange-400 border-orange-500/40',
    desc: 'Gas habis terpakai dari unit kerja. Status berubah ke EMPTY (siap kirim refill ke vendor).',
    icon: Boxes,
  },
  {
    id: 'GOOD',
    title: 'GOOD (Masih Berisi & Siap Pakai)',
    resultStatus: 'AVAILABLE',
    badgeClass: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40',
    desc: 'Sisa gas terverifikasi cukup & katup prima. Masuk stok AVAILABLE (siap pakai kembali).',
    icon: CheckCircle2,
  },
  {
    id: 'DAMAGED',
    title: 'DAMAGED (Rusak)',
    resultStatus: 'DAMAGED',
    badgeClass: 'bg-rose-500/20 text-rose-400 border-rose-500/40',
    desc: 'Kerusakan fisik, drat aus, valve bocor, atau cacat bodi. Masuk status DAMAGED.',
    icon: AlertTriangle,
  },
  {
    id: 'NEED_INSPECTION',
    title: 'NEED INSPECTION (Perlu Inspeksi)',
    resultStatus: 'INSPECTION',
    badgeClass: 'bg-amber-500/20 text-amber-400 border-amber-500/40',
    desc: 'Uji hidrostatik berakhir atau butuh evaluasi QC teknis. Masuk status INSPECTION.',
    icon: ShieldAlert,
  },
];

interface OutstandingIssueItem {
  issueTransactionId: string;
  cylinderNumber: string;
  cylinderId: string;
  gasType?: string;
  size?: string;
  fromWarehouse: Warehouse;
  PIC: string;
  equipment: string;
  department?: string;
  purpose?: string;
  documentNumber: string;
  issueDate: string;
  cylinder: Cylinder;
}

export const ReturnTransactionModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  initialCylinder,
  onViewDetails,
  onViewQrCode,
  onViewHistory,
}) => {
  const { userProfile, currentRole, selectedWarehouse } = useAuth();

  const [cylinderNumber, setCylinderNumber] = useState<string>('');
  const [destinationWarehouse, setDestinationWarehouse] = useState<Warehouse>('IDMG');
  const [pic, setPic] = useState<string>('');
  const [equipment, setEquipment] = useState<string>('');
  const [returnDate, setReturnDate] = useState<string>('');
  const [condition, setCondition] = useState<ReturnCondition>('EMPTY');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoMetadataId, setPhotoMetadataId] = useState<string | null>(null);
  const [photoStoragePath, setPhotoStoragePath] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');

  // Outstanding issues state
  const [outstandingIssues, setOutstandingIssues] = useState<OutstandingIssueItem[]>([]);
  const [selectedIssueId, setSelectedIssueId] = useState<string>('');
  const [issueSearchQuery, setIssueSearchQuery] = useState<string>('');
  const [matchedCylinder, setMatchedCylinder] = useState<Cylinder | null>(null);
  const [selectedIssueDetails, setSelectedIssueDetails] = useState<OutstandingIssueItem | null>(null);
  const [isLoadingOutstanding, setIsLoadingOutstanding] = useState(false);
  const [validationWarning, setValidationWarning] = useState<string | null>(null);

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // Success view state
  const [successResult, setSuccessResult] = useState<ReturnCylinderResult | null>(null);
  const [showPdfModal, setShowPdfModal] = useState<boolean>(false);
  const [pdfData, setPdfData] = useState<ReturnOutputData | null>(null);

  // Complete Form Reset
  const resetForm = () => {
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setReturnDate(localIso);
    setCylinderNumber('');
    setPic('');
    setEquipment('');
    setCondition('EMPTY');
    setPhotoUrl('');
    setPhotoMetadataId(null);
    setPhotoStoragePath(null);
    setNotes('');
    setMatchedCylinder(null);
    setSelectedIssueDetails(null);
    setSelectedIssueId('');
    setIssueSearchQuery('');
    setValidationWarning(null);
    setErrorMessage(null);
    setSuccessResult(null);

    if (userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      setDestinationWarehouse(userProfile.assignedWarehouse);
    } else if (selectedWarehouse && selectedWarehouse !== 'ALL') {
      setDestinationWarehouse(selectedWarehouse);
    } else {
      setDestinationWarehouse('IDMG');
    }
    loadOutstandingIssues();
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
    setReturnDate(localIso);

    // Default warehouse
    if (userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      setDestinationWarehouse(userProfile.assignedWarehouse);
    } else if (initialCylinder?.currentWarehouse) {
      setDestinationWarehouse(initialCylinder.currentWarehouse);
    } else if (selectedWarehouse && selectedWarehouse !== 'ALL') {
      setDestinationWarehouse(selectedWarehouse);
    } else {
      setDestinationWarehouse('IDMG');
    }

    // If initialCylinder is provided and currently IN_USE, immediately pre-populate fields
    if (initialCylinder && initialCylinder.currentStatus === 'IN_USE') {
      const syntheticItem: OutstandingIssueItem = {
        issueTransactionId: `INUSE-${initialCylinder.cylinderNumber}`,
        cylinderNumber: initialCylinder.cylinderNumber,
        cylinderId: initialCylinder.cylinderId || initialCylinder.id || normalizeCylinderId(initialCylinder.cylinderNumber),
        gasType: initialCylinder.gasType,
        size: initialCylinder.cylinderSize || initialCylinder.capacity,
        fromWarehouse: (initialCylinder.currentWarehouse || 'IDMG') as Warehouse,
        PIC: initialCylinder.currentPIC || initialCylinder.currentUser || '',
        equipment: initialCylinder.currentEquipment || '',
        department: initialCylinder.currentDepartment || '',
        purpose: initialCylinder.currentPurpose || '',
        documentNumber: initialCylinder.documentNumber || 'STATUS-IN-USE',
        issueDate: initialCylinder.holdingStartDate || initialCylinder.statusChangedAt || new Date().toISOString(),
        cylinder: initialCylinder,
      };
      applySelectedIssue(syntheticItem);
    } else if (!initialCylinder) {
      setCylinderNumber('');
      setMatchedCylinder(null);
      setSelectedIssueDetails(null);
      setSelectedIssueId('');
      setPic('');
      setEquipment('');
      setCondition('EMPTY');
      setPhotoUrl('');
      setPhotoMetadataId(null);
      setPhotoStoragePath(null);
      setNotes('');
    }

    // Load outstanding issues
    loadOutstandingIssues();
  }, [isOpen, initialCylinder, userProfile, selectedWarehouse]);

  const loadOutstandingIssues = async () => {
    try {
      setIsLoadingOutstanding(true);
      const [allTrx, allCyls] = await Promise.all([
        getAllTransactions(1000),
        getCylinders('ALL'),
      ]);

      const returnedIssueIds = new Set<string>();
      allTrx.forEach((t) => {
        if (t.transactionType === 'RETURN' && (t.issueTransactionId || (t as any).referenceIssueId)) {
          returnedIssueIds.add(t.issueTransactionId || (t as any).referenceIssueId);
        }
      });

      const cylMap = new Map<string, Cylinder>();
      allCyls.forEach((c) => cylMap.set(c.cylinderNumber.toUpperCase(), c));

      const outstanding: OutstandingIssueItem[] = [];
      const includedCylNumbers = new Set<string>();

      // 1. First add from transactions where type is ISSUE
      allTrx.forEach((t) => {
        if (t.transactionType === 'ISSUE' || t.newStatus === 'IN_USE') {
          const issueId = t.id || t.transactionId;
          if (issueId && !returnedIssueIds.has(issueId)) {
            const cyl = cylMap.get(t.cylinderNumber.toUpperCase());
            if (cyl && cyl.currentStatus === 'IN_USE') {
              outstanding.push({
                issueTransactionId: issueId,
                cylinderNumber: t.cylinderNumber,
                cylinderId: cyl.cylinderId || cyl.id || '',
                gasType: cyl.gasType,
                size: cyl.cylinderSize || cyl.capacity,
                fromWarehouse: (t.fromWarehouse || t.sourceWarehouse || cyl.currentWarehouse || 'IDMG') as Warehouse,
                PIC: t.PIC || t.usedBy || cyl.currentPIC || cyl.currentUser || '-',
                equipment: t.equipment || cyl.currentEquipment || '-',
                department: t.department || cyl.currentDepartment || '-',
                purpose: t.purpose || cyl.currentPurpose || '-',
                documentNumber: t.documentNumber || t.referenceDocNumber || '-',
                issueDate: t.transactionDate || t.timestamp || t.createdAt,
                cylinder: cyl,
              });
              includedCylNumbers.add(t.cylinderNumber.toUpperCase());
            }
          }
        }
      });

      // 2. CRITICAL FIX: Ensure EVERY cylinder in allCyls with currentStatus === 'IN_USE' is included in outstanding issues!
      // This handles cylinders seeded as IN_USE, adjusted to IN_USE, or created without historical ISSUE transactions.
      allCyls.forEach((cyl) => {
        const cylUpper = cyl.cylinderNumber.toUpperCase();
        if (cyl.currentStatus === 'IN_USE' && !includedCylNumbers.has(cylUpper)) {
          outstanding.push({
            issueTransactionId: `INUSE-${cyl.cylinderNumber}`,
            cylinderNumber: cyl.cylinderNumber,
            cylinderId: cyl.cylinderId || cyl.id || normalizeCylinderId(cyl.cylinderNumber),
            gasType: cyl.gasType,
            size: cyl.cylinderSize || cyl.capacity,
            fromWarehouse: (cyl.currentWarehouse || 'IDMG') as Warehouse,
            PIC: cyl.currentPIC || cyl.currentUser || '-',
            equipment: cyl.currentEquipment || '-',
            department: cyl.currentDepartment || '-',
            purpose: cyl.currentPurpose || '-',
            documentNumber: cyl.documentNumber || 'IN-USE',
            issueDate: cyl.holdingStartDate || cyl.statusChangedAt || cyl.updatedAt || cyl.createdAt || new Date().toISOString(),
            cylinder: cyl,
          });
          includedCylNumbers.add(cylUpper);
        }
      });

      setOutstandingIssues(outstanding);

      // If initialCylinder provided, auto-select matching outstanding item
      if (initialCylinder) {
        const found = outstanding.find(
          (item) => item.cylinderNumber.toUpperCase() === initialCylinder.cylinderNumber.toUpperCase()
        );
        if (found) {
          applySelectedIssue(found);
        }
      }
    } catch (e) {
      console.warn('Could not load outstanding issues:', e);
    } finally {
      setIsLoadingOutstanding(false);
    }
  };

  const applySelectedIssue = (issue: OutstandingIssueItem) => {
    setSelectedIssueId(issue.issueTransactionId);
    setSelectedIssueDetails(issue);
    setCylinderNumber(issue.cylinderNumber);
    setMatchedCylinder(issue.cylinder);
    if (issue.PIC && issue.PIC !== '-') {
      setPic(issue.PIC);
    } else if (issue.cylinder?.currentPIC && issue.cylinder.currentPIC !== '-') {
      setPic(issue.cylinder.currentPIC);
    }
    if (issue.equipment && issue.equipment !== '-') {
      setEquipment(issue.equipment);
    } else if (issue.cylinder?.currentEquipment && issue.cylinder.currentEquipment !== '-') {
      setEquipment(issue.cylinder.currentEquipment);
    }
    if (issue.fromWarehouse) {
      setDestinationWarehouse(issue.fromWarehouse);
    }
    setValidationWarning(null);
  };

  const filteredIssues = outstandingIssues.filter((item) => {
    if (!issueSearchQuery.trim()) return true;
    const q = issueSearchQuery.toLowerCase();
    return (
      item.cylinderNumber.toLowerCase().includes(q) ||
      item.PIC.toLowerCase().includes(q) ||
      item.equipment.toLowerCase().includes(q) ||
      item.documentNumber.toLowerCase().includes(q) ||
      (item.gasType && item.gasType.toLowerCase().includes(q))
    );
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCylNumber =
      selectedIssueDetails?.cylinderNumber || cylinderNumber.trim() || initialCylinder?.cylinderNumber;

    if (!targetCylNumber) {
      setErrorMessage('Silakan pilih tabung outstanding yang akan dikembalikan terlebih dahulu.');
      return;
    }
    if (!pic.trim()) {
      setErrorMessage('Nama PIC pengembali wajib diisi.');
      return;
    }
    if (!equipment.trim()) {
      setErrorMessage('Equipment / Unit wajib diisi.');
      return;
    }
    if (!returnDate) {
      setErrorMessage('Tanggal dan waktu return wajib diisi.');
      return;
    }
    if (!userProfile) {
      setErrorMessage('Sesi pengguna tidak valid. Silakan login kembali.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMessage(null);

      // Pass undefined for synthetic INUSE- issueTransactionId so backend doesn't store a synthetic ID
      const validIssueTxId =
        selectedIssueId && !selectedIssueId.startsWith('INUSE-')
          ? selectedIssueId
          : undefined;

      const result = await executeReturnTransaction({
        cylinderNumber: targetCylNumber,
        destinationWarehouse,
        PIC: pic.trim(),
        equipment: equipment.trim(),
        returnDate,
        condition,
        issueTransactionId: validIssueTxId,
        photoUrl: photoUrl || null,
        photoMetadataId: photoMetadataId || null,
        photoStoragePath: photoStoragePath || null,
        notes: notes.trim() || undefined,
        user: {
          uid: userProfile.uid,
          email: userProfile.email,
          displayName: userProfile.displayName,
          role: currentRole,
          assignedWarehouse: userProfile.assignedWarehouse,
        },
      });

      setSuccessResult(result);

      const generatedPdfData: ReturnOutputData = {
        documentNumber: result.transaction.transactionId || `RET-DEPT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
        deliveryNoteNumber: result.transaction.referenceDocNumber || undefined,
        transactionType: 'RETURN_FROM_DEPT',
        returnDate,
        sourceWarehouseOrDept:
          selectedIssueDetails?.department ||
          selectedIssueDetails?.equipment ||
          matchedCylinder?.currentDepartment ||
          matchedCylinder?.currentEquipment ||
          'Unit Operasi',
        destinationVendorOrWarehouse: destinationWarehouse,
        condition,
        notes: notes.trim() || undefined,
        senderPIC: pic.trim(),
        supervisorName: getWarehousePicName(destinationWarehouse),
        vendorPIC: 'Warehouse Storeman',
        cylinders: [
          {
            cylinderNumber: result.cylinder.cylinderNumber,
            gasType: result.cylinder.gasType || 'INDUSTRIAL GAS',
            cylinderSize: result.cylinder.cylinderSize || 'Standard',
            status: result.cylinder.currentStatus,
            notes: notes.trim() || `Pengembalian ke warehouse ${destinationWarehouse}`,
          },
        ],
      };
      setPdfData(generatedPdfData);
      onSuccess();
    } catch (err: any) {
      console.error('Error in executeReturnTransaction:', err);
      setErrorMessage(err.message || 'Gagal memproses transaksi RETURN tabung.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="relative w-full max-w-3xl bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-white border-b border-[#CBD5E1] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-xs">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#0F172A] tracking-wide">TRANSACTION RETURN</h2>
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                  IN USE → WAREHOUSE
                </span>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Penerimaan kembali tabung gas dari unit operasi ke gudang penyimpanan
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseModal}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Visual Flow Banner */}
        <div className="bg-[#F8FAFC] border-b border-[#CBD5E1] px-5 py-2 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-2 text-[#475569]">
            <span className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold">Alur:</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
              <HardHat className="w-3 h-3 text-amber-600" />
              IN USE
            </span>
            <ArrowRight className="w-3 h-3 text-[#94A3B8]" />
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
              <Building2 className="w-3 h-3 text-emerald-600" />
              {destinationWarehouse}
            </span>
          </div>
          <span className="text-[11px] text-[#64748B] hidden sm:inline">
            Status Baru:{' '}
            <strong className="text-[#0F172A]">
              {condition === 'EMPTY' ? 'EMPTY' : condition === 'GOOD' ? 'AVAILABLE' : condition === 'DAMAGED' ? 'DAMAGED' : 'INSPECTION'}
            </strong>
          </span>
        </div>

        {/* Modal Body (Scrollable) */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {successResult ? (
            /* ================= SUCCESS CONFIRMATION VIEW ================= */
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-100 border border-emerald-300 flex items-center justify-center mx-auto text-emerald-600 shadow-sm">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h3 className="text-lg font-bold text-[#0F172A]">Transaksi RETURN Berhasil!</h3>
                <p className="text-xs text-[#475569] max-w-md mx-auto">
                  Tabung <span className="font-mono font-bold text-emerald-800 px-1.5 py-0.5 bg-emerald-100/70 rounded border border-emerald-200">{successResult.cylinder.cylinderNumber}</span> berhasil dikembalikan ke Warehouse <strong className="text-[#0F172A]">{successResult.transaction.toWarehouse}</strong>.
                </p>
              </div>

              {/* Summary Grid */}
              <div className="bg-[#F8FAFC] rounded-xl border border-[#CBD5E1] p-3 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-[#CBD5E1]">
                  <span className="text-[11px] text-[#64748B]">Transaction ID:</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#2563EB] font-semibold">{successResult.transaction.transactionId}</span>
                    <button
                      onClick={() => copyToClipboard(successResult.transaction.transactionId)}
                      className="p-1 rounded text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0] transition-colors"
                      title="Salin ID Transaksi"
                    >
                      {copiedId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2 rounded-lg bg-white border border-[#CBD5E1]">
                    <span className="text-[#64748B] block text-[10px]">Kondisi</span>
                    <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                      (successResult.transaction.condition || condition) === 'EMPTY'
                        ? 'bg-orange-50 text-orange-700 border-orange-200'
                        : (successResult.transaction.condition || condition) === 'GOOD'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : (successResult.transaction.condition || condition) === 'DAMAGED'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {successResult.transaction.condition || condition}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#CBD5E1]">
                    <span className="text-[#64748B] block text-[10px]">Status Baru</span>
                    <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                      successResult.cylinder.currentStatus === 'EMPTY'
                        ? 'bg-orange-50 text-orange-700 border-orange-200'
                        : successResult.cylinder.currentStatus === 'AVAILABLE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : successResult.cylinder.currentStatus === 'DAMAGED'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {successResult.cylinder.currentStatus}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#CBD5E1]">
                    <span className="text-[#64748B] block text-[10px]">Gudang Tujuan</span>
                    <span className="font-semibold text-[#0F172A] mt-0.5 block">
                      {successResult.transaction.toWarehouse}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#CBD5E1]">
                    <span className="text-[#64748B] block text-[10px]">PIC</span>
                    <span className="font-semibold text-[#0F172A] mt-0.5 block truncate">
                      {successResult.transaction.PIC || pic}
                    </span>
                  </div>
                </div>

                {successResult.transaction.photoUrl && (
                  <div className="pt-2 border-t border-[#CBD5E1] flex items-center gap-2.5">
                    <img
                      src={successResult.transaction.photoUrl}
                      alt="Foto Pengembalian"
                      className="w-12 h-12 rounded-lg object-cover border border-[#CBD5E1] bg-white"
                    />
                    <div className="text-[11px]">
                      <span className="text-emerald-700 font-semibold flex items-center gap-1">
                        <Check className="w-3 h-3" /> Foto Pengembalian Tersimpan
                      </span>
                      <p className="text-[#64748B] text-[10px]">
                        Terdokumentasi pada ledger dan riwayat tabung.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {onViewDetails && (
                    <button
                      onClick={() => {
                        onViewDetails(successResult.cylinder);
                        handleCloseModal();
                      }}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-[#475569] bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-xl transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                      Detail Tabung
                    </button>
                  )}
                  {onViewHistory && (
                    <button
                      onClick={() => {
                        onViewHistory(successResult.cylinder);
                        handleCloseModal();
                      }}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-[#475569] bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-xl transition-colors"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Riwayat
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    onClick={() => setShowPdfModal(true)}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-xl shadow-md transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak Form PDF (3 Pihak)</span>
                  </button>
                  <button
                    onClick={() => {
                      resetForm();
                    }}
                    className="flex-1 sm:flex-initial px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition-colors"
                  >
                    Return Lain
                  </button>
                  <button
                    onClick={handleCloseModal}
                    className="flex-1 sm:flex-initial px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md transition-colors"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* ================= TRANSACTION INPUT FORM ================= */
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMessage && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="font-semibold block text-rose-900">Gagal Memproses RETURN</span>
                    <span>{errorMessage}</span>
                  </div>
                </div>
              )}

              {/* SECTION 1: OUTSTANDING ISSUE SELECTION */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-emerald-600" />
                    1. Pilih Tabung Outstanding / Belum Dikembalikan <span className="text-[#DC2626]">*</span>
                  </h3>
                </div>

                <div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-[#94A3B8]" />
                    <input
                      type="text"
                      placeholder="Cari No. Tabung, PIC, Equipment, atau No. Dokumen..."
                      value={issueSearchQuery}
                      onChange={(e) => setIssueSearchQuery(e.target.value)}
                      className="w-full bg-white border border-[#CBD5E1] rounded-xl pl-9 pr-3 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                    />
                  </div>
                </div>

                {isLoadingOutstanding ? (
                  <div className="p-4 text-center text-xs text-[#64748B]">
                    <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-1.5" />
                    Memuat data tabung outstanding...
                  </div>
                ) : filteredIssues.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] text-center space-y-1">
                    <Info className="w-5 h-5 text-[#94A3B8] mx-auto" />
                    <p className="text-xs font-semibold text-[#0F172A]">Tidak ada tabung outstanding yang dapat dikembalikan.</p>
                    <p className="text-[10px] text-[#64748B]">Semua tabung IN_USE sudah dikembalikan atau belum ada transaksi ISSUE.</p>
                  </div>
                ) : (
                  <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                    {filteredIssues.map((item) => {
                      const isSelected = selectedIssueId === item.issueTransactionId;
                      return (
                        <div
                          key={item.issueTransactionId}
                          onClick={() => applySelectedIssue(item)}
                          className={`cursor-pointer p-2.5 rounded-xl border text-xs transition-all flex items-center justify-between ${
                            isSelected
                              ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-500 shadow-xs'
                              : 'bg-white border-[#CBD5E1] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-[#0F172A] text-xs">{item.cylinderNumber}</span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[9px]">
                                IN USE
                              </span>
                              <span className="text-[11px] text-[#64748B]">({item.gasType})</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-[#475569]">
                              <span>PIC: <strong className="text-[#0F172A]">{item.PIC}</strong></span>
                              <span>Unit: <strong className="text-[#0F172A]">{item.equipment}</strong></span>
                              <span>Asal: <strong className="text-[#0F172A]">{item.fromWarehouse}</strong></span>
                              <span>Doc: <strong className="text-[#0F172A]">{item.documentNumber}</strong></span>
                            </div>
                          </div>
                          <div>
                            <div className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                              isSelected ? 'bg-emerald-600 text-white border-emerald-600' : 'border-[#CBD5E1] text-transparent'
                            }`}>
                              <Check className="w-2.5 h-2.5" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Selected Issue Info Badge */}
                {selectedIssueDetails && (
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-900 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Tabung Terpilih: {selectedIssueDetails.cylinderNumber}
                      </span>
                      <span className="font-mono text-[9px] text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                        {selectedIssueDetails.issueTransactionId.startsWith('INUSE-')
                          ? 'Status: IN USE (Operasi Lapangan)'
                          : `Ref: ${selectedIssueDetails.issueTransactionId.slice(0, 12)}...`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] text-[#475569]">
                      <div>Gas: <strong className="text-[#0F172A]">{selectedIssueDetails.gasType}</strong></div>
                      <div>Ukuran: <strong className="text-[#0F172A]">{selectedIssueDetails.size || '-'}</strong></div>
                      <div>Asal: <strong className="text-[#0F172A]">{selectedIssueDetails.fromWarehouse}</strong></div>
                      <div>Tgl Issue: <strong className="text-[#0F172A]">{new Date(selectedIssueDetails.issueDate).toLocaleDateString('id-ID')}</strong></div>
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 2: DESTINATION WAREHOUSE */}
              <div className="space-y-2 pt-2 border-t border-[#CBD5E1]">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                  2. Destination Warehouse (Gudang Penerima) <span className="text-[#DC2626]">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['IDMG', 'LBCT', 'SPCT'] as Warehouse[]).map((wh) => (
                    <button
                      key={wh}
                      type="button"
                      onClick={() => setDestinationWarehouse(wh)}
                      className={`flex flex-col items-center justify-center p-2 rounded-xl border text-xs font-bold transition-all ${
                        destinationWarehouse === wh
                          ? 'bg-emerald-50 border-emerald-600 text-emerald-800 shadow-xs ring-1 ring-emerald-600'
                          : 'bg-white border-[#CBD5E1] text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5 mb-0.5" />
                      <span>{wh}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* SECTION 3: PIC, EQUIPMENT, AND RETURN DATE */}
              <div className="space-y-3 pt-2 border-t border-[#CBD5E1]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-emerald-600" />
                  3. Data Pengembali & Waktu
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                      PIC Pengembali <span className="text-[#DC2626]">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#94A3B8]" />
                      <input
                        type="text"
                        required
                        placeholder="Nama PIC pengembali"
                        value={pic}
                        onChange={(e) => setPic(e.target.value)}
                        className="w-full bg-white border border-[#CBD5E1] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                      Equipment / Unit <span className="text-[#DC2626]">*</span>
                    </label>
                    <div className="relative">
                      <Wrench className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#94A3B8]" />
                      <input
                        type="text"
                        required
                        placeholder="Unit mesin / area"
                        value={equipment}
                        onChange={(e) => setEquipment(e.target.value)}
                        className="w-full bg-white border border-[#CBD5E1] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                      Return Date & Time <span className="text-[#DC2626]">*</span>
                    </label>
                    <div className="relative">
                      <Calendar className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#94A3B8]" />
                      <input
                        type="datetime-local"
                        required
                        value={returnDate}
                        onChange={(e) => setReturnDate(e.target.value)}
                        className="w-full bg-white border border-[#CBD5E1] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 4: CONDITION */}
              <div className="space-y-2 pt-2 border-t border-[#CBD5E1]">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                    4. Kondisi Tabung (Condition) <span className="text-[#DC2626]">*</span>
                  </h3>
                  <span className="text-[10px] text-[#64748B]">Status Akhir Tabung</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {CONDITION_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = condition === opt.id;
                    return (
                      <div
                        key={opt.id}
                        onClick={() => setCondition(opt.id)}
                        className={`cursor-pointer p-3 rounded-xl border transition-all text-left relative ${
                          isSelected
                            ? opt.id === 'EMPTY'
                              ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-500/30 text-[#0F172A]'
                              : opt.id === 'GOOD'
                              ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-500/30 text-[#0F172A]'
                              : opt.id === 'DAMAGED'
                              ? 'bg-rose-50 border-rose-600 ring-2 ring-rose-500/30 text-[#0F172A]'
                              : 'bg-amber-50 border-amber-600 ring-2 ring-amber-500/30 text-[#0F172A]'
                            : 'bg-[#F8FAFC] border-[#CBD5E1] hover:bg-white text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1.5">
                            <Icon className={`w-3.5 h-3.5 ${
                              opt.id === 'EMPTY'
                                ? 'text-orange-600'
                                : opt.id === 'GOOD'
                                ? 'text-emerald-600'
                                : opt.id === 'DAMAGED'
                                ? 'text-rose-600'
                                : 'text-amber-600'
                            }`} />
                            <span className="font-bold text-[11px]">{opt.id}</span>
                          </div>
                          {isSelected && (
                            <div className={`w-2 h-2 rounded-full ${
                              opt.id === 'EMPTY'
                                ? 'bg-orange-600'
                                : opt.id === 'GOOD'
                                ? 'bg-emerald-600'
                                : opt.id === 'DAMAGED'
                                ? 'bg-rose-600'
                                : 'bg-amber-600'
                            }`} />
                          )}
                        </div>
                        <div className="text-[10px] leading-tight opacity-90 mb-1.5 text-[#475569]">
                          {opt.desc}
                        </div>
                        <div className="text-[9px] pt-1 border-t border-[#CBD5E1] font-mono text-[#64748B]">
                          Hasil: <span className="font-bold underline text-[#0F172A]">{opt.resultStatus}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* SECTION 5: PHOTO & NOTES */}
              <div className="space-y-3 pt-2 border-t border-[#CBD5E1]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-emerald-600" />
                  5. Foto Pengembalian & Catatan
                </h3>

                <div className="space-y-3">
                  <CylinderPhotoUploader
                    cylinderNumber={cylinderNumber || 'TEMP-RETURN'}
                    photoType="RETURN"
                    existingPhotoUrl={photoUrl}
                    label="Foto Kondisi Pengembalian (QC Evidence & Segel)"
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

                  <div>
                    <label className="block text-[11px] font-semibold text-[#0F172A] mb-1">
                      Catatan Pengembalian (Notes)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Keterangan fisik, sisa isi, atau catatan QC..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-1.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Modal Footer (Inside form so it's always accessible by scrolling) */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#CBD5E1]">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-xl transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedIssueId}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md transition-all disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Proses RETURN Tabung</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {showPdfModal && pdfData && (
        <ReturnOutputPdfModal
          isOpen={showPdfModal}
          onClose={() => setShowPdfModal(false)}
          data={pdfData}
        />
      )}
    </div>
  );
};
