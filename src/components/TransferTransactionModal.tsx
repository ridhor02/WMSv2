import React, { useState, useEffect, useMemo } from 'react';
import { Warehouse, Cylinder, TransferRecord, TransferStatus, CylinderStatus } from '../types';
import { useAuth } from '../context/AuthContext';
import {
  executeCreateTransferTransaction,
  executeBulkCreateTransferTransaction,
  executeReceiveTransferTransaction,
  executeCancelTransferTransaction,
  getTransfersList,
  CreateTransferResult,
  BulkCreateTransferResult,
  ReceiveTransferResult,
} from '../services/cylinderDbService';
import {
  getCylinders,
  getCylinderById,
  normalizeCylinderId,
} from '../services/cylinderDbService';
import { CylinderPhotoUploader } from './CylinderPhotoUploader';
import {
  TransferReceiptPdfModal,
  TransferReceiptData,
} from './TransferReceiptPdfModal';
import {
  X,
  ArrowRight,
  Truck,
  Building2,
  Calendar,
  FileText,
  Printer,
  User,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Search,
  Filter,
  RefreshCw,
  Ban,
  Check,
  ChevronRight,
  Layers,
  History,
  Info,
  MapPin,
  QrCode,
  Flame,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialCylinder?: Cylinder | null;
  initialTab?: 'DISPATCH' | 'LIST' | 'RECEIVE';
  onViewCylinderDetails?: (cylinder: Cylinder) => void;
}

const WAREHOUSES: Warehouse[] = ['IDMG', 'LBCT', 'SPCT'];

export const TransferTransactionModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  initialCylinder,
  initialTab = 'DISPATCH',
  onViewCylinderDetails,
}) => {
  const { userProfile, currentRole, selectedWarehouse } = useAuth();

  // Active Tab
  const [activeTab, setActiveTab] = useState<'DISPATCH' | 'LIST' | 'RECEIVE'>(initialTab);

  // =========================================================================
  // STATE: DISPATCH (CREATE TRANSFER) FORM
  // =========================================================================
  const [sourceWarehouse, setSourceWarehouse] = useState<Warehouse>('IDMG');
  const [destinationWarehouse, setDestinationWarehouse] = useState<Warehouse>('LBCT');
  const [cylinderNumbersInput, setCylinderNumbersInput] = useState<string>('');
  const [documentNumber, setDocumentNumber] = useState<string>('');
  const [sender, setSender] = useState<string>('');
  const [receiver, setReceiver] = useState<string>('');
  const [driverName, setDriverName] = useState<string>('');
  const [vehicleNumber, setVehicleNumber] = useState<string>('');
  const [transferDate, setTransferDate] = useState<string>('');
  const [initialTransferStatus, setInitialTransferStatus] = useState<TransferStatus>('IN_TRANSIT');
  const [dispatchPhotoUrl, setDispatchPhotoUrl] = useState<string>('');
  const [dispatchPhotoMetadataId, setDispatchPhotoMetadataId] = useState<string | null>(null);
  const [dispatchPhotoStoragePath, setDispatchPhotoStoragePath] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');
  const [transferReceiptData, setTransferReceiptData] = useState<TransferReceiptData | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState<boolean>(false);

  // Parsed cylinder numbers array for bulk transfer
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

  // Lookup & validation state
  const [validatedCylinder, setValidatedCylinder] = useState<Cylinder | null>(null);
  const [isValidatingCylinder, setIsValidatingCylinder] = useState<boolean>(false);
  const [cylinderLookupError, setCylinderLookupError] = useState<string | null>(null);

  // Suggestions list and all-cylinder lookup in source warehouse
  const [availableCylindersInSource, setAvailableCylindersInSource] = useState<Cylinder[]>([]);
  const [allCylindersMap, setAllCylindersMap] = useState<Record<string, Cylinder>>({});
  const [cylinderStatusOverrides, setCylinderStatusOverrides] = useState<Record<string, 'AVAILABLE' | 'EMPTY'>>({});
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);

  // Real-time resolved cylinders with actual detected status and user override
  const resolvedCylinders = useMemo(() => {
    return parsedCylinderNumbers.map((cylNum) => {
      const found = allCylindersMap[cylNum];
      let detectedStatus: 'AVAILABLE' | 'EMPTY' = 'AVAILABLE';
      if (found) {
        if ((found.currentStatus || found.status || '').toUpperCase() === 'EMPTY') {
          detectedStatus = 'EMPTY';
        } else {
          detectedStatus = 'AVAILABLE';
        }
      }
      const finalStatus = cylinderStatusOverrides[cylNum] || detectedStatus;
      return {
        cylinderNumber: cylNum,
        cylinder: found,
        gasType: found?.gasType || '-',
        cylinderSize: found?.cylinderSize || found?.capacity || 'Standard',
        currentWarehouse: found?.currentWarehouse,
        status: finalStatus,
        isDetectedEmpty: detectedStatus === 'EMPTY',
        hasLocationMismatch: found ? found.currentWarehouse !== sourceWarehouse : false,
      };
    });
  }, [parsedCylinderNumbers, allCylindersMap, cylinderStatusOverrides, sourceWarehouse]);

  const availableCount = useMemo(
    () => resolvedCylinders.filter((c) => c.status === 'AVAILABLE').length,
    [resolvedCylinders]
  );
  const emptyCount = useMemo(
    () => resolvedCylinders.filter((c) => c.status === 'EMPTY').length,
    [resolvedCylinders]
  );

  const handleToggleCylinderStatus = (cylNum: string) => {
    setCylinderStatusOverrides((prev) => {
      const current = resolvedCylinders.find((c) => c.cylinderNumber === cylNum)?.status || 'AVAILABLE';
      return {
        ...prev,
        [cylNum]: current === 'EMPTY' ? 'AVAILABLE' : 'EMPTY',
      };
    });
  };

  // Submit states
  const [isSubmittingDispatch, setIsSubmittingDispatch] = useState<boolean>(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [dispatchSuccessResult, setDispatchSuccessResult] = useState<BulkCreateTransferResult | null>(null);

  // =========================================================================
  // STATE: TRANSFER LIST & MONITORING
  // =========================================================================
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [isLoadingTransfers, setIsLoadingTransfers] = useState<boolean>(false);
  const [listStatusFilter, setListStatusFilter] = useState<'ALL' | TransferStatus>('ALL');
  const [listSourceFilter, setListSourceFilter] = useState<'ALL' | Warehouse>('ALL');
  const [listDestFilter, setListDestFilter] = useState<'ALL' | Warehouse>('ALL');
  const [listSearchQuery, setListSearchQuery] = useState<string>('');

  // =========================================================================
  // STATE: RECEIVE TRANSFER DIALOG
  // =========================================================================
  const [selectedTransferToReceive, setSelectedTransferToReceive] = useState<TransferRecord | null>(null);
  const [receivePic, setReceivePic] = useState<string>('');
  const [receiveDate, setReceiveDate] = useState<string>('');
  const [receiveNotes, setReceiveNotes] = useState<string>('');
  const [receivePhotoUrl, setReceivePhotoUrl] = useState<string>('');
  const [receivePhotoMetadataId, setReceivePhotoMetadataId] = useState<string | null>(null);
  const [receivePhotoStoragePath, setReceivePhotoStoragePath] = useState<string | null>(null);
  const [isSubmittingReceive, setIsSubmittingReceive] = useState<boolean>(false);
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [receiveSuccessResult, setReceiveSuccessResult] = useState<ReceiveTransferResult | null>(null);

  // =========================================================================
  // STATE: CANCEL TRANSFER DIALOG
  // =========================================================================
  const [selectedTransferToCancel, setSelectedTransferToCancel] = useState<TransferRecord | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [isSubmittingCancel, setIsSubmittingCancel] = useState<boolean>(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Detail Modal for a transfer
  const [selectedTransferDetail, setSelectedTransferDetail] = useState<TransferRecord | null>(null);

  // =========================================================================
  // INITIALIZATION & TAB RESETS
  // =========================================================================
  const resetDispatchForm = () => {
    const nowLocal = new Date();
    const formattedDate = new Date(nowLocal.getTime() - nowLocal.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setTransferDate(formattedDate);
    setCylinderNumbersInput('');
    setValidatedCylinder(null);
    setReceiver('');
    setDriverName('');
    setVehicleNumber('');
    setTransferReceiptData(null);
    setCylinderStatusOverrides({});
    setIsReceiptModalOpen(false);
    setInitialTransferStatus('IN_TRANSIT');
    setDispatchPhotoUrl('');
    setDispatchPhotoMetadataId(null);
    setDispatchPhotoStoragePath(null);
    setNotes('');
    setDispatchError(null);
    setDispatchSuccessResult(null);
    setShowSuggestions(false);
    setCylinderLookupError(null);

    let initialSource: Warehouse = 'IDMG';
    if (userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      initialSource = userProfile.assignedWarehouse;
    } else if (selectedWarehouse && selectedWarehouse !== 'ALL') {
      initialSource = selectedWarehouse;
    }
    setSourceWarehouse(initialSource);
    const possibleDest = WAREHOUSES.find((w) => w !== initialSource) || 'LBCT';
    setDestinationWarehouse(possibleDest);

    const yyMM = `${nowLocal.getFullYear()}${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;
    const rand = Math.floor(100 + Math.random() * 900);
    setDocumentNumber(`SJ-${initialSource}-${possibleDest}-${yyMM}-${rand}`);
  };

  const resetReceiveForm = () => {
    const nowLocal = new Date();
    const formattedDate = new Date(nowLocal.getTime() - nowLocal.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setReceiveDate(formattedDate);
    setSelectedTransferToReceive(null);
    setReceiveNotes('');
    setReceivePhotoUrl('');
    setReceivePhotoMetadataId(null);
    setReceivePhotoStoragePath(null);
    setReceiveError(null);
    setReceiveSuccessResult(null);
    const userName = userProfile?.displayName || userProfile?.email || 'Storeman';
    setReceivePic(userName);
  };

  const handleCloseModal = () => {
    resetDispatchForm();
    resetReceiveForm();
    setSelectedTransferToCancel(null);
    setCancelReason('');
    setCancelError(null);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      resetDispatchForm();
      resetReceiveForm();
      return;
    }

    setActiveTab(initialTab);
    const nowLocal = new Date();
    const formattedDate = new Date(nowLocal.getTime() - nowLocal.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setTransferDate(formattedDate);
    setReceiveDate(formattedDate);

    // Initial sender and receiver
    const userName = userProfile?.displayName || userProfile?.email || 'Storeman';
    setSender(userName);
    setReceivePic(userName);

    // Initial warehouse assignment
    let initialSource: Warehouse = 'IDMG';
    if (userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      initialSource = userProfile.assignedWarehouse;
    } else if (selectedWarehouse && selectedWarehouse !== 'ALL') {
      initialSource = selectedWarehouse;
    }
    setSourceWarehouse(initialSource);

    // Default destination warehouse: pick the first one that is NOT initialSource
    const possibleDest = WAREHOUSES.find((w) => w !== initialSource) || 'LBCT';
    setDestinationWarehouse(possibleDest);

    // Suggested Document number: SJ-{SRC}-{DEST}-{YYMM}-{random3}
    const yyMM = `${nowLocal.getFullYear()}${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;
    const rand = Math.floor(100 + Math.random() * 900);
    setDocumentNumber(`SJ-${initialSource}-${possibleDest}-${yyMM}-${rand}`);

    // If initialCylinder provided
    if (initialCylinder) {
      setCylinderNumbersInput(initialCylinder.cylinderNumber);
      if (initialCylinder.currentWarehouse) {
        setSourceWarehouse(initialCylinder.currentWarehouse);
        const altDest = WAREHOUSES.find((w) => w !== initialCylinder.currentWarehouse) || 'LBCT';
        setDestinationWarehouse(altDest);
      }
    } else {
      setCylinderNumbersInput('');
      setValidatedCylinder(null);
    }

    setDispatchSuccessResult(null);
    setReceiveSuccessResult(null);
    setDispatchError(null);
    setReceiveError(null);
    setCancelError(null);

    // Fetch initial list of transfers
    fetchTransfers();
  }, [isOpen, initialCylinder, initialTab, userProfile, selectedWarehouse]);

  // When source or destination warehouse changes, refresh document number prefix and available cylinders
  useEffect(() => {
    if (!isOpen) return;
    if (sourceWarehouse === destinationWarehouse) {
      const nextDest = WAREHOUSES.find((w) => w !== sourceWarehouse) || 'LBCT';
      setDestinationWarehouse(nextDest);
    }
    fetchAvailableCylindersForSource(sourceWarehouse);
  }, [sourceWarehouse, isOpen]);

  // Fetch available cylinders in source warehouse for helper auto-complete & lookup
  const fetchAvailableCylindersForSource = async (wh: Warehouse) => {
    try {
      const all = await getCylinders();
      const map: Record<string, Cylinder> = {};
      all.forEach((c) => {
        map[c.cylinderNumber.trim().toUpperCase()] = c;
      });
      setAllCylindersMap(map);
      const available = all.filter(
        (c) =>
          c.currentWarehouse === wh &&
          !c.safetyHold &&
          (c.currentStatus === 'AVAILABLE' || c.currentStatus === 'EMPTY')
      );
      setAvailableCylindersInSource(available);
    } catch {
      // ignore
    }
  };

  // Fetch transfers list
  const fetchTransfers = async () => {
    setIsLoadingTransfers(true);
    try {
      const list = await getTransfersList({ maxCount: 150 });
      setTransfers(list);
    } catch (err: any) {
      console.error('Failed to fetch transfers:', err);
    } finally {
      setIsLoadingTransfers(false);
    }
  };

  // Bulk transfer submission is validated per cylinder upon submission.

  // =========================================================================
  // DISPATCH SUBMISSION (CREATE TRANSFER - BULK)
  // =========================================================================
  const handleSubmitDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispatchError(null);

    if (!userProfile) {
      setDispatchError('Sesi login tidak valid. Harap login ulang.');
      return;
    }

    const parsedNumbers = parsedCylinderNumbers;
    if (parsedNumbers.length === 0) {
      setDispatchError('Minimal 1 nomor tabung wajib diisi!');
      return;
    }
    if (!documentNumber.trim()) {
      setDispatchError('Nomor Dokumen / Surat Jalan wajib diisi!');
      return;
    }
    if (!sender.trim()) {
      setDispatchError('Nama Storeman pengirim wajib diisi!');
      return;
    }
    if (sourceWarehouse === destinationWarehouse) {
      setDispatchError('Gudang asal dan tujuan tidak boleh sama!');
      return;
    }

    setIsSubmittingDispatch(true);

    try {
      const statusMap: Record<string, CylinderStatus> = {};
      resolvedCylinders.forEach((r) => {
        if (cylinderStatusOverrides[r.cylinderNumber] || r.cylinder) {
          statusMap[r.cylinderNumber] = r.status;
        }
      });

      const result = await executeBulkCreateTransferTransaction({
        cylinderNumbers: parsedNumbers,
        cylinderStatuses: statusMap,
        sourceWarehouse,
        destinationWarehouse,
        documentNumber: documentNumber.trim(),
        transferDate,
        sender: sender.trim(),
        receiver: receiver.trim() || undefined,
        driverName: driverName.trim() || undefined,
        vehicleNumber: vehicleNumber.trim() || undefined,
        status: initialTransferStatus,
        notes: notes.trim() || undefined,
        photoUrl: dispatchPhotoUrl || null,
        photoMetadataId: dispatchPhotoMetadataId || null,
        photoStoragePath: dispatchPhotoStoragePath || null,
        user: {
          uid: userProfile.uid,
          email: userProfile.email,
          displayName: userProfile.displayName || sender.trim(),
          role: currentRole,
          assignedWarehouse: userProfile.assignedWarehouse || 'ALL',
        },
      });

      setDispatchSuccessResult(result);

      // Prepare receipt & driver attachment data with actual statuses
      if (result.results.length > 0) {
        const receiptData: TransferReceiptData = {
          documentNumber: documentNumber.trim(),
          transferDate,
          sourceWarehouse,
          destinationWarehouse,
          senderPIC: sender.trim(),
          receiverPIC: receiver.trim() || undefined,
          driverName: driverName.trim() || undefined,
          vehicleNumber: vehicleNumber.trim() || undefined,
          notes: notes.trim() || undefined,
          transferStatus: initialTransferStatus,
          cylinders: result.results.map((r) => {
            const explicitSt = statusMap[r.cylinder.cylinderNumber] || r.transfer.previousStatus;
            const normSt = (explicitSt || '').toUpperCase() === 'EMPTY' ? 'EMPTY' : 'AVAILABLE';
            return {
              cylinderNumber: r.cylinder.cylinderNumber,
              gasType: r.cylinder.gasType,
              cylinderSize: r.cylinder.cylinderSize || r.cylinder.capacity,
              status: normSt,
              notes: r.transfer.notes,
            };
          }),
        };
        setTransferReceiptData(receiptData);
      }

      fetchTransfers();
      onSuccess();
    } catch (err: any) {
      console.error('Transfer dispatch error:', err);
      setDispatchError(err.message || 'Gagal membuat transaksi transfer.');
    } finally {
      setIsSubmittingDispatch(false);
    }
  };

  // =========================================================================
  // RECEIVE SUBMISSION (RECEIVE TRANSFER)
  // =========================================================================
  const handleSubmitReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTransferToReceive || !userProfile) return;

    if (!receivePic.trim()) {
      setReceiveError('Nama penerima di gudang tujuan wajib diisi!');
      return;
    }

    setIsSubmittingReceive(true);
    setReceiveError(null);

    try {
      const result = await executeReceiveTransferTransaction({
        transferId: selectedTransferToReceive.transferId,
        receiver: receivePic.trim(),
        receiveDate,
        notes: receiveNotes.trim() || undefined,
        photoUrl: receivePhotoUrl || null,
        photoMetadataId: receivePhotoMetadataId || null,
        photoStoragePath: receivePhotoStoragePath || null,
        user: {
          uid: userProfile.uid,
          email: userProfile.email,
          displayName: userProfile.displayName || receivePic.trim(),
          role: currentRole,
          assignedWarehouse: userProfile.assignedWarehouse || 'ALL',
        },
      });

      setReceiveSuccessResult(result);
      setSelectedTransferToReceive(null);
      fetchTransfers();
      onSuccess();
    } catch (err: any) {
      console.error('Receive transfer error:', err);
      setReceiveError(err.message || 'Gagal memproses penerimaan transfer.');
    } finally {
      setIsSubmittingReceive(false);
    }
  };

  // =========================================================================
  // CANCEL SUBMISSION (CANCEL TRANSFER)
  // =========================================================================
  const handleSubmitCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTransferToCancel || !userProfile) return;

    if (!cancelReason.trim()) {
      setCancelError('Alasan pembatalan wajib diisi!');
      return;
    }

    setIsSubmittingCancel(true);
    setCancelError(null);

    try {
      await executeCancelTransferTransaction({
        transferId: selectedTransferToCancel.transferId,
        cancelReason: cancelReason.trim(),
        user: {
          uid: userProfile.uid,
          email: userProfile.email,
          displayName: userProfile.displayName || 'Storeman',
          role: currentRole,
          assignedWarehouse: userProfile.assignedWarehouse || 'ALL',
        },
      });

      setSelectedTransferToCancel(null);
      setCancelReason('');
      fetchTransfers();
      fetchAvailableCylindersForSource(sourceWarehouse);
      onSuccess();
    } catch (err: any) {
      console.error('Cancel transfer error:', err);
      setCancelError(err.message || 'Gagal membatalkan transfer.');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  // Resolve the original cylinder status that will be restored when cancelling a transfer
  const resolvedCancelRestoreStatus = useMemo<CylinderStatus>(() => {
    if (!selectedTransferToCancel) return 'AVAILABLE';
    if (selectedTransferToCancel.previousStatus && selectedTransferToCancel.previousStatus !== 'TRANSFER') {
      return selectedTransferToCancel.previousStatus;
    }
    const cyl = allCylindersMap[selectedTransferToCancel.cylinderNumber.trim().toUpperCase()];
    if (cyl?.underlyingStatus && cyl.underlyingStatus !== 'TRANSFER') {
      return cyl.underlyingStatus;
    }
    if (cyl?.status && cyl.status !== 'TRANSFER') {
      return cyl.status;
    }
    if (cyl?.condition === 'EMPTY') {
      return 'EMPTY';
    }
    return 'AVAILABLE';
  }, [selectedTransferToCancel, allCylindersMap]);

  // Filtered transfers for the List tab
  const filteredTransfers = useMemo(() => {
    return transfers.filter((t) => {
      if (listStatusFilter !== 'ALL' && t.status !== listStatusFilter) return false;
      if (listSourceFilter !== 'ALL' && t.sourceWarehouse !== listSourceFilter) return false;
      if (listDestFilter !== 'ALL' && t.destinationWarehouse !== listDestFilter) return false;

      if (listSearchQuery.trim()) {
        const q = listSearchQuery.toLowerCase();
        const matchCyl = t.cylinderNumber?.toLowerCase().includes(q);
        const matchDoc = t.documentNumber?.toLowerCase().includes(q);
        const matchId = t.transferId?.toLowerCase().includes(q);
        const matchSender = t.sender?.toLowerCase().includes(q);
        const matchReceiver = t.receiver?.toLowerCase().includes(q);
        if (!matchCyl && !matchDoc && !matchId && !matchSender && !matchReceiver) {
          return false;
        }
      }
      return true;
    });
  }, [transfers, listStatusFilter, listSourceFilter, listDestFilter, listSearchQuery]);

  // In-transit transfers eligible for receive at destination warehouse (filtered by user warehouse scope)
  const inTransitTransfers = useMemo(() => {
    return transfers.filter((t) => {
      if (t.status !== 'IN_TRANSIT' && t.status !== 'PENDING') return false;
      if (currentRole === 'STOREMAN' && userProfile?.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
        if (t.destinationWarehouse !== userProfile.assignedWarehouse) return false;
      }
      return true;
    });
  }, [transfers, currentRole, userProfile]);

  const canReceiveTransfer = (transfer: TransferRecord) => {
    if (transfer.status !== 'IN_TRANSIT' && transfer.status !== 'PENDING') return false;
    if (currentRole === 'SUPERVISOR') return false;
    if (currentRole === 'STOREMAN' && userProfile?.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      if (userProfile.assignedWarehouse !== transfer.destinationWarehouse) {
        return false;
      }
    }
    return true;
  };

  const canCancelTransfer = (transfer: TransferRecord) => {
    if (transfer.status !== 'IN_TRANSIT' && transfer.status !== 'PENDING') return false;
    if (currentRole === 'SUPERVISOR') return false;
    if (currentRole === 'STOREMAN' && userProfile?.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') {
      if (userProfile.assignedWarehouse !== transfer.sourceWarehouse) {
        return false;
      }
    }
    return true;
  };

  const handleOpenReceiptForTransfer = async (record: TransferRecord) => {
    const matchingTransfers = transfers.filter(
      (tr) => tr.documentNumber && tr.documentNumber === record.documentNumber
    );
    const targetGroup = matchingTransfers.length > 0 ? matchingTransfers : [record];
    
    // Resolve actual status for each cylinder by checking both transfer record and live cylinder master
    const items = await Promise.all(
      targetGroup.map(async (r) => {
        let effStatus = r.previousStatus;
        try {
          const cyl = await getCylinderById(r.cylinderId || normalizeCylinderId(r.cylinderNumber));
          if (cyl) {
            if (cyl.currentStatus === 'AVAILABLE' || cyl.status === 'AVAILABLE') {
              effStatus = 'AVAILABLE';
            } else if (cyl.currentStatus === 'EMPTY' || cyl.status === 'EMPTY') {
              effStatus = 'EMPTY';
            } else if (cyl.underlyingStatus) {
              effStatus = cyl.underlyingStatus;
            }
          }
        } catch {
          // ignore
        }

        const isEmp = (effStatus || '').toUpperCase() === 'EMPTY';
        return {
          cylinderNumber: r.cylinderNumber,
          gasType: r.gasType,
          cylinderSize: r.cylinderSize,
          status: (isEmp ? 'EMPTY' : 'AVAILABLE') as string,
          notes: r.notes,
        };
      })
    );

    setTransferReceiptData({
      documentNumber: record.documentNumber || record.transferId,
      transferDate: record.transferDate,
      sourceWarehouse: record.sourceWarehouse,
      destinationWarehouse: record.destinationWarehouse,
      senderPIC: record.sender,
      receiverPIC: record.receiver || record.receivedBy,
      driverName: record.driverName,
      vehicleNumber: record.vehicleNumber,
      notes: record.notes,
      transferStatus: record.status,
      cylinders: items,
    });
    setIsReceiptModalOpen(true);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="relative w-full max-w-4xl bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* ========================================================================= */}
        {/* MODAL HEADER */}
        {/* ========================================================================= */}
        <div className="px-6 py-4 bg-white border-b border-[#E2E8F0] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-[#0F172A] tracking-wide">
                  Transfer Tabung Antar-Warehouse
                </h2>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-[#2563EB] border border-blue-200">
                  IDMG ⇄ LBCT ⇄ SPCT
                </span>
              </div>
              <p className="text-xs text-[#64748B]">
                Alur pergerakan resmi: Source Warehouse → In Transit (TRANSFER) → Destination Warehouse
              </p>
            </div>
          </div>

          <button
            onClick={handleCloseModal}
            className="p-2 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ========================================================================= */}
        {/* NAVIGATION TABS */}
        {/* ========================================================================= */}
        <div className="px-6 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-2 overflow-x-auto shrink-0">
          <div className="flex gap-2">
            <button
              onClick={() => {
                setActiveTab('DISPATCH');
                setDispatchSuccessResult(null);
                setDispatchError(null);
              }}
              className={`flex items-center gap-2 py-3 px-3.5 text-xs font-semibold border-b-2 transition ${
                activeTab === 'DISPATCH'
                  ? 'border-[#2563EB] text-[#2563EB] bg-[#EFF6FF]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:bg-slate-50'
              }`}
            >
              <Truck className="w-4 h-4" />
              <span>1. Kirim Transfer (Kirim Keluar)</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('LIST');
                fetchTransfers();
              }}
              className={`flex items-center gap-2 py-3 px-3.5 text-xs font-semibold border-b-2 transition ${
                activeTab === 'LIST'
                  ? 'border-[#2563EB] text-[#2563EB] bg-[#EFF6FF]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:bg-slate-50'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>2. Daftar & Monitoring Transfer</span>
              {transfers.filter((t) => t.status === 'IN_TRANSIT').length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[#2563EB] text-white font-bold">
                  {transfers.filter((t) => t.status === 'IN_TRANSIT').length}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab('RECEIVE');
                setReceiveSuccessResult(null);
                setReceiveError(null);
                fetchTransfers();
              }}
              className={`flex items-center gap-2 py-3 px-3.5 text-xs font-semibold border-b-2 transition ${
                activeTab === 'RECEIVE'
                  ? 'border-[#2563EB] text-[#2563EB] bg-[#EFF6FF]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A] hover:bg-slate-50'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>3. Terima Transfer di Gudang</span>
              {inTransitTransfers.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-600 text-white font-bold">
                  {inTransitTransfers.length} In-Transit
                </span>
              )}
            </button>
          </div>

          <button
            onClick={fetchTransfers}
            disabled={isLoadingTransfers}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#475569] hover:text-[#0F172A] bg-slate-100 hover:bg-slate-200 border border-[#E2E8F0] rounded-md transition"
            title="Refresh Data Transfer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTransfers ? 'animate-spin text-[#2563EB]' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {/* ========================================================================= */}
        {/* TAB BODY (SCROLLABLE) */}
        {/* ========================================================================= */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-white">
          {/* ======================================================================= */}
          {/* TAB 1: DISPATCH (CREATE TRANSFER) */}
          {/* ======================================================================= */}
          {activeTab === 'DISPATCH' && (
            <>
              {/* SUCCESS STATE VIEW */}
              {dispatchSuccessResult ? (
                <div className="space-y-6 animate-fadeIn">
                  <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-4">
                    <div className="p-2.5 rounded-lg bg-emerald-100 text-emerald-600 shrink-0 border border-emerald-200">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="flex-1 space-y-1">
                      <h3 className="text-base font-bold text-emerald-900">
                        Transfer Antar-Gudang Berhasil (Bulk Dispatch)!
                      </h3>
                      <p className="text-xs text-emerald-800 leading-relaxed">
                        Berhasil mengirim <strong className="font-bold text-emerald-900">{dispatchSuccessResult.successCount} tabung</strong> dari <b>{sourceWarehouse}</b> menuju <b>{destinationWarehouse}</b> dengan No. Dokumen: <span className="font-mono">{documentNumber}</span>. Status tabung saat ini adalah <b>TRANSFER</b>.
                      </p>
                      {dispatchSuccessResult.failedCount > 0 && (
                        <div className="mt-2 p-2 bg-rose-50 border border-rose-200 rounded-xl text-left text-xs text-rose-800">
                          <p className="font-semibold">⚠️ Beberapa tabung gagal ditransfer ({dispatchSuccessResult.failedCount}):</p>
                          <ul className="list-disc pl-4 mt-1 space-y-0.5 max-h-24 overflow-y-auto">
                            {dispatchSuccessResult.errors.map((err, idx) => (
                              <li key={idx}><strong>{err.cylinderNumber}</strong>: {err.error}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* List of successfully transferred cylinders */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#64748B] uppercase tracking-wider">
                      Daftar Tabung Berhasil Ditransfer ({dispatchSuccessResult.results.length}):
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-2 border border-[#CBD5E1] rounded-xl p-3 bg-[#F8FAFC]">
                      {dispatchSuccessResult.results.map((res, i) => (
                        <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#E2E8F0] text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#2563EB]">{res.cylinder.cylinderNumber}</span>
                            <span className="text-[#475569]">{res.cylinder.gasType} ({res.cylinder.cylinderSize || res.cylinder.capacity})</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-[#2563EB] border border-blue-200">
                            TRANSFER (ID: {res.transfer.transferId})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* BUKTI TRANSFER & LAMPIRAN DRIVER PROMINENT BANNER */}
                  {transferReceiptData && (
                    <div
                      className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                        transferReceiptData.cylinders.some((c) => (c.status || '').toUpperCase() === 'EMPTY')
                          ? 'bg-amber-50 border-amber-300 text-amber-950'
                          : 'bg-blue-50 border-blue-200 text-blue-950'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`p-2 rounded-lg shrink-0 ${
                            transferReceiptData.cylinders.some((c) => (c.status || '').toUpperCase() === 'EMPTY')
                              ? 'bg-amber-200 text-amber-900'
                              : 'bg-blue-200 text-blue-900'
                          }`}
                        >
                          <Truck className="w-5 h-5" />
                        </div>
                        <div className="space-y-0.5">
                          <p className="font-extrabold text-sm">
                            {transferReceiptData.cylinders.some((c) => (c.status || '').toUpperCase() === 'EMPTY')
                              ? `Dokumen Siap Cetak (Ada Lampiran Driver Khusus ${
                                  transferReceiptData.cylinders.filter((c) => (c.status || '').toUpperCase() === 'EMPTY')
                                    .length
                                } Tabung Empty)`
                              : 'Dokumen Siap Cetak (Seluruh Tabung Available - Tanpa Lampiran Driver)'}
                          </p>
                          <p className="text-[11px] opacity-90 leading-relaxed">
                            {transferReceiptData.cylinders.some((c) => (c.status || '').toUpperCase() === 'EMPTY')
                              ? 'Sistem otomatis menyertakan Form Lampiran Surat Jalan Driver untuk dibawa oleh pengemudi selama perjalanan mengangkut tabung kosong.'
                              : 'Karena seluruh tabung berstatus AVAILABLE, form lampiran pengangkutan driver tidak diperlukan.'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsReceiptModalOpen(true)}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 shrink-0 transition"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Cetak Bukti Transfer & Surat Jalan</span>
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#E2E8F0]">
                    <button
                      type="button"
                      onClick={() => setIsReceiptModalOpen(true)}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Cetak Bukti Transfer</span>
                    </button>
                    <button
                      onClick={() => {
                        resetDispatchForm();
                      }}
                      className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-[#CBD5E1] text-[#0F172A] text-xs font-semibold transition"
                    >
                      Kirim Batch Lain
                    </button>
                    <button
                      onClick={() => setActiveTab('LIST')}
                      className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition"
                    >
                      Buka Daftar & Monitoring Transfer
                    </button>
                    <button
                      onClick={handleCloseModal}
                      className="px-4 py-2 rounded-lg bg-slate-600 hover:bg-slate-700 text-white text-xs font-semibold transition"
                    >
                      Selesai & Tutup
                    </button>
                  </div>
                </div>
              ) : (
                /* DISPATCH FORM */
                <form onSubmit={handleSubmitDispatch} className="space-y-6">
                  {/* ROUTE VISUALIZATION CARD */}
                  <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#64748B]">
                      <span className="font-semibold uppercase tracking-wider text-[11px]">
                        Rute Transfer Antar-Gudang
                      </span>
                      <span className="text-[11px] text-[#2563EB] font-medium">
                        Gudang Resmi: IDMG, LBCT, SPCT
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-7 gap-3 items-center">
                      {/* Source Warehouse Select */}
                      <div className="md:col-span-3 space-y-1">
                        <label className="text-[11px] font-semibold text-[#0F172A] flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                          <span>Gudang Asal (Source Warehouse) *</span>
                        </label>
                        <select
                          value={sourceWarehouse}
                          onChange={(e) => setSourceWarehouse(e.target.value as Warehouse)}
                          disabled={userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse !== 'ALL'}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-[#0F172A] text-xs font-medium focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none disabled:opacity-60"
                        >
                          {WAREHOUSES.map((wh) => (
                            <option key={`src-${wh}`} value={wh}>
                              Warehouse {wh}
                            </option>
                          ))}
                        </select>
                        <p className="text-[10px] text-[#64748B]">
                          {userProfile?.role === 'STOREMAN' && userProfile.assignedWarehouse !== 'ALL'
                            ? `Terkunci sesuai penugasan Anda di WH ${userProfile.assignedWarehouse}`
                            : 'Pilih gudang asal lokasi tabung saat ini'}
                        </p>
                      </div>

                      {/* Direction Arrow */}
                      <div className="md:col-span-1 flex flex-col items-center justify-center text-[#2563EB] py-1">
                        <div className="p-2 rounded-full bg-blue-50 border border-blue-200">
                          <ArrowRight className="w-5 h-5 text-[#2563EB]" />
                        </div>
                        <span className="text-[10px] font-semibold text-[#2563EB] mt-1 uppercase">Transfer</span>
                      </div>

                      {/* Destination Warehouse Select */}
                      <div className="md:col-span-3 space-y-1">
                        <label className="text-[11px] font-semibold text-[#0F172A] flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                          <span>Gudang Tujuan (Destination Warehouse) *</span>
                        </label>
                        <select
                          value={destinationWarehouse}
                          onChange={(e) => setDestinationWarehouse(e.target.value as Warehouse)}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-[#0F172A] text-xs font-medium focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                        >
                          {WAREHOUSES.filter((wh) => wh !== sourceWarehouse).map((wh) => (
                            <option key={`dst-${wh}`} value={wh}>
                              Warehouse {wh}
                            </option>
                          ))}
                        </select>
                        <p className="text-[10px] text-[#64748B]">
                          Gudang yang akan menerima tabung ini
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* FORM FIELDS */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Cylinder Numbers with Bulk Input & Suggestions */}
                    <div className="space-y-1 relative md:col-span-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                          <QrCode className="w-3.5 h-3.5 text-[#2563EB]" />
                          <span>Nomor Tabung (Cylinder Numbers) — Dapat Input Banyak Sekaligus *</span>
                        </label>
                        {availableCylindersInSource.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowSuggestions(!showSuggestions)}
                            className="text-[10px] text-[#2563EB] hover:underline font-medium"
                          >
                            {showSuggestions ? 'Tutup Pilihan' : `Pilih dari WH ${sourceWarehouse} (${availableCylindersInSource.length})`}
                          </button>
                        )}
                      </div>

                      <div className="relative">
                        <textarea
                          rows={3}
                          required
                          value={cylinderNumbersInput}
                          onChange={(e) => setCylinderNumbersInput(e.target.value.toUpperCase())}
                          placeholder="Masukkan nomor tabung (pisahkan dengan enter, koma, spasi, atau titik koma)... Contoh:&#10;CYL-001&#10;CYL-002"
                          className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs font-mono tracking-wider text-[#0F172A] uppercase placeholder:text-[#94A3B8] outline-none transition focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] resize-none"
                        />
                      </div>

                      {/* Dropdown suggestions */}
                      {showSuggestions && availableCylindersInSource.length > 0 && (
                        <div className="absolute z-20 top-full left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg bg-white border border-[#CBD5E1] shadow-xl p-1 space-y-1">
                          <div className="px-2 py-1 text-[10px] text-[#64748B] font-semibold border-b border-[#E2E8F0] flex items-center justify-between">
                            <span>Tabung di Gudang {sourceWarehouse} (Klik untuk tambah):</span>
                            <div className="flex items-center gap-1.5 text-[9px]">
                              <span className="px-1 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold">AVAILABLE (Berisi)</span>
                              <span className="px-1 py-0.5 bg-amber-100 text-amber-800 rounded font-bold">EMPTY (Kosong)</span>
                            </div>
                          </div>
                          {availableCylindersInSource.map((c) => {
                            const isAvail = (c.currentStatus || c.status) === 'AVAILABLE';
                            return (
                              <button
                                key={c.id || c.cylinderNumber}
                                type="button"
                                onClick={() => {
                                  setCylinderNumbersInput((prev) => {
                                    const trimmed = prev.trim();
                                    if (!trimmed) return c.cylinderNumber;
                                    return `${trimmed}\n${c.cylinderNumber}`;
                                  });
                                }}
                                className="w-full text-left px-2 py-1.5 rounded hover:bg-slate-100 flex items-center justify-between text-xs text-[#0F172A]"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-semibold text-[#2563EB]">{c.cylinderNumber}</span>
                                  <span className="text-[11px] text-[#475569]">
                                    {c.gasType} ({c.cylinderSize || c.capacity})
                                  </span>
                                </div>
                                <span
                                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                                    isAvail
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  {isAvail ? 'AVAILABLE (Berisi)' : 'EMPTY (Kosong)'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                        <span>Terdeteksi valid: <b className="text-[#2563EB]">{parsedCylinderNumbers.length} nomor tabung</b></span>
                        <span>Tabung harus berada di WH {sourceWarehouse} (AVAILABLE / EMPTY)</span>
                      </div>

                      {/* LIVE CYLINDER VERIFICATION & ACTUAL STATUS SELECTOR */}
                      {resolvedCylinders.length > 0 && (
                        <div className="mt-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                              <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                              <span>Status Aktual Tabung yang Ditransfer ({resolvedCylinders.length}):</span>
                            </span>
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <span className="px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                {availableCount} AVAILABLE (Berisi)
                              </span>
                              <span className="px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                {emptyCount} EMPTY (Kosong)
                              </span>
                            </div>
                          </div>

                          <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                            {resolvedCylinders.map((rc) => {
                              const isEmp = rc.status === 'EMPTY';
                              return (
                                <div
                                  key={rc.cylinderNumber}
                                  className="p-2 bg-white rounded-lg border border-slate-200 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono font-bold text-[#2563EB] shrink-0">
                                      {rc.cylinderNumber}
                                    </span>
                                    <span className="text-slate-500 text-[11px] truncate">
                                      {rc.gasType} ({rc.cylinderSize})
                                    </span>
                                    {rc.hasLocationMismatch && (
                                      <span className="text-[10px] text-rose-600 font-semibold shrink-0">
                                        (Lokasi di WH {rc.currentWarehouse})
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-black tracking-wide ${
                                        isEmp
                                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                          : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                      }`}
                                    >
                                      {isEmp ? 'EMPTY (Kosong)' : 'AVAILABLE (Berisi)'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleCylinderStatus(rc.cylinderNumber)}
                                      className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[10px] font-semibold text-slate-700 transition"
                                      title="Klik untuk mengubah status aktual tabung"
                                    >
                                      Ubah ke {isEmp ? 'AVAILABLE' : 'EMPTY'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Dynamic Driver Attachment Requirement Banner */}
                          <div
                            className={`p-2.5 rounded-lg text-xs flex items-center gap-2 ${
                              emptyCount > 0
                                ? 'bg-amber-100/70 border border-amber-200 text-amber-950 font-medium'
                                : 'bg-emerald-100/70 border border-emerald-200 text-emerald-950 font-medium'
                            }`}
                          >
                            {emptyCount > 0 ? (
                              <>
                                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                                <span>
                                  <strong>Form Lampiran Driver Aktif:</strong> Terdapat{' '}
                                  <b className="font-extrabold">{emptyCount} tabung EMPTY</b>. Lembar lampiran
                                  pengangkutan tabung kosong otomatis disertakan untuk dibawa driver.
                                </span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                                <span>
                                  <strong>Tanpa Lampiran Driver:</strong> Seluruh tabung berstatus{' '}
                                  <b className="font-extrabold">AVAILABLE (Berisi)</b>. Sesuai ketentuan, surat
                                  jalan cukup dokumen transfer utama.
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Document Number */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>No. Dokumen / Surat Jalan (Manifest) *</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={documentNumber}
                        onChange={(e) => setDocumentNumber(e.target.value)}
                        placeholder="Contoh: SJ-IDMG-LBCT-202610-001"
                        className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                      />
                      <p className="text-[10px] text-[#64748B]">
                        Nomor surat jalan atau dokumen resmi perpindahan tabung
                      </p>
                    </div>

                    {/* Sender Storeman */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Pengirim (Storeman / PIC Gudang Asal) *</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={sender}
                        onChange={(e) => setSender(e.target.value)}
                        placeholder="Nama Storeman pengirim"
                        className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                      />
                    </div>

                    {/* Receiver Storeman */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#64748B]" />
                        <span>Rencana Penerima di Tujuan (Opsional)</span>
                      </label>
                      <input
                        type="text"
                        value={receiver}
                        onChange={(e) => setReceiver(e.target.value)}
                        placeholder={`Storeman / PIC di Gudang ${destinationWarehouse}`}
                        className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                      />
                    </div>

                    {/* Driver Name */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Nama Driver / Pengemudi (Opsional)</span>
                      </label>
                      <input
                        type="text"
                        value={driverName}
                        onChange={(e) => setDriverName(e.target.value)}
                        placeholder="Nama driver pembawa tabung"
                        className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                      />
                    </div>

                    {/* Vehicle Plate Number */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-[#64748B]" />
                        <span>No. Polisi Armada / Truk (Opsional)</span>
                      </label>
                      <input
                        type="text"
                        value={vehicleNumber}
                        onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                        placeholder="Contoh: DA 8123 AG"
                        className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs font-mono uppercase text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                      />
                    </div>

                    {/* Transfer Date */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Waktu / Tanggal Transfer *</span>
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={transferDate}
                        onChange={(e) => setTransferDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                      />
                    </div>

                    {/* Initial Status Selector */}
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Status Dispatch</span>
                      </label>
                      <select
                        value={initialTransferStatus}
                        onChange={(e) => setInitialTransferStatus(e.target.value as TransferStatus)}
                        className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                      >
                        <option value="IN_TRANSIT">IN_TRANSIT (Langsung Dikirim Dalam Perjalanan)</option>
                        <option value="PENDING">PENDING (Draft / Menunggu Keberangkatan Truk)</option>
                      </select>
                      <p className="text-[10px] text-[#64748B]">
                        Default: IN_TRANSIT (Tabung langsung berstatus TRANSFER)
                      </p>
                    </div>
                  </div>

                  {/* Photo Documentation (Optional via Firebase Storage) */}
                  <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
                    <CylinderPhotoUploader
                      cylinderNumber={parsedCylinderNumbers[0] || 'TEMP-TRANSFER'}
                      photoType="TRANSFER"
                      existingPhotoUrl={dispatchPhotoUrl}
                      label="Foto Bukti Surat Jalan / Fisik Tabung Saat Kirim (Opsional)"
                      onPhotoUploaded={(url, metadata) => {
                        setDispatchPhotoUrl(url);
                        setDispatchPhotoMetadataId(metadata.photoId);
                        setDispatchPhotoStoragePath(metadata.storagePath || null);
                      }}
                      onPhotoRemoved={() => {
                        setDispatchPhotoUrl('');
                        setDispatchPhotoMetadataId(null);
                        setDispatchPhotoStoragePath(null);
                      }}
                    />
                  </div>

                  {/* Notes */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Catatan / Keterangan Transfer</span>
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Contoh: Pengiriman via armada truk logistik PT IDM #02, sopir Bpk. Joko"
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none resize-none"
                    />
                  </div>

                  {/* ERROR BANNER */}
                  {dispatchError && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-800 text-xs">
                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <span className="font-semibold text-rose-900">Validasi Transfer Gagal:</span>
                        <p>{dispatchError}</p>
                      </div>
                    </div>
                  )}

                  {/* SUBMIT BUTTONS */}
                  <div className="pt-4 border-t border-[#E2E8F0] flex items-center justify-between">
                    <div className="text-[11px] text-[#64748B] flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>Status tabung akan otomatis diubah menjadi <b>TRANSFER</b> saat dikirim.</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCloseModal}
                        className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-[#CBD5E1] text-[#475569] text-xs font-semibold transition"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmittingDispatch || parsedCylinderNumbers.length === 0}
                        className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 disabled:hover:bg-[#2563EB] text-white text-xs font-bold shadow-md transition"
                      >
                        {isSubmittingDispatch ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>Memproses Transfer...</span>
                          </>
                        ) : (
                          <>
                            <Truck className="w-4 h-4" />
                            <span>Kirim Transfer Sekarang</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </>
          )}

          {/* ======================================================================= */}
          {/* TAB 2: TRANSFER LIST & MONITORING */}
          {/* ======================================================================= */}
          {activeTab === 'LIST' && (
            <div className="space-y-4">
              {/* FILTERS & SEARCH BAR */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 text-xs">
                {/* Search */}
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={listSearchQuery}
                    onChange={(e) => setListSearchQuery(e.target.value)}
                    placeholder="Cari No. Tabung, Dokumen, ID, Pengirim, Penerima..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-1 focus:ring-[#2563EB] outline-none"
                  />
                </div>

                {/* Status Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[#64748B] text-[11px] font-semibold">Status:</span>
                  <select
                    value={listStatusFilter}
                    onChange={(e) => setListStatusFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] outline-none"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="PENDING">PENDING</option>
                    <option value="IN_TRANSIT">IN_TRANSIT</option>
                    <option value="RECEIVED">RECEIVED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </div>

                {/* Warehouse Source Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[#64748B] text-[11px] font-semibold">Gudang Asal:</span>
                  <select
                    value={listSourceFilter}
                    onChange={(e) => setListSourceFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] outline-none"
                  >
                    <option value="ALL">Semua</option>
                    {WAREHOUSES.map((wh) => (
                      <option key={`src-flt-${wh}`} value={wh}>
                        {wh}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Warehouse Destination Filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[#64748B] text-[11px] font-semibold">Tujuan:</span>
                  <select
                    value={listDestFilter}
                    onChange={(e) => setListDestFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] outline-none"
                  >
                    <option value="ALL">Semua</option>
                    {WAREHOUSES.map((wh) => (
                      <option key={`dst-flt-${wh}`} value={wh}>
                        {wh}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* TRANSFERS TABLE */}
              {isLoadingTransfers ? (
                <div className="text-center py-12 space-y-2">
                  <RefreshCw className="w-8 h-8 text-[#2563EB] animate-spin mx-auto" />
                  <p className="text-xs text-[#64748B]">Memuat data transfer antar-gudang...</p>
                </div>
              ) : filteredTransfers.length === 0 ? (
                <div className="text-center py-12 px-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                  <Truck className="w-10 h-10 text-[#94A3B8] mx-auto" />
                  <h3 className="text-sm font-semibold text-[#0F172A]">Tidak ada data transfer ditemukan</h3>
                  <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                    Belum ada transfer yang cocok dengan filter. Anda dapat membuat transfer baru pada tab "Kirim Transfer".
                  </p>
                  <button
                    onClick={() => setActiveTab('DISPATCH')}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-blue-700 transition"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Buat Transfer Baru</span>
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#CBD5E1] bg-white">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#CBD5E1] bg-[#F1F5F9] text-[#475569] font-semibold uppercase text-[10px] tracking-wider">
                        <th className="px-4 py-3">Transfer ID & Dokumen</th>
                        <th className="px-4 py-3">Tabung & Gas</th>
                        <th className="px-4 py-3">Rute Perpindahan</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Waktu & Pengirim</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {filteredTransfers.map((t) => {
                        return (
                          <tr key={t.transferId} className="hover:bg-slate-50 transition">
                            <td className="px-4 py-3">
                              <div className="font-mono font-bold text-[#2563EB]">{t.transferId}</div>
                              <div className="text-[11px] text-[#64748B] flex items-center gap-1 mt-0.5">
                                <FileText className="w-3 h-3 text-[#94A3B8]" />
                                <span>{t.documentNumber}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-mono font-bold text-[#0F172A]">{t.cylinderNumber}</div>
                              <div className="text-[11px] text-[#64748B]">
                                {t.gasType || 'Gas'} {t.cylinderSize ? `(${t.cylinderSize})` : ''}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5 font-semibold">
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0F172A] border border-[#CBD5E1] text-[11px]">
                                  {t.sourceWarehouse}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-[#2563EB]" />
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0F172A] border border-[#CBD5E1] text-[11px]">
                                  {t.destinationWarehouse}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              {t.status === 'IN_TRANSIT' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#2563EB] border border-blue-200">
                                  <Truck className="w-3 h-3" />
                                  <span>IN_TRANSIT</span>
                                </span>
                              )}
                              {t.status === 'PENDING' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                  <Clock className="w-3 h-3" />
                                  <span>PENDING</span>
                                </span>
                              )}
                              {t.status === 'RECEIVED' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>RECEIVED</span>
                                </span>
                              )}
                              {t.status === 'CANCELLED' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                  <Ban className="w-3 h-3" />
                                  <span>CANCELLED</span>
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-[#64748B] text-[11px]">
                              <div className="text-[#0F172A] font-medium">{new Date(t.transferDate).toLocaleDateString('id-ID')}</div>
                              <div className="text-[#64748B]">Oleh: {t.sender}</div>
                              {t.receivedAt && (
                                <div className="text-emerald-700 text-[10px] mt-0.5">
                                  Diterima: {new Date(t.receivedAt).toLocaleDateString('id-ID')} ({t.receiver})
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => handleOpenReceiptForTransfer(t)}
                                  className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-semibold flex items-center gap-1 transition"
                                  title="Cetak Bukti Transfer & Surat Jalan"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>Bukti</span>
                                </button>
                                <button
                                  onClick={() => setSelectedTransferDetail(t)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-[#CBD5E1] text-[#0F172A] text-xs transition"
                                  title="Lihat Detail Transfer"
                                >
                                  Detail
                                </button>

                                {(t.status === 'IN_TRANSIT' || t.status === 'PENDING') && (
                                  <>
                                    {canReceiveTransfer(t) && (
                                      <button
                                        onClick={() => {
                                          setSelectedTransferToReceive(t);
                                          setActiveTab('RECEIVE');
                                        }}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs transition"
                                        title="Terima Tabung di Gudang Tujuan"
                                      >
                                        Terima
                                      </button>
                                    )}
                                    {canCancelTransfer(t) && (
                                      <button
                                        onClick={() => setSelectedTransferToCancel(t)}
                                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs transition"
                                        title="Batalkan Transfer (Kembalikan status tabung)"
                                      >
                                        Batal
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ======================================================================= */}
          {/* TAB 3: RECEIVE TRANSFER DIALOG */}
          {/* ======================================================================= */}
          {activeTab === 'RECEIVE' && (
            <div className="space-y-6">
              {receiveSuccessResult ? (
                <div className="space-y-6 animate-fadeIn">
                  <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-4">
                    <div className="p-2.5 rounded-lg bg-emerald-100 text-emerald-600 shrink-0 border border-emerald-200">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="flex-1 space-y-1">
                      <h3 className="text-base font-bold text-emerald-900">
                        Transfer Selesai Diterima di Gudang Tujuan!
                      </h3>
                      <p className="text-xs text-emerald-800 leading-relaxed">
                        Tabung <b>{receiveSuccessResult.cylinder.cylinderNumber}</b> kini resmi berada di <b>Warehouse {receiveSuccessResult.cylinder.currentWarehouse}</b> dengan status <b>AVAILABLE</b>.
                        Aging holding time di gudang baru telah di-reset untuk pencatatan masa simpan akurat.
                      </p>
                    </div>
                  </div>

                  {/* Flow Summary */}
                  <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                    <div className="text-xs font-semibold text-[#64748B] uppercase">
                      Alur Perpindahan Lengkap (SOURCE → TRANSFER → DESTINATION)
                    </div>
                    <div className="flex items-center justify-between text-xs font-medium py-2.5 px-3.5 rounded-lg bg-white border border-[#CBD5E1]">
                      <div className="text-[#0F172A]">
                        Gudang Asal: <b>{receiveSuccessResult.transfer.sourceWarehouse}</b>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#94A3B8]" />
                      <div className="text-[#64748B]">
                        IN TRANSIT ({receiveSuccessResult.transfer.documentNumber})
                      </div>
                      <ArrowRight className="w-4 h-4 text-emerald-600" />
                      <div className="text-emerald-700 font-bold">
                        Diterima di: <b>{receiveSuccessResult.transfer.destinationWarehouse}</b> (AVAILABLE)
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2E8F0]">
                    <button
                      onClick={() => {
                        resetReceiveForm();
                      }}
                      className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-[#CBD5E1] text-[#0F172A] text-xs font-semibold transition"
                    >
                      Terima Tabung Lain
                    </button>
                    <button
                      onClick={() => setActiveTab('LIST')}
                      className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold transition"
                    >
                      Lihat Daftar Transfer
                    </button>
                    <button
                      onClick={handleCloseModal}
                      className="px-4 py-2 rounded-lg bg-slate-600 hover:bg-slate-700 text-white text-xs font-semibold transition"
                    >
                      Selesai
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* SELECT TRANSFER CARD */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#0F172A] flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-[#2563EB]" />
                        <span>Pilih Transfer In-Transit yang Tiba di Gudang *</span>
                      </span>
                      <span className="text-[11px] text-[#64748B] font-normal">
                        Total {inTransitTransfers.length} tabung sedang dalam perjalanan
                      </span>
                    </label>

                    {inTransitTransfers.length === 0 ? (
                      <div className="p-6 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-2">
                        <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                        <div className="text-xs font-semibold text-[#0F172A]">
                          Tidak ada tabung yang sedang dalam perjalanan transfer
                        </div>
                        <p className="text-[11px] text-[#64748B]">
                          Semua transfer antar-gudang telah diterima atau belum ada pengiriman aktif.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-64 overflow-y-auto p-1">
                        {inTransitTransfers.map((t) => {
                          const isSelected = selectedTransferToReceive?.transferId === t.transferId;
                          return (
                            <div
                              key={`rcv-opt-${t.transferId}`}
                              onClick={() => {
                                setSelectedTransferToReceive(t);
                                setReceiveError(null);
                              }}
                              className={`p-3.5 rounded-xl border text-xs cursor-pointer transition flex flex-col justify-between gap-2 ${
                                isSelected
                                  ? 'bg-blue-50/70 border-[#2563EB] shadow-md ring-1 ring-[#2563EB]'
                                  : 'bg-white border-[#CBD5E1] hover:border-[#2563EB] hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-start justify-between">
                                <div>
                                  <div className="font-mono font-bold text-[#0F172A] text-sm">
                                    {t.cylinderNumber}
                                  </div>
                                  <div className="text-[11px] text-[#64748B]">
                                    {t.gasType} ({t.cylinderSize || '-'})
                                  </div>
                                </div>
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-[#2563EB] border border-blue-200">
                                  {t.status}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 text-[11px] font-semibold text-[#0F172A] py-1 px-2 rounded bg-slate-50 border border-[#E2E8F0]">
                                <span>{t.sourceWarehouse}</span>
                                <ArrowRight className="w-3.5 h-3.5 text-[#2563EB]" />
                                <span className="text-[#2563EB] font-bold">WH {t.destinationWarehouse}</span>
                              </div>

                              <div className="text-[10px] text-[#64748B] flex justify-between border-t border-[#E2E8F0] pt-1">
                                <span>Doc: {t.documentNumber}</span>
                                <span>Kirim: {new Date(t.transferDate).toLocaleDateString('id-ID')}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* RECEIVE CONFIRMATION FORM */}
                  {selectedTransferToReceive && (
                    <form onSubmit={handleSubmitReceive} className="p-5 rounded-xl bg-white border border-[#CBD5E1] shadow-sm space-y-4 animate-fadeIn">
                      <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                          <h4 className="text-sm font-bold text-[#0F172A]">
                            Konfirmasi Penerimaan Tabung {selectedTransferToReceive.cylinderNumber}
                          </h4>
                        </div>
                        <span className="text-xs text-[#64748B]">
                          Transfer ID: <b className="font-mono text-[#2563EB]">{selectedTransferToReceive.transferId}</b>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#0F172A]">
                            Gudang Penerima (Destination Warehouse)
                          </label>
                          <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-emerald-600" />
                            <span>Warehouse {selectedTransferToReceive.destinationWarehouse}</span>
                          </div>
                          <p className="text-[10px] text-[#64748B]">
                            Tabung akan masuk inventori aktif Gudang {selectedTransferToReceive.destinationWarehouse}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#0F172A]">
                            Nama Penerima (Storeman Tujuan) *
                          </label>
                          <input
                            type="text"
                            required
                            value={receivePic}
                            onChange={(e) => setReceivePic(e.target.value)}
                            placeholder="Nama Storeman / PIC penerima"
                            className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#0F172A]">
                            Waktu / Tanggal Penerimaan *
                          </label>
                          <input
                            type="datetime-local"
                            required
                            value={receiveDate}
                            onChange={(e) => setReceiveDate(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#0F172A]">
                            Catatan Kondisi Penerimaan (Opsional)
                          </label>
                          <input
                            type="text"
                            value={receiveNotes}
                            onChange={(e) => setReceiveNotes(e.target.value)}
                            placeholder="Contoh: Tabung diterima dalam kondisi baik & cap tertutup rapat"
                            className="w-full px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] text-xs text-[#0F172A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB] outline-none"
                          />
                        </div>

                        {/* Photo Documentation (Optional via Firebase Storage) */}
                        <div className="col-span-1 md:col-span-2 bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
                          <CylinderPhotoUploader
                            cylinderNumber={selectedTransferToReceive.cylinderNumber}
                            photoType="TRANSFER"
                            existingPhotoUrl={receivePhotoUrl}
                            label="Foto Bukti Penerimaan / Kondisi Tabung di Tujuan (Opsional)"
                            onPhotoUploaded={(url, metadata) => {
                              setReceivePhotoUrl(url);
                              setReceivePhotoMetadataId(metadata.photoId);
                              setReceivePhotoStoragePath(metadata.storagePath || null);
                            }}
                            onPhotoRemoved={() => {
                              setReceivePhotoUrl('');
                              setReceivePhotoMetadataId(null);
                              setReceivePhotoStoragePath(null);
                            }}
                          />
                        </div>
                      </div>

                      {receiveError && (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>{receiveError}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                        <button
                          type="button"
                          onClick={() => setSelectedTransferToReceive(null)}
                          className="px-3.5 py-1.5 rounded-lg bg-slate-100 border border-[#CBD5E1] text-[#475569] text-xs font-semibold hover:bg-slate-200"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingReceive}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition"
                        >
                          {isSubmittingReceive ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              <span>Menyimpan Penerimaan...</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Konfirmasi Terima Tabung (AVAILABLE)</span>
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* CANCEL TRANSFER CONFIRMATION MODAL (OVERLAY) */}
        {/* ========================================================================= */}
        {selectedTransferToCancel && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 shrink-0 border border-rose-200">
                  <Ban className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-[#0F172A]">Batalkan Transfer Tabung?</h3>
                  <p className="text-xs text-[#64748B]">
                    Membatalkan transfer <b className="text-[#0F172A]">{selectedTransferToCancel.transferId}</b> untuk tabung{' '}
                    <b className="text-[#0F172A]">{selectedTransferToCancel.cylinderNumber}</b>.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1 text-[#475569]">
                <div>Rute: <b className="text-[#0F172A]">{selectedTransferToCancel.sourceWarehouse} → {selectedTransferToCancel.destinationWarehouse}</b></div>
                <div>Surat Jalan: <b className="text-[#0F172A]">{selectedTransferToCancel.documentNumber}</b></div>
                <div>
                  Status Awal Tabung:{' '}
                  <b className={resolvedCancelRestoreStatus === 'EMPTY' ? 'text-amber-700' : 'text-emerald-700'}>
                    {resolvedCancelRestoreStatus}
                  </b>
                </div>
                <p className="text-[11px] text-amber-700 pt-1 border-t border-[#E2E8F0]">
                  Tabung akan dikembalikan ke status asal <b>{resolvedCancelRestoreStatus}</b> di Gudang {selectedTransferToCancel.sourceWarehouse}. History transfer tidak akan dihapus dan tercatat sebagai CANCELLED.
                </p>
              </div>

              <form onSubmit={handleSubmitCancel} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#0F172A]">
                    Alasan Pembatalan Transfer *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Contoh: Kesalahan nomor tabung pada surat jalan / armada ditunda"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:ring-2 focus:ring-rose-500 outline-none resize-none"
                  />
                </div>

                {cancelError && (
                  <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    {cancelError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTransferToCancel(null);
                      setCancelReason('');
                      setCancelError(null);
                    }}
                    className="px-3.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-white text-[#475569] text-xs font-semibold hover:bg-[#F1F5F9] transition"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingCancel}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition shadow-sm"
                  >
                    {isSubmittingCancel ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Membatalkan...</span>
                      </>
                    ) : (
                      <>
                        <Ban className="w-3.5 h-3.5" />
                        <span>Konfirmasi Batalkan</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TRANSFER DETAIL MODAL (OVERLAY) */}
        {/* ========================================================================= */}
        {selectedTransferDetail && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fade-in">
            <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-2xl shadow-2xl p-6 space-y-4 text-[#0F172A]">
              <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2.5">
                  <FileText className="w-5 h-5 text-indigo-600" />
                  <div>
                    <h3 className="text-base font-bold text-[#0F172A]">Detail Transfer Record</h3>
                    <p className="text-xs text-[#64748B] font-mono">{selectedTransferDetail.transferId}</p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedTransferDetail(null)}
                  className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div>
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Tabung</span>
                    <span className="font-mono font-bold text-base text-[#2563EB]">
                      {selectedTransferDetail.cylinderNumber}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Status Transfer</span>
                    <span className="font-bold text-indigo-700">{selectedTransferDetail.status}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[#334155]">
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Gudang Asal</span>
                    <span className="font-bold text-[#0F172A]">WH {selectedTransferDetail.sourceWarehouse}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Gudang Tujuan</span>
                    <span className="font-bold text-[#0F172A]">WH {selectedTransferDetail.destinationWarehouse}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Surat Jalan / Manifest</span>
                    <span className="font-bold text-[#0F172A]">{selectedTransferDetail.documentNumber}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Tanggal Kirim</span>
                    <span>{new Date(selectedTransferDetail.transferDate).toLocaleString('id-ID')}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Pengirim (Storeman)</span>
                    <span className="font-medium text-[#0F172A]">{selectedTransferDetail.sender}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block uppercase font-semibold">Penerima</span>
                    <span className="font-medium text-[#0F172A]">{selectedTransferDetail.receiver || '-'}</span>
                  </div>
                </div>

                {selectedTransferDetail.receivedAt && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">Diterima Pada:</span>
                    <span>{new Date(selectedTransferDetail.receivedAt).toLocaleString('id-ID')} oleh {selectedTransferDetail.receiver || selectedTransferDetail.receivedBy}</span>
                  </div>
                )}

                {selectedTransferDetail.cancelledAt && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                    <span className="text-[10px] uppercase font-bold text-rose-700 block">Dibatalkan Pada:</span>
                    <span>{new Date(selectedTransferDetail.cancelledAt).toLocaleString('id-ID')}</span>
                    <p className="mt-1 text-[11px] text-rose-700">Alasan: {selectedTransferDetail.cancelReason || '-'}</p>
                  </div>
                )}

                {selectedTransferDetail.notes && (
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] text-xs">
                    <span className="text-[10px] uppercase font-semibold text-[#64748B] block">Catatan:</span>
                    <span>{selectedTransferDetail.notes}</span>
                  </div>
                )}

                {/* Transfer Photos (Firebase Storage) */}
                {(selectedTransferDetail.photoUrl || selectedTransferDetail.receivePhotoUrl) && (
                  <div className="p-2.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                    <span className="text-[10px] uppercase font-bold text-[#64748B] block">Foto Dokumentasi Transfer:</span>
                    <div className="grid grid-cols-2 gap-2">
                      {selectedTransferDetail.photoUrl && (
                        <div>
                          <span className="text-[9px] text-[#64748B] block mb-1">Saat Pengiriman (Dispatch)</span>
                          <a href={selectedTransferDetail.photoUrl} target="_blank" rel="noreferrer" className="block rounded-lg overflow-hidden border border-[#CBD5E1] bg-slate-100 max-h-28 shadow-2xs">
                            <img src={selectedTransferDetail.photoUrl} alt="Foto Kirim" className="w-full h-24 object-cover hover:scale-105 transition" />
                          </a>
                        </div>
                      )}
                      {selectedTransferDetail.receivePhotoUrl && (
                        <div>
                          <span className="text-[9px] text-[#64748B] block mb-1">Saat Penerimaan (Receive)</span>
                          <a href={selectedTransferDetail.receivePhotoUrl} target="_blank" rel="noreferrer" className="block rounded-lg overflow-hidden border border-[#CBD5E1] bg-slate-100 max-h-28 shadow-2xs">
                            <img src={selectedTransferDetail.receivePhotoUrl} alt="Foto Terima" className="w-full h-24 object-cover hover:scale-105 transition" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenReceiptForTransfer(selectedTransferDetail);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs"
                >
                  <FileText className="w-4 h-4" />
                  <span>Cetak Bukti Transfer & Surat Jalan</span>
                </button>
                <button
                  onClick={() => setSelectedTransferDetail(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-semibold transition"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TRANSFER RECEIPT & DRIVER ATTACHMENT MODAL */}
        {/* ========================================================================= */}
        <TransferReceiptPdfModal
          isOpen={isReceiptModalOpen}
          onClose={() => setIsReceiptModalOpen(false)}
          data={transferReceiptData}
        />
      </div>
    </div>
  );
};
