import React, { useState, useMemo, useEffect } from 'react';
import { Cylinder, Warehouse, VendorModel, ReturnCondition, WarehouseModel, Transaction } from '../types';
import { useAuth } from '../context/AuthContext';
import { executeReturnToVendorTransaction, getLatestReceiveRecordForCylinder } from '../services/cylinderService';
import { CylinderPhotoUploader } from './CylinderPhotoUploader';
import { ReturnOutputPdfModal, ReturnOutputData } from './ReturnOutputPdfModal';
import { ReprintVendorReturnBatchModal } from './ReprintVendorReturnBatchModal';
import { getWarehousePicName, getStoremanLoginName } from '../utils/vendorUtils';
import {
  X,
  Truck,
  Building2,
  Calendar,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Info,
  Search,
  Check,
  ShieldAlert,
  Boxes,
  User,
  RotateCcw,
  Printer,
  Filter,
  Flame,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  targetCylinder: Cylinder | null;
  vendors: VendorModel[];
  cylinders?: Cylinder[];
  warehouses?: WarehouseModel[];
  transactions?: Transaction[];
}

export const ReturnToVendorModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSuccess,
  targetCylinder,
  vendors,
  cylinders = [],
  warehouses = [],
  transactions = [],
}) => {
  const { userProfile, currentRole, assignedWarehouse } = useAuth();

  // 1. Source warehouse state
  const [sourceWarehouse, setSourceWarehouse] = useState<Warehouse>(
    targetCylinder?.currentWarehouse || (assignedWarehouse !== 'ALL' ? assignedWarehouse : 'IDMG')
  );

  // 3. Cylinder selection state (supports multi-cylinder selection)
  const [selectedCylinderNumbers, setSelectedCylinderNumbers] = useState<string[]>(
    targetCylinder ? [targetCylinder.cylinderNumber] : []
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'EMPTY' | 'AVAILABLE'>('ALL');
  const [gasTypeFilter, setGasTypeFilter] = useState<string>('ALL');

  // 2. Vendor auto-derived from selected cylinder(s) receive data or master record with override option
  const [manualVendorOverride, setManualVendorOverride] = useState<boolean>(false);
  const [overrideVendorId, setOverrideVendorId] = useState<string>('');
  const [fetchedReceiveVendor, setFetchedReceiveVendor] = useState<{ vendorId: string; vendorName: string } | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function fetchVendorFromReceive() {
      const cylNum = targetCylinder?.cylinderNumber || (selectedCylinderNumbers.length > 0 ? selectedCylinderNumbers[0] : null);
      if (!cylNum) {
        if (isMounted) setFetchedReceiveVendor(null);
        return;
      }
      try {
        const receiveTx = await getLatestReceiveRecordForCylinder(cylNum);
        if (receiveTx && (receiveTx.vendorId || receiveTx.destinationVendorId) && isMounted) {
          const vId = receiveTx.vendorId || receiveTx.destinationVendorId || '';
          const vObj = vendors.find((v) => v.vendorId === vId || v.vendorCode === vId);
          setFetchedReceiveVendor({
            vendorId: vId,
            vendorName: vObj?.vendorName || vId,
          });
        } else if (isMounted) {
          setFetchedReceiveVendor(null);
        }
      } catch (err) {
        console.error('Failed to fetch receive record vendor:', err);
      }
    }
    fetchVendorFromReceive();
    return () => {
      isMounted = false;
    };
  }, [targetCylinder, selectedCylinderNumbers, vendors]);

  const derivedVendor = useMemo(() => {
    if (manualVendorOverride && overrideVendorId) {
      const vObj = vendors.find((v) => v.vendorId === overrideVendorId || v.vendorCode === overrideVendorId);
      return {
        vendorId: overrideVendorId,
        vendorName: vObj?.vendorName || overrideVendorId,
      };
    }
    if (fetchedReceiveVendor && fetchedReceiveVendor.vendorId) {
      return fetchedReceiveVendor;
    }
    if (targetCylinder) {
      const vObj = vendors.find((v) => v.vendorId === targetCylinder.vendorId || v.vendorCode === targetCylinder.vendorId);
      return {
        vendorId: targetCylinder.vendorId || '',
        vendorName: targetCylinder.vendorName || vObj?.vendorName || targetCylinder.vendorId || '',
      };
    }
    if (selectedCylinderNumbers.length > 0) {
      const firstCyl = cylinders.find((c) => c.cylinderNumber === selectedCylinderNumbers[0]);
      if (firstCyl) {
        const vObj = vendors.find((v) => v.vendorId === firstCyl.vendorId || v.vendorCode === firstCyl.vendorId);
        return {
          vendorId: firstCyl.vendorId || '',
          vendorName: firstCyl.vendorName || vObj?.vendorName || firstCyl.vendorId || '',
        };
      }
    }
    return { vendorId: '', vendorName: '' };
  }, [manualVendorOverride, overrideVendorId, fetchedReceiveVendor, targetCylinder, selectedCylinderNumbers, cylinders, vendors]);

  const selectedVendorId = derivedVendor.vendorId;
  const vendorName = derivedVendor.vendorName || selectedVendorId || '-';

  // 4. Document numbers
  const [documentNumber, setDocumentNumber] = useState<string>(
    `RET-VND-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 900 + 100)}`
  );
  const [deliveryNoteNumber, setDeliveryNoteNumber] = useState<string>('');

  // 5. Date & Condition & PIC
  const [returnDate, setReturnDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const [condition, setCondition] = useState<ReturnCondition>('GOOD');
  const [senderPIC, setSenderPIC] = useState<string>(
    getStoremanLoginName(userProfile)
  );

  // 6. Notes & Photos
  const [notes, setNotes] = useState<string>('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoMetadataId, setPhotoMetadataId] = useState<string | null>(null);
  const [photoStoragePath, setPhotoStoragePath] = useState<string | null>(null);

  // Flow states
  const [showConfirmationPrompt, setShowConfirmationPrompt] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // PDF output modal states
  const [createdPdfData, setCreatedPdfData] = useState<ReturnOutputData | null>(null);
  const [showPdfModal, setShowPdfModal] = useState<boolean>(false);
  const [autoPrintPdf, setAutoPrintPdf] = useState<boolean>(false);
  const [lastSubmittedForm, setLastSubmittedForm] = useState<ReturnOutputData | null>(null);
  const [isReprintBatchModalOpen, setIsReprintBatchModalOpen] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('last_vendor_return_form');
      if (saved) {
        setLastSubmittedForm(JSON.parse(saved));
      }
    } catch (e) {
      // ignore
    }
  }, [isOpen]);

  const handleReprintLastForm = () => {
    if (lastSubmittedForm) {
      setCreatedPdfData(lastSubmittedForm);
      setAutoPrintPdf(true);
      setShowPdfModal(true);
    }
  };

  // Complete Form Reset
  const resetForm = () => {
    setSelectedCylinderNumbers([]);
    setSearchQuery('');
    setStatusFilter('ALL');
    setGasTypeFilter('ALL');
    setManualVendorOverride(false);
    setOverrideVendorId('');
    setFetchedReceiveVendor(null);
    setDocumentNumber(
      `RET-VND-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 900 + 100)}`
    );
    setDeliveryNoteNumber('');
    setReturnDate(new Date().toISOString().slice(0, 10));
    setCondition('GOOD');
    setSenderPIC(getStoremanLoginName(userProfile));
    setNotes('');
    setPhotoUrl('');
    setPhotoMetadataId(null);
    setPhotoStoragePath(null);
    setShowConfirmationPrompt(false);
    setError(null);

    const defaultWh = assignedWarehouse !== 'ALL' ? assignedWarehouse : 'IDMG';
    setSourceWarehouse(defaultWh);
  };

  const handleCloseModal = () => {
    resetForm();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      resetForm();
    }
  }, [isOpen]);

  // Sync when targetCylinder changes
  useEffect(() => {
    if (targetCylinder) {
      if (targetCylinder.currentWarehouse) {
        setSourceWarehouse(targetCylinder.currentWarehouse);
      }
      setSelectedCylinderNumbers([targetCylinder.cylinderNumber]);
    }
  }, [targetCylinder]);

  // Keep senderPIC in sync with auth user login name
  useEffect(() => {
    setSenderPIC(getStoremanLoginName(userProfile));
  }, [userProfile]);

  // Base cylinders in warehouse eligible for return (excluding in-use, transfer, returned)
  const warehouseBaseCylinders = useMemo(() => {
    return cylinders.filter((c) => {
      // Must be physically in the source warehouse
      if (c.currentWarehouse !== sourceWarehouse) return false;

      // Status must not be IN_USE, TRANSFER, RETURNED_TO_VENDOR, INSPECTION, or active Safety HOLD
      if (
        c.safetyHold ||
        c.currentStatus === 'INSPECTION' ||
        c.currentStatus === 'IN_USE' ||
        c.currentStatus === 'TRANSFER' ||
        c.currentStatus === 'RETURNED_TO_VENDOR'
      ) {
        return false;
      }

      // If cylinders are already selected, ensure newly eligible cylinders share the same vendor
      if (selectedCylinderNumbers.length > 0) {
        const firstCyl = cylinders.find((x) => x.cylinderNumber === selectedCylinderNumbers[0]);
        if (firstCyl && firstCyl.vendorId && c.vendorId && c.vendorId !== firstCyl.vendorId) {
          return false;
        }
      }

      return true;
    });
  }, [cylinders, sourceWarehouse, selectedCylinderNumbers]);

  // Status counts for quick filter buttons (ALL, EMPTY, AVAILABLE, OTHER)
  const statusCounts = useMemo(() => {
    const counts = { ALL: warehouseBaseCylinders.length, EMPTY: 0, AVAILABLE: 0, OTHER: 0 };
    warehouseBaseCylinders.forEach((c) => {
      if (c.currentStatus === 'EMPTY') {
        counts.EMPTY += 1;
      } else if (c.currentStatus === 'AVAILABLE') {
        counts.AVAILABLE += 1;
      } else {
        counts.OTHER += 1;
      }
    });
    return counts;
  }, [warehouseBaseCylinders]);

  // Available gas types in the warehouse base cylinders with counts
  const availableGasTypes = useMemo(() => {
    const map = new Map<string, number>();
    warehouseBaseCylinders.forEach((c) => {
      const type = c.gasType || 'Standard';
      map.set(type, (map.get(type) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([gasType, count]) => ({ gasType, count }))
      .sort((a, b) => b.count - a.count);
  }, [warehouseBaseCylinders]);

  // Filter cylinders eligible for Return to Vendor based on statusFilter, gasTypeFilter, and searchQuery
  const eligibleCylinders = useMemo(() => {
    return warehouseBaseCylinders.filter((c) => {
      // Status filter (EMPTY or AVAILABLE)
      if (statusFilter !== 'ALL' && c.currentStatus !== statusFilter) {
        return false;
      }

      // Gas type filter (Jenis Gas / Tabung)
      if (gasTypeFilter !== 'ALL' && c.gasType !== gasTypeFilter) {
        return false;
      }

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          c.cylinderNumber.toLowerCase().includes(q) ||
          c.gasType.toLowerCase().includes(q) ||
          (c.cylinderSize || '').toLowerCase().includes(q) ||
          (c.vendorId || '').toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [warehouseBaseCylinders, statusFilter, gasTypeFilter, searchQuery]);

  if (!isOpen) return null;

  const handleToggleCylinderSelection = (cylNum: string) => {
    if (selectedCylinderNumbers.includes(cylNum)) {
      setSelectedCylinderNumbers(selectedCylinderNumbers.filter((n) => n !== cylNum));
    } else {
      if (selectedCylinderNumbers.length > 0) {
        const firstCyl = cylinders.find((c) => c.cylinderNumber === selectedCylinderNumbers[0]);
        const targetCyl = cylinders.find((c) => c.cylinderNumber === cylNum);
        if (
          firstCyl &&
          targetCyl &&
          firstCyl.vendorId &&
          targetCyl.vendorId &&
          firstCyl.vendorId !== targetCyl.vendorId
        ) {
          setError(`Semua tabung dalam satu pengembalian harus berasal dari vendor yang sama (${firstCyl.vendorId}).`);
          return;
        }
      }
      setError(null);
      setSelectedCylinderNumbers([...selectedCylinderNumbers, cylNum]);
    }
  };

  const handleSelectAllEligible = () => {
    const eligibleNums = eligibleCylinders.map((c) => c.cylinderNumber);
    const allFilteredSelected =
      eligibleNums.length > 0 && eligibleNums.every((num) => selectedCylinderNumbers.includes(num));

    if (allFilteredSelected) {
      setSelectedCylinderNumbers(selectedCylinderNumbers.filter((n) => !eligibleNums.includes(n)));
    } else {
      const merged = Array.from(new Set([...selectedCylinderNumbers, ...eligibleNums]));
      setSelectedCylinderNumbers(merged);
    }
  };

  const handleInitialSubmitCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (selectedCylinderNumbers.length === 0) {
      setError('Pilih minimal satu nomor tabung yang akan dikembalikan ke vendor!');
      return;
    }
    if (!documentNumber.trim()) {
      setError('Nomor Dokumen Pengembalian wajib diisi!');
      return;
    }
    if (!returnDate) {
      setError('Tanggal pengembalian wajib diisi!');
      return;
    }
    if (!senderPIC.trim()) {
      setError('PIC Pengirim wajib diisi!');
      return;
    }

    // Open confirmation summary prompt
    setShowConfirmationPrompt(true);
  };

  const handleConfirmedSubmit = async () => {
    if (loading) return;
    try {
      setLoading(true);
      setError(null);

      const performer = {
        uid: userProfile?.uid || 'user-default',
        email: userProfile?.email || 'storeman@company.com',
        displayName: senderPIC.trim() || userProfile?.displayName || 'Storeman',
        role: currentRole,
        assignedWarehouse: assignedWarehouse,
      };

      const trimmedDeliveryNote = deliveryNoteNumber.trim();

      await executeReturnToVendorTransaction({
        cylinderNumbers: selectedCylinderNumbers,
        sourceWarehouse,
        vendorId: selectedVendorId,
        vendorName,
        documentNumber: documentNumber.trim(),
        ...(trimmedDeliveryNote ? { deliveryNoteNumber: trimmedDeliveryNote } : {}),
        condition,
        returnDate,
        photoUrl: photoUrl.trim() || null,
        photoMetadataId: photoMetadataId || null,
        photoStoragePath: photoStoragePath || null,
        notes: notes.trim()
          ? `${notes.trim()} (PIC Pengirim: ${senderPIC.trim()})`
          : `Pengembalian langsung ke vendor oleh PIC ${senderPIC.trim()}`,
        user: performer,
      });

      const generatedPdfData: ReturnOutputData = {
        documentNumber: documentNumber.trim(),
        deliveryNoteNumber: trimmedDeliveryNote || undefined,
        transactionType: 'RETURN_TO_VENDOR',
        returnDate,
        sourceWarehouseOrDept: sourceWarehouse,
        destinationVendorOrWarehouse: vendorName || selectedVendorId,
        condition,
        notes: notes.trim(),
        senderPIC: senderPIC.trim() || getStoremanLoginName(userProfile),
        supervisorName: getWarehousePicName(sourceWarehouse, warehouses),
        vendorPIC: vendorName,
        cylinders: selectedCylinderNumbers.map((num) => {
          const c = cylinders.find((cyl) => cyl.cylinderNumber === num);
          return {
            cylinderNumber: num,
            gasType: c?.gasType || 'INDUSTRIAL GAS',
            cylinderSize: c?.cylinderSize || 'Standard',
            status: condition,
            notes: `Pengembalian ke vendor ${vendorName}`,
          };
        }),
      };

      try {
        localStorage.setItem('last_vendor_return_form', JSON.stringify(generatedPdfData));
        setLastSubmittedForm(generatedPdfData);
      } catch (e) {
        // ignore
      }

      setCreatedPdfData(generatedPdfData);
      setAutoPrintPdf(false);
      setLoading(false);
      setShowConfirmationPrompt(false);
      setShowPdfModal(true);
      onSuccess();
    } catch (err: any) {
      console.error('Error executing return to vendor:', err);
      setError(err?.message || 'Gagal memproses pengembalian tabung ke vendor.');
      setLoading(false);
      setShowConfirmationPrompt(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs animate-fade-in">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header (White Surface) */}
        <div className="p-5 sm:p-6 border-b border-[#E2E8F0] flex items-center justify-between bg-white">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-center text-[#7C3AED] shadow-xs">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                  RETURN CYLINDER TO VENDOR
                </h2>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-purple-100 text-[#7C3AED] font-mono font-bold border border-purple-200">
                  RTV
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                Pengembalian tabung langsung dari warehouse kepada vendor.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsReprintBatchModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#7C3AED] font-bold text-xs border border-purple-200 transition cursor-pointer"
              title="Cetak Ulang Dokumen Retur Vendor Berdasarkan No. Return (Satu Kesatuan Batch)"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cetak Ulang No. Retur</span>
            </button>
            <button
              onClick={handleCloseModal}
              className="p-2 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition"
              title="Tutup Form"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleInitialSubmitCheck} className="p-5 sm:p-6 space-y-5 overflow-y-auto bg-white">
          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Quick Re-print Banner if user forgot to print previously */}
          {lastSubmittedForm ? (
            <div className="p-3.5 bg-purple-50 border border-purple-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-purple-900 shadow-xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-purple-100 text-purple-700 rounded-lg">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-bold text-[#0F172A] block">
                    Kelupaan cetak form pengembalian sebelumnya?
                  </span>
                  <span className="text-purple-700 font-mono text-[11px]">
                    No. Dokumen: {lastSubmittedForm.documentNumber} ({lastSubmittedForm.destinationVendorOrWarehouse})
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReprintLastForm}
                  className="px-3 py-1.5 bg-[#7C3AED] hover:bg-purple-700 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 shrink-0 transition cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Form Terakhir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsReprintBatchModalOpen(true)}
                  className="px-3 py-1.5 bg-white hover:bg-purple-100 text-[#7C3AED] border border-purple-200 rounded-lg font-bold text-xs flex items-center gap-1.5 shrink-0 transition cursor-pointer"
                  title="Cari berdasarkan Nomor Dokumen Return Vendor lain"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Cari No. Lain</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 bg-purple-50/60 border border-purple-200/80 rounded-xl flex items-center justify-between gap-3 text-xs text-purple-900">
              <div className="flex items-center gap-2">
                <Printer className="w-4 h-4 text-purple-600 shrink-0" />
                <span className="text-[11px] text-slate-700">
                  Perlu cetak ulang dokumen pengembalian sebelumnya berdasarkan Nomor Return Vendor?
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsReprintBatchModalOpen(true)}
                className="text-xs font-bold text-purple-700 hover:text-purple-900 underline shrink-0 cursor-pointer"
              >
                Cari & Cetak Dokumen &rarr;
              </button>
            </div>
          )}

          {/* Visual Pathway Banner: WAREHOUSE {sourceWarehouse} → VENDOR {vendorName} */}
          <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#0284C7] font-bold">
              <Building2 className="w-4 h-4" />
              <span>WAREHOUSE {sourceWarehouse}</span>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-[#7C3AED] font-semibold border border-purple-200">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RETURN TO VENDOR</span>
            </div>
            <div className="flex items-center gap-2 text-[#16A34A] font-bold">
              <Truck className="w-4 h-4" />
              <span>VENDOR: {vendorName}</span>
            </div>
          </div>

          {/* Row 1: Warehouse Asal & Vendor Tujuan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 1. Warehouse Asal */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                1. Warehouse Asal *
              </label>
              <select
                value={sourceWarehouse}
                onChange={(e) => {
                  setSourceWarehouse(e.target.value as Warehouse);
                  setSelectedCylinderNumbers([]);
                }}
                disabled={!!targetCylinder}
                className="w-full bg-white border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] transition disabled:opacity-60"
              >
                <option value="IDMG">IDMG - Central Yard & Fabrication</option>
                <option value="LBCT">LBCT - Coal Terminal</option>
                <option value="SPCT">SPCT - Port & Maintenance</option>
              </select>
            </div>

            {/* 2. Vendor Tujuan (Auto-derived from receive data with override option) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#16A34A]" />
                  <span>2. Vendor Tujuan (Auto-Receive Origin) *</span>
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[#64748B] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={manualVendorOverride}
                    onChange={(e) => {
                      setManualVendorOverride(e.target.checked);
                      if (e.target.checked && !overrideVendorId && selectedVendorId) {
                        setOverrideVendorId(selectedVendorId);
                      }
                    }}
                    className="rounded border-[#E2E8F0] text-[#2563EB] focus:ring-[#2563EB] w-3.5 h-3.5"
                  />
                  <span>System Override (Manual)</span>
                </label>
              </div>

              {manualVendorOverride ? (
                <select
                  value={overrideVendorId}
                  onChange={(e) => setOverrideVendorId(e.target.value)}
                  className="w-full bg-white border border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] font-bold transition"
                >
                  <option value="">-- Pilih Vendor Override --</option>
                  {vendors.map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.vendorName} ({v.vendorId})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] font-bold flex items-center justify-between">
                  <span className="truncate">
                    {selectedVendorId
                      ? `${vendorName} (${selectedVendorId})`
                      : 'Pilih nomor tabung di bawah terlebih dahulu'}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-100 text-[#7C3AED] font-semibold shrink-0">
                    Auto-Derived
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Nomor Dokumen Pengembalian & Nomor Surat Jalan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 3. Nomor Dokumen Pengembalian */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>3. Nomor Dokumen Pengembalian *</span>
              </label>
              <input
                type="text"
                required
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Contoh: RET-VND-202610-01"
                className="w-full bg-white border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] font-mono transition"
              />
            </div>

            {/* 4. Nomor Surat Jalan */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#64748B]" />
                <span>4. Nomor Surat Jalan / DO Referensi</span>
              </label>
              <input
                type="text"
                value={deliveryNoteNumber}
                onChange={(e) => setDeliveryNoteNumber(e.target.value)}
                placeholder="Contoh: SJ-OUT-2026-9921"
                className="w-full bg-white border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] font-mono transition"
              />
            </div>
          </div>

          {/* Row 3: Tanggal Pengembalian, Kondisi Tabung, PIC Pengirim */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* 5. Tanggal Pengembalian */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>5. Tanggal Pengembalian *</span>
              </label>
              <input
                type="date"
                required
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="w-full bg-white border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] transition"
              />
            </div>

            {/* 6. Kondisi Tabung */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                6. Kondisi Tabung *
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as ReturnCondition)}
                className="w-full bg-white border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] font-semibold transition"
              >
                <option value="GOOD">GOOD (Baik / Siap Refill)</option>
                <option value="DAMAGED">DAMAGED (Rusak / Butuh Rekondisi)</option>
                <option value="NEED_INSPECTION">NEED INSPECTION (Perlu Pengecekan)</option>
              </select>
            </div>

            {/* 7. PIC Pengirim */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>7. PIC Pengirim *</span>
              </label>
              <input
                type="text"
                required
                value={senderPIC}
                onChange={(e) => setSenderPIC(e.target.value)}
                placeholder="Nama Petugas / Storeman"
                className="w-full bg-white border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] font-medium transition"
              />
            </div>
          </div>

          {/* Cylinder Selection Section */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#0F172A] flex items-center gap-1.5">
                <Boxes className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>
                  Pilih Nomor Tabung ({selectedCylinderNumbers.length} dari {eligibleCylinders.length} tersedia di {sourceWarehouse}) *
                </span>
              </label>

              {!targetCylinder && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllEligible}
                    className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                  >
                    {eligibleCylinders.length > 0 &&
                    eligibleCylinders.every((c) => selectedCylinderNumbers.includes(c.cylinderNumber))
                      ? 'Batalkan Semua'
                      : 'Pilih Semua'}
                  </button>
                  <div className="relative w-44">
                    <Search className="w-3 h-3 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari tabung..."
                      className="w-full pl-7 pr-2.5 py-1 bg-white border border-[#E2E8F0] rounded-lg text-[11px] text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Quick Status & Gas Type Filter Section */}
            {!targetCylinder && (
              <div className="p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Status Filter Tabs */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider pl-1 flex items-center gap-1">
                      <Filter className="w-3 h-3 text-[#7C3AED]" />
                      <span>Status:</span>
                    </span>

                    {/* Tab Semua */}
                    <button
                      type="button"
                      onClick={() => setStatusFilter('ALL')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                        statusFilter === 'ALL'
                          ? 'bg-[#0F172A] text-white shadow-xs'
                          : 'bg-white text-[#475569] hover:bg-[#F1F5F9] border border-[#CBD5E1]'
                      }`}
                    >
                      <span>Semua Status</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                          statusFilter === 'ALL' ? 'bg-slate-700 text-slate-200' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {statusCounts.ALL}
                      </span>
                    </button>

                    {/* Tab EMPTY (Tabung Kosong) */}
                    <button
                      type="button"
                      onClick={() => setStatusFilter('EMPTY')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                        statusFilter === 'EMPTY'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'bg-white text-amber-800 hover:bg-amber-50 border border-amber-300'
                      }`}
                      title="Filter hanya tabung dengan status EMPTY (Kosong)"
                    >
                      <span>EMPTY (Kosong)</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                          statusFilter === 'EMPTY' ? 'bg-amber-800 text-amber-100' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {statusCounts.EMPTY}
                      </span>
                    </button>

                    {/* Tab AVAILABLE (Tabung Tersedia) */}
                    <button
                      type="button"
                      onClick={() => setStatusFilter('AVAILABLE')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                        statusFilter === 'AVAILABLE'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white text-emerald-800 hover:bg-emerald-50 border border-emerald-300'
                      }`}
                      title="Filter hanya tabung dengan status AVAILABLE (Tersedia)"
                    >
                      <span>AVAILABLE (Tersedia)</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                          statusFilter === 'AVAILABLE'
                            ? 'bg-emerald-800 text-emerald-100'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {statusCounts.AVAILABLE}
                      </span>
                    </button>
                  </div>

                  {/* Gas Type Filter Dropdown */}
                  <div className="flex items-center gap-1.5 bg-white border border-[#CBD5E1] rounded-lg px-2.5 py-1 shadow-2xs">
                    <Flame className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                    <label htmlFor="gas-type-filter" className="text-[10px] font-bold text-[#64748B] uppercase">
                      Jenis Tabung:
                    </label>
                    <select
                      id="gas-type-filter"
                      value={gasTypeFilter}
                      onChange={(e) => setGasTypeFilter(e.target.value)}
                      className="bg-transparent text-[11px] font-bold text-[#0F172A] focus:outline-none cursor-pointer"
                    >
                      <option value="ALL">Semua Jenis Gas ({warehouseBaseCylinders.length})</option>
                      {availableGasTypes.map((g) => (
                        <option key={g.gasType} value={g.gasType}>
                          {g.gasType} ({g.count})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Sub-bar: Active Filters Status & Combined Reset */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#E2E8F0] text-[10px] text-[#64748B]">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-slate-500">Filter Aktif:</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-800 font-semibold">
                      Status: {statusFilter === 'ALL' ? 'Semua' : statusFilter}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold flex items-center gap-0.5">
                      <Flame className="w-2.5 h-2.5 text-orange-600" />
                      Jenis: {gasTypeFilter === 'ALL' ? 'Semua Gas' : gasTypeFilter}
                    </span>
                    {searchQuery.trim() && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                        Cari: "{searchQuery}"
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pr-1">
                    <span>
                      Ditemukan: <b className="text-[#0F172A] font-mono">{eligibleCylinders.length}</b> unit
                    </span>
                    {(statusFilter !== 'ALL' || gasTypeFilter !== 'ALL' || searchQuery.trim() !== '') && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('ALL');
                          setGasTypeFilter('ALL');
                          setSearchQuery('');
                        }}
                        className="text-[#2563EB] hover:underline font-bold cursor-pointer"
                      >
                        Reset Semua Filter
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {targetCylinder ? (
              /* Single pre-selected cylinder summary */
              <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#64748B] block">
                    Tabung Terpilih
                  </span>
                  <span className="font-mono font-bold text-sm text-[#0F172A]">
                    {targetCylinder.cylinderNumber}
                  </span>
                  <span className="text-xs text-[#64748B] ml-2">
                    ({targetCylinder.gasType} - {targetCylinder.cylinderSize || 'Standard'})
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-[#64748B] block">
                    Warehouse & Status
                  </span>
                  <span className="text-xs font-semibold text-[#0284C7]">
                    {targetCylinder.currentWarehouse} • {targetCylinder.currentStatus}
                  </span>
                </div>
              </div>
            ) : (
              /* Multi-cylinder table list with Gas Type, Size, Warehouse, Vendor, Status */
              <div className="border border-[#E2E8F0] rounded-xl overflow-hidden bg-white">
                <div className="max-h-52 overflow-y-auto divide-y divide-[#E2E8F0]">
                  {eligibleCylinders.length > 0 ? (
                    eligibleCylinders.map((cyl) => {
                      const isSelected = selectedCylinderNumbers.includes(cyl.cylinderNumber);
                      return (
                        <div
                          key={cyl.id || cyl.cylinderNumber}
                          onClick={() => handleToggleCylinderSelection(cyl.cylinderNumber)}
                          className={`flex items-center justify-between p-2.5 cursor-pointer transition ${
                            isSelected
                              ? 'bg-purple-50/70 text-[#0F172A]'
                              : 'hover:bg-[#F8FAFC] text-[#334155]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-4 h-4 rounded flex items-center justify-center border transition ${
                                isSelected
                                  ? 'bg-[#7C3AED] border-[#7C3AED] text-white'
                                  : 'border-[#CBD5E1] bg-white'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-xs text-[#0F172A]">
                                  {cyl.cylinderNumber}
                                </span>
                                <span className="text-[11px] font-semibold text-[#475569]">
                                  {cyl.gasType}
                                </span>
                                <span className="text-[10px] text-[#64748B]">
                                  ({cyl.cylinderSize || 'Std'})
                                </span>
                              </div>
                              <div className="text-[10px] text-[#64748B]">
                                Warehouse: <b className="text-[#0F172A]">{cyl.currentWarehouse}</b> • Vendor: {cyl.vendorId || '-'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                                cyl.currentStatus === 'EMPTY'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : cyl.currentStatus === 'AVAILABLE'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {cyl.currentStatus}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-8 text-center text-xs text-[#64748B]">
                      {statusFilter !== 'ALL'
                        ? `Tidak ada tabung berstatus ${statusFilter} di gudang ${sourceWarehouse} yang memenuhi syarat.`
                        : `Tidak ada tabung di gudang ${sourceWarehouse} yang memenuhi syarat.`}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Foto Bukti Pengembalian */}
          <CylinderPhotoUploader
            cylinderNumber={selectedCylinderNumbers[0] || 'RTV-MULTI'}
            photoType="RETURN"
            existingPhotoUrl={photoUrl}
            label="Foto Bukti Surat Jalan / Serah Terima Vendor (Opsional)"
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

          {/* Catatan */}
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Catatan Pengembalian (Opsional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Pengembalian batch tabung kosong rutin ke vendor..."
              className="w-full bg-white border border-[#E2E8F0] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl p-3 text-xs text-[#0F172A] placeholder-[#94A3B8] transition resize-none"
            />
          </div>

          {/* Ringkasan Konfirmasi Kebijakan */}
          <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-blue-950">Kebijakan Return to Vendor:</p>
              <p className="text-[11px] leading-relaxed text-blue-800">
                Tabung akan dikeluarkan dari stok warehouse dan dikembalikan langsung kepada vendor yang dipilih. Status tabung menjadi <strong className="font-semibold text-blue-950">RETURNED_TO_VENDOR</strong> dan tidak dihitung dalam Stock On Hand perusahaan.
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-600/20 disabled:opacity-50 transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Lanjutkan ke Konfirmasi ({selectedCylinderNumbers.length} Tabung)</span>
            </button>
          </div>
        </form>

        {/* ========================================================================= */}
        {/* MANDATORY CONFIRMATION SUMMARY PROMPT */}
        {/* ========================================================================= */}
        {showConfirmationPrompt && (
          <div className="fixed inset-0 z-60 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center text-[#7C3AED] mx-auto shadow-xs">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="text-center space-y-2">
                <h3 className="text-base font-bold text-[#0F172A]">
                  Konfirmasi Return to Vendor
                </h3>
                <p className="text-xs text-[#475569] leading-relaxed bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E2E8F0] text-left">
                  <span className="block font-medium text-[#0F172A] mb-2">
                    "Anda akan mengembalikan <strong>{selectedCylinderNumbers.length}</strong> tabung dari <strong>{sourceWarehouse}</strong> kepada <strong>{vendorName}</strong>. Tabung akan dikeluarkan dari Stock On Hand warehouse setelah transaksi berhasil dikonfirmasi."
                  </span>
                  <span className="block text-[11px] text-[#64748B] italic mb-2">
                    "Tabung akan dikeluarkan dari stok warehouse dan dikembalikan langsung kepada vendor yang dipilih."
                  </span>
                  <span className="block mt-2 font-semibold text-[#0F172A] border-t border-[#E2E8F0] pt-2">
                    • Jumlah: {selectedCylinderNumbers.length} tabung
                    <br />
                    • Asal: Warehouse {sourceWarehouse}
                    <br />
                    • Vendor Tujuan: {vendorName}
                    <br />
                    • No. Dokumen: {documentNumber}
                    <br />
                    • PIC: {senderPIC}
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmationPrompt(false)}
                  disabled={loading}
                  className="px-4 py-2.5 rounded-xl border border-[#E2E8F0] bg-white text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9] transition"
                >
                  Kembali Edit
                </button>
                <button
                  type="button"
                  onClick={handleConfirmedSubmit}
                  disabled={loading}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-600/20 disabled:opacity-50 transition"
                >
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Memproses Retur...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Ya, Konfirmasi Return to Vendor</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PDF Output Modal after submission */}
        {showPdfModal && createdPdfData && (
          <ReturnOutputPdfModal
            isOpen={showPdfModal}
            onClose={() => {
              setShowPdfModal(false);
              setCreatedPdfData(null);
              setAutoPrintPdf(false);
              resetForm();
              onClose();
            }}
            data={createdPdfData}
            autoPrint={autoPrintPdf}
          />
        )}

        {/* Reprint Vendor Return Batch Modal */}
        <ReprintVendorReturnBatchModal
          isOpen={isReprintBatchModalOpen}
          onClose={() => setIsReprintBatchModalOpen(false)}
          transactions={transactions}
          cylinders={cylinders}
          vendors={vendors}
          warehouses={warehouses}
        />
      </div>
    </div>
  );
};
