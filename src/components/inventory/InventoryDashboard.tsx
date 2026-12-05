import React from 'react';
import {
  Boxes,
  Barcode,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Building2,
  TrendingUp,
  FileSpreadsheet,
  Plus,
} from 'lucide-react';
import { InventorySparepart } from '../../types';

interface InventoryDashboardProps {
  spareparts: InventorySparepart[];
  onOpenAddModal: () => void;
  onNavigateMaster: () => void;
}

export const InventoryDashboard: React.FC<InventoryDashboardProps> = ({
  spareparts,
  onOpenAddModal,
  onNavigateMaster,
}) => {
  const totalItems = spareparts.length;
  const activeItems = spareparts.filter((s) => s.isActive).length;
  const inactiveItems = totalItems - activeItems;
  const lowStockItems = spareparts.filter((s) => (s.minStockLevel || 0) > 0).length;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-amber-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/30 border border-amber-400/30 text-amber-100 text-xs font-semibold">
            <Barcode className="w-3.5 h-3.5 text-amber-200" />
            <span>Kartu Stock & Barcode Suite</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            Inventory & Sparepart Dashboard
          </h2>
          <p className="text-xs sm:text-sm text-amber-100 max-w-xl leading-relaxed">
            Kelola master sparepart, nomor bagian OEM, satuan unit (UOM), dan persiapan cetak label barcode Code-128 secara terpusat.
          </p>
        </div>
        <button
          onClick={onOpenAddModal}
          className="px-5 py-3 rounded-2xl bg-white text-slate-900 hover:bg-amber-50 font-bold text-xs sm:text-sm transition shadow-lg flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4 text-amber-700" />
          <span>Tambah Sparepart Baru</span>
        </button>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500">Total Sparepart</p>
            <p className="text-2xl font-black text-slate-900">{totalItems}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Boxes className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500">Item Aktif</p>
            <p className="text-2xl font-black text-emerald-600">{activeItems}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500">Item Non-Aktif</p>
            <p className="text-2xl font-black text-slate-400">{inactiveItems}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
            <Layers className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex items-center justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500">Monitoring Stock</p>
            <p className="text-2xl font-black text-amber-600">{lowStockItems}</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Quick Action & Recent Spareparts */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Daftar Master Sparepart Terbaru</h3>
            <p className="text-xs text-slate-500">Item yang baru saja didaftarkan ke dalam sistem inventory.</p>
          </div>
          <button
            onClick={onNavigateMaster}
            className="text-xs font-bold text-amber-700 hover:text-amber-800 transition"
          >
            Lihat Semua &rarr;
          </button>
        </div>

        {spareparts.length === 0 ? (
          <div className="text-center py-12 space-y-3 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
            <Boxes className="w-12 h-12 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">Belum ada data sparepart.</p>
            <p className="text-xs text-slate-500">Silakan tambahkan sparepart baru atau jalankan seed data.</p>
            <button
              onClick={onOpenAddModal}
              className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold text-xs shadow-md"
            >
              Tambah Sparepart
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-bold bg-slate-50">
                  <th className="p-3">Stock Code</th>
                  <th className="p-3">Part Number / OEM</th>
                  <th className="p-3">Deskripsi Sparepart</th>
                  <th className="p-3">Brand</th>
                  <th className="p-3">UOM</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {spareparts.slice(0, 5).map((item) => (
                  <tr key={item.stockCode} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-mono font-bold text-amber-700">{item.stockCode}</td>
                    <td className="p-3 text-slate-600 font-mono">
                      {item.partNumber || '-'} {item.oemPartNumber ? `(${item.oemPartNumber})` : ''}
                    </td>
                    <td className="p-3 font-semibold text-slate-900">{item.description}</td>
                    <td className="p-3 text-slate-600">{item.brand || '-'}</td>
                    <td className="p-3 font-mono font-bold text-slate-700">{item.uom}</td>
                    <td className="p-3">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${item.isActive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'}`}>
                        {item.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
