import React, { useState, useMemo } from 'react';
import { FileText, Search, Download, Calendar, Filter, ArrowDownRight, ArrowUpRight, ArrowRightLeft, User, Building2 } from 'lucide-react';
import { InventoryTransaction, InventorySparepart, Warehouse } from '../../types';
import { exportUnifiedExcel } from '../../services/excelExportService';

interface InventoryReportsPageProps {
  transactions: InventoryTransaction[];
  spareparts: InventorySparepart[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const InventoryReportsPage: React.FC<InventoryReportsPageProps> = ({
  transactions,
  spareparts,
  showToast,
}) => {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [stockCodeFilter, setStockCodeFilter] = useState('ALL');
  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [docSearch, setDocSearch] = useState('');
  const [performedByFilter, setPerformedByFilter] = useState('');

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      const txDate = tx.createdAt.slice(0, 10);
      if (startDate && txDate < startDate) return false;
      if (endDate && txDate > endDate) return false;

      if (stockCodeFilter !== 'ALL' && tx.stockCode !== stockCodeFilter) return false;

      if (warehouseFilter !== 'ALL') {
        const matchesWh = tx.sourceWarehouse === warehouseFilter || tx.destinationWarehouse === warehouseFilter;
        if (!matchesWh) return false;
      }

      if (typeFilter !== 'ALL' && tx.transactionType !== typeFilter) return false;

      if (docSearch.trim()) {
        const query = docSearch.toLowerCase();
        const matchDoc = tx.documentNumber.toLowerCase().includes(query) || (tx.referenceDoc && tx.referenceDoc.toLowerCase().includes(query));
        if (!matchDoc) return false;
      }

      if (performedByFilter.trim()) {
        if (!tx.performedBy.toLowerCase().includes(performedByFilter.toLowerCase())) return false;
      }

      return true;
    });
  }, [transactions, startDate, endDate, stockCodeFilter, warehouseFilter, typeFilter, docSearch, performedByFilter]);

  const totalInbound = useMemo(() => {
    return filteredTransactions
      .filter((t) => t.transactionType === 'GOODS_RECEIPT' || (t.transactionType === 'WAREHOUSE_TRANSFER' && (warehouseFilter === 'ALL' || t.destinationWarehouse === warehouseFilter)))
      .reduce((sum, t) => sum + t.quantity, 0);
  }, [filteredTransactions, warehouseFilter]);

  const totalOutbound = useMemo(() => {
    return filteredTransactions
      .filter((t) => t.transactionType === 'ISSUE' || (t.transactionType === 'WAREHOUSE_TRANSFER' && (warehouseFilter === 'ALL' || t.sourceWarehouse === warehouseFilter)))
      .reduce((sum, t) => sum + t.quantity, 0);
  }, [filteredTransactions, warehouseFilter]);

  const handleExportExcel = () => {
    try {
      const headers = ['Tanggal', 'No. Dokumen', 'Stock Code', 'Deskripsi Sparepart', 'Tipe Transaksi', 'Source Warehouse', 'Destination Warehouse', 'Quantity', 'Performed By', 'Catatan'];
      const data = filteredTransactions.map((tx) => [
        new Date(tx.createdAt).toLocaleString('id-ID'),
        tx.documentNumber,
        tx.stockCode,
        tx.sparepartDescription || '-',
        tx.transactionType,
        tx.sourceWarehouse || '-',
        tx.destinationWarehouse || '-',
        tx.quantity,
        tx.performedBy,
        tx.notes || '-',
      ]);

      const timestamp = new Date().toISOString().slice(0, 10);
      exportUnifiedExcel({
        title: 'LAPORAN PERGERAKAN INVENTARIS (INVENTORY MOVEMENT REPORT)',
        subtitle: `Periode: ${startDate || 'Semua'} s.d. ${endDate || 'Sekarang'} | Warehouse: ${warehouseFilter}`,
        filename: `Inventory_Movement_Report_${timestamp}.xlsx`,
        sheetName: 'Movement Report',
        headers,
        data,
        summaryRows: [
          ['Total Transaksi Tercatat', filteredTransactions.length],
          ['Total Inbound Quantity', totalInbound],
          ['Total Outbound Quantity', totalOutbound],
        ],
      });
      showToast('Berhasil mengunduh Laporan Pergerakan Inventaris (.xlsx)');
    } catch (err: any) {
      console.error('Export error:', err);
      showToast(err.message || 'Gagal mengexport Excel', 'error');
    }
  };

  const resetFilters = () => {
    setStartDate('');
    setEndDate('');
    setStockCodeFilter('ALL');
    setWarehouseFilter('ALL');
    setTypeFilter('ALL');
    setDocSearch('');
    setPerformedByFilter('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-teal-900 via-teal-800 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/30 border border-teal-400/30 text-teal-200 text-xs font-semibold">
            <Filter className="w-3.5 h-3.5 text-teal-300" />
            <span>Inventory Movement Report</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Laporan Pergerakan & Analisis Inventaris</h2>
          <p className="text-xs sm:text-sm text-teal-100 max-w-xl">
            Filter komprehensif berdasarkan rentang tanggal, gudang, jenis transaksi, dan nomor dokumen untuk audit internal.
          </p>
        </div>

        <button
          onClick={handleExportExcel}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md shadow-emerald-600/20 flex items-center gap-2 shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Laporan (.xlsx)</span>
        </button>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-800 flex items-center justify-center font-bold font-mono">
            {filteredTransactions.length}
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-bold uppercase">Total Record</p>
            <p className="text-sm font-extrabold text-slate-900">Transaksi Sesuai Filter</p>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold font-mono">
            +{totalInbound}
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-bold uppercase">Total Inbound (Masuk)</p>
            <p className="text-sm font-extrabold text-emerald-700">Penerimaan & Transfer In</p>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold font-mono">
            -{totalOutbound}
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-bold uppercase">Total Outbound (Keluar)</p>
            <p className="text-sm font-extrabold text-rose-700">Issue & Transfer Out</p>
          </div>
        </div>
      </div>

      {/* Filter Panel */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <Filter className="w-4 h-4 text-teal-600" />
            <span>Filter Laporan Lanjutan</span>
          </h3>
          <button
            onClick={resetFilters}
            className="text-xs text-rose-600 hover:text-rose-700 font-bold transition"
          >
            Reset Filter
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Tanggal Mulai</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Tanggal Akhir</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Stock Code</label>
            <select
              value={stockCodeFilter}
              onChange={(e) => setStockCodeFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              <option value="ALL">Semua Stock Code</option>
              {spareparts.map((sp) => (
                <option key={sp.stockCode} value={sp.stockCode}>{sp.stockCode}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Warehouse</label>
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              <option value="ALL">Semua Gudang</option>
              <option value="IDMG">IDMG</option>
              <option value="LBCT">LBCT</option>
              <option value="SPCT">SPCT</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Jenis Transaksi</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              <option value="ALL">Semua Jenis</option>
              <option value="GOODS_RECEIPT">Goods Receipt (Stock In)</option>
              <option value="ISSUE">Issue (Stock Out)</option>
              <option value="WAREHOUSE_TRANSFER">Warehouse Transfer</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">No. Dokumen / Ref</label>
            <input
              type="text"
              value={docSearch}
              onChange={(e) => setDocSearch(e.target.value)}
              placeholder="Cari nomor dokumen..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Performed By (Aktor)</label>
            <input
              type="text"
              value={performedByFilter}
              onChange={(e) => setPerformedByFilter(e.target.value)}
              placeholder="Nama / email pemroses..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>
        </div>
      </div>

      {/* Transactions Report Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                <th className="py-3.5 px-4">Tanggal</th>
                <th className="py-3.5 px-4">No. Dokumen</th>
                <th className="py-3.5 px-4">Stock Code & Item</th>
                <th className="py-3.5 px-4">Tipe Transaksi</th>
                <th className="py-3.5 px-4">Warehouse Route</th>
                <th className="py-3.5 px-4 text-center">Qty</th>
                <th className="py-3.5 px-4">Performed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-slate-400 font-medium">
                    Tidak ada transaksi inventaris yang cocok dengan filter laporan yang dipilih.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => (
                  <tr key={tx.transactionId} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
                      {new Date(tx.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                      {tx.documentNumber}
                      {tx.referenceDoc && <span className="block text-[10px] text-slate-400 font-normal">Ref: {tx.referenceDoc}</span>}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-extrabold text-slate-900">{tx.stockCode}</span>
                      <p className="text-[11px] text-slate-600 truncate max-w-xs">{tx.sparepartDescription || '-'}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                        tx.transactionType === 'GOODS_RECEIPT' ? 'bg-emerald-50 text-emerald-700' :
                        tx.transactionType === 'ISSUE' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {tx.transactionType === 'GOODS_RECEIPT' && <ArrowDownRight className="w-3 h-3" />}
                        {tx.transactionType === 'ISSUE' && <ArrowUpRight className="w-3 h-3" />}
                        {tx.transactionType === 'WAREHOUSE_TRANSFER' && <ArrowRightLeft className="w-3 h-3" />}
                        <span>{tx.transactionType.replace('_', ' ')}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium">
                      {tx.destinationWarehouse && !tx.sourceWarehouse && <span>Dest: <strong>{tx.destinationWarehouse}</strong></span>}
                      {tx.sourceWarehouse && !tx.destinationWarehouse && <span>Source: <strong>{tx.sourceWarehouse}</strong></span>}
                      {tx.sourceWarehouse && tx.destinationWarehouse && (
                        <span className="font-mono"><strong>{tx.sourceWarehouse}</strong> → <strong>{tx.destinationWarehouse}</strong></span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-black text-sm">
                      <span className={tx.transactionType === 'GOODS_RECEIPT' ? 'text-emerald-600' : tx.transactionType === 'ISSUE' ? 'text-rose-600' : 'text-amber-600'}>
                        {tx.quantity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 font-bold truncate max-w-[130px]">
                      {tx.performedBy}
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
