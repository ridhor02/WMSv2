import React, { useState } from 'react';
import { ArrowUpRight, CheckCircle2, AlertCircle, PackageMinus } from 'lucide-react';
import { InventorySparepart, InventoryBalance, Warehouse, InventoryTransaction } from '../../types';
import { recordIssue } from '../../services/inventoryService';
import { useAuth } from '../../context/AuthContext';

interface StockOutPageProps {
  spareparts: InventorySparepart[];
  balances: InventoryBalance[];
  transactions: InventoryTransaction[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const StockOutPage: React.FC<StockOutPageProps> = ({
  spareparts,
  balances,
  transactions,
  showToast,
}) => {
  const { userProfile } = useAuth();
  const [stockCode, setStockCode] = useState('');
  const [quantity, setQuantity] = useState<number | ''>('');
  const [sourceWarehouse, setSourceWarehouse] = useState<Warehouse>('IDMG');
  const [documentNumber, setDocumentNumber] = useState('');
  const [referenceDoc, setReferenceDoc] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const selectedSparepart = spareparts.find((s) => s.stockCode === stockCode);
  const currentBalance = balances.find((b) => b.stockCode === stockCode && b.warehouse === sourceWarehouse)?.quantity || 0;

  const resetForm = () => {
    setStockCode('');
    setQuantity('');
    setDocumentNumber('');
    setReferenceDoc('');
    setNotes('');
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!stockCode) {
      setErrorMsg('Pilih Stock Code sparepart terlebih dahulu.');
      return;
    }
    if (quantity === '' || Number(quantity) <= 0) {
      setErrorMsg('Quantity harus bernilai positif (> 0).');
      return;
    }
    if (Number(quantity) > currentBalance) {
      setErrorMsg(`Stok tidak mencukupi di gudang ${sourceWarehouse}. Tersedia: ${currentBalance}, Diminta: ${quantity}.`);
      return;
    }
    if (!sourceWarehouse) {
      setErrorMsg('Warehouse asal wajib dipilih.');
      return;
    }
    if (!documentNumber.trim()) {
      setErrorMsg('Nomor Dokumen / WO wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await recordIssue(
        {
          stockCode,
          quantity: Number(quantity),
          sourceWarehouse,
          documentNumber: documentNumber.trim(),
          referenceDoc: referenceDoc.trim(),
          notes: notes.trim(),
        },
        {
          uid: userProfile?.uid || 'sys-user',
          email: userProfile?.email || 'admin@warehouse.hub',
          name: userProfile?.displayName || 'Administrator',
        }
      );

      showToast(`Pengeluaran barang ${stockCode} (${quantity} unit) dari ${sourceWarehouse} berhasil!`);
      resetForm();
    } catch (err: any) {
      console.error('Failed to record issue:', err);
      setErrorMsg(err.message || 'Gagal merekam pengeluaran barang.');
    } finally {
      setSubmitting(false);
    }
  };

  const recentIssues = transactions.filter((t) => t.transactionType === 'ISSUE').slice(0, 10);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-rose-900 via-rose-800 to-pink-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex items-center justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/30 border border-rose-400/30 text-rose-200 text-xs font-semibold">
            <PackageMinus className="w-3.5 h-3.5 text-rose-300" />
            <span>Goods Issue (Stock Out)</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Pengeluaran Sparepart Keluar</h2>
          <p className="text-xs sm:text-sm text-rose-100 max-w-xl">
            Keluarkan sparepart untuk keperluan pemeliharaan, perbaikan, atau operasional gudang dengan validasi stok real-time.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Section */}
        <div className="lg:col-span-2 bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md">
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Pilih Sparepart (Stock Code) *</label>
                <select
                  value={stockCode}
                  onChange={(e) => setStockCode(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                >
                  <option value="">-- Pilih Stock Code --</option>
                  {spareparts.map((sp) => (
                    <option key={sp.stockCode} value={sp.stockCode}>
                      {sp.stockCode} - {sp.description} ({sp.uom})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Gudang Asal (Source Warehouse) *</label>
                <select
                  value={sourceWarehouse}
                  onChange={(e) => setSourceWarehouse(e.target.value as Warehouse)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                >
                  <option value="IDMG">IDMG (Indramayu)</option>
                  <option value="LBCT">LBCT (Lambur)</option>
                  <option value="SPCT">SPCT (Subang)</option>
                </select>
              </div>
            </div>

            {selectedSparepart && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                <div>
                  <p className="font-bold text-slate-800">Deskripsi: {selectedSparepart.description}</p>
                  <p className="text-slate-500">Satuan (UOM): <span className="font-bold text-slate-700">{selectedSparepart.uom}</span></p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">Stok Tersedia</span>
                  <span className={`text-base font-black font-mono ${currentBalance > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {currentBalance} {selectedSparepart.uom}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Quantity Keluar *</label>
                <input
                  type="number"
                  min="1"
                  max={currentBalance}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="Contoh: 5"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Nomor Work Order (WO) *</label>
                <input
                  type="text"
                  required
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="Contoh: WO-MAINT-2026-88"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Referensi / Asset Tag</label>
              <input
                type="text"
                value={referenceDoc}
                onChange={(e) => setReferenceDoc(e.target.value)}
                placeholder="Contoh: Compressor Unit #3"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Catatan / Keterangan</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Keperluan pemeliharaan / penggantian part..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500 resize-none"
              />
            </div>

            <div className="pt-3">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition shadow-md shadow-rose-600/20 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <PackageMinus className="w-4 h-4" />
                <span>{submitting ? 'Memproses Pengeluaran...' : 'Simpan Pengeluaran Barang (Stock Out)'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Recent Issues Sidebar */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-md flex flex-col space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">Pengeluaran Terbaru</h3>
            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">Live</span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 max-h-[500px]">
            {recentIssues.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-10">Belum ada transaksi pengeluaran.</p>
            ) : (
              recentIssues.map((tx) => (
                <div key={tx.transactionId} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-1 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-bold text-slate-800">{tx.stockCode}</span>
                    <span className="text-rose-600 font-extrabold">-{tx.quantity}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 truncate">{tx.sparepartDescription}</p>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-200/60">
                    <span>Wh: <strong className="text-slate-700">{tx.sourceWarehouse}</strong></span>
                    <span className="font-mono">{tx.documentNumber}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
