import React, { useState, useMemo } from 'react';
import { Cylinder, CylinderStatus, Warehouse, calculateAging, isCylinderReturnedToVendor, isValidForStockOnHand, VendorModel, TransferRecord, Transaction } from '../types';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from './StatusBadge';
import { AgingBadge } from './AgingBadge';
import { getVendorName } from '../utils/vendorUtils';
import { BulkQRCodeModal } from './BulkQRCodeModal';
import { MergeCylinderModal } from './MergeCylinderModal';
import { mergeDuplicateTransferCylinder } from '../services/cylinderDbService';
import {
  Search,
  Filter,
  Eye,
  QrCode,
  Edit3,
  Camera,
  RotateCcw,
  ArrowRightLeft,
  Wrench,
  User,
  HardHat,
  MapPin,
  Flame,
  Building2,
  LayoutGrid,
  List,
  PackagePlus,
  History,
  Printer,
  CheckSquare,
  Square,
  Check,
  Database,
  PlusCircle,
  AlertTriangle,
  GitMerge,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  selectedWarehouse: Warehouse | 'ALL';
  agingFilter: string | null;
  mode?: 'MASTER' | 'STOCK_ON_HAND';
  initialStatusFilter?: string;
  onViewDetails: (cylinder: Cylinder) => void;
  onOpenTransaction: (cylinder: Cylinder, defaultType?: any) => void;
  onViewQrCode: (cylinder: Cylinder) => void;
  onEditCylinder?: (cylinder: Cylinder) => void;
  onPreviewPhoto?: (photoUrl: string, title: string) => void;
  onOpenReceiveModal?: () => void;
  onOpenIssueModal?: (cylinder?: Cylinder) => void;
  onOpenReturnModal?: (cylinder?: Cylinder) => void;
  onOpenReturnVendorModal?: (cylinder?: Cylinder) => void;
  onOpenTransferModal?: (cylinder?: Cylinder, mode?: 'DISPATCH' | 'LIST' | 'RECEIVE') => void;
  onOpenHistoryModal?: (cylinder: Cylinder) => void;
  onOpenAddModal?: () => void;
  onSeedData?: () => void;
  isSeeding?: boolean;
  vendors?: VendorModel[];
  globalSearchQuery?: string;
  transfers?: TransferRecord[];
  transactions?: Transaction[];
}

export const CylinderList: React.FC<Props> = ({
  cylinders,
  selectedWarehouse,
  agingFilter,
  mode = 'STOCK_ON_HAND',
  initialStatusFilter,
  onViewDetails,
  onOpenTransaction,
  onViewQrCode,
  onEditCylinder,
  onPreviewPhoto,
  onOpenReceiveModal,
  onOpenIssueModal,
  onOpenReturnModal,
  onOpenReturnVendorModal,
  onOpenTransferModal,
  onOpenHistoryModal,
  onOpenAddModal,
  onSeedData,
  isSeeding = false,
  vendors = [],
  globalSearchQuery = '',
  transfers = [],
  transactions = [],
}) => {
  const { hasPermission, canAccessWarehouse, currentRole, userProfile, assignedWarehouse } = useAuth();
  const isStoreman = currentRole === 'STOREMAN';
  const userAssignedWh = (userProfile?.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') 
    ? userProfile.assignedWarehouse 
    : (assignedWarehouse && assignedWarehouse !== 'ALL' ? assignedWarehouse : null);
  const effectiveWh = userAssignedWh || (selectedWarehouse !== 'ALL' ? selectedWarehouse : 'ALL');

  const canViewMaster = hasPermission('CYLINDER_MASTER', 'view');
  const canCreateMaster = hasPermission('CYLINDER_MASTER', 'create');
  const canUpdateMaster = hasPermission('CYLINDER_MASTER', 'update');
  const canDeleteMaster = hasPermission('CYLINDER_MASTER', 'delete');

  const canCreateIssue = hasPermission('ISSUE_MODAL', 'create');
  const canCreateReturn = hasPermission('RETURN_MODAL', 'create');
  const canCreateTransfer = hasPermission('TRANSFER_MODAL', 'create');

  // Duplicate SN reconciliation & Merge Modal state
  const [selectedKeepBySn, setSelectedKeepBySn] = useState<Record<string, string>>({});
  const [mergingSn, setMergingSn] = useState<string | null>(null);
  const [mergeFeedback, setMergeFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isMergeModalOpen, setIsMergeModalOpen] = useState<boolean>(false);
  const [mergeInitialKeep, setMergeInitialKeep] = useState<Cylinder | null>(null);
  const [mergeInitialDup, setMergeInitialDup] = useState<Cylinder | null>(null);

  const duplicateSnGroups = useMemo(() => {
    const groups = new Map<string, Cylinder[]>();
    cylinders.forEach((c) => {
      const st = (c.status || c.currentStatus || '').trim().toUpperCase();
      if (st === 'CANCELLED' || st === 'DELETED') return;
      const sn = (c.serialNumber || c.snNumber || '').trim().toUpperCase();
      if (!sn || sn === '-' || sn === 'N/A') return;
      const list = groups.get(sn) || [];
      list.push(c);
      groups.set(sn, list);
    });

    const result: Array<{
      sn: string;
      items: Cylinder[];
      recommendedKeep: Cylinder;
      recommendedDuplicate: Cylinder;
    }> = [];

    groups.forEach((items, sn) => {
      if (items.length < 2) return;
      const transferCyl = items.find((c) => (c.currentStatus || c.status) === 'TRANSFER');
      const nonTransferCyl = items.find((c) => (c.currentStatus || c.status) !== 'TRANSFER');
      // If one cylinder is stuck in TRANSFER (renamed PN) and another already received the transfer,
      // recommend keeping the TRANSFER PN so it receives the destination warehouse & status while deleting the duplicate.
      const recommendedKeep = transferCyl && nonTransferCyl ? transferCyl : items[0];
      const recommendedDuplicate = items.find((c) => c !== recommendedKeep) || items[1];
      result.push({ sn, items, recommendedKeep, recommendedDuplicate });
    });

    return result;
  }, [cylinders]);

  const handleMergeDuplicateSn = async (sn: string, keepCyl: Cylinder, dupCyl: Cylinder) => {
    if (!userProfile) return;
    setMergingSn(sn);
    setMergeFeedback(null);
    try {
      await mergeDuplicateTransferCylinder({
        keepCylinderId: keepCyl.id || keepCyl.cylinderId || keepCyl.cylinderNumber,
        duplicateCylinderId: dupCyl.id || dupCyl.cylinderId || dupCyl.cylinderNumber,
        user: {
          uid: userProfile.uid,
          email: userProfile.email,
          displayName: userProfile.displayName || userProfile.email,
          role: currentRole,
        },
      });
      setMergeFeedback({
        type: 'success',
        text: `Berhasil menggabungkan duplikat SN ${sn}: duplikat ${dupCyl.cylinderNumber} dihapus dan data resmi disinkronkan ke PN ${keepCyl.cylinderNumber}.`,
      });
      setTimeout(() => setMergeFeedback(null), 7000);
    } catch (err: any) {
      setMergeFeedback({
        type: 'error',
        text: err?.message || 'Gagal menggabungkan data duplikat tabung.',
      });
    } finally {
      setMergingSn(null);
    }
  };
  const canCreateReceive = hasPermission('RECEIVE_MODAL', 'create');

  const [searchTerm, setSearchTerm] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<string>(effectiveWh);
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter || 'ALL');
  const [gasFilter, setGasFilter] = useState<string>('ALL');
  const [vendorFilter, setVendorFilter] = useState<string>('ALL');
  const [sizeFilter, setSizeFilter] = useState<string>('ALL');
  const [agingLocalFilter, setAgingLocalFilter] = useState<string>(agingFilter || 'ALL');
  const [viewMode, setViewMode] = useState<'TABLE' | 'CARDS'>('TABLE');

  // Multi-selection states for Bulk QR Code Printing
  const [selectedCylinderIds, setSelectedCylinderIds] = useState<string[]>([]);
  const [isBulkQrModalOpen, setIsBulkQrModalOpen] = useState<boolean>(false);

  // Sync when parent prop changes
  React.useEffect(() => {
    if (userAssignedWh) {
      setWarehouseFilter(userAssignedWh);
    } else if (selectedWarehouse) {
      setWarehouseFilter(selectedWarehouse);
    }
  }, [selectedWarehouse, userAssignedWh]);

  React.useEffect(() => {
    if (initialStatusFilter !== undefined) {
      setStatusFilter(initialStatusFilter);
    }
  }, [initialStatusFilter]);

  React.useEffect(() => {
    if (agingFilter) {
      setAgingLocalFilter(agingFilter);
    }
  }, [agingFilter]);

  // Unique gas types for dropdown
  const gasTypes = useMemo(() => {
    const set = new Set<string>();
    cylinders.forEach((c) => {
      if (c.gasType) set.add(c.gasType);
    });
    return Array.from(set);
  }, [cylinders]);

  // Unique vendors for dropdown
  const vendorList = useMemo(() => {
    const set = new Set<string>();
    cylinders.forEach((c) => {
      if (c.vendorId) set.add(c.vendorId);
    });
    return Array.from(set);
  }, [cylinders]);

  // Unique cylinder sizes for dropdown
  const sizeList = useMemo(() => {
    const set = new Set<string>();
    cylinders.forEach((c) => {
      const sz = c.cylinderSize || c.capacity;
      if (sz) set.add(sz.trim());
    });
    return Array.from(set).sort();
  }, [cylinders]);

  const matchedCylinderNumbers = useMemo(() => {
    const set = new Set<string>();
    if (!globalSearchQuery || !globalSearchQuery.trim()) return set;
    const q = globalSearchQuery.toLowerCase().trim();

    transactions.forEach((t) => {
      if (
        (t.documentNumber || '').toLowerCase().includes(q) ||
        (t.deliveryNoteNumber || '').toLowerCase().includes(q) ||
        (t.referenceDocNumber || '').toLowerCase().includes(q) ||
        (t.returnDocumentNumber || '').toLowerCase().includes(q)
      ) {
        if (t.cylinderNumber) set.add(t.cylinderNumber.toUpperCase());
      }
    });

    transfers.forEach((tr: any) => {
      if ((tr.documentNumber || '').toLowerCase().includes(q)) {
        if (tr.cylinderNumber) set.add(tr.cylinderNumber.toUpperCase());
        if (Array.isArray(tr.cylinderNumbers)) {
          tr.cylinderNumbers.forEach((cn: string) => set.add(cn.toUpperCase()));
        }
      }
    });

    return set;
  }, [globalSearchQuery, transactions, transfers]);

  // Vendor Name Resolver Helper
  const getVendorDisplayName = (vendorId?: string | null, vendorName?: string | null) => {
    return getVendorName(vendorId, vendorName, vendors);
  };

  // Filtered cylinders
  const filteredCylinders = useMemo(() => {
    return cylinders.filter((c) => {
      // Global Search
      if (globalSearchQuery) {
        const q = globalSearchQuery.toLowerCase();
        const cNum = (c.cylinderNumber || c.id || '').toUpperCase();
        if (
          !matchedCylinderNumbers.has(cNum) &&
          !(c.id || '').toLowerCase().includes(q) &&
          !(c.cylinderNumber || '').toLowerCase().includes(q) &&
          !(c.serialNumber || '').toLowerCase().includes(q) &&
          !(c.snNumber || '').toLowerCase().includes(q) &&
          !(c.barcode || '').toLowerCase().includes(q) &&
          !(c.qrCodeData || '').toLowerCase().includes(q) &&
          !(c.returnDocumentNumber || '').toLowerCase().includes(q) &&
          !(c.documentNumber || '').toLowerCase().includes(q) &&
          !(c.gasType || '').toLowerCase().includes(q) &&
          !(c.currentWarehouse || '').toLowerCase().includes(q) &&
          !(c.currentUser || c.currentPIC || '').toLowerCase().includes(q) &&
          !(c.currentEquipment || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }

      // If STOCK_ON_HAND mode, allow valid stock OR empty cylinders in warehouse
      if (mode === 'STOCK_ON_HAND') {
        if (isCylinderReturnedToVendor(c)) return false;
        const st = (c.status || c.currentStatus || '').trim().toUpperCase();
        if (st === 'CANCELLED' || st === 'DELETED') return false;
        if (!isValidForStockOnHand(c) && st !== 'EMPTY') {
          return false;
        }
      }

      // In MASTER mode, statusFilter === 'ALL' includes RETURNED_TO_VENDOR. In SOH mode or if not master, exclude returned unless explicitly filtered.
      if (mode !== 'MASTER') {
        if (statusFilter === 'ALL' && isCylinderReturnedToVendor(c)) {
          return false;
        }
      }

      // Warehouse filter
      const targetWh = userAssignedWh || (warehouseFilter !== 'ALL' ? warehouseFilter : selectedWarehouse);
      if (targetWh !== 'ALL') {
        const cylWh = c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || (c as any).assignedWarehouse;
        if (cylWh !== targetWh) {
          return false;
        }
      }

      // Status filter
      if (statusFilter !== 'ALL') {
        const matchesStatus = 
          (c.status && c.status.trim().toUpperCase() === statusFilter.trim().toUpperCase()) ||
          (c.currentStatus && c.currentStatus.trim().toUpperCase() === statusFilter.trim().toUpperCase()) ||
          (statusFilter === 'RETURNED_TO_VENDOR' && isCylinderReturnedToVendor(c));
        if (!matchesStatus) return false;
      }

      // Gas filter
      if (gasFilter !== 'ALL' && c.gasType !== gasFilter) {
        return false;
      }

      // Size / Capacity filter
      if (sizeFilter !== 'ALL') {
        const cylSz = (c.cylinderSize || c.capacity || '').trim();
        if (cylSz !== sizeFilter) return false;
      }

      // Vendor filter
      if (vendorFilter !== 'ALL') {
        if (vendorFilter === 'INTERNAL' && c.vendorId) return false;
        if (vendorFilter !== 'INTERNAL' && c.vendorId !== vendorFilter) return false;
      }

      // Aging filter (check local filter or prop filter)
      const activeAging = agingLocalFilter !== 'ALL' ? agingLocalFilter : agingFilter;
      if (activeAging && activeAging !== 'ALL') {
        const aging = calculateAging(c.holdingStartDate || c.statusChangedAt);
        if (aging.category !== activeAging) {
          return false;
        }
      }

      // Search query (cylinder number, serial number, barcode, document number, gas type, currentUser, currentEquipment, location)
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchNumber = c.cylinderNumber.toLowerCase().includes(q);
        const matchSerial = (c.serialNumber || c.snNumber || '').toLowerCase().includes(q);
        const matchBarcode = (c.barcode || c.qrCodeData || '').toLowerCase().includes(q);
        const matchDoc = (c.returnDocumentNumber || c.documentNumber || '').toLowerCase().includes(q);
        const matchGas = c.gasType.toLowerCase().includes(q);
        const matchUser = (c.currentUser || c.currentPIC || '').toLowerCase().includes(q);
        const matchEq = (c.currentEquipment || '').toLowerCase().includes(q);
        const matchLoc = (c.locationDetail || c.currentLocationDetail || '').toLowerCase().includes(q);
        return matchNumber || matchSerial || matchBarcode || matchDoc || matchGas || matchUser || matchEq || matchLoc;
      }

      return true;
    });
  }, [cylinders, selectedWarehouse, statusFilter, gasFilter, sizeFilter, vendorFilter, agingFilter, searchTerm, warehouseFilter, agingLocalFilter, globalSearchQuery]);

  // Selected cylinders list for Bulk Modal
  const selectedCylinders = useMemo(() => {
    return filteredCylinders.filter((c) => {
      const key = c.id || c.cylinderId || c.cylinderNumber;
      return selectedCylinderIds.includes(key);
    });
  }, [filteredCylinders, selectedCylinderIds]);

  const isAllFilteredSelected =
    filteredCylinders.length > 0 &&
    filteredCylinders.every((c) => selectedCylinderIds.includes(c.id || c.cylinderId || c.cylinderNumber));

  const toggleSelectAllFiltered = () => {
    if (isAllFilteredSelected) {
      setSelectedCylinderIds([]);
    } else {
      setSelectedCylinderIds(filteredCylinders.map((c) => c.id || c.cylinderId || c.cylinderNumber));
    }
  };

  const toggleSelectCylinder = (key: string) => {
    if (selectedCylinderIds.includes(key)) {
      setSelectedCylinderIds(selectedCylinderIds.filter((id) => id !== key));
    } else {
      setSelectedCylinderIds([...selectedCylinderIds, key]);
    }
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
      {/* Search and Filters Header */}
      <div className="p-4 border-b border-[#E2E8F0] bg-white space-y-3">
        {/* Search input - full width prominent bar */}
        <div className="relative w-full">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari No Tabung (e.g. CYL-OX-101), Pemakai, Equipment, atau Lokasi..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-2xs transition"
          />
        </div>

        {/* Filter dropdowns & View Mode Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Warehouse Filter */}
            {userAssignedWh ? (
              <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-bold flex items-center gap-1.5">
                <span>WH: {userAssignedWh}</span>
              </div>
            ) : (
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium shadow-2xs"
              >
                <option value="ALL">Semua Warehouse</option>
                <option value="IDMG">WH IDMG</option>
                <option value="LBCT">WH LBCT</option>
                <option value="SPCT">WH SPCT</option>
              </select>
            )}

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs font-medium"
            >
              <option value="ALL">Semua Status</option>
              <option value="AVAILABLE">AVAILABLE (Tabung Berisi)</option>
              <option value="EMPTY">EMPTY (Tabung Kosong)</option>
              <option value="IN_USE">IN_USE (Dipakai)</option>
              <option value="TRANSFER">TRANSFER (Transit)</option>
              <option value="VENDOR">VENDOR (Refill)</option>
              <option value="RETURNED">RETURNED</option>
              <option value="RETURNED_TO_VENDOR">RETURNED_TO_VENDOR</option>
              <option value="DAMAGED">DAMAGED (Rusak)</option>
              <option value="INSPECTION">INSPECTION</option>
              <option value="LOST">LOST (Hilang)</option>
              <option value="RETIRED">RETIRED</option>
            </select>

            {/* Aging Filter */}
            <select
              value={agingLocalFilter}
              onChange={(e) => setAgingLocalFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium shadow-2xs"
            >
              <option value="ALL">Semua Aging</option>
              <option value="NORMAL">NORMAL (&le;30 Hari)</option>
              <option value="MONITOR">MONITOR (31-60 Hari)</option>
              <option value="WARNING">WARNING (61-90 Hari)</option>
              <option value="OVERDUE">OVERDUE (&gt;90 Hari)</option>
            </select>

            {/* Gas Type Filter */}
            <select
              value={gasFilter}
              onChange={(e) => setGasFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs font-medium"
            >
              <option value="ALL">Semua Jenis Gas</option>
              {gasTypes.map((gas) => (
                <option key={gas} value={gas}>
                  {gas}
                </option>
              ))}
            </select>

            {/* Size Filter */}
            <select
              value={sizeFilter}
              onChange={(e) => setSizeFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs font-medium"
            >
              <option value="ALL">Semua Ukuran (Size)</option>
              {sizeList.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>

            {/* Vendor Filter */}
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs font-medium"
            >
              <option value="ALL">Semua Vendor</option>
              <option value="INTERNAL">Milik Internal</option>
              {vendorList.map((vnd) => {
                const vName = getVendorDisplayName(vnd);
                return (
                  <option key={vnd} value={vnd}>
                    {vName ? `${vName} (${vnd})` : vnd}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center gap-2.5">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-xl bg-[#F1F5F9] p-0.5 border border-[#E2E8F0]">
              <button
                onClick={() => setViewMode('TABLE')}
                className={`p-1.5 rounded-lg text-xs transition ${
                  viewMode === 'TABLE' ? 'bg-[#2563EB] text-white shadow-2xs' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
                title="Tampilan Tabel Detail"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('CARDS')}
                className={`p-1.5 rounded-lg text-xs transition ${
                  viewMode === 'CARDS' ? 'bg-[#2563EB] text-white shadow-2xs' : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
                title="Tampilan Kartu Cepat"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            {/* Reset button */}
            {(searchTerm || statusFilter !== 'ALL' || gasFilter !== 'ALL' || vendorFilter !== 'ALL' || warehouseFilter !== 'ALL' || agingLocalFilter !== 'ALL') && (
              <button
                onClick={() => {
                  setSearchTerm('');
                  setWarehouseFilter('ALL');
                  setStatusFilter('ALL');
                  setGasFilter('ALL');
                  setVendorFilter('ALL');
                  setAgingLocalFilter('ALL');
                }}
                className="px-3 py-1.5 text-xs text-[#2563EB] hover:text-blue-700 font-bold underline"
              >
                Reset Filter
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Duplicate Serial Number Reconciliation Banner */}
      {mergeFeedback && (
        <div
          className={`px-4 py-3 border-b text-xs flex items-center justify-between gap-3 ${
            mergeFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {mergeFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{mergeFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setMergeFeedback(null)}
            className="text-[11px] font-bold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {duplicateSnGroups.length > 0 && (canUpdateMaster || canDeleteMaster || currentRole === 'ADMIN') && (
        <div className="px-4 py-3 bg-amber-50/90 border-b border-amber-200 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950">
              <div className="font-bold">
                Terdeteksi {duplicateSnGroups.length} Nomor Seri (SN) Tabung Duplikat
              </div>
              <p className="text-[11px] text-amber-900/90 mt-0.5">
                Tabung dengan SN yang sama tercatat lebih dari satu nomor tabung (misalnya akibat perubahan nomor tabung saat status IN TRANSFER). Pilih nomor tabung resmi yang dipertahankan lalu klik gabungkan untuk menyinkronkan status dan menghapus duplikatnya.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {duplicateSnGroups.map((group) => {
              const selectedKeepNum =
                selectedKeepBySn[group.sn] || group.recommendedKeep.cylinderNumber;
              const keepCyl =
                group.items.find((c) => c.cylinderNumber === selectedKeepNum) ||
                group.recommendedKeep;
              const dupCyl =
                group.items.find((c) => c.cylinderNumber !== keepCyl.cylinderNumber) ||
                group.recommendedDuplicate;
              const isMerging = mergingSn === group.sn;

              return (
                <div
                  key={group.sn}
                  className="bg-white border border-amber-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-mono font-bold text-[10px]">
                        SN: {group.sn}
                      </span>
                      <span className="text-[11px] text-slate-600">
                        {group.items.length} data ditemukan
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {group.items.map((item) => {
                        const isKept = item.cylinderNumber === keepCyl.cylinderNumber;
                        const st = item.currentStatus || item.status;
                        return (
                          <button
                            key={item.id || item.cylinderNumber}
                            type="button"
                            onClick={() =>
                              setSelectedKeepBySn((prev) => ({
                                ...prev,
                                [group.sn]: item.cylinderNumber,
                              }))
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                              isKept
                                ? 'bg-blue-50 border-blue-400 text-blue-950 ring-1 ring-blue-300'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold">{item.cylinderNumber}</span>
                              <span
                                className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                                  isKept
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {isKept ? 'Pertahankan' : 'Hapus Duplikat'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-600 mt-0.5">
                              WH {item.currentWarehouse} • {st}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isMerging}
                    onClick={() => handleMergeDuplicateSn(group.sn, keepCyl, dupCyl)}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition shadow-xs shrink-0 cursor-pointer"
                  >
                    {isMerging ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Menggabungkan...</span>
                      </>
                    ) : (
                      <>
                        <GitMerge className="w-3.5 h-3.5" />
                        <span>
                          Gabungkan ke PN {keepCyl.cylinderNumber} (Hapus {dupCyl.cylinderNumber})
                        </span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Results Count Bar */}
      <div className="px-4 py-2 bg-[#F1F5F9] border-b border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
        <div>
          Menampilkan <span className="font-semibold text-[#0F172A]">{filteredCylinders.length}</span> dari{' '}
          <span className="font-semibold text-[#0F172A]">{cylinders.length}</span> tabung
          {selectedWarehouse !== 'ALL' && ` di Warehouse ${selectedWarehouse}`}
          {agingFilter && ` [Aging: ${agingFilter}]`}
        </div>
        <div className="text-[11px] text-[#64748B] hidden sm:block">
          Sinkronisasi Real-Time Cloud Firestore
        </div>
      </div>

      {/* BULK SELECTION ACTION BAR */}
      <div className="px-4 py-2.5 bg-[#F8FAFC] text-[#0F172A] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-3">
          <button
            onClick={toggleSelectAllFiltered}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-xs font-bold text-[#0F172A] border border-[#CBD5E1] transition shadow-2xs"
          >
            {isAllFilteredSelected ? (
              <CheckSquare className="w-4 h-4 text-[#2563EB]" />
            ) : (
              <Square className="w-4 h-4 text-[#64748B]" />
            )}
            <span>{isAllFilteredSelected ? 'Batal Pilih Semua' : 'Pilih Semua Terlihat'}</span>
          </button>

          <span className="text-xs font-bold text-[#334155]">
            Terpilih: <strong className="text-[#2563EB] text-sm font-mono">{selectedCylinderIds.length}</strong> Tabung
          </span>

          {selectedCylinderIds.length > 0 && (
            <button
              onClick={() => setSelectedCylinderIds([])}
              className="text-xs text-[#64748B] hover:text-[#0F172A] underline font-medium"
            >
              Reset Pilihan
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          {(canUpdateMaster || canDeleteMaster || currentRole === 'ADMIN') && (
            <button
              type="button"
              onClick={() => {
                if (selectedCylinders.length === 2) {
                  const [first, second] = selectedCylinders;
                  const stFirst = first.currentStatus || first.status;
                  const stSecond = second.currentStatus || second.status;
                  if (stSecond === 'TRANSFER' && stFirst !== 'TRANSFER') {
                    setMergeInitialKeep(second);
                    setMergeInitialDup(first);
                  } else {
                    setMergeInitialKeep(first);
                    setMergeInitialDup(second);
                  }
                } else {
                  setMergeInitialKeep(null);
                  setMergeInitialDup(null);
                }
                setIsMergeModalOpen(true);
              }}
              className={`px-3.5 py-2 rounded-xl font-extrabold text-xs shadow-xs flex items-center gap-1.5 transition shrink-0 cursor-pointer border ${
                selectedCylinders.length === 2 || duplicateSnGroups.length > 0
                  ? 'bg-amber-600 hover:bg-amber-700 text-white border-amber-700'
                  : 'bg-white hover:bg-amber-50 text-amber-800 border-amber-300'
              }`}
              title="Gabungkan 2 data tabung yang sama (duplikat) menjadi satu data resmi"
            >
              <GitMerge className="w-4 h-4" />
              <span>
                {selectedCylinders.length === 2
                  ? 'Merger 2 Tabung Terpilih'
                  : 'Merger Tabung'}
              </span>
              {duplicateSnGroups.length > 0 && selectedCylinders.length !== 2 && (
                <span className="px-1.5 py-0.5 rounded-full bg-white text-amber-800 font-mono text-[10px] font-black leading-none">
                  {duplicateSnGroups.length}
                </span>
              )}
            </button>
          )}

          <button
            onClick={() => setIsBulkQrModalOpen(true)}
            disabled={selectedCylinderIds.length === 0}
            className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold text-xs shadow-md flex items-center gap-2 transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak QR Massal (70x50mm) {selectedCylinderIds.length > 0 ? `(${selectedCylinderIds.length})` : ''}</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredCylinders.length === 0 ? (
        cylinders.length === 0 ? (
          <div className="text-center py-12 px-4 space-y-4 max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center mx-auto text-[#2563EB] shadow-xs">
              <Database className="w-8 h-8" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold mb-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Terkoneksi ke Firestore: ai-studio-cylinderinventor</span>
              </div>
              <h3 className="text-base font-bold text-[#0F172A]">Database Siap & Belum Ada Data Tabung</h3>
              <p className="text-xs text-[#64748B] mt-1.5 leading-relaxed">
                Database Firestore baru Anda sudah aktif dan terhubung. Anda dapat langsung memuat data contoh untuk simulasi (IDMG, LBCT, SPCT) atau mulai mendaftarkan tabung baru.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {onSeedData && (
                <button
                  onClick={onSeedData}
                  disabled={isSeeding}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-bold shadow-md shadow-amber-600/20 transition active:scale-[0.98]"
                >
                  <Database className="w-4 h-4" />
                  <span>{isSeeding ? 'Memuat Data Tabung...' : 'Muat Data Contoh Tabung (Seed Demo)'}</span>
                </button>
              )}
              {onOpenReceiveModal && (
                <button
                  onClick={onOpenReceiveModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>Terima dari Vendor (RECEIVE)</span>
                </button>
              )}
              {onOpenAddModal && (
                <button
                  onClick={onOpenAddModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Registrasi Tabung</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center py-12 px-4 space-y-3">
            <Flame className="w-12 h-12 text-[#94A3B8] mx-auto" />
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">Tidak ada tabung ditemukan</h3>
              <p className="text-xs text-[#64748B] max-w-sm mx-auto mt-1">
                Coba sesuaikan kata kunci pencarian atau ubah filter warehouse, vendor, dan status di atas.
              </p>
            </div>
            {onOpenReceiveModal && (
              <button
                onClick={onOpenReceiveModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition"
              >
                <PackagePlus className="w-4 h-4" />
                <span>Terima Tabung Baru dari Vendor (RECEIVE)</span>
              </button>
            )}
          </div>
        )
      ) : viewMode === 'CARDS' ? (
        /* WAREHOUSE STOREMAN CARD VIEW */
        <div className="p-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 bg-[#F8FAFC]">
          {filteredCylinders.map((cyl) => {
            const key = cyl.id || cyl.cylinderId || cyl.cylinderNumber;
            const isSelected = selectedCylinderIds.includes(key);
            const aging = calculateAging(cyl.holdingStartDate || cyl.statusChangedAt);
            const isOverdue = aging.category === 'OVERDUE';
            const status = cyl.status || cyl.currentStatus;

            return (
              <div
                key={key}
                className={`bg-white p-4 rounded-xl border transition flex flex-col justify-between space-y-3 shadow-sm ${
                  isSelected
                    ? 'border-[#2563EB] ring-2 ring-blue-600/20 bg-blue-50/20'
                    : isOverdue
                    ? 'border-red-300 bg-red-50/30'
                    : 'border-[#E2E8F0] hover:border-slate-300'
                }`}
              >
                {/* Card Top: Number, Photo thumbnail, Status */}
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectCylinder(key)}
                        className="w-4 h-4 rounded text-[#2563EB] focus:ring-blue-500 cursor-pointer"
                      />
                      <button
                        onClick={() => onViewQrCode(cyl)}
                        className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB] shrink-0 hover:bg-blue-100 transition"
                        title="Tampilkan QR Code"
                      >
                        <QrCode className="w-5 h-5" />
                      </button>
                      <div>
                        <div className="font-mono font-black text-[#0F172A] text-base tracking-wide">
                          {cyl.cylinderNumber}
                        </div>
                        {(cyl.serialNumber || cyl.snNumber) && (
                          <div className="text-[10px] font-mono text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 inline-block">
                            SN: {cyl.serialNumber || cyl.snNumber}
                          </div>
                        )}
                        <div className="text-xs text-[#64748B] mt-0.5">
                          {cyl.gasType} • {cyl.cylinderSize || cyl.capacity}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={status} size="sm" cylinder={cyl} />
                  </div>

                  {/* Warehouse & Location */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#2563EB]">
                      <MapPin className="w-3 h-3 text-[#2563EB]" />
                      {cyl.currentWarehouse}
                    </span>
                    <span className="text-[#64748B] text-[11px] truncate max-w-[170px]" title={cyl.locationDetail || cyl.currentLocationDetail}>
                      {cyl.locationDetail || cyl.currentLocationDetail || 'Main Storage Rack'}
                    </span>
                  </div>

                  {/* In-Use Tracking */}
                  {status === 'IN_USE' && (
                    <div className="mt-2.5 p-2 bg-sky-50 rounded-lg border border-sky-200 text-xs space-y-0.5">
                      <div className="text-sky-900 font-semibold truncate flex items-center gap-1">
                        <User className="w-3 h-3 text-sky-600" />
                        <span>PIC: {cyl.currentUser || cyl.currentPIC || '-'}</span>
                      </div>
                      <div className="text-amber-800 text-[11px] truncate flex items-center gap-1">
                        <HardHat className="w-3 h-3 text-amber-600" />
                        <span>Unit: {cyl.currentEquipment || '-'}</span>
                      </div>
                    </div>
                  )}

                  {/* Vendor if present */}
                  {cyl.vendorId && (
                    <div className="mt-2 text-[11px] text-purple-700 flex items-center gap-1 font-medium truncate" title={getVendorDisplayName(cyl.vendorId, cyl.vendorName) || cyl.vendorId}>
                      <Building2 className="w-3 h-3 text-purple-600 shrink-0" />
                      <span className="truncate">
                        Vendor: <strong className="text-purple-800">{getVendorDisplayName(cyl.vendorId, cyl.vendorName) || cyl.vendorId}</strong>
                        {getVendorDisplayName(cyl.vendorId, cyl.vendorName) && ` (${cyl.vendorId})`}
                      </span>
                    </div>
                  )}

                  {/* Aging */}
                  <div className="mt-2.5">
                    <AgingBadge statusChangedAt={cyl.holdingStartDate || cyl.statusChangedAt} size="sm" />
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onViewDetails(cyl)}
                      className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0F172A] transition"
                      title="Lihat Detail Tabung"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onOpenHistoryModal ? onOpenHistoryModal(cyl) : onViewDetails(cyl)}
                      className="p-2 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition"
                      title="Lihat Riwayat & Timeline Pergerakan (Cylinder History)"
                    >
                      <History className="w-4 h-4" />
                    </button>
                    {onEditCylinder && canUpdateMaster && (
                      <button
                        onClick={() => onEditCylinder(cyl)}
                        className="p-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] transition"
                        title="Edit Data Tabung"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => onViewQrCode(cyl)}
                      className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#475569] transition"
                      title="QR Code"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {status === 'AVAILABLE' && (
                      <>
                        {canCreateIssue && (
                          <button
                            onClick={() => onOpenIssueModal ? onOpenIssueModal(cyl) : onOpenTransaction(cyl, 'ISSUE')}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-2xs"
                            title="Transaksi Issue (Pengeluaran)"
                          >
                            Issue
                          </button>
                        )}
                        {canCreateTransfer && (
                          <button
                            onClick={() => onOpenTransferModal ? onOpenTransferModal(cyl, 'DISPATCH') : onOpenTransaction(cyl, 'TRANSFER')}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs shadow-2xs"
                            title="Transfer tabung ke warehouse lain (IDMG, LBCT, SPCT)"
                          >
                            Transfer
                          </button>
                        )}
                      </>
                    )}
                    {status === 'IN_USE' && canCreateReturn && (
                      <button
                        onClick={() => onOpenReturnModal ? onOpenReturnModal(cyl) : onOpenTransaction(cyl, 'RETURN')}
                        className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-2xs"
                        title="Transaksi Return (Pengembalian Tabung ke Gudang)"
                      >
                        Return
                      </button>
                    )}
                    {status === 'TRANSFER' && canCreateReceive && (
                      <button
                        onClick={() => onOpenTransferModal ? onOpenTransferModal(cyl, 'RECEIVE') : onOpenTransaction(cyl, 'RECEIVE_TRANSFER')}
                        className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs shadow-2xs"
                        title="Konfirmasi terima transfer di gudang tujuan"
                      >
                        Terima WH
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* TABLE VIEW */
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-x-auto">
          <table className="w-full text-left text-xs text-[#334155] border-collapse">
            <thead className="bg-[#F1F5F9] uppercase text-[11px] font-bold text-[#0F172A] tracking-wider border-b border-[#E2E8F0]">
              <tr>
                <th scope="col" className="px-3 py-2.5 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={isAllFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    className="w-4 h-4 rounded text-[#2563EB] focus:ring-blue-500 cursor-pointer"
                    title="Pilih / Batal Pilih Semua Terlihat"
                  />
                </th>
                <th scope="col" className="px-3 py-2.5">No. Tabung & Foto</th>
                <th scope="col" className="px-3 py-2.5">Gas & Ukuran</th>
                <th scope="col" className="px-3 py-2.5">Warehouse & Lokasi</th>
                <th scope="col" className="px-3 py-2.5">Status Tabung</th>
                <th scope="col" className="px-3 py-2.5">Pemakai & Equipment</th>
                <th scope="col" className="px-3 py-2.5">Aging (Hari)</th>
                <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredCylinders.map((cyl) => {
                const key = cyl.id || cyl.cylinderId || cyl.cylinderNumber;
                const isSelected = selectedCylinderIds.includes(key);
                const aging = calculateAging(cyl.holdingStartDate || cyl.statusChangedAt);
                const isOverdue = aging.category === 'OVERDUE';
                const status = cyl.status || cyl.currentStatus;

                return (
                  <tr
                    key={key}
                    className={`hover:bg-slate-50 transition ${
                      isSelected ? 'bg-blue-50/60' : isOverdue ? 'bg-red-50/30' : ''
                    }`}
                  >
                    {/* Select Checkbox */}
                    <td className="px-3 py-3 align-middle text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectCylinder(key)}
                        className="w-4 h-4 rounded text-[#2563EB] focus:ring-blue-500 cursor-pointer"
                      />
                    </td>
                    {/* Cylinder Number & Photo/QR */}
                    <td className="px-3 py-3 align-middle">
                      <div className="flex items-center gap-2.5">
                          <button
                            onClick={() => onViewQrCode(cyl)}
                            className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] border border-blue-200"
                            title="Tampilkan QR Code"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                        <div>
                          <div className="font-bold text-[#0F172A] font-mono text-sm">
                            {cyl.cylinderNumber}
                          </div>
                          {(cyl.serialNumber || cyl.snNumber) && (
                            <div className="text-[10px] font-mono text-emerald-700 font-bold bg-emerald-50 px-1 py-0.2 rounded border border-emerald-200 inline-block">
                              SN: {cyl.serialNumber || cyl.snNumber}
                            </div>
                          )}
                          {cyl.vendorId && (
                            <div className="text-[10px] text-purple-700 font-medium truncate max-w-[150px]" title={getVendorDisplayName(cyl.vendorId, cyl.vendorName) || cyl.vendorId}>
                              {getVendorDisplayName(cyl.vendorId, cyl.vendorName) || cyl.vendorId}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Gas Type & Size */}
                    <td className="px-3 py-3 align-middle">
                      <div className="font-semibold text-[#0F172A]">{cyl.gasType}</div>
                      <div className="text-[11px] text-[#64748B] font-mono">
                        {cyl.cylinderSize || cyl.capacity}
                      </div>
                    </td>

                    {/* Warehouse & Location */}
                    <td className="px-3 py-3 align-middle">
                      <div className="inline-flex items-center gap-1 font-bold text-xs px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#2563EB]">
                        <MapPin className="w-3 h-3 text-[#2563EB]" />
                        {cyl.currentWarehouse}
                      </div>
                      <div
                        className="text-[11px] text-[#64748B] mt-1 truncate max-w-[170px]"
                        title={cyl.locationDetail || cyl.currentLocationDetail}
                      >
                        {cyl.locationDetail || cyl.currentLocationDetail || '-'}
                      </div>
                    </td>

                    {/* Current Status */}
                    <td className="px-3 py-3 align-middle">
                      <StatusBadge status={status} cylinder={cyl} />
                    </td>

                    {/* User & Equipment */}
                    <td className="px-3 py-3 align-middle">
                      {status === 'IN_USE' ? (
                        <div className="space-y-1">
                          <div
                            className="flex items-center gap-1.5 text-sky-800 font-medium truncate max-w-[180px]"
                            title={cyl.currentUser || cyl.currentPIC || undefined}
                          >
                            <User className="w-3 h-3 text-sky-600 shrink-0" />
                            <span className="truncate">
                              {cyl.currentUser || cyl.currentPIC || 'Tidak tercatat'}
                            </span>
                          </div>
                          <div
                            className="flex items-center gap-1.5 text-[#64748B] text-[11px] truncate max-w-[180px]"
                            title={cyl.currentEquipment || undefined}
                          >
                            <HardHat className="w-3 h-3 text-amber-600 shrink-0" />
                            <span className="truncate">
                              {cyl.currentEquipment || 'Tidak ada unit'}
                            </span>
                          </div>
                        </div>
                      ) : status === 'TRANSFER' ? (
                        <div className="text-indigo-700 text-xs italic flex items-center gap-1 font-medium">
                          <ArrowRightLeft className="w-3 h-3" />
                          <span>Dalam ekspedisi</span>
                        </div>
                      ) : status === 'VENDOR' ? (
                        <div className="text-purple-700 text-xs italic font-medium">
                          Di vendor refill
                        </div>
                      ) : (
                        <span className="text-[#64748B] text-xs">- Ready di Gudang -</span>
                      )}
                    </td>

                    {/* Aging */}
                    <td className="px-3 py-3 align-middle">
                      <AgingBadge statusChangedAt={cyl.holdingStartDate || cyl.statusChangedAt} />
                    </td>

                    {/* Actions */}
                    <td className="px-3 py-3 align-middle text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Detail Modal */}
                        <button
                          onClick={() => onViewDetails(cyl)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-medium border border-[#CBD5E1] transition"
                          title="Lihat detail info tabung"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {/* History Modal */}
                        <button
                          onClick={() => onOpenHistoryModal ? onOpenHistoryModal(cyl) : onViewDetails(cyl)}
                          className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-xs font-medium border border-purple-200 transition flex items-center gap-1"
                          title={`Lihat Riwayat & Alur Pergerakan: ${cyl.cylinderNumber}`}
                        >
                          <History className="w-3.5 h-3.5 text-purple-600" />
                          <span className="hidden xl:inline">History</span>
                        </button>

                        {/* Edit Modal */}
                        {onEditCylinder && canUpdateMaster && (
                          <button
                            onClick={() => onEditCylinder(cyl)}
                            className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-xs font-medium border border-blue-200 transition"
                            title="Edit data tabung"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* QR Code */}
                        <button
                          onClick={() => onViewQrCode(cyl)}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#475569] text-xs font-medium border border-[#CBD5E1] transition"
                          title="Label QR Code"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>

                        {/* Operational Transaction Buttons */}
                        {status === 'AVAILABLE' && (
                          <>
                            {canCreateIssue && (
                              <button
                                onClick={() => onOpenIssueModal ? onOpenIssueModal(cyl) : onOpenTransaction(cyl, 'ISSUE')}
                                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-2xs transition"
                                title="Keluarkan tabung (Issue)"
                              >
                                Issue
                              </button>
                            )}
                            {canCreateTransfer && (
                              <button
                                onClick={() => onOpenTransferModal ? onOpenTransferModal(cyl, 'DISPATCH') : onOpenTransaction(cyl, 'TRANSFER')}
                                className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium shadow-2xs transition"
                                title="Transfer tabung ke warehouse lain"
                              >
                                Transfer
                              </button>
                            )}
                          </>
                        )}

                        {status === 'IN_USE' && canCreateReturn && (
                          <button
                            onClick={() => onOpenReturnModal ? onOpenReturnModal(cyl) : onOpenTransaction(cyl, 'RETURN')}
                            className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-2xs transition"
                            title="Kembalikan tabung ke gudang (Return)"
                          >
                            Return
                          </button>
                        )}

                        {status === 'TRANSFER' && canCreateReceive && (
                          <button
                            onClick={() => onOpenTransferModal ? onOpenTransferModal(cyl, 'RECEIVE') : onOpenTransaction(cyl, 'RECEIVE_TRANSFER')}
                            className="px-2.5 py-1 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition"
                            title="Konfirmasi terima tabung di gudang tujuan"
                          >
                            Terima WH
                          </button>
                        )}

                        {(status === 'VENDOR' || status === 'DAMAGED' || status === 'RETURNED' || status === 'RETURNED_TO_VENDOR') && (
                          <button
                            onClick={() => onOpenTransaction(cyl, 'ADJUSTMENT')}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-medium border border-[#CBD5E1] transition"
                            title="Penyesuaian status / Penerimaan kembali"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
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

      {/* BULK QR CODE PRINTING MODAL */}
      <BulkQRCodeModal
        isOpen={isBulkQrModalOpen}
        onClose={() => setIsBulkQrModalOpen(false)}
        cylinders={selectedCylinders}
      />

      {/* MERGE DUPLICATE CYLINDERS MODAL */}
      <MergeCylinderModal
        isOpen={isMergeModalOpen}
        onClose={() => {
          setIsMergeModalOpen(false);
          setMergeInitialKeep(null);
          setMergeInitialDup(null);
        }}
        cylinders={cylinders}
        vendors={vendors}
        initialKeepCylinder={mergeInitialKeep}
        initialDuplicateCylinder={mergeInitialDup}
        onMerged={(msg) => {
          setSelectedCylinderIds([]);
          setMergeFeedback({ type: 'success', text: msg });
          setTimeout(() => setMergeFeedback(null), 7000);
        }}
      />
    </div>
  );
};
