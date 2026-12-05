import React, { useState, useMemo } from 'react';
import { Cylinder, calculateAging, getCylinderAging, Warehouse, CylinderStatus } from '../types';
import { exportUnifiedExcel } from '../services/excelExportService';
import { StatusBadge } from './StatusBadge';
import { AgingBadge } from './AgingBadge';
import {
  X,
  Search,
  Download,
  Filter,
  Eye,
  History,
  Clock,
  Building2,
  Boxes,
  ArrowRight,
  Layers,
  ChevronRight,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';

export interface DrillDownContext {
  title: string;
  subtitle?: string;
  categoryType: 'TOTAL' | 'STATUS' | 'AGING' | 'REACH_90_SOON' | 'WAREHOUSE' | 'GAS' | 'VENDOR';
  filterValue?: string;
  cylinders: Cylinder[];
}

interface Props {
  context: DrillDownContext | null;
  onClose: () => void;
  onViewDetails: (cylinder: Cylinder) => void;
  onOpenHistory: (cylinder: Cylinder) => void;
  onOpenAgingPage?: (cylinder?: Cylinder) => void;
  onOpenVendorReconciliation?: (vendorId?: string) => void;
}

export const DrillDownDetailModal: React.FC<Props> = ({
  context,
  onClose,
  onViewDetails,
  onOpenHistory,
  onOpenAgingPage,
  onOpenVendorReconciliation,
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [warehouseFilter, setWarehouseFilter] = useState<'ALL' | Warehouse>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CylinderStatus>('ALL');

  if (!context) return null;

  const rawCylinders = context.cylinders || [];

  // Filter cylinders by search & secondary filters
  const filteredCylinders = useMemo(() => {
    return rawCylinders.filter((cyl) => {
      // Warehouse filter
      if (warehouseFilter !== 'ALL' && cyl.currentWarehouse !== warehouseFilter) {
        return false;
      }

      // Status filter
      const effectiveStatus = (cyl.status || cyl.currentStatus) as CylinderStatus;
      if (statusFilter !== 'ALL' && effectiveStatus !== statusFilter) {
        return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const num = (cyl.cylinderNumber || '').toLowerCase();
        const serial = (cyl.serialNumber || cyl.snNumber || '').toLowerCase();
        const barcode = (cyl.barcode || cyl.qrCodeData || '').toLowerCase();
        const docNum = (cyl.returnDocumentNumber || cyl.documentNumber || '').toLowerCase();
        const gas = (cyl.gasType || '').toLowerCase();
        const vnd = (cyl.vendorName || cyl.vendorId || '').toLowerCase();
        const pic = (cyl.currentHolder || cyl.assignedUser || cyl.PIC || '').toLowerCase();
        const eq = (cyl.currentEquipment || cyl.equipment || '').toLowerCase();
        const loc = (cyl.locationDetail || cyl.currentLocationDetail || '').toLowerCase();

        return (
          num.includes(query) ||
          serial.includes(query) ||
          barcode.includes(query) ||
          docNum.includes(query) ||
          gas.includes(query) ||
          vnd.includes(query) ||
          pic.includes(query) ||
          eq.includes(query) ||
          loc.includes(query)
        );
      }

      return true;
    });
  }, [rawCylinders, warehouseFilter, statusFilter, searchTerm]);

  // Export to Excel (.xlsx)
  const handleExportExcel = () => {
    if (filteredCylinders.length === 0) return;

    const timestamp = new Date().toISOString().slice(0, 10);
    const headers = [
      'No',
      'Cylinder Number',
      'Gas Type',
      'Capacity',
      'Warehouse',
      'Status',
      'Vendor',
      'Holding Start Date',
      'Aging Days',
      'Aging Category',
      'Remaining to 90 Days',
      'PIC / Holder',
      'Equipment',
      'Location Detail',
      'Last Movement Date',
    ];

    const data = filteredCylinders.map((cyl, idx) => {
      const aging = getCylinderAging(cyl);
      const effectiveStatus = cyl.status || cyl.currentStatus || '-';
      const effectiveHolder = cyl.currentHolder || cyl.assignedUser || cyl.PIC || '-';
      const effectiveEq = cyl.currentEquipment || cyl.equipment || '-';
      const effectiveLoc = cyl.locationDetail || cyl.currentLocationDetail || '-';
      const effectiveDate = cyl.holdingStartDate || cyl.statusChangedAt || cyl.lastMovementDate || '-';

      return [
        idx + 1,
        cyl.cylinderNumber,
        cyl.gasType || '-',
        cyl.capacity || cyl.cylinderSize || '-',
        cyl.currentWarehouse,
        effectiveStatus,
        cyl.vendorName || cyl.vendorId || '-',
        effectiveDate,
        aging.days,
        aging.category,
        aging.remainingDaysTo90 ?? '-',
        effectiveHolder,
        effectiveEq,
        effectiveLoc,
        cyl.lastMovementDate || cyl.updatedAt || '-',
      ];
    });

    const summaryRows = [
      ['Kategori Drill-Down', context.title],
      ['Total Tabung', filteredCylinders.length],
    ];

    exportUnifiedExcel({
      title: `LAPORAN DRILL-DOWN: ${context.title.toUpperCase()}`,
      subtitle: `Tanggal Ekspor: ${new Date().toLocaleString('id-ID')}`,
      filename: `DrillDown_${context.title.replace(/[^a-zA-Z0-9]/g, '_')}_${timestamp}.xlsx`,
      sheetName: 'DrillDown Detail',
      headers,
      data,
      summaryRows,
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-fade-in">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header with Breadcrumb */}
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            {/* Supervisor Drill-Down Breadcrumb */}
            <div className="flex items-center gap-1.5 text-xs text-[#64748B] font-medium mb-1.5 flex-wrap">
              <span className="text-[#2563EB] font-semibold flex items-center gap-1">
                <Boxes className="w-3.5 h-3.5" />
                Dashboard Management
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span className="text-[#0F172A] font-semibold">{context.categoryType}</span>
              <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span className="text-amber-700 font-bold">Drill-Down Detail</span>
            </div>

            <div className="flex items-center gap-3">
              <h2 className="text-lg sm:text-xl font-black text-[#0F172A] flex items-center gap-2">
                {context.title}
                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-mono font-bold">
                  {rawCylinders.length} Tabung
                </span>
              </h2>
            </div>
            {context.subtitle && (
              <p className="text-xs text-[#64748B] mt-0.5">{context.subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {/* Quick module jumps */}
            {context.categoryType === 'AGING' || context.categoryType === 'REACH_90_SOON' ? (
              onOpenAgingPage && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenAgingPage();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Buka Aging Monitoring &rarr;</span>
                </button>
              )
            ) : context.categoryType === 'VENDOR' ? (
              onOpenVendorReconciliation && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenVendorReconciliation(context.filterValue);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs"
                >
                  <Building2 className="w-3.5 h-3.5 text-purple-600" />
                  <span>Buka Rekonsiliasi Vendor &rarr;</span>
                </button>
              )
            ) : null}

            <button
              onClick={handleExportExcel}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition shadow-2xs"
              title="Export daftar tabung ke format Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition"
              title="Tutup dialog drill-down"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters and search bar */}
        <div className="p-3 sm:p-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
          {/* Search box */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari tabung, gas, vendor, PIC, unit..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] font-medium"
            />
          </div>

          {/* Quick Filter pills */}
          <div className="flex items-center gap-2 flex-wrap w-full md:w-auto justify-end">
            <div className="flex items-center gap-1 text-[#64748B]">
              <Filter className="w-3.5 h-3.5 text-[#64748B]" />
              <span className="text-[11px] font-semibold">Warehouse:</span>
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value as any)}
                className="bg-white border border-[#CBD5E1] rounded-lg px-2 py-1 text-[#0F172A] focus:outline-none"
              >
                <option value="ALL">Semua WH</option>
                <option value="IDMG">IDMG</option>
                <option value="LBCT">LBCT</option>
                <option value="SPCT">SPCT</option>
              </select>
            </div>

            <div className="flex items-center gap-1 text-[#64748B]">
              <span className="text-[11px] font-semibold">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="bg-white border border-[#CBD5E1] rounded-lg px-2 py-1 text-[#0F172A] focus:outline-none"
              >
                <option value="ALL">Semua Status</option>
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="IN_USE">IN_USE</option>
                <option value="TRANSFER">TRANSFER</option>
                <option value="VENDOR">VENDOR</option>
                <option value="DAMAGED">DAMAGED</option>
              </select>
            </div>

            <span className="text-[#64748B] text-[11px]">
              Menampilkan {filteredCylinders.length} dari {rawCylinders.length}
            </span>
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-white">
          {filteredCylinders.length === 0 ? (
            <div className="p-12 text-center text-[#64748B] text-sm">
              <Boxes className="w-10 h-10 mx-auto text-[#94A3B8] mb-2" />
              <p className="font-semibold text-[#0F172A]">Tidak ada tabung yang cocok dengan kriteria filter.</p>
              <p className="text-xs text-[#64748B] mt-1">Coba sesuaikan pencarian atau pilih kategori lain.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] shadow-2xs">
              <table className="w-full text-left text-xs text-[#334155] divide-y divide-[#E2E8F0]">
                <thead className="bg-[#F1F5F9] text-[#0F172A] uppercase font-bold text-[10px] tracking-wider">
                  <tr>
                    <th className="px-3.5 py-3">Tabung & Gas</th>
                    <th className="px-3 py-3">Warehouse</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Vendor</th>
                    <th className="px-3 py-3">Holding & Aging</th>
                    <th className="px-3 py-3">PIC / Holder & Unit</th>
                    <th className="px-3 py-3 text-right">Drill-Down Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] bg-white">
                  {filteredCylinders.map((cyl) => {
                    const aging = getCylinderAging(cyl);
                    const effectiveStatus = (cyl.status || cyl.currentStatus) as CylinderStatus;
                    const holder = cyl.currentHolder || cyl.assignedUser || cyl.PIC || '-';
                    const equip = cyl.currentEquipment || cyl.equipment || '-';

                    return (
                      <tr
                        key={cyl.id || cyl.cylinderNumber}
                        className="hover:bg-slate-50 transition-colors"
                      >
                        {/* Cylinder Number & Gas */}
                        <td className="px-3.5 py-3">
                          <div className="font-mono font-bold text-[#0F172A] text-xs sm:text-sm flex items-center gap-1.5">
                            <span>{cyl.cylinderNumber}</span>
                          </div>
                          <div className="text-[11px] text-[#2563EB] font-medium">
                            {cyl.gasType || 'Oxygen (O2)'}
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            Cap: {cyl.capacity || cyl.cylinderSize || '6 m³'}
                          </div>
                        </td>

                        {/* Warehouse */}
                        <td className="px-3 py-3 font-semibold">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              cyl.currentWarehouse === 'IDMG'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : cyl.currentWarehouse === 'LBCT'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {cyl.currentWarehouse}
                          </span>
                          <div className="text-[10px] text-[#64748B] mt-1 truncate max-w-[120px]" title={cyl.locationDetail || cyl.currentLocationDetail}>
                            {cyl.locationDetail || cyl.currentLocationDetail || '-'}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="px-3 py-3">
                          <StatusBadge status={effectiveStatus} cylinder={cyl} />
                        </td>

                        {/* Vendor */}
                        <td className="px-3 py-3">
                          <div className="text-[#0F172A] font-medium text-[11px] truncate max-w-[150px]" title={(cyl.vendorName || cyl.vendorId) || undefined}>
                            {cyl.vendorName || cyl.vendorId || '-'}
                          </div>
                          {cyl.vendorId && onOpenVendorReconciliation && (
                            <button
                              onClick={() => {
                                onClose();
                                onOpenVendorReconciliation(cyl.vendorId || undefined);
                              }}
                              className="text-[10px] text-purple-700 hover:text-purple-800 hover:underline flex items-center gap-0.5 mt-0.5 font-semibold"
                            >
                              <span>Rekonsiliasi</span>
                              <ArrowRight className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </td>

                        {/* Holding & Aging */}
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <AgingBadge startDate={cyl.holdingStartDate || cyl.statusChangedAt} />
                          </div>
                          <div className="text-[10px] text-[#64748B] mt-1 font-mono">
                            Holding: {cyl.holdingStartDate || cyl.statusChangedAt || '-'}
                          </div>
                          {aging.willReach90Soon && (
                            <div className="text-[10px] text-amber-700 font-bold flex items-center gap-1 mt-0.5">
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              <span>Sisa {aging.remainingDaysTo90} hari &rarr; 90 hari!</span>
                            </div>
                          )}
                          {aging.category === 'OVERDUE' && (
                            <div className="text-[10px] text-red-700 font-bold flex items-center gap-1 mt-0.5">
                              <ShieldAlert className="w-3 h-3 text-red-600" />
                              <span>Warning Merah Overdue!</span>
                            </div>
                          )}
                        </td>

                        {/* PIC & Equipment */}
                        <td className="px-3 py-3">
                          <div className="text-[#0F172A] font-medium text-[11px]">
                            {holder}
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            Unit: {equip}
                          </div>
                        </td>

                        {/* Drill-Down Action Buttons */}
                        <td className="px-3 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* View Cylinder Detail Modal */}
                            <button
                              onClick={() => onViewDetails(cyl)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-[11px] font-semibold border border-[#CBD5E1] transition flex items-center gap-1"
                              title="Buka Detail Tabung (Cylinder)"
                            >
                              <Eye className="w-3 h-3 text-[#2563EB]" />
                              <span>Detail</span>
                            </button>

                            {/* View History Modal */}
                            <button
                              onClick={() => onOpenHistory(cyl)}
                              className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 text-[11px] font-semibold border border-purple-200 transition flex items-center gap-1"
                              title="Buka Riwayat Alur Tabung (History)"
                            >
                              <History className="w-3 h-3 text-purple-600" />
                              <span>History</span>
                            </button>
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

        {/* Modal Footer */}
        <div className="p-3 sm:p-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#0F172A]">Supervisor Drill-Down Navigation:</span>
            <span className="text-[11px] text-[#64748B]">
              Dashboard &rarr; Aging &rarr; Vendor &rarr; Cylinder &rarr; History
            </span>
          </div>

          <button
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-bold rounded-xl transition"
          >
            Tutup Drill-Down
          </button>
        </div>
      </div>
    </div>
  );
};
