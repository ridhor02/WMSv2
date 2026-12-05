import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Cylinder,
  Warehouse,
  CylinderStatus,
  Transaction,
  TransferRecord,
  VendorModel,
  WarehouseModel,
  calculateAging,
  getCylinderAging,
  isValidForStockOnHand,
  isCylinderReturnedToVendor,
} from '../types';
import {
  subscribeToTransactions,
  subscribeToTransfers,
  subscribeToVendors,
} from '../services/cylinderService';
import { DrillDownDetailModal, DrillDownContext } from './DrillDownDetailModal';
import { getVendorName } from '../utils/vendorUtils';
import {
  Boxes,
  CheckCircle2,
  PlayCircle,
  ArrowRightLeft,
  AlertTriangle,
  Building2,
  ShieldAlert,
  Clock,
  ArrowRight,
  Truck,
  TrendingUp,
  History,
  Eye,
  FileText,
  Calendar,
  Layers,
  Sparkles,
  Search,
  ExternalLink,
  ChevronRight,
  Filter,
  RefreshCw,
  Scale,
  Shield,
  Zap,
  Bell,
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  onViewDetails: (cylinder: Cylinder) => void;
  onOpenHistory: (cylinder: Cylinder | null, cylinderNumber?: string | null) => void;
  onOpenAgingPage: () => void;
  onOpenReconciliation: (vendorId?: string) => void;
  onOpenTransferModal?: (cylinder?: Cylinder | null, mode?: 'DISPATCH' | 'LIST' | 'RECEIVE') => void;
  onOpenStockOnHandModal?: () => void;
  userRole?: string;
  selectedWarehouse?: Warehouse | 'ALL';
  warehouses?: WarehouseModel[];
}

export const ManagementDashboard: React.FC<Props> = ({
  cylinders,
  onViewDetails,
  onOpenHistory,
  onOpenAgingPage,
  onOpenReconciliation,
  onOpenTransferModal,
  onOpenStockOnHandModal,
  userRole,
  selectedWarehouse: initialWarehouse = 'ALL',
  warehouses,
}) => {
  const getWarehouseName = (code: Warehouse) => {
    const found = warehouses?.find((w) => w.warehouseCode === code);
    return found?.name || code;
  };
  const { currentRole, userProfile, assignedWarehouse: authAssignedWh } = useAuth();
  const assignedWh = authAssignedWh || userProfile?.assignedWarehouse || 'ALL';
  const isAllAssigned = assignedWh === 'ALL';

  // Warehouse scope filter for management dashboard - strictly follows login WH
  const initialScope = assignedWh !== 'ALL' ? assignedWh : (initialWarehouse || 'ALL');
  const [warehouseScope, setWarehouseScope] = useState<Warehouse | 'ALL'>(initialScope);

  useEffect(() => {
    if (assignedWh !== 'ALL') {
      setWarehouseScope(assignedWh);
    } else if (initialWarehouse) {
      setWarehouseScope(initialWarehouse);
    }
  }, [initialWarehouse, assignedWh]);

  // Real-time collections for Recent Transactions, Transfers, and Vendors
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [vendors, setVendors] = useState<VendorModel[]>([]);

  // Drill-down Modal State
  const [drillDownContext, setDrillDownContext] = useState<DrillDownContext | null>(null);

  // Subscribe to immutable transactions
  useEffect(() => {
    const unsub = subscribeToTransactions((list) => {
      setTransactions(list);
    }, 100);
    return () => unsub();
  }, []);

  // Subscribe to inter-warehouse transfers
  useEffect(() => {
    const unsub = subscribeToTransfers((list) => {
      setTransfers(list);
    }, 100);
    return () => unsub();
  }, []);

  // Subscribe to vendors
  useEffect(() => {
    const unsub = subscribeToVendors((list) => {
      setVendors(list);
    });
    return () => unsub();
  }, []);

  // Filter cylinders by selected warehouse scope if set (active SOH excluding vendor returns)
  const scopedCylinders = useMemo(() => {
    const activeCylinders = cylinders.filter((c) => {
      const st = (c.status || c.currentStatus || '').trim().toUpperCase();
      if (st === 'CANCELLED' || st === 'DELETED' || st === 'LOST' || st === 'RETIRED') return false;
      return isValidForStockOnHand(c);
    });
    const effectiveScope = warehouseScope;
    if (effectiveScope === 'ALL') return activeCylinders;
    return activeCylinders.filter((c) => {
      const wh = (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || '').trim().toUpperCase();
      return wh === effectiveScope;
    });
  }, [cylinders, warehouseScope]);

  // Total cylinders with aging calculated
  const cylindersWithAging = useMemo(() => {
    return scopedCylinders.map((c) => ({
      ...c,
      aging: getCylinderAging(c),
    }));
  }, [scopedCylinders]);

  // 1. Core Inventory Numbers (1-5)
  const totalCount = scopedCylinders.length;
  const availableCylinders = useMemo(
    () => scopedCylinders.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE'),
    [scopedCylinders]
  );
  const emptyCylinders = useMemo(
    () => scopedCylinders.filter((c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY'),
    [scopedCylinders]
  );
  const inUseCylinders = useMemo(
    () => scopedCylinders.filter((c) => (c.status || c.currentStatus) === 'IN_USE'),
    [scopedCylinders]
  );
  const transferCylinders = useMemo(
    () => scopedCylinders.filter((c) => (c.status || c.currentStatus) === 'TRANSFER'),
    [scopedCylinders]
  );
  const damagedCylinders = useMemo(
    () => scopedCylinders.filter((c) => (c.status || c.currentStatus) === 'DAMAGED'),
    [scopedCylinders]
  );
  const vendorCylinders = useMemo(
    () =>
      cylinders.filter((c) => {
        const st = (c.status || c.currentStatus || '').trim().toUpperCase();
        const isRet = st === 'VENDOR' || st === 'RETURNED_TO_VENDOR' || isCylinderReturnedToVendor(c);
        if (!isRet) return false;
        if (warehouseScope === 'ALL') return true;
        const wh = (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || '').trim().toUpperCase();
        return wh === warehouseScope;
      }),
    [cylinders, warehouseScope]
  );

  // 7. Overdue >90 Days
  const overdueCylinders = useMemo(
    () => cylindersWithAging.filter((c) => c.aging.category === 'OVERDUE'),
    [cylindersWithAging]
  );

  // 8. Cylinder akan mencapai 90 hari (Within 7 days: Aging 83-90 days, Remaining <= 7 days)
  const reach90SoonCylinders = useMemo(
    () => cylindersWithAging.filter((c) => c.aging.willReach90Soon),
    [cylindersWithAging]
  );

  // Aging distribution categories (14)
  const normalCylinders = useMemo(
    () => cylindersWithAging.filter((c) => c.aging.category === 'NORMAL'),
    [cylindersWithAging]
  );
  const monitorCylinders = useMemo(
    () => cylindersWithAging.filter((c) => c.aging.category === 'MONITOR'),
    [cylindersWithAging]
  );
  const warningCylinders = useMemo(
    () => cylindersWithAging.filter((c) => c.aging.category === 'WARNING'),
    [cylindersWithAging]
  );

  // 9. Stock per Warehouse (IDMG, LBCT, SPCT)
  const warehouseStats = useMemo(() => {
    const list: Warehouse[] = ['IDMG', 'LBCT', 'SPCT'];
    const totalValidCyls = cylinders.filter(isValidForStockOnHand).length;
    return list.map((wh) => {
      const sohCyls = cylinders.filter((c) => {
        if (!isValidForStockOnHand(c)) return false;
        const cylWh = (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || '').trim().toUpperCase();
        return cylWh === wh;
      });
      const whAllCyls = cylinders.filter((c) => {
        const cylWh = (c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || '').trim().toUpperCase();
        return cylWh === wh;
      });
      const avail = sohCyls.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
      const emp = sohCyls.filter((c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY').length;
      const inU = sohCyls.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
      const trf = sohCyls.filter((c) => (c.status || c.currentStatus) === 'TRANSFER').length;
      const dmg = sohCyls.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;
      const vnd = whAllCyls.filter((c) => {
        const st = (c.status || c.currentStatus || '').trim().toUpperCase();
        return st === 'VENDOR' || st === 'RETURNED_TO_VENDOR' || isCylinderReturnedToVendor(c);
      }).length;
      const total = sohCyls.length;
      const share = totalValidCyls > 0 ? ((total / totalValidCyls) * 100).toFixed(1) : '0';

      return {
        warehouse: wh,
        cylinders: sohCyls,
        total,
        available: avail,
        empty: emp,
        inUse: inU,
        transfer: trf,
        damaged: dmg,
        vendor: vnd,
        share,
      };
    });
  }, [cylinders]);

  // 10. Stock per Gas Type
  const gasTypeStats = useMemo(() => {
    const map = new Map<string, Cylinder[]>();
    scopedCylinders.forEach((c) => {
      const gas = c.gasType || 'Oxygen (O2)';
      if (!map.has(gas)) map.set(gas, []);
      map.get(gas)!.push(c);
    });

    const result = Array.from(map.entries()).map(([gas, cyls]) => {
      const avail = cyls.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
      const inU = cyls.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
      const dmg = cyls.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;
      const pct = totalCount > 0 ? ((cyls.length / totalCount) * 100).toFixed(1) : '0';

      return {
        gasType: gas,
        cylinders: cyls,
        total: cyls.length,
        available: avail,
        inUse: inU,
        damaged: dmg,
        percentage: Number(pct),
      };
    });

    result.sort((a, b) => b.total - a.total);
    return result;
  }, [scopedCylinders, totalCount]);

  // 11. Stock per Vendor & Outstanding Vendor Calculation (6 & 11)
  const vendorStats = useMemo(() => {
    const vendorMap = new Map<string, { name: string; cylinders: Cylinder[] }>();

    // Initial setup from vendors collection
    vendors.forEach((v) => {
      vendorMap.set(v.vendorId, { name: v.vendorName, cylinders: [] });
    });

    // Populate from cylinders
    scopedCylinders.forEach((c) => {
      const vId = (c.vendorId || 'INTERNAL').trim();
      const vName = getVendorName(c.vendorId, c.vendorName, vendors);
      if (!vendorMap.has(vId)) {
        vendorMap.set(vId, { name: vName, cylinders: [] });
      }
      vendorMap.get(vId)!.cylinders.push(c);
    });

    // Calculate Received, Returned, Outstanding from immutable transactions
    const result = Array.from(vendorMap.entries())
      .filter(([vId, data]) => {
        if (data.cylinders.length > 0) return true;
        // Check if there are transactions for this vendor (even if currently 0 physical cylinders)
        return transactions.some((t) => {
          const matchId = t.vendorId === vId || (t as any).destinationVendorId === vId;
          const matchName = Boolean(t.vendorName && data.name && t.vendorName.toLowerCase().includes(data.name.toLowerCase()));
          const matchNotes = Boolean(t.notes && (t.notes.toLowerCase().includes(vId.toLowerCase()) || (data.name && t.notes.toLowerCase().includes(data.name.toLowerCase()))));
          return matchId || matchName || matchNotes;
        });
      })
      .map(([vId, data]) => {
        const vCyls = data.cylinders;

        // Transactions for this vendor
        const vTrx = transactions.filter((t) => {
          const matchId = t.vendorId === vId || (t as any).destinationVendorId === vId;
          const matchName = Boolean(t.vendorName && data.name && t.vendorName.toLowerCase().includes(data.name.toLowerCase()));
          const matchNotes = Boolean(t.notes && (t.notes.toLowerCase().includes(vId.toLowerCase()) || (data.name && t.notes.toLowerCase().includes(data.name.toLowerCase()))));
          if (warehouseScope !== 'ALL') {
            const txWh = t.toWarehouse || t.fromWarehouse || (t as any).warehouse || (t as any).sourceWarehouse || (t as any).destinationWarehouse;
            if (txWh && txWh !== warehouseScope) {
              return false;
            }
          }
          return matchId || matchName || matchNotes;
        });

        // Total Received from Vendor
        let totalReceived = vTrx
          .filter((t) => t.transactionType === 'RECEIVE')
          .reduce((sum, t) => sum + (t.quantity || 1), 0);

        // Total Returned to Vendor
        let totalReturned = vTrx
          .filter(
            (t) =>
              t.transactionType === 'RETURN_TO_VENDOR' ||
              (t.transactionType === 'RETURN' && (t.purpose === 'VENDOR' || t.newStatus === 'VENDOR' || t.newStatus === 'RETURNED_TO_VENDOR')) ||
              t.newStatus === 'RETURNED_TO_VENDOR' ||
              t.newStatus === 'VENDOR'
          )
          .reduce((sum, t) => sum + (t.quantity || 1), 0);

        // Baseline: If no explicit RECEIVE transaction recorded yet, all cylinders in fleet under this vendor were received
        if (totalReceived === 0 && vCyls.length > 0) {
          totalReceived = vCyls.length + totalReturned;
        }

        // Formula: Outstanding = Total Received - Total Returned
        const physicalOutstanding = vCyls.filter(c => !isCylinderReturnedToVendor(c) && (c.status || c.currentStatus) !== 'VENDOR').length;
        const outstanding = Math.max(physicalOutstanding, totalReceived - totalReturned);

        // Overdue > 90 days for this vendor
        const overdueForVendor = vCyls.filter((c) => getCylinderAging(c).category === 'OVERDUE');

        // Status counts
        const availableCount = vCyls.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
        const inUseCount = vCyls.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
        const emptyCount = vCyls.filter((c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY').length;
        const damagedCount = vCyls.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;
        const returnedCount = vCyls.filter((c) => isCylinderReturnedToVendor(c) || (c.status || c.currentStatus) === 'VENDOR').length;

        // Breakdown by warehouse
        const idmgCount = vCyls.filter((c) => (c.currentWarehouse || (c as any).sourceWarehouse) === 'IDMG').length;
        const lbctCount = vCyls.filter((c) => (c.currentWarehouse || (c as any).sourceWarehouse) === 'LBCT').length;
        const spctCount = vCyls.filter((c) => (c.currentWarehouse || (c as any).sourceWarehouse) === 'SPCT').length;

        const percentage = totalCount > 0 ? Number(((vCyls.length / totalCount) * 100).toFixed(1)) : 0;

        return {
          vendorId: vId,
          vendorName: data.name,
          cylinders: vCyls,
          totalStock: vCyls.length,
          percentage,
          received: totalReceived,
          returned: totalReturned,
          outstanding,
          transactionCount: vTrx.length,
          availableCount,
          inUseCount,
          emptyCount,
          damagedCount,
          returnedCount,
          overdueCount: overdueForVendor.length,
          idmgCount,
          lbctCount,
          spctCount,
        };
      });

    result.sort((a, b) => b.totalStock - a.totalStock || b.transactionCount - a.transactionCount);
    return result;
  }, [scopedCylinders, vendors, transactions, totalCount, warehouseScope]);

  // Overall Outstanding Vendor Count (6)
  const totalOutstandingVendor = useMemo(() => {
    return vendorStats.reduce((sum, v) => sum + v.outstanding, 0);
  }, [vendorStats]);

  // 12. Recent Transactions (last 8)
  const recentTransactionsList = useMemo(() => {
    return transactions.slice(0, 8);
  }, [transactions]);

  // 13. Recent Transfers (last 8)
  const recentTransfersList = useMemo(() => {
    return transfers.slice(0, 8);
  }, [transfers]);

  // =========================================================================
  // DRILL-DOWN HANDLER (SUPERVISOR WORKFLOW)
  // Dashboard -> Aging / Vendor / Status / Gas / WH -> Cylinder -> History
  // =========================================================================
  const openDrillDown = (
    title: string,
    cyls: Cylinder[],
    categoryType: DrillDownContext['categoryType'],
    subtitle?: string,
    filterValue?: string
  ) => {
    setDrillDownContext({
      title,
      subtitle,
      categoryType,
      filterValue,
      cylinders: cyls,
    });
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* =====================================================================
          1. HEADER & SUPERVISOR DRILL-DOWN CONTROL BAR
          ===================================================================== */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#2563EB] to-blue-500 flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0 text-white">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
                  MANAGEMENT DASHBOARD
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Live Operational Matrix
                </span>
                {userRole && (
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[10px] font-mono">
                    Role: {userRole}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B] mt-1">
                Visualisasi terpadu status aset tabung gas, pemantauan aging, rekonsiliasi vendor, dan pergerakan antar-gudang (IDMG • LBCT • SPCT).
              </p>
            </div>
          </div>

          {/* Quick Scope Filter & Supervisor Drill-Down Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Warehouse Scope Pill */}
            {isAllAssigned ? (
              <div className="flex items-center bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl p-1 text-xs">
                <span className="text-[11px] font-bold text-[#64748B] px-2 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                  Scope:
                </span>
                {(['ALL', 'IDMG', 'LBCT', 'SPCT'] as (Warehouse | 'ALL')[]).map((wh) => (
                  <button
                    key={wh}
                    onClick={() => setWarehouseScope(wh)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                      warehouseScope === wh
                        ? 'bg-[#2563EB] text-white shadow-2xs'
                        : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
                    }`}
                  >
                    {wh}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs font-bold text-indigo-700">
                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Warehouse: {assignedWh}</span>
              </div>
            )}

            {/* Quick Button: Aging Monitoring */}
            <button
              onClick={onOpenAgingPage}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold shadow-2xs transition"
              title="Drill-down ke Halaman Aging Monitoring"
            >
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>Aging</span>
            </button>

            {/* Quick Button: Vendor Reconciliation */}
            <button
              onClick={() => onOpenReconciliation()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-semibold shadow-2xs transition"
              title="Drill-down ke Modul Rekonsiliasi Vendor"
            >
              <Scale className="w-3.5 h-3.5 text-purple-600" />
              <span>Rekonsiliasi</span>
            </button>

            {/* Quick Button: SOH Matrix */}
            {onOpenStockOnHandModal && (
              <button
                onClick={onOpenStockOnHandModal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold shadow-2xs transition"
                title="Buka Matriks Stock On Hand"
              >
                <Boxes className="w-3.5 h-3.5 text-blue-600" />
                <span>SOH Matrix</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          PROACTIVE AUTOMATED ALERTING SYSTEM BANNER
          ===================================================================== */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-white/10 rounded-xl border border-white/20 shrink-0">
            <Bell className="w-6 h-6 text-blue-300 animate-bounce" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-xs uppercase tracking-wider bg-blue-500/30 text-blue-200 px-2.5 py-0.5 rounded border border-blue-400/30">
                Sistem Pengingat Otomatis (Proactive Alerting)
              </span>
              <span className="text-xs text-blue-200 font-medium">
                Real-time monitoring holding time &amp; return compliance
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              {overdueCylinders.length > 0 || reach90SoonCylinders.length > 0
                ? `Terdeteksi ${overdueCylinders.length} tabung Overdue (>90 hari) dan ${reach90SoonCylinders.length} tabung mendekati batas 90 hari yang memerlukan tindakan proaktif.`
                : 'Semua inventaris tabung dalam kondisi aman (Normal & Monitor). Tidak ada tabung overdue.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <span className="px-3 py-1.5 bg-white/10 border border-white/20 rounded-xl text-xs font-mono font-bold text-blue-200">
            Status: Active Monitoring
          </span>
        </div>
      </div>

      {/* =====================================================================
          2. CRITICAL ALERTS: OVERDUE >90 HARI & REACH 90 DAYS WITHIN 7 DAYS
          ===================================================================== */}
      {overdueCylinders.length > 0 && (
        <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 sm:p-5 text-red-950 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-red-100 rounded-xl border border-red-300 shrink-0">
              <ShieldAlert className="w-8 h-8 text-red-600 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-xs uppercase tracking-wider bg-red-100 px-2.5 py-0.5 rounded border border-red-300 text-red-800">
                  CRITICAL OVERDUE WARNING
                </span>
                <span className="font-extrabold text-base sm:text-lg text-red-950">
                  {overdueCylinders.length} Tabung Berstatus Aging &gt; 90 Hari!
                </span>
              </div>
              <p className="text-xs text-red-800 mt-1 max-w-3xl leading-relaxed">
                Holding time tabung melampaui batas toleransi 90 hari kalender. Klik detail untuk melakukan penarikan atau rekonsiliasi vendor.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
            <button
              onClick={() =>
                openDrillDown(
                  'Tabung Overdue >90 Hari',
                  overdueCylinders,
                  'AGING',
                  'Daftar tabung dengan aging melampaui toleransi 90 hari kalender'
                )
              }
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-black text-xs rounded-xl shadow-2xs transition flex items-center gap-1.5"
            >
              <span>Detail {overdueCylinders.length} Tabung</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {reach90SoonCylinders.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-100 rounded-xl border border-amber-300 shrink-0">
              <AlertTriangle className="w-6 h-6 text-amber-600 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                  PERINGATAN AWAL
                </span>
                <span className="font-extrabold text-sm sm:text-base text-amber-950">
                  {reach90SoonCylinders.length} Tabung Akan Mencapai 90 Hari (Dalam &le; 7 Hari)
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() =>
              openDrillDown(
                'Tabung Akan Mencapai 90 Hari (Dalam 7 Hari)',
                reach90SoonCylinders,
                'REACH_90_SOON',
                'Tabung dengan aging 83–90 hari'
              )
            }
            className="shrink-0 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs rounded-xl shadow-2xs transition flex items-center gap-1.5 self-end md:self-auto"
          >
            <span>Lihat Detail ({reach90SoonCylinders.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* =====================================================================
          3. CORE OPERATIONAL & INVENTORY STATUS METRICS (8 TILES)
          ===================================================================== */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {/* Total */}
        <div
          onClick={() => openDrillDown('Total Seluruh Tabung Inventaris', scopedCylinders, 'TOTAL', `Scope: ${warehouseScope}`)}
          className="bg-white hover:bg-slate-50 border border-[#E2E8F0] hover:border-blue-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-[#64748B] text-xs font-semibold mb-1">
            <span>Total Tabung</span>
            <Boxes className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="text-2xl font-black text-[#0F172A] my-1">{totalCount}</div>
          <span className="text-[10px] text-[#2563EB] font-bold">&rarr; Detail</span>
        </div>

        {/* Available */}
        <div
          onClick={() => openDrillDown('Tabung Status: AVAILABLE', availableCylinders, 'STATUS', 'Ready di gudang', 'AVAILABLE')}
          className="bg-white hover:bg-emerald-50/40 border border-[#E2E8F0] hover:border-emerald-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-emerald-700 text-xs font-semibold mb-1">
            <span>Available</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-600 my-1">{availableCylinders.length}</div>
          <span className="text-[10px] text-emerald-600 font-bold">&rarr; Detail</span>
        </div>

        {/* In Use */}
        <div
          onClick={() => openDrillDown('Tabung Status: IN USE', inUseCylinders, 'STATUS', 'Sedang dipakai di lapangan', 'IN_USE')}
          className="bg-white hover:bg-blue-50/40 border border-[#E2E8F0] hover:border-blue-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-blue-700 text-xs font-semibold mb-1">
            <span>In Use</span>
            <PlayCircle className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-blue-600 my-1">{inUseCylinders.length}</div>
          <span className="text-[10px] text-blue-600 font-bold">&rarr; Detail</span>
        </div>

        {/* Empty */}
        <div
          onClick={() => openDrillDown('Tabung Status: EMPTY', emptyCylinders, 'STATUS', 'Tabung kosong siap refill / retur vendor', 'EMPTY')}
          className="bg-white hover:bg-orange-50/40 border border-[#E2E8F0] hover:border-orange-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-orange-700 text-xs font-semibold mb-1">
            <span>Empty</span>
            <Boxes className="w-4 h-4 text-orange-600" />
          </div>
          <div className="text-2xl font-black text-orange-600 my-1">{emptyCylinders.length}</div>
          <span className="text-[10px] text-orange-600 font-bold">&rarr; Detail</span>
        </div>

        {/* Transfer */}
        <div
          onClick={() => openDrillDown('Tabung Status: TRANSFER', transferCylinders, 'STATUS', 'Dalam pengiriman antar gudang', 'TRANSFER')}
          className="bg-white hover:bg-indigo-50/40 border border-[#E2E8F0] hover:border-indigo-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-indigo-700 text-xs font-semibold mb-1">
            <span>Transfer</span>
            <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-indigo-600 my-1">{transferCylinders.length}</div>
          <span className="text-[10px] text-indigo-600 font-bold">&rarr; Detail</span>
        </div>

        {/* Damaged */}
        <div
          onClick={() => openDrillDown('Tabung Status: DAMAGED', damagedCylinders, 'STATUS', 'Rusak / Karantina', 'DAMAGED')}
          className="bg-white hover:bg-rose-50/40 border border-[#E2E8F0] hover:border-rose-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-rose-700 text-xs font-semibold mb-1">
            <span>Damaged</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-600 my-1">{damagedCylinders.length}</div>
          <span className="text-[10px] text-rose-600 font-bold">&rarr; Detail</span>
        </div>

        {/* Vendor Refill */}
        <div
          onClick={() => openDrillDown('Tabung Status: VENDOR (Refill Rekanan)', vendorCylinders, 'STATUS', 'Di rekanan vendor / proses pengembalian refill', 'VENDOR')}
          className="bg-white hover:bg-purple-50/40 border border-[#E2E8F0] hover:border-purple-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-purple-700 text-xs font-semibold mb-1">
            <span>Vendor</span>
            <Building2 className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-purple-600 my-1">{vendorCylinders.length}</div>
          <span className="text-[10px] text-purple-600 font-bold">&rarr; Detail</span>
        </div>

        {/* Overdue */}
        <div
          onClick={() => openDrillDown('Tabung Overdue >90 Hari', overdueCylinders, 'AGING', 'Warning Merah (>90 hari)', 'OVERDUE')}
          className="bg-white hover:bg-red-50/40 border border-[#E2E8F0] hover:border-red-400 rounded-2xl p-3.5 shadow-2xs cursor-pointer transition flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-red-700 text-xs font-semibold mb-1">
            <span>Overdue &gt;90d</span>
            <ShieldAlert className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-black text-red-600 my-1">{overdueCylinders.length}</div>
          <span className="text-[10px] text-red-600 font-bold">&rarr; Detail</span>
        </div>
      </div>

      {/* =====================================================================
          4. CONSOLIDATED WAREHOUSE & GAS TYPE OVERVIEW
          ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Warehouse Stock Matrix */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-indigo-600" />
              <h3 className="font-extrabold text-sm sm:text-base text-[#0F172A]">
                Stock per Warehouse (IDMG • LBCT • SPCT)
              </h3>
            </div>
            {onOpenStockOnHandModal && (
              <button
                onClick={onOpenStockOnHandModal}
                className="text-xs text-indigo-600 hover:underline font-bold"
              >
                SOH Matrix &rarr;
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {warehouseStats.map((wh) => (
              <div
                key={wh.warehouse}
                onClick={() =>
                  openDrillDown(
                    `Warehouse ${wh.warehouse} Stock Detail`,
                    wh.cylinders,
                    'WAREHOUSE',
                    `Total: ${wh.total} tabung`,
                    wh.warehouse
                  )
                }
                className="p-3.5 rounded-xl bg-[#F8FAFC] hover:bg-indigo-50/40 border border-[#E2E8F0] hover:border-indigo-300 transition cursor-pointer flex flex-col justify-between shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-black text-base text-indigo-700 font-mono">{wh.warehouse}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">{wh.share}%</span>
                  </div>
                  <div className="text-2xl font-black text-[#0F172A] mb-2">{wh.total} <span className="text-xs font-normal text-[#64748B]">tabung</span></div>
                  <div className="space-y-1 text-xs text-[#334155]">
                    <div className="flex justify-between">
                      <span className="text-emerald-700">Available:</span>
                      <strong className="font-mono text-emerald-700">{wh.available}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-blue-700">In Use:</span>
                      <strong className="font-mono text-blue-700">{wh.inUse}</strong>
                    </div>
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-[#E2E8F0] text-[10px] text-indigo-600 font-bold flex items-center justify-between">
                  <span>Detail</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Gas Type Distribution */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
              <div className="flex items-center gap-2">
                <Boxes className="w-5 h-5 text-[#2563EB]" />
                <h3 className="font-extrabold text-sm sm:text-base text-[#0F172A]">
                  Stock per Gas Type
                </h3>
              </div>
              <span className="text-xs text-[#64748B] font-mono">{gasTypeStats.length} Jenis</span>
            </div>

            <div className="space-y-2.5">
              {gasTypeStats.map((item) => (
                <div
                  key={item.gasType}
                  onClick={() =>
                    openDrillDown(`Tabung Gas: ${item.gasType}`, item.cylinders, 'GAS', `Total: ${item.total} tabung`, item.gasType)
                  }
                  className="p-2.5 rounded-xl bg-[#F8FAFC] hover:bg-blue-50/50 border border-[#E2E8F0] transition cursor-pointer shadow-2xs"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-bold text-[#0F172A]">{item.gasType}</span>
                    <span className="font-black text-xs text-[#2563EB] font-mono bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {item.total} tabung ({item.percentage}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div style={{ width: `${item.percentage}%` }} className="bg-[#2563EB] h-full rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* =====================================================================
          5. MONITORING TABUNG PER MASING-MASING VENDOR (TOTAL TABUNG & STATUS)
          ===================================================================== */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-50 text-purple-700 border border-purple-200">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-base sm:text-lg text-[#0F172A] tracking-tight">
                  Monitoring Tabung Per Masing-Masing Vendor
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-purple-50 text-purple-700 border border-purple-200">
                  {vendorStats.length} Rekanan
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                Pemantauan total kuantitas tabung fisik yang terdaftar pada masing-masing vendor pemasok gas beserta sebaran lokasi gudang &amp; status operasional.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenReconciliation()}
              className="px-3.5 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Rekonsiliasi Vendor &rarr;</span>
            </button>
          </div>
        </div>

        {/* Vendor Grid Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {vendorStats.map((v) => (
            <div
              key={v.vendorId}
              onClick={() =>
                openDrillDown(
                  `Tabung Vendor: ${v.vendorName}`,
                  v.cylinders,
                  'VENDOR',
                  `Total: ${v.totalStock} tabung terdaftar • Kode: ${v.vendorId}`,
                  v.vendorId
                )
              }
              className="bg-[#F8FAFC] hover:bg-purple-50/40 border border-[#E2E8F0] hover:border-purple-300 rounded-2xl p-4 transition-all cursor-pointer shadow-2xs hover:shadow-sm flex flex-col justify-between group"
            >
              <div>
                {/* Header Card: Vendor Name & Total Count */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 uppercase tracking-wider">
                        {v.vendorId}
                      </span>
                      {v.transactionCount > 0 && (
                        <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                          {v.transactionCount} Aktivitas Tx
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-[#0F172A] mt-1.5 leading-snug group-hover:text-purple-800 transition line-clamp-1" title={v.vendorName}>
                      {v.vendorName}
                    </h4>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-2xl font-black text-purple-700 font-mono">
                      {v.totalStock}
                    </div>
                    <div className="text-[10px] font-bold text-[#64748B] uppercase">
                      Armada Fisik ({v.percentage}%)
                    </div>
                  </div>
                </div>

                {/* Progress bar ratio of total fleet */}
                <div className="mb-3">
                  <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(v.percentage, 100)}%` }}
                      className="bg-purple-600 h-full rounded-full transition-all duration-500"
                    />
                  </div>
                </div>

                {/* Vendor Ledger Activity (Received, Returned, Outstanding) */}
                <div className="grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-purple-50/60 border border-purple-200/70 text-center mb-2.5">
                  <div className="p-1">
                    <span className="text-[9px] font-bold text-purple-800 uppercase block">Diterima (In)</span>
                    <span className="text-xs font-black text-purple-900 font-mono">{v.received}</span>
                  </div>
                  <div className="p-1 border-l border-purple-200">
                    <span className="text-[9px] font-bold text-indigo-800 uppercase block">Diretur (Out)</span>
                    <span className="text-xs font-black text-indigo-900 font-mono">{v.returned}</span>
                  </div>
                  <div className="p-1 border-l border-purple-200">
                    <span className="text-[9px] font-bold text-emerald-800 uppercase block">Outstanding</span>
                    <span className="text-xs font-black text-emerald-900 font-mono">{v.outstanding}</span>
                  </div>
                </div>

                {/* Operational Status Breakdown: Available, In Use, Empty, Damaged, Retur */}
                <div className="grid grid-cols-5 gap-1 p-2 rounded-xl bg-white border border-[#E2E8F0] text-center mb-3">
                  <div className="p-1">
                    <span className="text-[8.5px] font-bold text-emerald-700 uppercase block">Avail</span>
                    <span className="text-xs font-black text-emerald-700 font-mono">{v.availableCount}</span>
                  </div>
                  <div className="p-1 border-l border-slate-100">
                    <span className="text-[8.5px] font-bold text-blue-700 uppercase block">In Use</span>
                    <span className="text-xs font-black text-blue-700 font-mono">{v.inUseCount}</span>
                  </div>
                  <div className="p-1 border-l border-slate-100">
                    <span className="text-[8.5px] font-bold text-orange-700 uppercase block">Empty</span>
                    <span className="text-xs font-black text-orange-700 font-mono">{v.emptyCount}</span>
                  </div>
                  <div className="p-1 border-l border-slate-100">
                    <span className="text-[8.5px] font-bold text-rose-700 uppercase block">Dmg</span>
                    <span className="text-xs font-black text-rose-700 font-mono">{v.damagedCount}</span>
                  </div>
                  <div className="p-1 border-l border-slate-100">
                    <span className="text-[8.5px] font-bold text-purple-700 uppercase block">Retur</span>
                    <span className="text-xs font-black text-purple-700 font-mono">{v.returnedCount}</span>
                  </div>
                </div>

                {/* Location Distribution Pill tags */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
                  <span className="font-semibold text-slate-400">Lokasi:</span>
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono font-bold border border-blue-200">
                    IDMG: {v.idmgCount}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-mono font-bold border border-amber-200">
                    LBCT: {v.lbctCount}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-mono font-bold border border-emerald-200">
                    SPCT: {v.spctCount}
                  </span>
                  {v.overdueCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold border border-rose-200 ml-auto animate-pulse">
                      &gt;90d: {v.overdueCount}
                    </span>
                  )}
                </div>
              </div>

              {/* Card Footer Action */}
              <div className="mt-3.5 pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] font-bold text-purple-700">
                <span className="flex items-center gap-1">
                  <span>Klik untuk rincian nomor tabung</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* =====================================================================
          6. CONSOLIDATED RECENT ACTIVITY & VENDOR OVERVIEW
          ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Transactions */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-purple-600" />
              <h3 className="font-extrabold text-sm sm:text-base text-[#0F172A]">
                Recent Transactions (Audit Ledger)
              </h3>
            </div>
            <button
              onClick={() => onOpenHistory(null, null)}
              className="text-xs text-purple-700 hover:underline font-bold"
            >
              Lihat Semua &rarr;
            </button>
          </div>

          {recentTransactionsList.length === 0 ? (
            <div className="p-6 text-center text-[#64748B] text-xs">Belum ada transaksi.</div>
          ) : (
            <div className="space-y-2">
              {recentTransactionsList.slice(0, 5).map((trx) => (
                <div
                  key={trx.id || trx.transactionId}
                  onClick={() => onOpenHistory(null, trx.cylinderNumber)}
                  className="p-2.5 rounded-xl bg-[#F8FAFC] hover:bg-purple-50/40 border border-[#E2E8F0] transition cursor-pointer flex items-center justify-between gap-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200 shrink-0">
                      {trx.transactionType}
                    </span>
                    <span className="font-mono font-bold text-[#0F172A] truncate">{trx.cylinderNumber}</span>
                  </div>
                  <span className="text-[10px] text-[#64748B] font-mono shrink-0">
                    {(trx.transactionDate || trx.timestamp || '').slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Transfers */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-4">
            <div className="flex items-center gap-2">
              <Truck className="w-5 h-5 text-indigo-600" />
              <h3 className="font-extrabold text-sm sm:text-base text-[#0F172A]">
                Recent Transfers (Inter-Warehouse)
              </h3>
            </div>
            {onOpenTransferModal && (
              <button
                onClick={() => onOpenTransferModal(null, 'LIST')}
                className="text-xs text-indigo-700 hover:underline font-bold"
              >
                Lihat Semua &rarr;
              </button>
            )}
          </div>

          {recentTransfersList.length === 0 ? (
            <div className="p-6 text-center text-[#64748B] text-xs">Belum ada transfer.</div>
          ) : (
            <div className="space-y-2">
              {recentTransfersList.slice(0, 5).map((trf) => (
                <div
                  key={trf.transferId}
                  onClick={() => onOpenTransferModal && onOpenTransferModal(null, 'LIST')}
                  className="p-2.5 rounded-xl bg-[#F8FAFC] hover:bg-indigo-50/40 border border-[#E2E8F0] transition cursor-pointer flex items-center justify-between gap-2 text-xs shadow-2xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 shrink-0">
                      {trf.status}
                    </span>
                    <span className="font-mono font-bold text-[#0F172A] truncate">
                      {trf.cylinderNumber} ({trf.sourceWarehouse} &rarr; {trf.destinationWarehouse})
                    </span>
                  </div>
                  <span className="text-[10px] text-[#64748B] font-mono shrink-0">
                    {(trf.transferDate || trf.createdAt || '').slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Drill-down Modal */}
      {drillDownContext && (
        <DrillDownDetailModal
          context={drillDownContext}
          onClose={() => setDrillDownContext(null)}
          onViewDetails={(cyl) => onViewDetails(cyl)}
          onOpenHistory={(cyl) => onOpenHistory(cyl, cyl.cylinderNumber)}
          onOpenAgingPage={() => {
            setDrillDownContext(null);
            onOpenAgingPage();
          }}
          onOpenVendorReconciliation={(vendorId) => {
            setDrillDownContext(null);
            onOpenReconciliation(vendorId);
          }}
        />
      )}
    </div>
  );
};
