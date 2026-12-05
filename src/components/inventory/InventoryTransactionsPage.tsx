import React, { useState, useMemo } from 'react';
import { History, Search, FileText, ArrowDownRight, ArrowUpRight, ArrowRightLeft, Calendar, User } from 'lucide-react';
import { InventoryTransaction, Warehouse } from '../../types';

interface InventoryTransactionsPageProps {
  transactions: InventoryTransaction[];
}

export const InventoryTransactionsPage: React.FC<InventoryTransactionsPageProps> = ({ transactions }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterWarehouse, setFilterWarehouse] = useState<string>('ALL');

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      const matchSearch =
        tx.stockCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.documentNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (tx.sparepartDescription && tx.sparepartDescription.toLowerCase().includes(searchTerm.toLowerCase())) ||
        tx.performedBy.toLowerCase().includes(searchTerm.toLowerCase());

      const matchType = filterType === 'ALL' || tx.transactionType === filterType;

      const matchWh =
        filterWarehouse === 'ALL' ||
        tx.sourceWarehouse === filterWarehouse ||
        tx.destinationWarehouse === filterWarehouse;

      return matchSearch && matchType && matchWh;
    });
  }, [transactions, searchTerm, filterType, filterWarehouse]);

  const getBadgeStyle = (type: string) => {
    switch (type) {
      case 'GOODS_RECEIPT':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'ISSUE':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'WAREHOUSE_TRANSFER':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'GOODS_RECEIPT':
        return <ArrowDownRight className="w-3.5 h-3.5 text-emerald-600" />;
      case 'ISSUE':
        return <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" />;
      case 'WAREHOUSE_TRANSFER':
        return <ArrowRightLeft className="w-3.5 h-3.5 text-amber-600" />;
      default:
        return <History className="w-3.5 h-3.5 text-slate-600" />;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700 text-slate-300 text-xs font-semibold">
            <History className="w-3.5 h-3.5 text-amber-400" />
            <span>Inventory Transaction Ledger</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Histori Transaksi Inventaris</h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-xl">
            Catatan ledger transaksional immutable untuk Goods Receipt, Issue, dan Warehouse Transfer dengan pelacakan aktor dan timestamp server.
          </p>
        </div>
        <div className="px-4 py-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/10 text-center">
          <span className="text-[10px] text-slate-400 block uppercase font-bold">Total Transaksi</span>
          <span className="text-xl font-black font-mono text-amber-400">{transactions.length}</span>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari stock code, nomor dokumen, deskripsi..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
          >
            <option value="ALL">Semua Jenis Transaksi</option>
            <option value="GOODS_RECEIPT">Goods Receipt (Stock In)</option>
            <option value="ISSUE">Issue (Stock Out)</option>
            <option value="WAREHOUSE_TRANSFER">Warehouse Transfer</option>
          </select>

          <select
            value={filterWarehouse}
            onChange={(e) => setFilterWarehouse(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
          >
            <option value="ALL">Semua Gudang</option>
            <option value="IDMG">IDMG</option>
            <option value="LBCT">LBCT</option>
            <option value="SPCT">SPCT</option>
          </select>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Tipe / ID</th>
                <th className="py-3 px-4">Dokumen</th>
                <th className="py-3 px-4">Stock Code & Item</th>
                <th className="py-3 px-4 text-center">Qty</th>
                <th className="py-3 px-4">Warehouse Route</th>
                <th className="py-3 px-4">Aktor / Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-16 text-slate-400 font-medium">
                    Tidak ada data transaksi inventaris yang ditemukan.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => (
                  <tr key={tx.transactionId} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold border ${getBadgeStyle(tx.transactionType)}`}>
                        {getIcon(tx.transactionType)}
                        <span>{tx.transactionType.replace('_', ' ')}</span>
                      </span>
                      <p className="text-[10px] font-mono text-slate-400 mt-0.5">{tx.transactionId}</p>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                      {tx.documentNumber}
                      {tx.referenceDoc && (
                        <span className="block text-[10px] text-slate-400 font-normal">Ref: {tx.referenceDoc}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-extrabold text-slate-900">{tx.stockCode}</span>
                      <p className="text-[11px] text-slate-600 max-w-xs truncate">{tx.sparepartDescription || '-'}</p>
                    </td>
                    <td className="py-3.5 px-4 text-center font-mono font-black">
                      <span className={tx.transactionType === 'GOODS_RECEIPT' ? 'text-emerald-600' : tx.transactionType === 'ISSUE' ? 'text-rose-600' : 'text-amber-600'}>
                        {tx.transactionType === 'GOODS_RECEIPT' ? `+${tx.quantity}` : tx.transactionType === 'ISSUE' ? `-${tx.quantity}` : tx.quantity}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 font-medium">
                      {tx.transactionType === 'GOODS_RECEIPT' && (
                        <span>Dest: <strong className="text-slate-900">{tx.destinationWarehouse}</strong></span>
                      )}
                      {tx.transactionType === 'ISSUE' && (
                        <span>Source: <strong className="text-slate-900">{tx.sourceWarehouse}</strong></span>
                      )}
                      {tx.transactionType === 'WAREHOUSE_TRANSFER' && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <strong className="text-slate-900">{tx.sourceWarehouse}</strong>
                          <span className="text-slate-400">→</span>
                          <strong className="text-slate-900">{tx.destinationWarehouse}</strong>
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">
                      <div className="flex items-center gap-1 text-slate-700 font-bold">
                        <User className="w-3 h-3 text-slate-400" />
                        <span className="truncate max-w-[140px]">{tx.performedBy}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-slate-400 font-mono mt-0.5">
                        <Calendar className="w-3 h-3" />
                        <span>{new Date(tx.createdAt).toLocaleString()}</span>
                      </div>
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
