import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Cylinder, Warehouse, CylinderStatus, isValidForStockOnHand, isCylinderReturnedToVendor, WarehouseModel } from '../types';
import { exportUnifiedExcel } from '../services/excelExportService';
import { getVendorName } from '../utils/vendorUtils';
import {
  Boxes,
  FileSpreadsheet,
  Download,
  Filter,
  RefreshCw,
  Building2,
  CheckCircle2,
  PlayCircle,
  ArrowRightLeft,
  AlertTriangle,
  Layers,
  ChevronDown,
  Calendar,
  X,
  Search,
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  selectedWarehouse?: Warehouse | 'ALL';
  onFilterCylinderList?: (criteria: {
    warehouse?: Warehouse | 'ALL';
    gasType?: string;
    vendor?: string;
    status?: CylinderStatus | 'ALL';
  }) => void;
  warehouses?: WarehouseModel[];
}

type BreakdownDimension = 'GAS_TYPE' | 'VENDOR' | 'STATUS' | 'WAREHOUSE';

export const StockOnHandMatrix: React.FC<Props> = ({
  cylinders,
  selectedWarehouse: initialWarehouse = 'ALL',
  onFilterCylinderList,
  warehouses,
}) => {
  const { currentRole, userProfile, assignedWarehouse, selectedWarehouse } = useAuth();
  const isStoreman = currentRole === 'STOREMAN';

  // Determine user's login warehouse assignment upon access
  const loginWarehouse: Warehouse | 'ALL' = useMemo(() => {
    if (assignedWarehouse && assignedWarehouse !== 'ALL') return assignedWarehouse;
    if (userProfile?.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL') return userProfile.assignedWarehouse;
    if (initialWarehouse && initialWarehouse !== 'ALL') return initialWarehouse;
    if (selectedWarehouse && selectedWarehouse !== 'ALL') return selectedWarehouse;
    return 'ALL';
  }, [assignedWarehouse, userProfile?.assignedWarehouse, initialWarehouse, selectedWarehouse]);

  const assignedWh = loginWarehouse;

  const getWarehouseName = (code: Warehouse) => {
    const found = warehouses?.find((w) => w.warehouseCode === code);
    return found?.name || code;
  };
  // Dimension tab
  const [activeDimension, setActiveDimension] = useState<BreakdownDimension>('GAS_TYPE');

  // Filters - default to login warehouse upon access so quantities match the user's assigned warehouse
  const [warehouseFilter, setWarehouseFilter] = useState<Warehouse | 'ALL'>(loginWarehouse);

  // Sync warehouse filter when user login or warehouse prop changes
  useEffect(() => {
    setWarehouseFilter(loginWarehouse);
  }, [loginWarehouse]);

  const [vendorFilter, setVendorFilter] = useState<string>('ALL');
  const [gasTypeFilter, setGasTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<CylinderStatus | 'ALL'>('ALL');
  
  // Date filter mode & values
  const [dateFilterMode, setDateFilterMode] = useState<'ALL' | 'AS_OF' | 'RANGE'>('ALL');
  const [asOfDate, setAsOfDate] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(true);
  const [searchLedger, setSearchLedger] = useState<string>('');

  // Unique lists from actual cylinder current state
  const availableGasTypes = useMemo(() => {
    const set = new Set<string>();
    cylinders.forEach((c) => {
      if (c.gasType) set.add(c.gasType.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [cylinders]);

  const availableVendors = useMemo(() => {
    const set = new Set<string>();
    cylinders.forEach((c) => {
      if (c.vendorId) set.add(c.vendorId.trim());
    });
    return Array.from(set).sort();
  }, [cylinders]);

  const activeStatuses: CylinderStatus[] = [
    'AVAILABLE',
    'EMPTY',
    'IN_USE',
    'TRANSFER',
    'DAMAGED',
    'VENDOR',
  ];

  const getCylinderDate = (c: Cylinder): Date | null => {
    const raw = c.lastMovementDate || c.statusChangedAt || c.holdingStartDate || c.createdAt;
    if (!raw) return null;
    const d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  };

  const filteredCylinders = useMemo(() => {
    return cylinders.filter((c) => {
      const curStatus = (c.status || c.currentStatus || '').trim().toUpperCase();
      if (curStatus === 'CANCELLED' || curStatus === 'DELETED' || curStatus === 'LOST' || curStatus === 'RETIRED') {
        return false;
      }

      const isRetToVendor = isCylinderReturnedToVendor(c) || curStatus === 'VENDOR' || curStatus === 'RETURNED_TO_VENDOR';

      // Cylinders returned to vendor or valid warehouse stock are included in fleet inventory
      if (!isValidForStockOnHand(c) && !isRetToVendor) {
        return false;
      }

      if (warehouseFilter !== 'ALL') {
        const wh = c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || (c as any).originWarehouse;
        if (wh) {
          if (wh !== warehouseFilter) {
            return false;
          }
        } else if (isRetToVendor) {
          const loc = (c.locationDetail || c.currentLocationDetail || c.notes || '').toUpperCase();
          if (loc.includes('IDMG') && warehouseFilter !== 'IDMG') return false;
          if (loc.includes('LBCT') && warehouseFilter !== 'LBCT') return false;
          if (loc.includes('SPCT') && warehouseFilter !== 'SPCT') return false;
        } else {
          return false;
        }
      }

      if (gasTypeFilter !== 'ALL' && c.gasType?.trim().toUpperCase() !== gasTypeFilter) {
        return false;
      }

      if (vendorFilter !== 'ALL') {
        const cVendor = (c.vendorId || '').trim();
        if (cVendor !== vendorFilter) return false;
      }

      if (statusFilter !== 'ALL') {
        if (statusFilter === 'VENDOR') {
          if (!isRetToVendor) return false;
        } else if (curStatus !== statusFilter) {
          return false;
        }
      }

      if (dateFilterMode === 'AS_OF' && asOfDate) {
        const cylDate = getCylinderDate(c);
        if (cylDate) {
          const target = new Date(asOfDate);
          target.setHours(23, 59, 59, 999);
          if (cylDate > target) return false;
        }
      } else if (dateFilterMode === 'RANGE') {
        const cylDate = getCylinderDate(c);
        if (cylDate) {
          if (startDate) {
            const start = new Date(startDate);
            start.setHours(0, 0, 0, 0);
            if (cylDate < start) return false;
          }
          if (endDate) {
            const end = new Date(endDate);
            end.setHours(23, 59, 59, 999);
            if (cylDate > end) return false;
          }
        }
      }
      return true;
    });
  }, [
    cylinders,
    warehouseFilter,
    gasTypeFilter,
    vendorFilter,
    statusFilter,
    dateFilterMode,
    asOfDate,
    startDate,
    endDate,
  ]);

  const sohCylinders = useMemo(() => {
    return filteredCylinders.filter((c) => isValidForStockOnHand(c));
  }, [filteredCylinders]);

  const totalCylinders = sohCylinders.length;
  const idmgCount = sohCylinders.filter((c) => {
    const wh = (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || '').trim().toUpperCase();
    return wh === 'IDMG';
  }).length;
  const lbctCount = sohCylinders.filter((c) => {
    const wh = (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || '').trim().toUpperCase();
    return wh === 'LBCT';
  }).length;
  const spctCount = sohCylinders.filter((c) => {
    const wh = (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || '').trim().toUpperCase();
    return wh === 'SPCT';
  }).length;

  const countAvailable = sohCylinders.filter(
    (c) => (c.status || c.currentStatus) === 'AVAILABLE'
  ).length;
  const countEmpty = sohCylinders.filter(
    (c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY'
  ).length;
  const countInUse = sohCylinders.filter(
    (c) => (c.status || c.currentStatus) === 'IN_USE'
  ).length;
  const countTransfer = sohCylinders.filter(
    (c) => (c.status || c.currentStatus) === 'TRANSFER'
  ).length;
  const countDamaged = sohCylinders.filter(
    (c) => (c.status || c.currentStatus) === 'DAMAGED'
  ).length;
  const countVendor = filteredCylinders.filter((c) => {
    const curStatus = (c.status || c.currentStatus || '').trim().toUpperCase();
    return curStatus === 'VENDOR' || curStatus === 'RETURNED_TO_VENDOR' || isCylinderReturnedToVendor(c);
  }).length;

  // Gas Breakdown Data
  const gasBreakdownData = useMemo(() => {
    const map = new Map<string, { idmg: number; lbct: number; spct: number; total: number }>();
    filteredCylinders.forEach((c) => {
      const gas = c.gasType?.trim().toUpperCase() || 'OXYGEN (O2)';
      if (!map.has(gas)) {
        map.set(gas, { idmg: 0, lbct: 0, spct: 0, total: 0 });
      }
      const entry = map.get(gas)!;
      entry.total++;
      if (c.currentWarehouse === 'IDMG') entry.idmg++;
      else if (c.currentWarehouse === 'LBCT') entry.lbct++;
      else if (c.currentWarehouse === 'SPCT') entry.spct++;
    });

    const result = Array.from(map.entries()).map(([gas, counts]) => ({
      gas,
      ...counts,
      percentage: totalCylinders > 0 ? Number(((counts.total / totalCylinders) * 100).toFixed(1)) : 0,
    }));
    result.sort((a, b) => b.total - a.total);
    return result;
  }, [filteredCylinders, totalCylinders]);

  // Vendor Breakdown Data
  const vendorBreakdownData = useMemo(() => {
    const map = new Map<string, { idmg: number; lbct: number; spct: number; total: number; displayName: string }>();
    filteredCylinders.forEach((c) => {
      const v = (c.vendorId || 'INTERNAL').trim();
      const displayName = getVendorName(c.vendorId, c.vendorName);
      if (!map.has(v)) {
        map.set(v, { idmg: 0, lbct: 0, spct: 0, total: 0, displayName });
      }
      const entry = map.get(v)!;
      entry.total++;
      if (c.currentWarehouse === 'IDMG') entry.idmg++;
      else if (c.currentWarehouse === 'LBCT') entry.lbct++;
      else if (c.currentWarehouse === 'SPCT') entry.spct++;
    });

    const result = Array.from(map.entries()).map(([vendor, counts]) => ({
      vendor: counts.displayName || vendor,
      vendorCode: vendor,
      ...counts,
      percentage: totalCylinders > 0 ? Number(((counts.total / totalCylinders) * 100).toFixed(1)) : 0,
    }));
    result.sort((a, b) => b.total - a.total);
    return result;
  }, [filteredCylinders, totalCylinders]);

  // Status Breakdown Data
  const statusBreakdownData = useMemo(() => {
    const map = new Map<CylinderStatus, { idmg: number; lbct: number; spct: number; total: number }>();
    activeStatuses.forEach((st) => {
      map.set(st, { idmg: 0, lbct: 0, spct: 0, total: 0 });
    });

    filteredCylinders.forEach((c) => {
      let st = ((c.status || c.currentStatus) as CylinderStatus) || 'AVAILABLE';
      if (st === 'RETURNED_TO_VENDOR' || isCylinderReturnedToVendor(c)) {
        st = 'VENDOR';
      }
      if (!map.has(st)) {
        map.set(st, { idmg: 0, lbct: 0, spct: 0, total: 0 });
      }
      const entry = map.get(st)!;
      entry.total++;
      const wh = c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || 'IDMG';
      if (wh === 'IDMG') entry.idmg++;
      else if (wh === 'LBCT') entry.lbct++;
      else if (wh === 'SPCT') entry.spct++;
    });

    return Array.from(map.entries()).map(([status, counts]) => ({
      status,
      ...counts,
      percentage: totalCylinders > 0 ? Number(((counts.total / totalCylinders) * 100).toFixed(1)) : 0,
    }));
  }, [filteredCylinders, totalCylinders]);

  // Warehouse Breakdown Pivot Data
  const warehouseBreakdownData = useMemo(() => {
    const warehouses: Warehouse[] = ['IDMG', 'LBCT', 'SPCT'];
    return warehouses.map((wh) => {
      const whCyls = filteredCylinders.filter((c) => (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse) === wh);
      const avail = whCyls.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
      const emp = whCyls.filter((c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY').length;
      const inU = whCyls.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
      const trf = whCyls.filter((c) => (c.status || c.currentStatus) === 'TRANSFER').length;
      const dmg = whCyls.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;
      const vnd = whCyls.filter((c) => {
        const curStatus = (c.status || c.currentStatus || '').trim().toUpperCase();
        return curStatus === 'VENDOR' || curStatus === 'RETURNED_TO_VENDOR' || isCylinderReturnedToVendor(c);
      }).length;
      const total = whCyls.length;
      const percentage = totalCylinders > 0 ? Number(((total / totalCylinders) * 100).toFixed(1)) : 0;

      return {
        warehouse: wh,
        available: avail,
        empty: emp,
        inUse: inU,
        transfer: trf,
        damaged: dmg,
        vendor: vnd,
        total,
        percentage,
      };
    });
  }, [filteredCylinders, totalCylinders]);

  const handleExportExcel = () => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    let headers: string[] = [];
    let data: any[][] = [];
    let title = `LAPORAN STOCK ON HAND (SOH) MATRIX - DIMENSI: ${activeDimension}`;

    if (activeDimension === 'GAS_TYPE') {
      headers = ['No', 'Jenis Gas (Gas Type)', 'IDMG', 'LBCT', 'SPCT', 'Total SOH', 'Distribusi (%)'];
      data = gasBreakdownData.map((r, idx) => [idx + 1, r.gas, r.idmg, r.lbct, r.spct, r.total, `${r.percentage}%`]);
    } else if (activeDimension === 'VENDOR') {
      headers = ['No', 'Vendor / Pemilik', 'IDMG', 'LBCT', 'SPCT', 'Total SOH', 'Distribusi (%)'];
      data = vendorBreakdownData.map((r, idx) => [idx + 1, r.vendor, r.idmg, r.lbct, r.spct, r.total, `${r.percentage}%`]);
    } else if (activeDimension === 'STATUS') {
      headers = ['No', 'Status Tabung', 'IDMG', 'LBCT', 'SPCT', 'Total SOH', 'Distribusi (%)'];
      data = statusBreakdownData.map((r, idx) => [idx + 1, r.status, r.idmg, r.lbct, r.spct, r.total, `${r.percentage}%`]);
    } else if (activeDimension === 'WAREHOUSE') {
      headers = ['No', 'Warehouse', 'AVAILABLE', 'EMPTY', 'IN_USE', 'TRANSFER', 'DAMAGED', 'VENDOR', 'Total SOH', 'Distribusi (%)'];
      data = warehouseBreakdownData.map((r, idx) => [
        idx + 1,
        r.warehouse,
        r.available,
        r.empty,
        r.inUse,
        r.transfer,
        r.damaged,
        r.vendor,
        r.total,
        `${r.percentage}%`,
      ]);
    }

    const summaryRows = [
      ['Total SOH Tabung', totalCylinders],
      ['Warehouse Filter', warehouseFilter],
      ['Vendor Filter', vendorFilter],
      ['Gas Filter', gasTypeFilter],
      ['Status Filter', statusFilter],
    ];

    exportUnifiedExcel({
      title,
      subtitle: `Filter: Warehouse=${warehouseFilter} | Gas=${gasTypeFilter} | Vendor=${vendorFilter}`,
      filename: `Stock_On_Hand_${activeDimension}_${timestamp}.xlsx`,
      sheetName: `SOH ${activeDimension}`,
      headers,
      data,
      summaryRows,
    });
  };

  const handleResetFilters = () => {
    setWarehouseFilter(loginWarehouse);
    setVendorFilter('ALL');
    setGasTypeFilter('ALL');
    setStatusFilter('ALL');
    setDateFilterMode('ALL');
    setAsOfDate('');
    setStartDate('');
    setEndDate('');
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* HEADER BAR */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#2563EB] rounded-xl text-white shadow-md shadow-blue-600/20">
              <Boxes className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-wide">
                  STOCK ON HAND (SOH) MATRIX
                </h1>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200 font-bold">
                  MULTI-WAREHOUSE PIVOT
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-[#64748B] border border-slate-200 font-mono">
                  Real-time Firestore State
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-1">
                Laporan inventaris stok tabung gas berdasarkan dimensi Gas Type, Vendor, Status, dan Warehouse.
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end">
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-2xs transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            onClick={() => setIsFilterPanelOpen(!isFilterPanelOpen)}
            className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-[#0F172A] border border-[#CBD5E1] text-xs font-bold rounded-xl transition shadow-2xs"
          >
            <Filter className="w-4 h-4 text-[#2563EB]" />
            <span>{isFilterPanelOpen ? 'Tutup Filter' : 'Buka Filter'}</span>
          </button>
        </div>
      </div>

      {/* ADVANCED FILTER PANEL */}
      {isFilterPanelOpen && (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4 animate-fade-in">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A] uppercase tracking-wider">
              <Filter className="w-4 h-4 text-[#2563EB]" />
              <span>SOH Multi-Dimensional Filter Suite</span>
            </div>
            {(warehouseFilter !== 'ALL' || vendorFilter !== 'ALL' || gasTypeFilter !== 'ALL' || statusFilter !== 'ALL' || dateFilterMode !== 'ALL') && (
              <button
                onClick={handleResetFilters}
                className="text-xs text-[#2563EB] hover:underline flex items-center gap-1 font-semibold"
              >
                <RefreshCw className="w-3 h-3" />
                Reset SOH Filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1 flex items-center justify-between">
                <span>Warehouse Scope:</span>
                {assignedWh && assignedWh !== 'ALL' && (
                  <span className="text-[10px] text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded font-bold border border-blue-200">
                    WH Login: {assignedWh}
                  </span>
                )}
              </label>
              <select
                value={warehouseFilter}
                disabled={isStoreman && assignedWh !== 'ALL'}
                onChange={(e) => setWarehouseFilter(e.target.value as any)}
                className={`w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium ${
                  isStoreman && assignedWh !== 'ALL' ? 'bg-slate-100 cursor-not-allowed text-slate-500' : ''
                }`}
              >
                {(!isStoreman || assignedWh === 'ALL') && (
                  <option value="ALL">Semua Warehouse (ALL)</option>
                )}
                <option value="IDMG">IDMG Warehouse</option>
                <option value="LBCT">LBCT Warehouse</option>
                <option value="SPCT">SPCT Warehouse</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                Gas Type:
              </label>
              <select
                value={gasTypeFilter}
                onChange={(e) => setGasTypeFilter(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
              >
                <option value="ALL">Semua Jenis Gas</option>
                {availableGasTypes.map((gas) => (
                  <option key={gas} value={gas}>
                    {gas}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                Vendor:
              </label>
              <select
                value={vendorFilter}
                onChange={(e) => setVendorFilter(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
              >
                <option value="ALL">Semua Vendor</option>
                {availableVendors.map((vendor) => (
                  <option key={vendor} value={vendor}>
                    {getVendorName(vendor)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                Cylinder Status:
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
              >
                <option value="ALL">Semua Status</option>
                <option value="AVAILABLE">AVAILABLE (Tersedia)</option>
                <option value="EMPTY">EMPTY (Kosong)</option>
                <option value="IN_USE">IN_USE (Dipakai)</option>
                <option value="TRANSFER">TRANSFER (Dalam Perjalanan)</option>
                <option value="DAMAGED">DAMAGED (Rusak)</option>
                <option value="VENDOR">VENDOR (Refill)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#64748B] mb-1">
                Filter Waktu (As of / Range):
              </label>
              <select
                value={dateFilterMode}
                onChange={(e) => setDateFilterMode(e.target.value as any)}
                className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
              >
                <option value="ALL">Semua Tanggal (Live)</option>
                <option value="AS_OF">Per Tanggal (As of Date)</option>
                <option value="RANGE">Rentang Waktu (Range)</option>
              </select>
            </div>
          </div>

          {dateFilterMode === 'AS_OF' && (
            <div className="pt-2 flex items-center gap-3 border-t border-[#E2E8F0] text-xs">
              <span className="text-[#64748B] flex items-center gap-1 font-semibold">
                <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                Cut-off Date (As of Date):
              </span>
              <input
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                className="bg-white border border-[#CBD5E1] rounded-xl px-3 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          )}

          {dateFilterMode === 'RANGE' && (
            <div className="pt-2 flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] text-xs">
              <span className="text-[#64748B] flex items-center gap-1 font-semibold">
                <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                Rentang Tanggal:
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-white border border-[#CBD5E1] rounded-xl px-3 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
                <span className="text-[#64748B]">s/d</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-white border border-[#CBD5E1] rounded-xl px-3 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* EXECUTIVE TOTAL SOH SUMMARY CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div
          onClick={() => {
            if (!isStoreman || assignedWh === 'ALL') {
              setWarehouseFilter('ALL');
            }
          }}
          className={`rounded-2xl p-4 shadow-2xs transition ${!isStoreman || assignedWh === 'ALL' ? 'cursor-pointer' : ''} ${
            warehouseFilter === 'ALL'
              ? 'bg-blue-50/70 border-2 border-[#2563EB] ring-2 ring-blue-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#64748B] mb-1">
            <span className="uppercase tracking-wider">TOTAL SOH</span>
            <Boxes className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="text-3xl font-black text-[#0F172A]">{totalCylinders}</div>
          <p className="text-[11px] text-[#64748B] mt-1">
            {warehouseFilter === 'ALL' ? 'Semua Gudang (Konsolidasi)' : `Gudang ${warehouseFilter}`}
          </p>
        </div>

        <div
          onClick={() => {
            if (!isStoreman || assignedWh === 'ALL') {
              setWarehouseFilter(warehouseFilter === 'IDMG' ? 'ALL' : 'IDMG');
            }
          }}
          className={`rounded-2xl p-4 shadow-2xs transition ${!isStoreman || assignedWh === 'ALL' ? 'cursor-pointer' : ''} ${
            warehouseFilter === 'IDMG'
              ? 'bg-blue-50/90 border-2 border-blue-600 ring-2 ring-blue-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#64748B] mb-1">
            <span className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
              IDMG SITE
            </span>
            <span className="text-[10px] text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
              {totalCylinders > 0 ? ((idmgCount / totalCylinders) * 100).toFixed(0) : 0}%
            </span>
          </div>
          <div className="text-3xl font-black text-blue-700">{idmgCount}</div>
          <p className="text-[11px] text-[#64748B] mt-1 truncate" title={getWarehouseName('IDMG')}>{getWarehouseName('IDMG')}</p>
        </div>

        <div
          onClick={() => {
            if (!isStoreman || assignedWh === 'ALL') {
              setWarehouseFilter(warehouseFilter === 'LBCT' ? 'ALL' : 'LBCT');
            }
          }}
          className={`rounded-2xl p-4 shadow-2xs transition ${!isStoreman || assignedWh === 'ALL' ? 'cursor-pointer' : ''} ${
            warehouseFilter === 'LBCT'
              ? 'bg-amber-50/90 border-2 border-amber-600 ring-2 ring-amber-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#64748B] mb-1">
            <span className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-amber-600" />
              LBCT SITE
            </span>
            <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
              {totalCylinders > 0 ? ((lbctCount / totalCylinders) * 100).toFixed(0) : 0}%
            </span>
          </div>
          <div className="text-3xl font-black text-amber-700">{lbctCount}</div>
          <p className="text-[11px] text-[#64748B] mt-1 truncate" title={getWarehouseName('LBCT')}>{getWarehouseName('LBCT')}</p>
        </div>

        <div
          onClick={() => {
            if (!isStoreman || assignedWh === 'ALL') {
              setWarehouseFilter(warehouseFilter === 'SPCT' ? 'ALL' : 'SPCT');
            }
          }}
          className={`rounded-2xl p-4 shadow-2xs transition ${!isStoreman || assignedWh === 'ALL' ? 'cursor-pointer' : ''} ${
            warehouseFilter === 'SPCT'
              ? 'bg-emerald-50/90 border-2 border-emerald-600 ring-2 ring-emerald-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-[#64748B] mb-1">
            <span className="flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-emerald-600" />
              SPCT SITE
            </span>
            <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              {totalCylinders > 0 ? ((spctCount / totalCylinders) * 100).toFixed(0) : 0}%
            </span>
          </div>
          <div className="text-3xl font-black text-emerald-700">{spctCount}</div>
          <p className="text-[11px] text-[#64748B] mt-1 truncate" title={getWarehouseName('SPCT')}>{getWarehouseName('SPCT')}</p>
        </div>
      </div>

      {/* ACTIVE WAREHOUSE SCOPE INDICATOR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-blue-50/70 border border-blue-200 px-4 py-3 rounded-2xl text-xs text-blue-950 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 bg-blue-100 rounded-lg text-blue-700 border border-blue-300 shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-[#0F172A]">
                Cakupan Stok: {warehouseFilter === 'ALL' ? 'Semua Warehouse (Konsolidasi)' : `Warehouse ${warehouseFilter} (${getWarehouseName(warehouseFilter as Warehouse)})`}
              </span>
              {assignedWh && assignedWh !== 'ALL' && (
                <span className="text-[10px] bg-blue-600 text-white font-bold px-2 py-0.5 rounded-full">
                  Sesuai Login: {assignedWh}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {warehouseFilter === 'ALL'
                ? 'Menampilkan kuantitas seluruh gudang.'
                : `Kuantitas kartu di bawah ini telah disesuaikan secara otomatis khusus Warehouse ${warehouseFilter}.`}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[11px] font-semibold text-[#64748B]">
            Total Tabung: <strong className="text-blue-700 font-mono text-sm">{filteredCylinders.length}</strong> Unit
          </span>
        </div>
      </div>

      {/* STATUS SUMMARY CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div
          onClick={() => setStatusFilter(statusFilter === 'AVAILABLE' ? 'ALL' : 'AVAILABLE')}
          className={`rounded-xl p-3 shadow-2xs cursor-pointer transition ${
            statusFilter === 'AVAILABLE'
              ? 'bg-emerald-50 border-2 border-emerald-500 ring-2 ring-emerald-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between text-emerald-700 text-xs font-bold mb-1">
            <span>AVAILABLE</span>
            <CheckCircle2 className="w-3.5 h-3.5" />
          </div>
          <div className="text-xl font-bold text-emerald-800">{countAvailable}</div>
          <span className="text-[10px] text-[#64748B]">Siap dikeluarkan</span>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === 'EMPTY' ? 'ALL' : 'EMPTY')}
          className={`rounded-xl p-3 shadow-2xs cursor-pointer transition ${
            statusFilter === 'EMPTY'
              ? 'bg-orange-50 border-2 border-orange-500 ring-2 ring-orange-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-orange-300'
          }`}
        >
          <div className="flex items-center justify-between text-orange-700 text-xs font-bold mb-1">
            <span>EMPTY</span>
            <Boxes className="w-3.5 h-3.5" />
          </div>
          <div className="text-xl font-bold text-orange-800">{countEmpty}</div>
          <span className="text-[10px] text-[#64748B]">Kosong / refill</span>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === 'IN_USE' ? 'ALL' : 'IN_USE')}
          className={`rounded-xl p-3 shadow-2xs cursor-pointer transition ${
            statusFilter === 'IN_USE'
              ? 'bg-sky-50 border-2 border-sky-500 ring-2 ring-sky-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-sky-300'
          }`}
        >
          <div className="flex items-center justify-between text-sky-700 text-xs font-bold mb-1">
            <span>IN_USE</span>
            <PlayCircle className="w-3.5 h-3.5" />
          </div>
          <div className="text-xl font-bold text-sky-800">{countInUse}</div>
          <span className="text-[10px] text-[#64748B]">Dipakai di site</span>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === 'TRANSFER' ? 'ALL' : 'TRANSFER')}
          className={`rounded-xl p-3 shadow-2xs cursor-pointer transition ${
            statusFilter === 'TRANSFER'
              ? 'bg-indigo-50 border-2 border-indigo-500 ring-2 ring-indigo-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between text-indigo-700 text-xs font-bold mb-1">
            <span>TRANSFER</span>
            <ArrowRightLeft className="w-3.5 h-3.5" />
          </div>
          <div className="text-xl font-bold text-indigo-800">{countTransfer}</div>
          <span className="text-[10px] text-[#64748B]">Dalam perjalanan</span>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === 'DAMAGED' ? 'ALL' : 'DAMAGED')}
          className={`rounded-xl p-3 shadow-2xs cursor-pointer transition ${
            statusFilter === 'DAMAGED'
              ? 'bg-rose-50 border-2 border-rose-500 ring-2 ring-rose-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between text-rose-700 text-xs font-bold mb-1">
            <span>DAMAGED</span>
            <AlertTriangle className="w-3.5 h-3.5" />
          </div>
          <div className="text-xl font-bold text-rose-800">{countDamaged}</div>
          <span className="text-[10px] text-[#64748B]">Karantina / rusak</span>
        </div>

        <div
          onClick={() => setStatusFilter(statusFilter === 'VENDOR' ? 'ALL' : 'VENDOR')}
          className={`rounded-xl p-3 shadow-2xs cursor-pointer transition ${
            statusFilter === 'VENDOR'
              ? 'bg-purple-50 border-2 border-purple-500 ring-2 ring-purple-500/20'
              : 'bg-white border border-[#E2E8F0] hover:border-purple-300'
          }`}
        >
          <div className="flex items-center justify-between text-purple-700 text-xs font-bold mb-1">
            <span>VENDOR</span>
            <Building2 className="w-3.5 h-3.5" />
          </div>
          <div className="text-xl font-bold text-purple-800">{countVendor}</div>
          <span className="text-[10px] text-[#64748B]">Refill rekanan</span>
        </div>
      </div>

      {/* MATRIX TABLE CONTAINER */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        {/* Dimension Selector Tabs */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
            <span className="text-xs font-semibold text-[#64748B] mr-2 shrink-0">
              Breakdown SOH:
            </span>
            <button
              onClick={() => setActiveDimension('GAS_TYPE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                activeDimension === 'GAS_TYPE'
                  ? 'bg-[#2563EB] text-white shadow-2xs'
                  : 'bg-white text-[#334155] border border-[#E2E8F0] hover:bg-slate-50'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              <span>Gas Type Matrix</span>
            </button>
            <button
              onClick={() => setActiveDimension('VENDOR')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                activeDimension === 'VENDOR'
                  ? 'bg-[#2563EB] text-white shadow-2xs'
                  : 'bg-white text-[#334155] border border-[#E2E8F0] hover:bg-slate-50'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Vendor Matrix</span>
            </button>
            <button
              onClick={() => setActiveDimension('STATUS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                activeDimension === 'STATUS'
                  ? 'bg-[#2563EB] text-white shadow-2xs'
                  : 'bg-white text-[#334155] border border-[#E2E8F0] hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Status Matrix</span>
            </button>
            <button
              onClick={() => setActiveDimension('WAREHOUSE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shrink-0 ${
                activeDimension === 'WAREHOUSE'
                  ? 'bg-[#2563EB] text-white shadow-2xs'
                  : 'bg-white text-[#334155] border border-[#E2E8F0] hover:bg-slate-50'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Warehouse Status Pivot</span>
            </button>
          </div>

          <div className="text-[11px] text-[#64748B] italic">
            Format: [Dimensi] | IDMG | LBCT | SPCT | Total
          </div>
        </div>

        {/* 1. GAS TYPE BREAKDOWN TABLE */}
        {activeDimension === 'GAS_TYPE' && (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F1F5F9] text-[#0F172A] border-b border-[#E2E8F0] uppercase tracking-wider text-[11px] font-bold">
                  <th className="py-3 px-4">Gas Type</th>
                  <th className="py-3 px-4 text-right">IDMG</th>
                  <th className="py-3 px-4 text-right">LBCT</th>
                  <th className="py-3 px-4 text-right">SPCT</th>
                  <th className="py-3 px-4 text-right bg-blue-50 text-[#2563EB] font-extrabold">
                    Total
                  </th>
                  <th className="py-3 px-4 text-right text-[#64748B]">Distribusi %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-medium text-[#334155]">
                {gasBreakdownData.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#64748B]">
                      Tidak ada tabung dengan kriteria filter saat ini
                    </td>
                  </tr>
                ) : (
                  gasBreakdownData.map((row) => (
                    <tr
                      key={row.gas}
                      className="hover:bg-slate-50 transition-colors group"
                    >
                      <td className="py-3 px-4 font-bold text-[#0F172A] flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] inline-block" />
                        <span>{row.gas}</span>
                      </td>
                      <td className="py-3 px-4 text-right text-blue-700 font-semibold font-mono">
                        {row.idmg}
                      </td>
                      <td className="py-3 px-4 text-right text-amber-700 font-semibold font-mono">
                        {row.lbct}
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-700 font-semibold font-mono">
                        {row.spct}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#2563EB] bg-blue-50/50">
                        {row.total}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 bg-slate-100 rounded-full h-1.5 overflow-hidden hidden sm:block border border-slate-200">
                            <div
                              className="bg-[#2563EB] h-full rounded-full"
                              style={{ width: `${row.percentage}%` }}
                            />
                          </div>
                          <span className="text-[#64748B] font-mono text-[11px]">
                            {row.percentage}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-[#F1F5F9] text-[#0F172A] font-black border-t-2 border-[#E2E8F0] text-xs">
                  <td className="py-3 px-4 uppercase tracking-wider text-[#2563EB]">
                    TOTAL KESELURUHAN
                  </td>
                  <td className="py-3 px-4 text-right text-blue-700 font-mono text-sm">
                    {idmgCount}
                  </td>
                  <td className="py-3 px-4 text-right text-amber-700 font-mono text-sm">
                    {lbctCount}
                  </td>
                  <td className="py-3 px-4 text-right text-emerald-700 font-mono text-sm">
                    {spctCount}
                  </td>
                  <td className="py-3 px-4 text-right text-[#2563EB] bg-blue-50 font-mono text-sm">
                    {totalCylinders}
                  </td>
                  <td className="py-3 px-4 text-right text-[#64748B] font-mono text-xs">
                    100.0%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* 2. VENDOR BREAKDOWN TABLE */}
        {activeDimension === 'VENDOR' && (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F1F5F9] text-[#0F172A] border-b border-[#E2E8F0] uppercase tracking-wider text-[11px] font-bold">
                  <th className="py-3 px-4">Vendor / Supplier</th>
                  <th className="py-3 px-4 text-right">IDMG</th>
                  <th className="py-3 px-4 text-right">LBCT</th>
                  <th className="py-3 px-4 text-right">SPCT</th>
                  <th className="py-3 px-4 text-right bg-blue-50 text-[#2563EB] font-extrabold">
                    Total
                  </th>
                  <th className="py-3 px-4 text-right text-[#64748B]">Distribusi %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-medium text-[#334155]">
                {vendorBreakdownData.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#64748B]">
                      Tidak ada vendor terdaftar pada kriteria saat ini
                    </td>
                  </tr>
                ) : (
                  vendorBreakdownData.map((row) => (
                    <tr
                      key={row.vendor}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-4 font-bold text-[#0F172A] flex items-center gap-2">
                        <Building2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                        <span>{row.vendor}</span>
                      </td>
                      <td className="py-3 px-4 text-right text-blue-700 font-semibold font-mono">
                        {row.idmg}
                      </td>
                      <td className="py-3 px-4 text-right text-amber-700 font-semibold font-mono">
                        {row.lbct}
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-700 font-semibold font-mono">
                        {row.spct}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#2563EB] bg-blue-50/50">
                        {row.total}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 bg-slate-100 rounded-full h-1.5 overflow-hidden hidden sm:block border border-slate-200">
                            <div
                              className="bg-purple-600 h-full rounded-full"
                              style={{ width: `${row.percentage}%` }}
                            />
                          </div>
                          <span className="text-[#64748B] font-mono text-[11px]">
                            {row.percentage}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-[#F1F5F9] text-[#0F172A] font-black border-t-2 border-[#E2E8F0] text-xs">
                  <td className="py-3 px-4 uppercase tracking-wider text-purple-700">
                    TOTAL KESELURUHAN
                  </td>
                  <td className="py-3 px-4 text-right text-blue-700 font-mono text-sm">
                    {idmgCount}
                  </td>
                  <td className="py-3 px-4 text-right text-amber-700 font-mono text-sm">
                    {lbctCount}
                  </td>
                  <td className="py-3 px-4 text-right text-emerald-700 font-mono text-sm">
                    {spctCount}
                  </td>
                  <td className="py-3 px-4 text-right text-[#2563EB] bg-blue-50 font-mono text-sm">
                    {totalCylinders}
                  </td>
                  <td className="py-3 px-4 text-right text-[#64748B] font-mono text-xs">
                    100.0%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* 3. STATUS BREAKDOWN TABLE */}
        {activeDimension === 'STATUS' && (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F1F5F9] text-[#0F172A] border-b border-[#E2E8F0] uppercase tracking-wider text-[11px] font-bold">
                  <th className="py-3 px-4">Status Siklus Tabung</th>
                  <th className="py-3 px-4 text-right">IDMG</th>
                  <th className="py-3 px-4 text-right">LBCT</th>
                  <th className="py-3 px-4 text-right">SPCT</th>
                  <th className="py-3 px-4 text-right bg-blue-50 text-[#2563EB] font-extrabold">
                    Total
                  </th>
                  <th className="py-3 px-4 text-right text-[#64748B]">Distribusi %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-medium text-[#334155]">
                {statusBreakdownData.map((row) => {
                  let badgeColor = 'text-slate-700 bg-slate-100 border-slate-200';
                  if (row.status === 'AVAILABLE') badgeColor = 'text-emerald-700 bg-emerald-50 border-emerald-200';
                  if (row.status === 'EMPTY') badgeColor = 'text-orange-700 bg-orange-50 border-orange-200';
                  if (row.status === 'IN_USE') badgeColor = 'text-sky-700 bg-sky-50 border-sky-200';
                  if (row.status === 'TRANSFER') badgeColor = 'text-indigo-700 bg-indigo-50 border-indigo-200';
                  if (row.status === 'DAMAGED') badgeColor = 'text-rose-700 bg-rose-50 border-rose-200';
                  if (row.status === 'VENDOR') badgeColor = 'text-purple-700 bg-purple-50 border-purple-200';

                  return (
                    <tr
                      key={row.status}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-4 font-bold text-[#0F172A] flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold border ${badgeColor}`}>
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-blue-700 font-semibold font-mono">
                        {row.idmg}
                      </td>
                      <td className="py-3 px-4 text-right text-amber-700 font-semibold font-mono">
                        {row.lbct}
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-700 font-semibold font-mono">
                        {row.spct}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#2563EB] bg-blue-50/50">
                        {row.total}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 bg-slate-100 rounded-full h-1.5 overflow-hidden hidden sm:block border border-slate-200">
                            <div
                              className="bg-[#2563EB] h-full rounded-full"
                              style={{ width: `${row.percentage}%` }}
                            />
                          </div>
                          <span className="text-[#64748B] font-mono text-[11px]">
                            {row.percentage}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#F1F5F9] text-[#0F172A] font-black border-t-2 border-[#E2E8F0] text-xs">
                  <td className="py-3 px-4 uppercase tracking-wider text-[#2563EB]">
                    TOTAL KESELURUHAN
                  </td>
                  <td className="py-3 px-4 text-right text-blue-700 font-mono text-sm">
                    {idmgCount}
                  </td>
                  <td className="py-3 px-4 text-right text-amber-700 font-mono text-sm">
                    {lbctCount}
                  </td>
                  <td className="py-3 px-4 text-right text-emerald-700 font-mono text-sm">
                    {spctCount}
                  </td>
                  <td className="py-3 px-4 text-right text-[#2563EB] bg-blue-50 font-mono text-sm">
                    {totalCylinders}
                  </td>
                  <td className="py-3 px-4 text-right text-[#64748B] font-mono text-xs">
                    100.0%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* 4. WAREHOUSE PIVOT TABLE */}
        {activeDimension === 'WAREHOUSE' && (
          <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F1F5F9] text-[#0F172A] border-b border-[#E2E8F0] uppercase tracking-wider text-[11px] font-bold">
                  <th className="py-3 px-4">Warehouse Site</th>
                  <th className="py-3 px-4 text-right text-emerald-700">AVAILABLE</th>
                  <th className="py-3 px-4 text-right text-orange-700">EMPTY</th>
                  <th className="py-3 px-4 text-right text-sky-700">IN_USE</th>
                  <th className="py-3 px-4 text-right text-indigo-700">TRANSFER</th>
                  <th className="py-3 px-4 text-right text-rose-700">DAMAGED</th>
                  <th className="py-3 px-4 text-right text-purple-700">VENDOR</th>
                  <th className="py-3 px-4 text-right bg-blue-50 text-[#2563EB] font-extrabold">
                    Total SOH
                  </th>
                  <th className="py-3 px-4 text-right text-[#64748B]">Porsi Site</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] font-medium text-[#334155]">
                {warehouseBreakdownData.map((row) => (
                  <tr
                    key={row.warehouse}
                    className="hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-3 px-4 font-bold text-[#0F172A] flex items-center gap-2">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>{row.warehouse}</span>
                    </td>
                    <td className="py-3 px-4 text-right text-emerald-700 font-mono font-semibold">
                      {row.available}
                    </td>
                    <td className="py-3 px-4 text-right text-orange-700 font-mono font-semibold">
                      {row.empty}
                    </td>
                    <td className="py-3 px-4 text-right text-sky-700 font-mono font-semibold">
                      {row.inUse}
                    </td>
                    <td className="py-3 px-4 text-right text-indigo-700 font-mono font-semibold">
                      {row.transfer}
                    </td>
                    <td className="py-3 px-4 text-right text-rose-700 font-mono font-semibold">
                      {row.damaged}
                    </td>
                    <td className="py-3 px-4 text-right text-purple-700 font-mono font-semibold">
                      {row.vendor}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-[#2563EB] bg-blue-50/50 text-sm">
                      {row.total}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#64748B]">
                      {row.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#F1F5F9] text-[#0F172A] font-black border-t-2 border-[#E2E8F0] text-xs">
                  <td className="py-3 px-4 uppercase tracking-wider text-[#2563EB]">
                    TOTAL KESELURUHAN
                  </td>
                  <td className="py-3 px-4 text-right text-emerald-700 font-mono text-sm">
                    {countAvailable}
                  </td>
                  <td className="py-3 px-4 text-right text-orange-700 font-mono text-sm">
                    {countEmpty}
                  </td>
                  <td className="py-3 px-4 text-right text-sky-700 font-mono text-sm">
                    {countInUse}
                  </td>
                  <td className="py-3 px-4 text-right text-indigo-700 font-mono text-sm">
                    {countTransfer}
                  </td>
                  <td className="py-3 px-4 text-right text-rose-700 font-mono text-sm">
                    {countDamaged}
                  </td>
                  <td className="py-3 px-4 text-right text-purple-700 font-mono text-sm">
                    {countVendor}
                  </td>
                  <td className="py-3 px-4 text-right text-[#2563EB] bg-blue-50 font-mono text-sm">
                    {totalCylinders}
                  </td>
                  <td className="py-3 px-4 text-right text-[#64748B] font-mono text-xs">
                    100.0%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* VERIFICATION BANNER */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B] shadow-2xs">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Jaminan Integritas Stok:</strong> Angka matriks SOH dihitung murni dari{' '}
            <code className="text-[#2563EB]">currentStatus</code> dan{' '}
            <code className="text-[#2563EB]">currentWarehouse</code> tiap tabung real-time di Firestore.
          </span>
        </div>
        <div className="text-[11px] text-[#64748B] whitespace-nowrap">
          Sinkronisasi Otomatis • {totalCylinders} Tabung Terkoneksi
        </div>
      </div>
    </div>
  );
};
