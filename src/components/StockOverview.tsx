import React from 'react';
import { Cylinder, calculateAging, getCylinderAging, Warehouse, isValidForStockOnHand, isCylinderReturnedToVendor } from '../types';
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
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  onSelectAgingFilter?: (category: string | null) => void;
  activeAgingFilter?: string | null;
  onOpenAgingPage?: () => void;
  onOpenReconciliation?: () => void;
}

export const StockOverview: React.FC<Props> = ({
  cylinders,
  onSelectAgingFilter,
  activeAgingFilter,
  onOpenAgingPage,
  onOpenReconciliation,
}) => {
  // Aggregate stats (active company inventory, excluding RETURNED_TO_VENDOR)
  const activeFleet = cylinders.filter((c) => isValidForStockOnHand(c));
  const total = activeFleet.length;
  const available = activeFleet.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
  const empty = activeFleet.filter((c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY').length;
  const inUse = activeFleet.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
  const transfer = activeFleet.filter((c) => (c.status || c.currentStatus) === 'TRANSFER').length;
  const vendor = activeFleet.filter((c) => {
    const st = (c.status || c.currentStatus || '').trim().toUpperCase();
    return st === 'VENDOR' || st === 'RETURNED_TO_VENDOR' || isCylinderReturnedToVendor(c);
  }).length;
  const damaged = activeFleet.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;

  // Aging calculation based on holdingStartDate (Formula: AGING DAYS = TODAY - holdingStartDate)
  const cylindersWithAging = activeFleet.map((c) => ({
    ...c,
    aging: getCylinderAging(c),
  }));

  const overdueCylinders = cylindersWithAging.filter((c) => c.aging.category === 'OVERDUE');
  const warningCylinders = cylindersWithAging.filter((c) => c.aging.category === 'WARNING');
  const monitorCylinders = cylindersWithAging.filter((c) => c.aging.category === 'MONITOR');
  const normalCylinders = cylindersWithAging.filter((c) => c.aging.category === 'NORMAL');

  // Will reach 90 days within 7 days (Aging 83–90 days, Remaining <= 7 days)
  const reach90SoonCylinders = cylindersWithAging.filter((c) => c.aging.willReach90Soon);

  // Warehouse breakdown
  const idmgCount = cylinders.filter((c) => c.currentWarehouse === 'IDMG').length;
  const lbctCount = cylinders.filter((c) => c.currentWarehouse === 'LBCT').length;
  const spctCount = cylinders.filter((c) => c.currentWarehouse === 'SPCT').length;

  return (
    <div className="space-y-4">
      {/* 1. OVERDUE CRITICAL ALERT BANNER (>90 HARI WARNING MERAH) */}
      {overdueCylinders.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 sm:p-5 text-red-900 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-red-100 rounded-xl border border-red-200 shrink-0">
              <ShieldAlert className="w-7 h-7 text-red-600 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-xs uppercase tracking-wider bg-red-100 px-2.5 py-0.5 rounded border border-red-300 text-red-800">
                  CRITICAL OVERDUE
                </span>
                <span className="font-extrabold text-base sm:text-lg text-red-950">
                  {overdueCylinders.length} Tabung Berstatus Aging &gt; 90 Hari (OVERDUE)!
                </span>
              </div>
              <p className="text-xs text-red-700 mt-1 max-w-3xl leading-relaxed">
                Holding time tabung melampaui toleransi 90 hari kalender (Dasar: holdingStartDate). Segera lakukan penarikan (RETURN) atau rekonsiliasi vendor untuk mencegah denda dan kehilangan.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenAgingPage && (
              <button
                onClick={onOpenAgingPage}
                className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-2xs transition"
              >
                Buka Halaman Aging Monitoring
              </button>
            )}
            <button
              onClick={() =>
                onSelectAgingFilter?.(
                  activeAgingFilter === 'OVERDUE' ? null : 'OVERDUE'
                )
              }
              className="px-3.5 py-2 bg-white hover:bg-red-100 text-red-800 font-bold text-xs rounded-xl border border-red-300 transition"
            >
              {activeAgingFilter === 'OVERDUE' ? 'Reset Filter' : 'Filter Overdue'}
            </button>
          </div>
        </div>
      )}

      {/* 2. DASHBOARD ALERT: WILL REACH 90 DAYS WITHIN 7 DAYS */}
      {reach90SoonCylinders.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-100 rounded-xl border border-amber-200 shrink-0">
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
              <div className="text-xs text-[#64748B] mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                {reach90SoonCylinders.slice(0, 3).map((cyl) => (
                  <span key={cyl.cylinderNumber} className="bg-white px-2.5 py-1 rounded-lg border border-amber-200 font-mono text-[11px] text-amber-900 shadow-2xs">
                    <strong>{cyl.cylinderNumber}</strong>: Aging {cyl.aging.days}d (Sisa: {cyl.aging.remainingDaysTo90}d)
                  </span>
                ))}
                {reach90SoonCylinders.length > 3 && (
                  <span className="text-[11px] text-amber-700 font-semibold italic">
                    +{reach90SoonCylinders.length - 3} tabung lainnya
                  </span>
                )}
              </div>
            </div>
          </div>
          {onOpenAgingPage && (
            <button
              onClick={onOpenAgingPage}
              className="shrink-0 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-2xs transition flex items-center gap-1.5"
            >
              <span>Lihat Detail Aging</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 3. AGING DASHBOARD MONITORING TILES (NORMAL, MONITOR, WARNING, OVERDUE) */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs border-b border-[#E2E8F0] pb-2.5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#2563EB]" />
            <span className="font-bold text-[#0F172A]">
              Dashboard Aging Monitoring (holdingStartDate Basis)
            </span>
            <span className="text-[10px] text-[#64748B] font-mono hidden sm:inline">
              AGING DAYS = TODAY - holdingStartDate
            </span>
          </div>
          {onOpenAgingPage && (
            <button
              onClick={onOpenAgingPage}
              className="text-[#2563EB] hover:underline font-bold flex items-center gap-1 text-xs"
            >
              <span>Buka Aging Page</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* NORMAL */}
          <div
            onClick={() => onSelectAgingFilter?.(activeAgingFilter === 'NORMAL' ? null : 'NORMAL')}
            className={`cursor-pointer rounded-xl p-3.5 border transition shadow-2xs ${
              activeAgingFilter === 'NORMAL'
                ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                : 'bg-white border-[#E2E8F0] hover:border-emerald-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-emerald-700 mb-1">
              <span>NORMAL (&le;30d)</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-700">{normalCylinders.length}</div>
            <div className="text-[10px] text-[#64748B] mt-1">Siklus aman</div>
          </div>

          {/* MONITOR */}
          <div
            onClick={() => onSelectAgingFilter?.(activeAgingFilter === 'MONITOR' ? null : 'MONITOR')}
            className={`cursor-pointer rounded-xl p-3.5 border transition shadow-2xs ${
              activeAgingFilter === 'MONITOR'
                ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20'
                : 'bg-white border-[#E2E8F0] hover:border-blue-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-blue-700 mb-1">
              <span>MONITOR (31–60d)</span>
              <Clock className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-black text-blue-700">{monitorCylinders.length}</div>
            <div className="text-[10px] text-[#64748B] mt-1">Siklus menengah</div>
          </div>

          {/* WARNING */}
          <div
            onClick={() => onSelectAgingFilter?.(activeAgingFilter === 'WARNING' ? null : 'WARNING')}
            className={`cursor-pointer rounded-xl p-3.5 border transition shadow-2xs ${
              activeAgingFilter === 'WARNING'
                ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
                : 'bg-white border-[#E2E8F0] hover:border-amber-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-amber-700 mb-1">
              <span>WARNING (61–90d)</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-700">{warningCylinders.length}</div>
            <div className="text-[10px] text-[#64748B] mt-1">Mendekati 90 hari</div>
          </div>

          {/* OVERDUE */}
          <div
            onClick={() => onSelectAgingFilter?.(activeAgingFilter === 'OVERDUE' ? null : 'OVERDUE')}
            className={`cursor-pointer rounded-xl p-3.5 border transition shadow-2xs ${
              activeAgingFilter === 'OVERDUE'
                ? 'bg-red-50 border-red-500 ring-2 ring-red-500/20'
                : 'bg-white border-[#E2E8F0] hover:border-red-300'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-red-700 mb-1">
              <span>OVERDUE (&gt;90d)</span>
              <ShieldAlert className="w-4 h-4 text-red-600 animate-pulse" />
            </div>
            <div className="text-2xl font-black text-red-700">{overdueCylinders.length}</div>
            <div className="text-[10px] text-[#64748B] mt-1">Melebihi toleransi</div>
          </div>
        </div>
      </div>
    </div>
  );
};
