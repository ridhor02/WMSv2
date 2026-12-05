import React, { useState, useMemo } from 'react';
import { FileText, Search, Download, Calendar, Building2, Package, ArrowDownRight, ArrowUpRight, ArrowRightLeft } from 'lucide-react';
import { InventorySparepart, InventoryBalance, InventoryTransaction, Warehouse } from '../../types';
import { exportUnifiedExcel } from '../../services/excelExportService';

interface StockCardPageProps {
  spareparts: InventorySparepart[];
  balances: InventoryBalance[];
  transactions: InventoryTransaction[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const StockCardPage: React.FC<StockCardPageProps> = ({
  spareparts,
  balances,
  transactions,
  showToast,
}) => {
  const [stockCode, setStockCode] = useState<string>(spareparts[0]?.stockCode || '');
  const [warehouse, setWarehouse] = useState<Warehouse>('IDMG');
  
  // Default date range: last 30 days or empty for all history
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const selectedSparepart = spareparts.find((s) => s.stockCode === stockCode);
  const currentBalance = balances.find((b) => b.stockCode === stockCode && b.warehouse === warehouse)?.quantity || 0;

  // Process all transactions for this stockCode and warehouse
  const stockCardRows = useMemo(() => {
    if (!stockCode) return [];

    // Filter relevant transactions where warehouse is involved
    const relevant = transactions.filter((tx) => {
      if (tx.stockCode !== stockCode) return false;
      if (tx.transactionType === 'GOODS_RECEIPT') {
        return tx.destinationWarehouse === warehouse;
      }
      if (tx.transactionType === 'ISSUE') {
        return tx.sourceWarehouse === warehouse;
      }
      if (tx.transactionType === 'WAREHOUSE_TRANSFER') {
        return tx.sourceWarehouse === warehouse || tx.destinationWarehouse === warehouse;
      }
      return false;
    }).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    // Map each transaction into stock movement perspective for this warehouse
    let runningQty = 0;
    const mapped = relevant.map((tx) => {
      let stockIn = 0;
      let stockOut = 0;

      if (tx.transactionType === 'GOODS_RECEIPT') {
        if (tx.destinationWarehouse === warehouse) stockIn = tx.quantity;
      } else if (tx.transactionType === 'ISSUE') {
        if (tx.sourceWarehouse === warehouse) stockOut = tx.quantity;
      } else if (tx.transactionType === 'WAREHOUSE_TRANSFER') {
        if (tx.sourceWarehouse === warehouse) stockOut = tx.quantity;
        if (tx.destinationWarehouse === warehouse) stockIn = tx.quantity;
      }

      runningQty += (stockIn - stockOut);

      return {
        ...tx,
        stockIn,
        stockOut,
        balanceAfter: runningQty,
      };
    });

    // Filter by date range if provided
    return mapped.filter((item) => {
      const txDate = item.createdAt.slice(0, 10);
      if (startDate && txDate < startDate) return false;
      if (endDate && txDate > endDate) return false;
      return true;
    });
  }, [transactions, stockCode, warehouse, startDate, endDate]);

  // Compute Opening Balance for the filtered view
  const openingBalance = useMemo(() => {
    if (!startDate || !stockCode) return 0;
    // Find last running balance before startDate
    const allRelevant = transactions.filter((tx) => {
      if (tx.stockCode !== stockCode) return false;
      if (tx.transactionType === 'GOODS_RECEIPT') return tx.destinationWarehouse === warehouse;
      if (tx.transactionType === 'ISSUE') return tx.sourceWarehouse === warehouse;
      if (tx.transactionType === 'WAREHOUSE_TRANSFER') return tx.sourceWarehouse === warehouse || tx.destinationWarehouse === warehouse;
      return false;
    }).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    let bal = 0;
    for (const tx of allRelevant) {
      const txDate = tx.createdAt.slice(0, 10);
      if (txDate >= startDate) break;

      let inQty = 0;
      let outQty = 0;
      if (tx.transactionType === 'GOODS_RECEIPT' && tx.destinationWarehouse === warehouse) inQty = tx.quantity;
      if (tx.transactionType === 'ISSUE' && tx.sourceWarehouse === warehouse) outQty = tx.quantity;
      if (tx.transactionType === 'WAREHOUSE_TRANSFER') {
        if (tx.sourceWarehouse === warehouse) outQty = tx.quantity;
        if (tx.destinationWarehouse === warehouse) inQty = tx.quantity;
      }
      bal += (inQty - outQty);
    }
    return bal;
  }, [transactions, stockCode, warehouse, startDate]);

  const handleExportExcel = () => {
    try {
      const headers = ['Tanggal & Waktu', 'No. Dokumen', 'Tipe Transaksi', 'Ref. Dokumen', 'Stock In (+)', 'Stock Out (-)', 'Running Balance', 'Performed By', 'Catatan'];
      const data = stockCardRows.map((r) => [
        new Date(r.createdAt).toLocaleString('id-ID'),
        r.documentNumber,
        r.transactionType,
        r.referenceDoc || '-',
        r.stockIn || 0,
        r.stockOut || 0,
        r.balanceAfter,
        r.performedBy,
        r.notes || '-',
      ]);

      const timestamp = new Date().toISOString().slice(0, 10);
      exportUnifiedExcel({
        title: `KARTU STOCK DIGITAL — ${stockCode}`,
        subtitle: `Warehouse: ${warehouse} | Periode: ${startDate || 'Awal'} s.d. ${endDate || 'Sekarang'}`,
        filename: `Stock_Card_${stockCode}_${warehouse}_${timestamp}.xlsx`,
        sheetName: 'Stock Card',
        headers,
        data,
        summaryRows: [
          ['Stock Code', stockCode],
          ['Deskripsi', selectedSparepart?.description || '-'],
          ['Warehouse', warehouse],
          ['Saldo Akhir', currentBalance],
        ],
      });
      showToast('Berhasil mengunduh Kartu Stock (.xlsx)');
    } catch (err: any) {
      console.error('Export error:', err);
      showToast(err.message || 'Gagal mengexport Excel', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 text-xs font-semibold">
            <FileText className="w-3.5 h-3.5 text-indigo-300" />
            <span>Digital Stock Card</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Kartu Stock Digital Per Sparepart</h2>
          <p className="text-xs sm:text-sm text-indigo-100 max-w-xl">
            Lacak pergerakan keluar-masuk barang secara kronologis lengkap dengan saldo berjalan (running balance) per gudang.
          </p>
        </div>

        <button
          onClick={handleExportExcel}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md shadow-emerald-600/20 flex items-center gap-2 shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Kartu Stock (.xlsx)</span>
        </button>
      </div>

      {/* Selector & Filter Toolbar */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Pilih Sparepart (Stock Code)</label>
          <select
            value={stockCode}
            onChange={(e) => setStockCode(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          >
            {spareparts.map((sp) => (
              <option key={sp.stockCode} value={sp.stockCode}>
                {sp.stockCode} - {sp.description}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Pilih Gudang (Warehouse)</label>
          <select
            value={warehouse}
            onChange={(e) => setWarehouse(e.target.value as Warehouse)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          >
            <option value="IDMG">IDMG (Indramayu)</option>
            <option value="LBCT">LBCT (Lambur)</option>
            <option value="SPCT">SPCT (Subang)</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Tanggal Mulai (Start Date)</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700">Tanggal Akhir (End Date)</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>
      </div>

      {/* Item Info Banner */}
      {selectedSparepart && (
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-mono font-black text-xs">
                {selectedSparepart.stockCode}
              </span>
              <span className="text-xs font-bold text-slate-500">UOM: {selectedSparepart.uom}</span>
            </div>
            <h3 className="text-sm font-extrabold text-slate-900">{selectedSparepart.description}</h3>
            {selectedSparepart.brand && <p className="text-xs text-slate-500">Brand: {selectedSparepart.brand}</p>}
          </div>

          <div className="flex items-center gap-6 px-4 py-3 rounded-2xl bg-slate-50 border border-slate-100">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold">Saldo Awal</span>
              <span className="text-sm font-bold font-mono text-slate-700">{startDate ? openingBalance : 0}</span>
            </div>
            <div className="w-px h-8 bg-slate-200" />
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-bold">Stok Saat Ini</span>
              <span className="text-lg font-black font-mono text-indigo-600">{currentBalance} {selectedSparepart.uom}</span>
            </div>
          </div>
        </div>
      )}

      {/* Stock Card Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                <th className="py-3.5 px-4">Tanggal & Waktu</th>
                <th className="py-3.5 px-4">No. Dokumen / Ref</th>
                <th className="py-3.5 px-4">Tipe Transaksi</th>
                <th className="py-3.5 px-4 text-center">Stock In (+)</th>
                <th className="py-3.5 px-4 text-center">Stock Out (-)</th>
                <th className="py-3.5 px-4 text-center">Running Balance</th>
                <th className="py-3.5 px-4">Performed By</th>
                <th className="py-3.5 px-4">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {stockCardRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-16 text-slate-400 font-medium">
                    Tidak ada catatan pergerakan stok untuk sparepart dan gudang ini pada rentang waktu yang dipilih.
                  </td>
                </tr>
              ) : (
                stockCardRows.map((row) => (
                  <tr key={row.transactionId} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                      {row.documentNumber}
                      {row.referenceDoc && <span className="block text-[10px] text-slate-400 font-normal">Ref: {row.referenceDoc}</span>}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                        row.transactionType === 'GOODS_RECEIPT' ? 'bg-emerald-50 text-emerald-700' :
                        row.transactionType === 'ISSUE' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {row.transactionType === 'GOODS_RECEIPT' && <ArrowDownRight className="w-3 h-3" />}
                        {row.transactionType === 'ISSUE' && <ArrowUpRight className="w-3 h-3" />}
                        {row.transactionType === 'WAREHOUSE_TRANSFER' && <ArrowRightLeft className="w-3 h-3" />}
                        <span>{row.transactionType.replace('_', ' ')}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-black text-emerald-600">
                      {row.stockIn > 0 ? `+${row.stockIn}` : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-black text-rose-600">
                      {row.stockOut > 0 ? `-${row.stockOut}` : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-black text-slate-900 bg-slate-50/50">
                      {row.balanceAfter}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-bold truncate max-w-[120px]">
                      {row.performedBy}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 truncate max-w-[180px]">
                      {row.notes || '-'}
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
