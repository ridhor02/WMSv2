import React, { useState, useMemo, useEffect } from 'react';
import {
  Cylinder,
  Warehouse,
  Transaction,
  TransferRecord,
  calculateAging,
  getCylinderAging,
  isValidForStockOnHand,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { StatusBadge } from './StatusBadge';
import { exportUnifiedExcel } from '../services/excelExportService';
import { getVendorName } from '../utils/vendorUtils';
import { calculateMultiStageAging, MultiStageAging } from '../utils/agingUtils';
import { subscribeToTransactions, subscribeToTransfers } from '../services/cylinderService';
import {
  Clock,
  AlertTriangle,
  ShieldAlert,
  Building2,
  Filter,
  RefreshCw,
  Search,
  FileSpreadsheet,
  Download,
  ArrowRight,
  ChevronRight,
  Calendar,
  Layers,
  History,
  Eye,
  CheckCircle2,
  RotateCcw,
  Boxes,
  Truck,
  PlayCircle,
  X,
  Sparkles,
  Info,
  Check,
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  transactions?: Transaction[];
  transfers?: TransferRecord[];
  initialCategoryFilter?: 'ALL' | 'NORMAL' | 'MONITOR' | 'WARNING' | 'OVERDUE' | 'REACH_SOON';
  onViewDetails?: (cylinder: Cylinder) => void;
  onOpenHistory?: (cylinder: Cylinder) => void;
  onOpenReturn?: (cylinder: Cylinder) => void;
  onBackToDashboard?: () => void;
}

type ConceptTab = 'ALL' | 'HOLDING' | 'ISSUE_USAGE' | 'VENDOR_IDLE' | 'TRANSFER_TRANSIT' | 'TOTAL_LIFECYCLE';

export const AgingMonitoringPage: React.FC<Props> = ({
  cylinders,
  transactions: initialTransactions = [],
  transfers: initialTransfers = [],
  initialCategoryFilter,
  onViewDetails,
  onOpenHistory,
  onOpenReturn,
  onBackToDashboard,
}) => {
  const { currentRole, userProfile, assignedWarehouse: authAssignedWh, selectedWarehouse } = useAuth();
  const assignedWh = authAssignedWh || userProfile?.assignedWarehouse || 'ALL';
  const isAllAssigned = assignedWh === 'ALL';

  // Live collections if not provided in props
  const [liveTransactions, setLiveTransactions] = useState<Transaction[]>(initialTransactions);
  const [liveTransfers, setLiveTransfers] = useState<TransferRecord[]>(initialTransfers);

  useEffect(() => {
    if (initialTransactions.length > 0) {
      setLiveTransactions(initialTransactions);
    } else {
      const unsub = subscribeToTransactions((list) => {
        setLiveTransactions(list);
      }, 300);
      return () => unsub();
    }
  }, [initialTransactions]);

  useEffect(() => {
    if (initialTransfers.length > 0) {
      setLiveTransfers(initialTransfers);
    } else {
      const unsub = subscribeToTransfers((list) => {
        setLiveTransfers(list);
      }, 300);
      return () => unsub();
    }
  }, [initialTransfers]);

  // Filter States
  const [warehouseFilter, setWarehouseFilter] = useState<Warehouse | 'ALL'>(
    !isAllAssigned ? assignedWh : (selectedWarehouse !== 'ALL' ? selectedWarehouse : 'ALL')
  );

  useEffect(() => {
    if (!isAllAssigned) {
      setWarehouseFilter(assignedWh);
    } else if (selectedWarehouse) {
      setWarehouseFilter(selectedWarehouse);
    }
  }, [assignedWh, isAllAssigned, selectedWarehouse]);

  const [vendorFilter, setVendorFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<
    'ALL' | 'NORMAL' | 'MONITOR' | 'WARNING' | 'OVERDUE' | 'REACH_SOON'
  >(initialCategoryFilter || 'ALL');

  const [activeConceptTab, setActiveConceptTab] = useState<ConceptTab>('ALL');

  useEffect(() => {
    if (initialCategoryFilter) {
      setCategoryFilter(initialCategoryFilter);
    }
  }, [initialCategoryFilter]);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCylForDetail, setSelectedCylForDetail] = useState<{
    cylinder: Cylinder;
    multiAging: MultiStageAging;
  } | null>(null);

  // Unique vendor list
  const vendorList = useMemo(() => {
    const set = new Set<string>();
    cylinders.forEach((c) => {
      if (c.vendorId) set.add(c.vendorId.trim());
    });
    return Array.from(set).sort();
  }, [cylinders]);

  // Enriched cylinders with complete 5-Stage Multi-Aging calculation
  const enrichedCylinders = useMemo(() => {
    const active = cylinders.filter((c) => isValidForStockOnHand(c));
    const effectiveWh = !isAllAssigned ? assignedWh : (warehouseFilter !== 'ALL' ? warehouseFilter : selectedWarehouse);
    const scoped = effectiveWh === 'ALL' ? active : active.filter((c) => c.currentWarehouse === effectiveWh);

    return scoped.map((c) => {
      const aging = getCylinderAging(c);
      const multiAging = calculateMultiStageAging(c, liveTransactions, liveTransfers);

      return {
        ...c,
        aging,
        multiAging,
      };
    });
  }, [cylinders, liveTransactions, liveTransfers, warehouseFilter, isAllAssigned, assignedWh, selectedWarehouse]);

  // 5 KPI Concept Aggregations
  const totalFleet = enrichedCylinders.length;

  // Concept 1: Holding / Receive Aging
  const normalCylinders = useMemo(() => enrichedCylinders.filter((c) => c.aging.category === 'NORMAL'), [enrichedCylinders]);
  const monitorCylinders = useMemo(() => enrichedCylinders.filter((c) => c.aging.category === 'MONITOR'), [enrichedCylinders]);
  const warningCylinders = useMemo(() => enrichedCylinders.filter((c) => c.aging.category === 'WARNING'), [enrichedCylinders]);
  const overdueCylinders = useMemo(() => enrichedCylinders.filter((c) => c.aging.category === 'OVERDUE'), [enrichedCylinders]);
  const reach90SoonCylinders = useMemo(() => enrichedCylinders.filter((c) => c.aging.willReach90Soon), [enrichedCylinders]);

  // Concept 2: Issue Usage Duration Stats
  const issuedCylinders = useMemo(() => enrichedCylinders.filter((c) => c.multiAging.issueUsageDays !== null), [enrichedCylinders]);
  const avgIssueUsageDays = useMemo(() => {
    if (issuedCylinders.length === 0) return 0;
    const sum = issuedCylinders.reduce((acc, c) => acc + (c.multiAging.issueUsageDays || 0), 0);
    return Math.round(sum / issuedCylinders.length);
  }, [issuedCylinders]);

  // Concept 3: Vendor Return Idle Stats
  const vendorReturnIdleList = useMemo(() => enrichedCylinders.filter((c) => c.multiAging.vendorReturnIdleDays !== null), [enrichedCylinders]);
  const avgVendorReturnIdleDays = useMemo(() => {
    if (vendorReturnIdleList.length === 0) return 0;
    const sum = vendorReturnIdleList.reduce((acc, c) => acc + (c.multiAging.vendorReturnIdleDays || 0), 0);
    return Math.round(sum / vendorReturnIdleList.length);
  }, [vendorReturnIdleList]);

  // Concept 4: Transfer Duration Stats
  const transferList = useMemo(() => enrichedCylinders.filter((c) => c.multiAging.transferTransitDays !== null), [enrichedCylinders]);
  const avgTransferTransitDays = useMemo(() => {
    if (transferList.length === 0) return 0;
    const sum = transferList.reduce((acc, c) => acc + (c.multiAging.transferTransitDays || 0), 0);
    return Math.round(sum / transferList.length);
  }, [transferList]);

  // Concept 5: Total Lifecycle Stats
  const avgTotalLifecycleDays = useMemo(() => {
    if (enrichedCylinders.length === 0) return 0;
    const sum = enrichedCylinders.reduce((acc, c) => acc + c.multiAging.totalLifecycleDays, 0);
    return Math.round(sum / enrichedCylinders.length);
  }, [enrichedCylinders]);

  // Filtered dataset for table view
  const filteredCylinders = useMemo(() => {
    return enrichedCylinders.filter((c) => {
      if (warehouseFilter !== 'ALL' && c.currentWarehouse !== warehouseFilter) {
        return false;
      }
      if (vendorFilter !== 'ALL' && (c.vendorId || '').trim() !== vendorFilter) {
        return false;
      }
      if (categoryFilter === 'REACH_SOON') {
        if (!c.aging.willReach90Soon) return false;
      } else if (categoryFilter !== 'ALL') {
        if (c.aging.category !== categoryFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNum = c.cylinderNumber.toLowerCase().includes(q);
        const matchGas = (c.gasType || '').toLowerCase().includes(q);
        const matchVendor = (c.vendorId || '').toLowerCase().includes(q);
        const matchPic = (c.currentPIC || c.currentUser || '').toLowerCase().includes(q);
        const matchEq = (c.currentEquipment || '').toLowerCase().includes(q);
        const matchLoc = (c.locationDetail || c.currentLocationDetail || '').toLowerCase().includes(q);
        return matchNum || matchGas || matchVendor || matchPic || matchEq || matchLoc;
      }
      return true;
    });
  }, [enrichedCylinders, warehouseFilter, vendorFilter, categoryFilter, searchQuery]);

  const handleExportExcel = () => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const headers = [
      'No',
      'Cylinder Number',
      'Gas Type',
      'Vendor',
      'Warehouse',
      'Status',
      '1. Receive / Holding Aging (Hari)',
      '2. Issue Usage Duration (Hari)',
      '3. Vendor Return Idle Duration (Hari)',
      '4. Transfer Transit Duration (Hari)',
      '5. Total Lifecycle Age (Hari)',
      'Status Holding 90-Hari',
      'PIC / Pengguna',
      'Equipment',
    ];

    const data = filteredCylinders.map((c, idx) => {
      const remainingText = c.aging.isOverdue
        ? 'OVERDUE (>90 Hari)'
        : c.aging.willReach90Soon
        ? `${c.aging.remainingDaysTo90} hari tersisa`
        : 'Normal';

      return [
        idx + 1,
        c.cylinderNumber,
        c.gasType || '-',
        getVendorName(c.vendorId, c.vendorName),
        c.currentWarehouse,
        c.status || c.currentStatus,
        c.multiAging.holdingDays,
        c.multiAging.issueUsageDays !== null ? c.multiAging.issueUsageDays : '-',
        c.multiAging.vendorReturnIdleDays !== null ? c.multiAging.vendorReturnIdleDays : '-',
        c.multiAging.transferTransitDays !== null ? c.multiAging.transferTransitDays : '-',
        c.multiAging.totalLifecycleDays,
        remainingText,
        c.currentPIC || c.currentUser || '-',
        c.currentEquipment || '-',
      ];
    });

    const summaryRows = [
      ['Total Tabung Dipantau', filteredCylinders.length],
      ['Rata-Rata Usia Aset Total (Konsep 5)', `${avgTotalLifecycleDays} Hari`],
      ['Rata-Rata Masa Simpan WH (Konsep 1)', `${Math.round(enrichedCylinders.reduce((a, b) => a + b.multiAging.holdingDays, 0) / (enrichedCylinders.length || 1))} Hari`],
      ['Rata-Rata Durasi Pakai Unit (Konsep 2)', `${avgIssueUsageDays} Hari`],
      ['Rata-Rata Tunggu Return Vendor (Konsep 3)', `${avgVendorReturnIdleDays} Hari`],
      ['Rata-Rata Transit Transfer (Konsep 4)', `${avgTransferTransitDays} Hari`],
    ];

    exportUnifiedExcel({
      title: 'LAPORAN AGING MONITORING 5-KONSEP LIFECYCLE TABUNG GAS',
      subtitle: `Filter Gudang: ${warehouseFilter} | Vendor: ${vendorFilter} | Kategori: ${categoryFilter}`,
      filename: `Aging_Monitoring_5Stage_${timestamp}.xlsx`,
      sheetName: 'Multi-Aging Breakdown',
      headers,
      data,
      summaryRows,
    });
  };

  const handleResetFilters = () => {
    setWarehouseFilter('ALL');
    setVendorFilter('ALL');
    setCategoryFilter('ALL');
    setSearchQuery('');
    setActiveConceptTab('ALL');
  };

  const formatDate = (raw?: string) => {
    if (!raw) return '-';
    try {
      const d = new Date(raw);
      if (isNaN(d.getTime())) return raw;
      return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return raw;
    }
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* HEADER BAR */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500 rounded-xl text-white shadow-md shadow-amber-500/20">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-wide">
                  AGING MONITORING (5 KONSEP PERHITUNGAN)
                </h1>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                  MULTI-STAGE LIFECYCLE
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-[#64748B] border border-slate-200 font-mono">
                  Receive • Issue • Return • Vendor • Transfer
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-1">
                Perhitungan granular 5 tahap aging: Receive s/d Hari Ini, Masa Pakai Unit, Tunggu Return Vendor, Transit Transfer, dan Total Usia Aset.
              </p>
            </div>
          </div>
        </div>

        {/* Header Action Buttons */}
        <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-2xs transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export Excel (.xlsx)</span>
          </button>
          {onBackToDashboard && (
            <button
              onClick={onBackToDashboard}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-[#0F172A] border border-[#CBD5E1] text-xs font-bold rounded-xl transition shadow-2xs"
            >
              <span>Dashboard</span>
            </button>
          )}
        </div>
      </div>

      {/* 5-CONCEPT AGING SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* CARD 1: KONSEP 1 - RECEIVE S/D HARI INI (HOLDING WH) */}
        <div
          onClick={() => setActiveConceptTab(activeConceptTab === 'HOLDING' ? 'ALL' : 'HOLDING')}
          className={`cursor-pointer rounded-2xl p-4 border transition shadow-2xs ${
            activeConceptTab === 'HOLDING'
              ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
              : 'bg-white border-[#E2E8F0] hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-800 mb-1">
            <span className="uppercase tracking-wider">1. Holding WH Aging</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-[#0F172A]">
            {overdueCylinders.length} <span className="text-xs font-bold text-red-600">(&gt;90d)</span>
          </div>
          <p className="text-[10px] text-[#64748B] mt-1.5 leading-tight">
            Receive s/d Hari ini (Masa simpan gudang). <strong>{reach90SoonCylinders.length}</strong> mendekati 90 hari.
          </p>
        </div>

        {/* CARD 2: KONSEP 2 - ISSUE S/D RETURN (MASA PAKAI UNIT) */}
        <div
          onClick={() => setActiveConceptTab(activeConceptTab === 'ISSUE_USAGE' ? 'ALL' : 'ISSUE_USAGE')}
          className={`cursor-pointer rounded-2xl p-4 border transition shadow-2xs ${
            activeConceptTab === 'ISSUE_USAGE'
              ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20'
              : 'bg-white border-[#E2E8F0] hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-blue-800 mb-1">
            <span className="uppercase tracking-wider">2. Issue &amp; Usage</span>
            <PlayCircle className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-[#0F172A]">
            {avgIssueUsageDays} <span className="text-xs font-semibold text-slate-500">Hari (Avg)</span>
          </div>
          <p className="text-[10px] text-[#64748B] mt-1.5 leading-tight">
            Issue s/d Dikembalikan ke WH. <strong>{enrichedCylinders.filter(c => c.multiAging.isCurrentlyInUse).length}</strong> tabung aktif di unit.
          </p>
        </div>

        {/* CARD 3: KONSEP 3 - RETURN S/D PROCESS RETURN TO VENDOR */}
        <div
          onClick={() => setActiveConceptTab(activeConceptTab === 'VENDOR_IDLE' ? 'ALL' : 'VENDOR_IDLE')}
          className={`cursor-pointer rounded-2xl p-4 border transition shadow-2xs ${
            activeConceptTab === 'VENDOR_IDLE'
              ? 'bg-purple-50 border-purple-500 ring-2 ring-purple-500/20'
              : 'bg-white border-[#E2E8F0] hover:border-purple-300'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-purple-800 mb-1">
            <span className="uppercase tracking-wider">3. Vendor Return Idle</span>
            <Building2 className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-[#0F172A]">
            {avgVendorReturnIdleDays} <span className="text-xs font-semibold text-slate-500">Hari (Avg)</span>
          </div>
          <p className="text-[10px] text-[#64748B] mt-1.5 leading-tight">
            Return ke WH s/d Dikembalikan ke Vendor. <strong>{enrichedCylinders.filter(c => c.multiAging.isWaitingForVendorReturn).length}</strong> siap refill.
          </p>
        </div>

        {/* CARD 4: KONSEP 4 - TRANSFER DISPATCH S/D RECEIVE */}
        <div
          onClick={() => setActiveConceptTab(activeConceptTab === 'TRANSFER_TRANSIT' ? 'ALL' : 'TRANSFER_TRANSIT')}
          className={`cursor-pointer rounded-2xl p-4 border transition shadow-2xs ${
            activeConceptTab === 'TRANSFER_TRANSIT'
              ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/20'
              : 'bg-white border-[#E2E8F0] hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800 mb-1">
            <span className="uppercase tracking-wider">4. Transfer Transit</span>
            <Truck className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-[#0F172A]">
            {avgTransferTransitDays} <span className="text-xs font-semibold text-slate-500">Hari (Avg)</span>
          </div>
          <p className="text-[10px] text-[#64748B] mt-1.5 leading-tight">
            Dispatch s/d Received transfer antar WH. <strong>{enrichedCylinders.filter(c => c.multiAging.isCurrentlyInTransit).length}</strong> in transit.
          </p>
        </div>

        {/* CARD 5: KONSEP 5 - FIRST RECEIVE S/D SAAT INI (TOTAL LIFECYCLE) */}
        <div
          onClick={() => setActiveConceptTab(activeConceptTab === 'TOTAL_LIFECYCLE' ? 'ALL' : 'TOTAL_LIFECYCLE')}
          className={`cursor-pointer rounded-2xl p-4 border transition shadow-2xs ${
            activeConceptTab === 'TOTAL_LIFECYCLE'
              ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
              : 'bg-white border-[#E2E8F0] hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800 mb-1">
            <span className="uppercase tracking-wider">5. Total Asset Life</span>
            <Sparkles className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-[#0F172A]">
            {avgTotalLifecycleDays} <span className="text-xs font-semibold text-slate-500">Hari (Avg)</span>
          </div>
          <p className="text-[10px] text-[#64748B] mt-1.5 leading-tight">
            Masuk pertama kali s/d saat ini. Kumulatif usia total aset tabung di perusahaan.
          </p>
        </div>
      </div>

      {/* CONCEPT SELECTION TAB BAR */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-3 shadow-xs flex flex-wrap items-center gap-2 text-xs">
        <span className="font-bold text-[#0F172A] mr-2 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-[#2563EB]" />
          Fokus Tampilan Konsep:
        </span>
        <button
          onClick={() => setActiveConceptTab('ALL')}
          className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
            activeConceptTab === 'ALL'
              ? 'bg-[#2563EB] text-white shadow-2xs'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          <span>Tampilkan Semua (5 Konsep)</span>
        </button>
        <button
          onClick={() => setActiveConceptTab('HOLDING')}
          className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
            activeConceptTab === 'HOLDING'
              ? 'bg-amber-600 text-white shadow-2xs'
              : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Konsep 1: Holding WH</span>
        </button>
        <button
          onClick={() => setActiveConceptTab('ISSUE_USAGE')}
          className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
            activeConceptTab === 'ISSUE_USAGE'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200'
          }`}
        >
          <PlayCircle className="w-3.5 h-3.5" />
          <span>Konsep 2: Issue &amp; Usage</span>
        </button>
        <button
          onClick={() => setActiveConceptTab('VENDOR_IDLE')}
          className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
            activeConceptTab === 'VENDOR_IDLE'
              ? 'bg-purple-600 text-white shadow-2xs'
              : 'bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Konsep 3: Vendor Return</span>
        </button>
        <button
          onClick={() => setActiveConceptTab('TRANSFER_TRANSIT')}
          className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
            activeConceptTab === 'TRANSFER_TRANSIT'
              ? 'bg-indigo-600 text-white shadow-2xs'
              : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Konsep 4: Transfer Transit</span>
        </button>
        <button
          onClick={() => setActiveConceptTab('TOTAL_LIFECYCLE')}
          className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 ${
            activeConceptTab === 'TOTAL_LIFECYCLE'
              ? 'bg-emerald-600 text-white shadow-2xs'
              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Konsep 5: Total Lifecycle</span>
        </button>
      </div>

      {/* FILTER CONTROLS */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#2563EB]" />
            <h3 className="text-sm font-bold text-[#0F172A]">
              Filter &amp; Pencarian
            </h3>
            {(warehouseFilter !== 'ALL' || vendorFilter !== 'ALL' || categoryFilter !== 'ALL' || searchQuery || activeConceptTab !== 'ALL') && (
              <span className="text-[10px] bg-blue-50 text-[#2563EB] px-2 py-0.5 rounded-full border border-blue-200 font-semibold">
                Filter Aktif
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {(warehouseFilter !== 'ALL' || vendorFilter !== 'ALL' || categoryFilter !== 'ALL' || searchQuery || activeConceptTab !== 'ALL') && (
              <button
                onClick={handleResetFilters}
                className="text-xs text-[#2563EB] hover:underline flex items-center gap-1 font-semibold"
              >
                <RefreshCw className="w-3 h-3" />
                Reset Semua Filter
              </button>
            )}
            <span className="text-xs text-[#64748B]">
              Menampilkan <strong>{filteredCylinders.length}</strong> dari {enrichedCylinders.length} Tabung
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {isAllAssigned && (
            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                Filter Warehouse:
              </label>
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value as any)}
                className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
              >
                <option value="ALL">Semua Warehouse (ALL)</option>
                <option value="IDMG">IDMG Central Yard</option>
                <option value="LBCT">LBCT Coal Terminal</option>
                <option value="SPCT">SPCT Port Maintenance</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
              Filter Vendor:
            </label>
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
            >
              <option value="ALL">Semua Vendor (ALL)</option>
              {vendorList.map((v) => (
                <option key={v} value={v}>
                  {getVendorName(v)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
              Filter Status Holding 90d (Konsep 1):
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
            >
              <option value="ALL">Semua Status Holding</option>
              <option value="NORMAL">NORMAL (&le;30 Hari)</option>
              <option value="MONITOR">MONITOR (31–60 Hari)</option>
              <option value="WARNING">WARNING (61–90 Hari)</option>
              <option value="OVERDUE">OVERDUE (&gt;90 Hari)</option>
              <option value="REACH_SOON">Akan Mencapai 90 Hari (&le;7 Hari)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
              Cari No. Tabung / PIC / Lokasi:
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor tabung, PIC..."
                className="w-full pl-8 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* TABLE DATA WITH 5-STAGE AGING COLUMNS */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-[#E2E8F0] bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Boxes className="w-4 h-4 text-[#2563EB]" />
            <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
              Tabel Matriks 5 Konsep Aging ({filteredCylinders.length} Unit Tabung)
            </h3>
          </div>
          <span className="text-[11px] text-[#64748B] font-medium hidden sm:inline">
            Klik icon <Eye className="w-3.5 h-3.5 inline text-[#2563EB]" /> untuk melihat timeline detail 5-stage
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 text-[#64748B] border-b border-[#E2E8F0] uppercase tracking-wider font-semibold text-[10px]">
                <th className="py-3 px-3">No. Tabung</th>
                <th className="py-3 px-3">Gas &amp; Vendor</th>
                <th className="py-3 px-3">WH &amp; Status</th>
                <th className={`py-3 px-3 ${activeConceptTab === 'HOLDING' ? 'bg-amber-100 text-amber-950 font-black' : ''}`}>
                  1. Receive s/d Today (Holding)
                </th>
                <th className={`py-3 px-3 ${activeConceptTab === 'ISSUE_USAGE' ? 'bg-blue-100 text-blue-950 font-black' : ''}`}>
                  2. Issue s/d Return (Usage)
                </th>
                <th className={`py-3 px-3 ${activeConceptTab === 'VENDOR_IDLE' ? 'bg-purple-100 text-purple-950 font-black' : ''}`}>
                  3. Return s/d Return Vendor
                </th>
                <th className={`py-3 px-3 ${activeConceptTab === 'TRANSFER_TRANSIT' ? 'bg-indigo-100 text-indigo-950 font-black' : ''}`}>
                  4. Transfer Transit
                </th>
                <th className={`py-3 px-3 ${activeConceptTab === 'TOTAL_LIFECYCLE' ? 'bg-emerald-100 text-emerald-950 font-black' : ''}`}>
                  5. Total Asset Age
                </th>
                <th className="py-3 px-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
              {filteredCylinders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-[#64748B]">
                    <Clock className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-[#0F172A]">Tidak ada tabung yang sesuai dengan kriteria filter.</p>
                  </td>
                </tr>
              ) : (
                filteredCylinders.map((cyl) => {
                  const m = cyl.multiAging;

                  return (
                    <tr key={cyl.id || cyl.cylinderNumber} className="hover:bg-slate-50/80 transition">
                      {/* CYLINDER NUMBER */}
                      <td className="py-3 px-3 font-mono font-extrabold text-[#2563EB]">
                        {cyl.cylinderNumber}
                      </td>

                      {/* GAS & VENDOR */}
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#0F172A]">{cyl.gasType}</div>
                        <div className="text-[10px] text-[#64748B] truncate max-w-[130px]" title={getVendorName(cyl.vendorId, cyl.vendorName)}>
                          {getVendorName(cyl.vendorId, cyl.vendorName)}
                        </div>
                      </td>

                      {/* WAREHOUSE & STATUS */}
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#0F172A]">WH {cyl.currentWarehouse}</div>
                        <StatusBadge status={cyl.status || cyl.currentStatus} size="sm" />
                      </td>

                      {/* CONCEPT 1: HOLDING / RECEIVE AGING */}
                      <td className={`py-3 px-3 ${activeConceptTab === 'HOLDING' ? 'bg-amber-50/50' : ''}`}>
                        <div className="space-y-0.5">
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-extrabold text-xs inline-block ${
                              cyl.aging.category === 'OVERDUE'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : cyl.aging.category === 'WARNING'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : cyl.aging.category === 'MONITOR'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {m.holdingDays} hari
                          </span>
                          {m.isHoldingCompleted && (
                            <span className="block text-[9px] text-slate-500 font-medium">
                              (s/d In Use Submit)
                            </span>
                          )}
                        </div>
                      </td>

                      {/* CONCEPT 2: ISSUE USAGE DURATION */}
                      <td className={`py-3 px-3 ${activeConceptTab === 'ISSUE_USAGE' ? 'bg-blue-50/50' : ''}`}>
                        {m.hasIssueHistory || m.issueUsageDays > 0 ? (
                          <div className="space-y-0.5">
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-mono font-bold text-xs inline-block">
                              {m.issueUsageDays} hari
                            </span>
                            {m.isCurrentlyInUse ? (
                              <span className="block text-[9px] text-amber-700 font-bold uppercase">
                                Active di Unit
                              </span>
                            ) : (
                              <span className="block text-[9px] text-slate-500 font-medium">
                                Histori ({m.completedIssueCount}x)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 font-mono text-xs inline-block">
                            0 hari
                          </span>
                        )}
                      </td>

                      {/* CONCEPT 3: VENDOR RETURN IDLE DURATION */}
                      <td className={`py-3 px-3 ${activeConceptTab === 'VENDOR_IDLE' ? 'bg-purple-50/50' : ''}`}>
                        {m.hasVendorReturnHistory || m.vendorReturnIdleDays > 0 ? (
                          <div className="space-y-0.5">
                            <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 font-mono font-bold text-xs inline-block">
                              {m.vendorReturnIdleDays} hari
                            </span>
                            {m.isWaitingForVendorReturn ? (
                              <span className="block text-[9px] text-purple-700 font-bold uppercase">
                                Tunggu Refill
                              </span>
                            ) : (
                              <span className="block text-[9px] text-slate-500 font-medium">
                                Histori ({m.completedVendorReturnCount}x)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 font-mono text-xs inline-block">
                            0 hari
                          </span>
                        )}
                      </td>

                      {/* CONCEPT 4: TRANSFER TRANSIT DURATION */}
                      <td className={`py-3 px-3 ${activeConceptTab === 'TRANSFER_TRANSIT' ? 'bg-indigo-50/50' : ''}`}>
                        {m.hasTransferHistory || m.transferTransitDays > 0 ? (
                          <div className="space-y-0.5">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono font-bold text-xs inline-block">
                              {m.transferTransitDays} hari
                            </span>
                            {m.isCurrentlyInTransit ? (
                              <span className="block text-[9px] text-indigo-700 font-bold uppercase">
                                In Transit
                              </span>
                            ) : (
                              <span className="block text-[9px] text-slate-500 font-medium">
                                Histori ({m.completedTransferCount}x)
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 font-mono text-xs inline-block">
                            0 hari
                          </span>
                        )}
                      </td>

                      {/* CONCEPT 5: TOTAL ASSET LIFECYCLE */}
                      <td className={`py-3 px-3 ${activeConceptTab === 'TOTAL_LIFECYCLE' ? 'bg-emerald-50/50' : ''}`}>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-300 font-mono font-black text-xs inline-block">
                          {m.totalLifecycleDays} hari
                        </span>
                      </td>

                      {/* ACTIONS */}
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setSelectedCylForDetail({ cylinder: cyl, multiAging: m })}
                            className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-[11px] font-bold transition flex items-center gap-1 border border-blue-200"
                            title="Buka Breakdown 5 Konsep Aging"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Detail 5-Aging</span>
                          </button>
                          {onOpenHistory && (
                            <button
                              onClick={() => onOpenHistory(cyl)}
                              className="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                              title="Riwayat Transaksi"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 5-STAGE LIFECYCLE AGING BREAKDOWN */}
      {selectedCylForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl w-full max-w-2xl my-auto overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-white shadow-md">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-base text-white">
                      Rincian 5 Konsep Perhitungan Aging
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-blue-500/30 text-blue-200 text-[10px] font-bold border border-blue-400/30">
                      {selectedCylForDetail.cylinder.cylinderNumber}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Breakdown durasi siklus hidup aset tabung gas secara lengkap
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedCylForDetail(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 bg-slate-50 overflow-y-auto max-h-[75vh]">
              {/* Cylinder Info Badge */}
              <div className="p-3.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Jenis Gas / Ukuran</span>
                  <span className="font-extrabold text-slate-900 text-sm">{selectedCylForDetail.cylinder.gasType} ({selectedCylForDetail.cylinder.cylinderSize || selectedCylForDetail.cylinder.capacity || 'Standard'})</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Gudang &amp; Status</span>
                  <span className="font-bold text-slate-800">WH {selectedCylForDetail.cylinder.currentWarehouse} • <StatusBadge status={selectedCylForDetail.cylinder.currentStatus || selectedCylForDetail.cylinder.status} size="sm" /></span>
                </div>
              </div>

              {/* 5 STAGES TIMELINE LIST */}
              <div className="space-y-3">
                {/* CONCEPT 1 */}
                <div className="p-4 bg-white border border-amber-200 rounded-2xl shadow-2xs space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-amber-900 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-600" />
                      KONSEP 1: Receiving &amp; Holding WH Aging
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-mono font-black text-xs border border-amber-300">
                      {selectedCylForDetail.multiAging.holdingDays} Hari
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Perhitungan dari tanggal barang diterima di warehouse (<strong>{formatDate(selectedCylForDetail.multiAging.holdingStartDate)}</strong>) sampai hari ini.
                  </p>
                  <div className="text-[11px] text-amber-800 font-semibold pt-1">
                    Status Aging 90d: <strong className="uppercase">{selectedCylForDetail.multiAging.holdingCategory || 'NORMAL'}</strong>
                  </div>
                </div>

                {/* CONCEPT 2 */}
                <div className="p-4 bg-white border border-blue-200 rounded-2xl shadow-2xs space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-blue-900 flex items-center gap-1.5">
                      <PlayCircle className="w-4 h-4 text-blue-600" />
                      KONSEP 2: Usage / Issue Duration Aging
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900 font-mono font-black text-xs border border-blue-300">
                      {selectedCylForDetail.multiAging.issueUsageDays !== null ? `${selectedCylForDetail.multiAging.issueUsageDays} Hari` : 'Belum Pernah Issued'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Perhitungan dari tanggal tabung di-issue (<strong>{formatDate(selectedCylForDetail.multiAging.issueDate)}</strong>) sampai tanggal dikembalikan ke WH (<strong>{formatDate(selectedCylForDetail.multiAging.returnDate)}</strong>).
                  </p>
                  {selectedCylForDetail.multiAging.isCurrentlyInUse && (
                    <span className="inline-block text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                      ⚡ Tabung sedang dipakai aktif di unit saat ini
                    </span>
                  )}
                </div>

                {/* CONCEPT 3 */}
                <div className="p-4 bg-white border border-purple-200 rounded-2xl shadow-2xs space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-purple-900 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-purple-600" />
                      KONSEP 3: Idle / Return-to-Vendor Aging
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900 font-mono font-black text-xs border border-purple-300">
                      {selectedCylForDetail.multiAging.vendorReturnIdleDays !== null ? `${selectedCylForDetail.multiAging.vendorReturnIdleDays} Hari` : 'Belum Ada Return Vendor'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Perhitungan dari waktu dikembalikan oleh unit (<strong>{formatDate(selectedCylForDetail.multiAging.idleStartDate)}</strong>) sampai diproses pengembalian ke vendor (<strong>{formatDate(selectedCylForDetail.multiAging.vendorReturnDate)}</strong>).
                  </p>
                </div>

                {/* CONCEPT 4 */}
                <div className="p-4 bg-white border border-indigo-200 rounded-2xl shadow-2xs space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-indigo-900 flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-indigo-600" />
                      KONSEP 4: Transfer Duration Aging
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 font-mono font-black text-xs border border-indigo-300">
                      {selectedCylForDetail.multiAging.transferTransitDays !== null ? `${selectedCylForDetail.multiAging.transferTransitDays} Hari` : 'Belum Ada Transfer'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Perhitungan durasi pengiriman dari tanggal dispatch (<strong>{formatDate(selectedCylForDetail.multiAging.lastTransferDate)}</strong>) sampai penerimaan di WH tujuan (<strong>{formatDate(selectedCylForDetail.multiAging.lastReceiveTransferDate)}</strong>).
                  </p>
                </div>

                {/* CONCEPT 5 */}
                <div className="p-4 bg-white border border-emerald-200 rounded-2xl shadow-2xs space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      KONSEP 5: Total Asset Lifecycle Aging
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-950 font-mono font-black text-xs border border-emerald-300">
                      {selectedCylForDetail.multiAging.totalLifecycleDays} Hari
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Total usia kumulatif barang dari pertama kali masuk/receive di perusahaan (<strong>{formatDate(selectedCylForDetail.multiAging.firstReceiveDate)}</strong>) sampai saat ini.
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500 font-medium">Standard SCM Cylinder Tracking</span>
              <button
                onClick={() => setSelectedCylForDetail(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold transition"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
