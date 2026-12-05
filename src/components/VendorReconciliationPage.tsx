import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Cylinder,
  VendorModel,
  Transaction,
  Warehouse,
  CylinderStatus,
  VendorReconciliationSummary,
  WarehouseModel,
  calculateAging,
} from '../types';
import {
  subscribeToTransactions,
  subscribeToVendors,
} from '../services/cylinderService';
import { exportUnifiedExcel } from '../services/excelExportService';
import { StatusBadge } from './StatusBadge';
import { AgingBadge } from './AgingBadge';
import { ReturnToVendorModal } from './ReturnToVendorModal';
import { VendorReconciliationPdfModal } from './VendorReconciliationPdfModal';
import { getVendorName } from '../utils/vendorUtils';
import {
  Scale,
  Building2,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Filter,
  Search,
  Eye,
  History,
  QrCode,
  ShieldCheck,
  Truck,
  ArrowRight,
  Boxes,
  RefreshCw,
  HelpCircle,
  FileCheck2,
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  initialVendorId?: string | null;
  warehouses?: WarehouseModel[];
  onViewDetails?: (cylinder: Cylinder) => void;
  onOpenHistory?: (cylinder: Cylinder) => void;
  onViewQrCode?: (cylinder: Cylinder) => void;
  onBackToDashboard?: () => void;
}

export const VendorReconciliationPage: React.FC<Props> = ({
  cylinders,
  initialVendorId,
  warehouses = [],
  onViewDetails,
  onOpenHistory,
  onViewQrCode,
  onBackToDashboard,
}) => {
  // 1. Transaction & Vendor State (Derived 100% from Firestore Immutable Records)
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [vendors, setVendors] = useState<VendorModel[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState<boolean>(true);

  const { userProfile, currentRole, assignedWarehouse: authAssignedWh, selectedWarehouse } = useAuth();
  const assignedWh = authAssignedWh || userProfile?.assignedWarehouse || 'ALL';
  const isAllAssigned = assignedWh === 'ALL';

  // 2. Filter states
  const [selectedVendorId, setSelectedVendorId] = useState<string>(initialVendorId || 'VND-SAMATOR'); // Default to primary vendor

  useEffect(() => {
    if (initialVendorId) {
      setSelectedVendorId(initialVendorId);
    }
  }, [initialVendorId]);
  const [warehouseFilter, setWarehouseFilter] = useState<string>(
    !isAllAssigned ? assignedWh : (selectedWarehouse !== 'ALL' ? selectedWarehouse : 'ALL')
  );

  useEffect(() => {
    if (!isAllAssigned) {
      setWarehouseFilter(assignedWh);
    } else if (selectedWarehouse) {
      setWarehouseFilter(selectedWarehouse);
    }
  }, [assignedWh, isAllAssigned, selectedWarehouse]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [agingFilter, setAgingFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // 3. Modals
  const [returnTargetCylinder, setReturnTargetCylinder] = useState<Cylinder | null>(null);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState<boolean>(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState<boolean>(false);

  // Subscribe to all transactions and vendors in real-time
  useEffect(() => {
    const unsubTx = subscribeToTransactions((data) => {
      setTransactions(data);
      setLoadingTransactions(false);
    });

    const unsubVnd = subscribeToVendors((data) => {
      setVendors(data);
      if (data.length > 0 && (!selectedVendorId || selectedVendorId === 'ALL')) {
        // Keep current or select first if not set
      }
    });

    return () => {
      unsubTx();
      unsubVnd();
    };
  }, []);

  // Set default selected vendor once loaded if not set
  useEffect(() => {
    if (vendors.length > 0 && !vendors.some((v) => v.vendorId === selectedVendorId) && selectedVendorId !== 'ALL') {
      setSelectedVendorId(vendors[0].vendorId);
    }
  }, [vendors, selectedVendorId]);

  // Current selected vendor object
  const currentVendor = useMemo(() => {
    if (selectedVendorId === 'ALL') return null;
    return vendors.find((v) => v.vendorId === selectedVendorId) || null;
  }, [vendors, selectedVendorId]);

  // Fallback vendor name
  const currentVendorName = useMemo(() => {
    if (selectedVendorId === 'ALL') return 'Semua Vendor (Konsolidasi Multi-Vendor)';
    if (currentVendor) return currentVendor.vendorName;
    if (selectedVendorId === 'VND-SAMATOR') return 'PT Samator Gas Industri Tbk';
    if (selectedVendorId === 'VND-ANEKAGAS') return 'PT Aneka Gas Industri';
    if (selectedVendorId === 'VND-LINDE') return 'PT Linde Indonesia';
    return selectedVendorId;
  }, [selectedVendorId, currentVendor]);

  // =========================================================================
  // CORE CALCULATION DERIVED FROM TRANSACTION HISTORY (BUKAN INPUT MANUAL)
  //
  // Formula:
  // Total Received From Vendor
  // -
  // Total Returned To Vendor
  // =
  // Outstanding Cylinder
  // =========================================================================
  const reconciliationSummary = useMemo<VendorReconciliationSummary>(() => {
    // 1. Filter transactions by vendor
    const vendorTxs = transactions.filter((t) => {
      if (selectedVendorId === 'ALL') return true;
      return t.vendorId === selectedVendorId;
    });

    // 2. Count Received transactions from vendor
    const totalReceived = vendorTxs
      .filter((t) => t.transactionType === 'RECEIVE')
      .reduce((sum, t) => sum + (t.quantity || 1), 0);

    // 3. Count Returned transactions to vendor
    const totalReturned = vendorTxs
      .filter(
        (t) =>
          (t.transactionType === 'RETURN' && (t.newStatus === 'VENDOR' || t.newStatus === 'RETURNED')) ||
          t.newStatus === 'VENDOR' ||
          t.transactionType === 'RETURN_TO_VENDOR'
      )
      .reduce((sum, t) => sum + (t.quantity || 1), 0);

    // 4. Formula: Outstanding = Total Received - Total Returned
    const calculatedOutstanding = Math.max(0, totalReceived - totalReturned);

    // 5. Active cylinders in fleet belonging to this vendor
    const vendorFleet = cylinders.filter((c) => {
      if (selectedVendorId === 'ALL') {
        return c.currentStatus !== 'VENDOR' && c.currentStatus !== 'RETURNED' && c.currentStatus !== 'RETURNED_TO_VENDOR';
      }
      return (
        c.vendorId === selectedVendorId &&
        c.currentStatus !== 'VENDOR' &&
        c.currentStatus !== 'RETURNED' &&
        c.currentStatus !== 'RETURNED_TO_VENDOR'
      );
    });

    // 6. Breakdown by Warehouse
    const idmgCount = vendorFleet.filter((c) => c.currentWarehouse === 'IDMG').length;
    const lbctCount = vendorFleet.filter((c) => c.currentWarehouse === 'LBCT').length;
    const spctCount = vendorFleet.filter((c) => c.currentWarehouse === 'SPCT').length;

    // 7. Breakdown by Status
    const availableCount = vendorFleet.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
    const inUseCount = vendorFleet.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
    const emptyCount = vendorFleet.filter((c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY').length;
    const transferCount = vendorFleet.filter((c) => (c.status || c.currentStatus) === 'TRANSFER').length;
    const damagedCount = vendorFleet.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;
    const otherCount = vendorFleet.length - (inUseCount + transferCount + damagedCount + availableCount + emptyCount);

    // 8. Breakdown by Aging
    let overdueAbove90 = 0;
    let warning61to90 = 0;
    let monitor31to60 = 0;
    let normal0to30 = 0;
    let willReach90Soon = 0;

    vendorFleet.forEach((c) => {
      const aging = calculateAging(c.holdingStartDate);
      if (aging.days > 90) {
        overdueAbove90++;
      } else if (aging.days >= 61) {
        warning61to90++;
      } else if (aging.days >= 31) {
        monitor31to60++;
      } else {
        normal0to30++;
      }
      if (aging.willReach90Soon) {
        willReach90Soon++;
      }
    });

    const outstandingCylinders = calculatedOutstanding > 0 ? calculatedOutstanding : vendorFleet.length;

    return {
      vendorId: selectedVendorId,
      vendorName: currentVendorName,
      totalReceived,
      totalReturned,
      outstandingCylinders,
      breakdown: {
        warehouses: {
          IDMG: idmgCount,
          LBCT: lbctCount,
          SPCT: spctCount,
        },
        statuses: {
          inUse: inUseCount,
          transfer: transferCount,
          damaged: damagedCount,
          available: availableCount,
          empty: emptyCount,
          other: otherCount,
        },
        overdueAbove90,
        warning61to90,
        monitor31to60,
        normal0to30,
        willReach90Soon,
      },
    };
  }, [transactions, cylinders, selectedVendorId, currentVendorName]);

  // =========================================================================
  // TABULAR OUTSTANDING CYLINDERS (FILTERED FOR TABLE VIEW)
  // =========================================================================
  const filteredCylinders = useMemo(() => {
    return cylinders
      .filter((c) => {
        // 1. Vendor filter
        if (selectedVendorId !== 'ALL' && c.vendorId !== selectedVendorId) {
          return false;
        }

        // 2. Exclude cylinders already returned to vendor
        if (c.currentStatus === 'VENDOR' || c.currentStatus === 'RETURNED' || c.currentStatus === 'RETURNED_TO_VENDOR') {
          return false;
        }

        // 3. Warehouse filter
        if (warehouseFilter !== 'ALL' && c.currentWarehouse !== warehouseFilter) {
          return false;
        }

        // 4. Status filter
        if (statusFilter !== 'ALL' && c.currentStatus !== statusFilter) {
          return false;
        }

        // 5. Aging filter
        if (agingFilter !== 'ALL') {
          const aging = calculateAging(c.holdingStartDate);
          if (agingFilter === 'OVERDUE' && aging.days <= 90) return false;
          if (agingFilter === 'WARNING' && (aging.days < 61 || aging.days > 90)) return false;
          if (agingFilter === 'MONITOR' && (aging.days < 31 || aging.days > 60)) return false;
          if (agingFilter === 'NORMAL' && aging.days > 30) return false;
          if (agingFilter === 'REACHING_90' && !aging.willReach90Soon) return false;
        }

        // 6. Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchNum = c.cylinderNumber.toLowerCase().includes(q);
          const matchGas = c.gasType.toLowerCase().includes(q);
          const matchPic = (c.currentPIC || c.currentUser || '').toLowerCase().includes(q);
          const matchEq = (c.currentEquipment || '').toLowerCase().includes(q);
          const matchLoc = (c.currentLocationDetail || c.locationDetail || '').toLowerCase().includes(q);
          if (!matchNum && !matchGas && !matchPic && !matchEq && !matchLoc) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const ageA = calculateAging(a.holdingStartDate).days;
        const ageB = calculateAging(b.holdingStartDate).days;
        return ageB - ageA;
      });
  }, [cylinders, selectedVendorId, warehouseFilter, statusFilter, agingFilter, searchQuery]);

  // =========================================================================
  // EXPORT TO EXCEL
  // =========================================================================
  const handleExportExcel = () => {
    const timestamp = new Date().toISOString().slice(0, 10);
    const cleanVendorName = (currentVendorName || 'VENDOR').replace(/[^a-zA-Z0-9]/g, '_');

    const headers = [
      'No',
      'Cylinder Number',
      'Vendor',
      'Gas Type',
      'Ukuran',
      'Warehouse',
      'Detail Lokasi',
      'Status',
      'Holding Start Date',
      'Aging (Hari)',
      'Kategori Aging',
      'PIC / Pengguna',
      'Equipment',
      'Pergerakan Terakhir',
      'Catatan',
    ];

    const data = filteredCylinders.map((cyl, idx) => {
      const aging = calculateAging(cyl.holdingStartDate);
      return [
        idx + 1,
        cyl.cylinderNumber,
        cyl.vendorId || currentVendorName,
        cyl.gasType,
        cyl.cylinderSize || cyl.capacity || '-',
        cyl.currentWarehouse,
        cyl.currentLocationDetail || cyl.locationDetail || '-',
        cyl.currentStatus,
        new Date(cyl.holdingStartDate).toLocaleString('id-ID'),
        aging.days,
        aging.category,
        cyl.currentPIC || cyl.currentUser || '-',
        cyl.currentEquipment || '-',
        new Date(cyl.lastMovementDate || cyl.holdingStartDate).toLocaleString('id-ID'),
        cyl.notes || '-',
      ];
    });

    const summaryRows = [
      ['Vendor Dipilih', `${currentVendorName} (${selectedVendorId})`],
      ['Total Received From Vendor', reconciliationSummary.totalReceived],
      ['Total Returned To Vendor', reconciliationSummary.totalReturned],
      ['Outstanding Cylinder', reconciliationSummary.outstandingCylinders],
      ['Overdue >90 Days', reconciliationSummary.breakdown.overdueAbove90],
      ['Breakdown Warehouse IDMG', reconciliationSummary.breakdown.warehouses.IDMG],
      ['Breakdown Warehouse LBCT', reconciliationSummary.breakdown.warehouses.LBCT],
      ['Breakdown Warehouse SPCT', reconciliationSummary.breakdown.warehouses.SPCT],
    ];

    exportUnifiedExcel({
      title: 'REKONSILIASI TABUNG VENDOR (VENDOR CYLINDER RECONCILIATION REPORT)',
      subtitle: `Vendor: ${currentVendorName} | Basis Data: Immutable Transaction Ledger`,
      filename: `Rekonsiliasi_Vendor_${cleanVendorName}_${timestamp}.xlsx`,
      sheetName: 'Vendor Reconciliation',
      headers,
      data,
      summaryRows,
    });
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Top Header Card */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-600 shrink-0 mt-0.5">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl font-black text-[#0F172A] tracking-wide">
                  VENDOR RECONCILIATION
                </h1>
                <span className="text-[10px] px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 font-semibold uppercase tracking-wider">
                  Rekonsiliasi Tabung
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                  Ledger History Engine
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-1 max-w-2xl leading-relaxed">
                Memudahkan rekonsiliasi jumlah tabung vendor yang masih outstanding di perusahaan. Angka rekonsiliasi dihitung otomatis dari riwayat transaksi (Received − Returned), bukan input manual.
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 self-start lg:self-center shrink-0">
            {onBackToDashboard && (
              <button
                onClick={onBackToDashboard}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-semibold border border-[#CBD5E1] transition"
              >
                Kembali ke Dashboard
              </button>
            )}

            <button
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition cursor-pointer"
              title="Unduh laporan lengkap dalam format Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>

            <button
              onClick={() => setIsPdfModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-2xs transition cursor-pointer"
              title="Cetak Formulir Berita Acara Rekonsiliasi per Vendor & per Warehouse (dengan TTD Admin sampai Supervisor)"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Form Rekonsil (PDF)</span>
            </button>
          </div>
        </div>

        {/* Vendor Selector Bar */}
        <div className="mt-6 pt-5 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#64748B] flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-purple-600" />
              <span>Pilih Vendor:</span>
            </span>
            <select
              value={selectedVendorId}
              onChange={(e) => setSelectedVendorId(e.target.value)}
              className="bg-white border border-[#CBD5E1] focus:border-purple-600 text-[#0F172A] text-xs font-bold rounded-xl px-3 py-1.5 transition"
            >
              <option value="ALL">Semua Vendor (Konsolidasi Multi-Vendor)</option>
              {vendors.map((v) => (
                <option key={v.vendorId} value={v.vendorId}>
                  {v.vendorName} ({v.vendorId})
                </option>
              ))}
              {vendors.length === 0 && (
                <>
                  <option value="VND-SAMATOR">PT Samator Gas Industri Tbk</option>
                  <option value="VND-ANEKAGAS">PT Aneka Gas Industri</option>
                  <option value="VND-LINDE">PT Linde Indonesia</option>
                </>
              )}
            </select>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#64748B] font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Transparansi: Angka bersumber dari ledger Firestore ({transactions.length} transaksi)</span>
          </div>
        </div>
      </div>

      {/* SUMMARY PANEL (4 KPI TILES) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Received */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">
              Total Received From Vendor
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#0F172A] font-mono">
              {reconciliationSummary.totalReceived}
            </span>
            <span className="text-xs text-[#64748B] font-medium">tabung</span>
          </div>
          <p className="text-[11px] text-[#64748B] mt-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>Akumulasi transaksi RECEIVE dari vendor</span>
          </p>
        </div>

        {/* 2. Total Returned */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-teal-700 uppercase tracking-wider">
              Total Returned To Vendor
            </span>
            <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600">
              <RotateCcw className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#0F172A] font-mono">
              {reconciliationSummary.totalReturned}
            </span>
            <span className="text-xs text-[#64748B] font-medium">tabung</span>
          </div>
          <p className="text-[11px] text-[#64748B] mt-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>Akumulasi tabung dikembalikan ke vendor</span>
          </p>
        </div>

        {/* 3. Outstanding Cylinder */}
        <div className="bg-purple-50/70 border-2 border-purple-300 rounded-2xl p-5 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-purple-800 uppercase tracking-wider flex items-center gap-1.5">
              <span>Outstanding Cylinder</span>
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-100 border border-purple-300 flex items-center justify-center text-purple-700">
              <Scale className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-4xl font-black text-purple-800 font-mono tracking-tight">
              {reconciliationSummary.outstandingCylinders}
            </span>
            <span className="text-xs text-purple-700 font-medium">tabung di perusahaan</span>
          </div>
          <div className="mt-2 text-[11px] text-purple-700 font-mono flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-white border border-purple-200 text-[10px] font-semibold">
              Formula: {reconciliationSummary.totalReceived} − {reconciliationSummary.totalReturned}
            </span>
          </div>
        </div>

        {/* 4. Over 90 Days */}
        <div className="bg-rose-50/70 border border-rose-300 rounded-2xl p-5 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-800 uppercase tracking-wider">
              Overdue &gt;90 Days
            </span>
            <div className="w-8 h-8 rounded-lg bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-700">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-rose-700 font-mono">
              {reconciliationSummary.breakdown.overdueAbove90}
            </span>
            <span className="text-xs text-rose-700 font-medium">unit kritis</span>
          </div>
          <p className="text-[11px] text-rose-700 mt-2 flex items-center gap-1.5 font-medium">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>Masa sewa/holding melebihi 90 hari!</span>
          </p>
        </div>
      </div>

      {/* BREAKDOWN OUTSTANDING TILES */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-purple-600" />
            <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
              Breakdown Outstanding Tabung ({currentVendorName})
            </h2>
          </div>
          <span className="text-[11px] text-[#64748B]">
            Total Unit di Site: <strong className="text-purple-700 font-mono">{reconciliationSummary.outstandingCylinders}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
          {/* IDMG */}
          <div
            onClick={() => setWarehouseFilter(warehouseFilter === 'IDMG' ? 'ALL' : 'IDMG')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              warehouseFilter === 'IDMG'
                ? 'bg-blue-50 border-blue-500 shadow-xs ring-1 ring-blue-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-[#64748B] uppercase block">Gudang IDMG</span>
            <span className="text-2xl font-mono font-black text-blue-700 mt-1 block">
              {reconciliationSummary.breakdown.warehouses.IDMG}
            </span>
            <span className="text-[10px] text-[#94A3B8]">Central Yard</span>
          </div>

          {/* LBCT */}
          <div
            onClick={() => setWarehouseFilter(warehouseFilter === 'LBCT' ? 'ALL' : 'LBCT')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              warehouseFilter === 'LBCT'
                ? 'bg-blue-50 border-blue-500 shadow-xs ring-1 ring-blue-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-[#64748B] uppercase block">Gudang LBCT</span>
            <span className="text-2xl font-mono font-black text-blue-700 mt-1 block">
              {reconciliationSummary.breakdown.warehouses.LBCT}
            </span>
            <span className="text-[10px] text-[#94A3B8]">Coal Terminal</span>
          </div>

          {/* SPCT */}
          <div
            onClick={() => setWarehouseFilter(warehouseFilter === 'SPCT' ? 'ALL' : 'SPCT')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              warehouseFilter === 'SPCT'
                ? 'bg-blue-50 border-blue-500 shadow-xs ring-1 ring-blue-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-[#64748B] uppercase block">Gudang SPCT</span>
            <span className="text-2xl font-mono font-black text-blue-700 mt-1 block">
              {reconciliationSummary.breakdown.warehouses.SPCT}
            </span>
            <span className="text-[10px] text-[#94A3B8]">Port & Fleet</span>
          </div>

          {/* AVAILABLE */}
          <div
            onClick={() => setStatusFilter(statusFilter === 'AVAILABLE' ? 'ALL' : 'AVAILABLE')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              statusFilter === 'AVAILABLE'
                ? 'bg-emerald-50 border-emerald-500 shadow-xs ring-1 ring-emerald-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-emerald-700 uppercase block">AVAILABLE</span>
            <span className="text-2xl font-mono font-black text-emerald-700 mt-1 block">
              {reconciliationSummary.breakdown.statuses.available}
            </span>
            <span className="text-[10px] text-[#94A3B8]">Siap Pakai</span>
          </div>

          {/* EMPTY */}
          <div
            onClick={() => setStatusFilter(statusFilter === 'EMPTY' ? 'ALL' : 'EMPTY')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              statusFilter === 'EMPTY'
                ? 'bg-orange-50 border-orange-500 shadow-xs ring-1 ring-orange-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-orange-700 uppercase block">EMPTY</span>
            <span className="text-2xl font-mono font-black text-orange-700 mt-1 block">
              {reconciliationSummary.breakdown.statuses.empty || 0}
            </span>
            <span className="text-[10px] text-[#94A3B8]">Siap Retur Refill</span>
          </div>

          {/* IN USE */}
          <div
            onClick={() => setStatusFilter(statusFilter === 'IN_USE' ? 'ALL' : 'IN_USE')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              statusFilter === 'IN_USE'
                ? 'bg-amber-50 border-amber-500 shadow-xs ring-1 ring-amber-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-amber-700 uppercase block">IN USE</span>
            <span className="text-2xl font-mono font-black text-amber-700 mt-1 block">
              {reconciliationSummary.breakdown.statuses.inUse}
            </span>
            <span className="text-[10px] text-[#94A3B8]">Dipakai Lapangan</span>
          </div>

          {/* TRANSFER */}
          <div
            onClick={() => setStatusFilter(statusFilter === 'TRANSFER' ? 'ALL' : 'TRANSFER')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              statusFilter === 'TRANSFER'
                ? 'bg-indigo-50 border-indigo-500 shadow-xs ring-1 ring-indigo-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-indigo-700 uppercase block">TRANSFER</span>
            <span className="text-2xl font-mono font-black text-indigo-700 mt-1 block">
              {reconciliationSummary.breakdown.statuses.transfer}
            </span>
            <span className="text-[10px] text-[#94A3B8]">In-Transit</span>
          </div>

          {/* DAMAGED */}
          <div
            onClick={() => setStatusFilter(statusFilter === 'DAMAGED' ? 'ALL' : 'DAMAGED')}
            className={`p-3 rounded-xl border transition cursor-pointer shadow-2xs ${
              statusFilter === 'DAMAGED'
                ? 'bg-rose-50 border-rose-500 shadow-xs ring-1 ring-rose-500'
                : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-slate-300'
            }`}
          >
            <span className="text-[10px] font-bold text-rose-700 uppercase block">DAMAGED</span>
            <span className="text-2xl font-mono font-black text-rose-700 mt-1 block">
              {reconciliationSummary.breakdown.statuses.damaged}
            </span>
            <span className="text-[10px] text-[#94A3B8]">Karantina Rusak</span>
          </div>
        </div>
      </div>

      {/* FILTER BAR & SEARCH */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari No. Tabung, PIC, Unit Equipment, atau Lokasi..."
              className="w-full bg-[#F8FAFC] border border-[#CBD5E1] focus:border-purple-600 rounded-xl pl-9 pr-4 py-2 text-xs text-[#0F172A] placeholder-[#94A3B8] transition"
            />
          </div>

          {/* Filters */}
          <div className="flex items-center gap-2 flex-wrap text-xs">
            {/* Warehouse Filter */}
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:border-purple-600 transition"
            >
              <option value="ALL">Semua Gudang (IDMG, LBCT, SPCT)</option>
              <option value="IDMG">Gudang IDMG</option>
              <option value="LBCT">Gudang LBCT</option>
              <option value="SPCT">Gudang SPCT</option>
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:border-purple-600 transition"
            >
              <option value="ALL">Semua Status</option>
              <option value="AVAILABLE">AVAILABLE (Siap)</option>
              <option value="IN_USE">IN_USE (Dipakai)</option>
              <option value="TRANSFER">TRANSFER (Kirim)</option>
              <option value="DAMAGED">DAMAGED (Rusak)</option>
            </select>

            {/* Aging Filter */}
            <select
              value={agingFilter}
              onChange={(e) => setAgingFilter(e.target.value)}
              className="bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:border-purple-600 transition"
            >
              <option value="ALL">Semua Kategori Aging</option>
              <option value="NORMAL">NORMAL (0–30 hari)</option>
              <option value="MONITOR">MONITOR (31–60 hari)</option>
              <option value="WARNING">WARNING (61–90 hari)</option>
              <option value="OVERDUE">OVERDUE (&gt;90 hari)</option>
              <option value="REACHING_90">Mendekati 90 hari (≤7 hari lagi)</option>
            </select>

            {/* Clear Filters */}
            {(warehouseFilter !== 'ALL' || statusFilter !== 'ALL' || agingFilter !== 'ALL' || searchQuery) && (
              <button
                onClick={() => {
                  setWarehouseFilter('ALL');
                  setStatusFilter('ALL');
                  setAgingFilter('ALL');
                  setSearchQuery('');
                }}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] transition font-medium"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Counter tag */}
        <div className="flex items-center justify-between text-xs text-[#64748B] pt-1 border-t border-[#E2E8F0]">
          <span>
            Menampilkan <strong className="text-[#0F172A]">{filteredCylinders.length}</strong> tabung outstanding yang sesuai kriteria filter.
          </span>
          <span className="text-[11px] text-[#94A3B8]">
            *Aging dihitung dari formula: <code>TODAY − holdingStartDate</code>
          </span>
        </div>
      </div>

      {/* TABEL REKONSILIASI */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F1F5F9] border-b border-[#E2E8F0] text-[#0F172A] uppercase tracking-wider text-[11px] font-bold">
                <th className="py-3.5 px-4 font-bold">Cylinder Number</th>
                <th className="py-3.5 px-4 font-bold">Vendor</th>
                <th className="py-3.5 px-4 font-bold">Current Location</th>
                <th className="py-3.5 px-4 font-bold">Status</th>
                <th className="py-3.5 px-4 font-bold">Holding Start Date</th>
                <th className="py-3.5 px-4 font-bold text-center">Aging</th>
                <th className="py-3.5 px-4 font-bold">PIC</th>
                <th className="py-3.5 px-4 font-bold">Equipment</th>
                <th className="py-3.5 px-4 font-bold">Last Movement</th>
                <th className="py-3.5 px-4 font-bold text-center">Aksi Retur / Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filteredCylinders.map((cyl) => {
                const aging = calculateAging(cyl.holdingStartDate);
                const vendorDisplayName = getVendorName(cyl.vendorId, cyl.vendorName, vendors) || currentVendorName;

                return (
                  <tr
                    key={cyl.cylinderNumber}
                    className={`hover:bg-slate-50 transition group ${
                      aging.isOverdue
                        ? 'bg-rose-50/40 border-l-2 border-l-rose-500'
                        : aging.willReach90Soon
                        ? 'bg-amber-50/40 border-l-2 border-l-amber-500'
                        : ''
                    }`}
                  >
                    {/* 1. Cylinder Number */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#0F172A] text-sm group-hover:text-purple-700 transition">
                          {cyl.cylinderNumber}
                        </span>
                        {aging.isOverdue && (
                          <span
                            className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 text-[9px] font-extrabold uppercase animate-pulse"
                            title="PERINGATAN: Melebihi batas toleransi 90 hari holding time!"
                          >
                            &gt;90d
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#64748B] block font-normal">
                        {cyl.gasType} • {cyl.cylinderSize || cyl.capacity}
                      </span>
                    </td>

                    {/* 2. Vendor */}
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-[#0F172A] block truncate max-w-[150px]" title={vendorDisplayName}>
                        {vendorDisplayName}
                      </span>
                      <span className="text-[10px] text-[#64748B] font-mono">
                        {cyl.vendorId || 'VND-DEFAULT'}
                      </span>
                    </td>

                    {/* 3. Current Location */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-mono font-bold text-[10px]">
                          {cyl.currentWarehouse}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#64748B] block truncate max-w-[170px] mt-0.5" title={cyl.currentLocationDetail || cyl.locationDetail}>
                        {cyl.currentLocationDetail || cyl.locationDetail || 'Rak Utama Gudang'}
                      </span>
                    </td>

                    {/* 4. Status */}
                    <td className="py-3.5 px-4">
                      <StatusBadge status={cyl.currentStatus} />
                    </td>

                    {/* 5. Holding Start Date */}
                    <td className="py-3.5 px-4 font-mono text-[#334155]">
                      <div>{new Date(cyl.holdingStartDate).toLocaleDateString('id-ID')}</div>
                      <span className="text-[10px] text-[#64748B]">
                        {new Date(cyl.holdingStartDate).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </td>

                    {/* 6. Aging */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex flex-col items-center gap-1">
                        <AgingBadge statusChangedAt={cyl.holdingStartDate} size="sm" showRemaining={true} />
                        {aging.willReach90Soon && !aging.isOverdue && (
                          <span className="text-[9px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                            Sisa: {aging.remainingDaysTo90} hari ke 90
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 7. PIC */}
                    <td className="py-3.5 px-4 text-[#334155]">
                      {cyl.currentPIC || cyl.currentUser ? (
                        <span className="font-semibold text-[#0F172A]">
                          {cyl.currentPIC || cyl.currentUser}
                        </span>
                      ) : (
                        <span className="text-[#94A3B8] italic">-</span>
                      )}
                    </td>

                    {/* 8. Equipment */}
                    <td className="py-3.5 px-4 text-[#334155]">
                      {cyl.currentEquipment ? (
                        <span className="font-mono text-xs text-[#0F172A] bg-slate-100 px-2 py-1 rounded border border-[#CBD5E1]">
                          {cyl.currentEquipment}
                        </span>
                      ) : (
                        <span className="text-[#94A3B8] italic">-</span>
                      )}
                    </td>

                    {/* 9. Last Movement */}
                    <td className="py-3.5 px-4 font-mono text-[#334155]">
                      <div>
                        {new Date(cyl.lastMovementDate || cyl.holdingStartDate).toLocaleDateString('id-ID')}
                      </div>
                      <span className="text-[10px] text-[#64748B]">
                        {new Date(cyl.lastMovementDate || cyl.holdingStartDate).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </td>

                    {/* 10. Actions: Return to Vendor, Detail, History */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Return to vendor action button */}
                        <button
                          onClick={() => {
                            setReturnTargetCylinder(cyl);
                            setIsReturnModalOpen(true);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-semibold transition shadow-2xs"
                          title="Kembalikan tabung ini ke Vendor (Catat Surat Jalan Retur)"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-purple-600" />
                          <span className="hidden sm:inline">Retur Vendor</span>
                        </button>

                        {/* View History */}
                        {onOpenHistory && (
                          <button
                            onClick={() => onOpenHistory(cyl)}
                            className="p-1.5 rounded-lg text-[#64748B] hover:text-purple-700 hover:bg-purple-50 transition"
                            title="Buka timeline pergerakan tabung (Cylinder History)"
                          >
                            <History className="w-4 h-4" />
                          </button>
                        )}

                        {/* View Details */}
                        {onViewDetails && (
                          <button
                            onClick={() => onViewDetails(cyl)}
                            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-blue-50 transition"
                            title="Buka rincian lengkap tabung"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredCylinders.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 px-4 text-center text-[#64748B]">
                    <Scale className="w-10 h-10 text-[#94A3B8] mx-auto mb-2 opacity-50" />
                    <p className="font-semibold text-[#0F172A] text-sm">
                      Tidak ada tabung outstanding yang sesuai dengan filter.
                    </p>
                    <p className="text-xs text-[#64748B] mt-1">
                      Coba ubah kriteria pencarian atau pilih vendor lainnya.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: Return to Vendor Modal */}
      <ReturnToVendorModal
        isOpen={isReturnModalOpen}
        onClose={() => {
          setIsReturnModalOpen(false);
          setReturnTargetCylinder(null);
        }}
        onSuccess={() => {
          // Handled via real-time Firestore listeners
        }}
        targetCylinder={returnTargetCylinder}
        vendors={vendors}
        cylinders={cylinders}
      />

      {/* MODAL 2: High-Fidelity Printable PDF Modal */}
      <VendorReconciliationPdfModal
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
        vendor={currentVendor}
        summary={reconciliationSummary}
        cylinders={cylinders}
        filteredCylinders={filteredCylinders}
        warehouses={warehouses}
        initialWarehouseFilter={warehouseFilter}
        initialVendorId={selectedVendorId}
        allVendors={vendors}
        allTransactions={transactions}
      />
    </div>
  );
};
