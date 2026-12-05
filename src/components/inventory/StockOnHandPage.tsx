import React, { useState, useMemo } from 'react';
import { Layers, Search, Download, Building2, Package, ArrowUpDown, Filter, CheckCircle2 } from 'lucide-react';
import { InventorySparepart, InventoryBalance, Warehouse } from '../../types';
import { exportUnifiedExcel } from '../../services/excelExportService';

interface StockOnHandPageProps {
  spareparts: InventorySparepart[];
  balances: InventoryBalance[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const StockOnHandPage: React.FC<StockOnHandPageProps> = ({
  spareparts,
  balances,
  showToast,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('ALL');
  const [selectedStockCode, setSelectedStockCode] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'stockCode' | 'description' | 'warehouse' | 'quantity'>('stockCode');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Map spareparts for quick lookup
  const sparepartMap = useMemo(() => {
    const map = new Map<string, InventorySparepart>();
    spareparts.forEach((sp) => map.set(sp.stockCode, sp));
    return map;
  }, [spareparts]);

  // Build combined stock-on-hand list from balances and spareparts
  const stockRows = useMemo(() => {
    // If balance records exist, map them
    const rows = balances.map((bal) => {
      const sp = sparepartMap.get(bal.stockCode);
      return {
        id: bal.id,
        stockCode: bal.stockCode,
        description: sp?.description || 'Sparepart Tidak Dikenal',
        uom: sp?.uom || 'PCS',
        warehouse: bal.warehouse,
        quantity: bal.quantity || 0,
        updatedAt: bal.updatedAt || new Date().toISOString(),
      };
    });

    // Also include spareparts that don't have balance docs yet as 0 stock if authorized?
    // User requested: "Show zero-stock records only if the existing data model explicitly tracks them; do not fabricate missing balance documents."
    // So we use balances directly, plus we can filter and sort.
    return rows;
  }, [balances, sparepartMap]);

  // Filtered & Sorted rows
  const filteredRows = useMemo(() => {
    return stockRows.filter((row) => {
      const matchSearch =
        row.stockCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        row.description.toLowerCase().includes(searchTerm.toLowerCase());

      const matchWh = selectedWarehouse === 'ALL' || row.warehouse === selectedWarehouse;
      const matchSp = selectedStockCode === 'ALL' || row.stockCode === selectedStockCode;

      return matchSearch && matchWh && matchSp;
    }).sort((a, b) => {
      let valA: any = a[sortBy];
      let valB: any = b[sortBy];

      if (typeof valA === 'string') {
        valA = valA.toLowerCase();
        valB = valB.toLowerCase();
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [stockRows, searchTerm, selectedWarehouse, selectedStockCode, sortBy, sortOrder]);

  const totalQuantity = useMemo(() => filteredRows.reduce((sum, r) => sum + r.quantity, 0), [filteredRows]);
  const distinctCodes = useMemo(() => new Set(filteredRows.map((r) => r.stockCode)).size, [filteredRows]);

  const handleExportExcel = () => {
    try {
      const headers = ['Stock Code', 'Deskripsi Sparepart', 'UOM', 'Warehouse', 'Current Quantity', 'Last Updated'];
      const data = filteredRows.map((r) => [
        r.stockCode,
        r.description,
        r.uom,
        r.warehouse,
        r.quantity,
        new Date(r.updatedAt).toLocaleString('id-ID'),
      ]);

      const timestamp = new Date().toISOString().slice(0, 10);
      exportUnifiedExcel({
        title: 'LAPORAN STOCK ON HAND INVENTARIS',
        subtitle: `Filter Warehouse: ${selectedWarehouse} | Total Qty: ${totalQuantity}`,
        filename: `Stock_On_Hand_Report_${timestamp}.xlsx`,
        sheetName: 'Stock On Hand',
        headers,
        data,
        summaryRows: [
          ['Total Distinct Stock Codes', distinctCodes],
          ['Total Stock Quantity', totalQuantity],
        ],
      });
      showToast('Berhasil mengunduh laporan Stock On Hand (.xlsx)');
    } catch (err: any) {
      console.error('Export error:', err);
      showToast(err.message || 'Gagal mengexport Excel', 'error');
    }
  };

  const toggleSort = (field: 'stockCode' | 'description' | 'warehouse' | 'quantity') => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/30 border border-blue-400/30 text-blue-200 text-xs font-semibold">
            <Package className="w-3.5 h-3.5 text-blue-300" />
            <span>Stock On Hand Dashboard</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Stok Inventaris Real-Time</h2>
          <p className="text-xs sm:text-sm text-blue-100 max-w-xl">
            Pantau posisi stok sparepart di setiap gudang secara akurat berdasarkan saldo material terverifikasi.
          </p>
        </div>

        <button
          onClick={handleExportExcel}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md shadow-emerald-600/20 flex items-center gap-2 shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Excel (.xlsx)</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-bold uppercase">Total Kuantitas Stok</p>
            <p className="text-xl font-black font-mono text-slate-900">{totalQuantity.toLocaleString()}</p>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-bold uppercase">Distinct Stock Codes</p>
            <p className="text-xl font-black font-mono text-slate-900">{distinctCodes}</p>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari stock code atau deskripsi..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <select
            value={selectedWarehouse}
            onChange={(e) => setSelectedWarehouse(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="ALL">Semua Gudang</option>
            <option value="IDMG">IDMG (Indramayu)</option>
            <option value="LBCT">LBCT (Lambur)</option>
            <option value="SPCT">SPCT (Subang)</option>
          </select>

          <select
            value={selectedStockCode}
            onChange={(e) => setSelectedStockCode(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            <option value="ALL">Semua Stock Code</option>
            {spareparts.map((sp) => (
              <option key={sp.stockCode} value={sp.stockCode}>
                {sp.stockCode}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Stock On Hand Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                <th className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 transition" onClick={() => toggleSort('stockCode')}>
                  <div className="flex items-center gap-1.5">
                    <span>Stock Code</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 transition" onClick={() => toggleSort('description')}>
                  <div className="flex items-center gap-1.5">
                    <span>Deskripsi Sparepart</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="py-3.5 px-4 cursor-pointer hover:bg-slate-100 transition" onClick={() => toggleSort('warehouse')}>
                  <div className="flex items-center gap-1.5">
                    <span>Warehouse</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="py-3.5 px-4 text-center cursor-pointer hover:bg-slate-100 transition" onClick={() => toggleSort('quantity')}>
                  <div className="flex items-center justify-center gap-1.5">
                    <span>Current Quantity</span>
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </div>
                </th>
                <th className="py-3.5 px-4">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-16 text-slate-400 font-medium">
                    Tidak ada data stock on hand yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      {row.stockCode}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium">
                      {row.description}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-mono font-bold text-[10px]">
                        <Building2 className="w-3 h-3 text-slate-500" />
                        {row.warehouse}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-black text-sm">
                      <span className={row.quantity > 0 ? 'text-blue-600' : 'text-slate-400'}>
                        {row.quantity} <span className="text-[10px] text-slate-500 font-normal">{row.uom}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-400 font-mono text-[11px]">
                      {new Date(row.updatedAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
