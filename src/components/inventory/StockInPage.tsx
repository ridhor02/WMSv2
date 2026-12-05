import React, { useState } from 'react';
import { ArrowDownRight, CheckCircle2, AlertCircle, PackagePlus, Search } from 'lucide-react';
import { InventorySparepart, InventoryBalance, Warehouse, InventoryTransaction } from '../../types';
import { recordGoodsReceipt } from '../../services/inventoryService';
import { useAuth } from '../../context/AuthContext';

interface StockInPageProps {
  spareparts: InventorySparepart[];
  balances: InventoryBalance[];
  transactions: InventoryTransaction[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const StockInPage: React.FC<StockInPageProps> = ({
  spareparts,
  balances,
  transactions,
  showToast,
}) => {
  const { userProfile } = useAuth();
  const [stockCode, setStockCode] = useState('');
  const [quantity, setQuantity] = useState<number | ''>('');
  const [destinationWarehouse, setDestinationWarehouse] = useState<Warehouse>('IDMG');
  const [documentNumber, setDocumentNumber] = useState('');
  const [referenceDoc, setReferenceDoc] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const selectedSparepart = spareparts.find((s) => s.stockCode === stockCode);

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
    if (!destinationWarehouse) {
      setErrorMsg('Warehouse tujuan wajib dipilih.');
      return;
    }
    if (!documentNumber.trim()) {
      setErrorMsg('Nomor Dokumen Penerimaan wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await recordGoodsReceipt(
        {
          stockCode,
          quantity: Number(quantity),
          destinationWarehouse,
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

      showToast(`Penerimaan barang ${stockCode} (${quantity} unit) ke ${destinationWarehouse} berhasil!`);
      resetForm();
    } catch (err: any) {
      console.error('Failed to record goods receipt:', err);
      setErrorMsg(err.message || 'Gagal merekam penerimaan barang.');
    } finally {
      setSubmitting(false);
    }
  };

  const recentGoodsReceipts = transactions.filter((t) => t.transactionType === 'GOODS_RECEIPT').slice(0, 10);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex items-center justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/30 border border-emerald-400/30 text-emerald-200 text-xs font-semibold">
            <PackagePlus className="w-3.5 h-3.5 text-emerald-300" />
            <span>Goods Receipt (Stock In)</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Penerimaan Sparepart Masuk</h2>
          <p className="text-xs sm:text-sm text-emerald-100 max-w-xl">
            Tambah stok sparepart dari vendor atau pengiriman eksternal ke gudang tujuan yang sah dengan pencatatan transaksi yang aman.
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
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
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
                <label className="text-xs font-bold text-slate-700">Gudang Tujuan (Warehouse) *</label>
                <select
                  value={destinationWarehouse}
                  onChange={(e) => setDestinationWarehouse(e.target.value as Warehouse)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                >
                  <option value="IDMG">IDMG (Indramayu)</option>
                  <option value="LBCT">LBCT (Lambur)</option>
                  <option value="SPCT">SPCT (Subang)</option>
                </select>
              </div>
            </div>

            {selectedSparepart && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <p className="font-bold text-slate-800">Deskripsi: {selectedSparepart.description}</p>
                <p className="text-slate-500">Satuan (UOM): <span className="font-bold text-slate-700">{selectedSparepart.uom}</span> | Brand: <span className="font-bold text-slate-700">{selectedSparepart.brand || '-'}</span></p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Quantity Masuk *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="Contoh: 25"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Nomor Dokumen / SJ *</label>
                <input
                  type="text"
                  required
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="Contoh: SJ-VENDOR-2026-001"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Referensi Dokumen (PO / Kontrak)</label>
              <input
                type="text"
                value={referenceDoc}
                onChange={(e) => setReferenceDoc(e.target.value)}
                placeholder="Contoh: PO-99821"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Catatan / Keterangan</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan penerimaan barang..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
              />
            </div>

            <div className="pt-3">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <PackagePlus className="w-4 h-4" />
                <span>{submitting ? 'Memproses Penerimaan...' : 'Simpan Penerimaan Barang (Stock In)'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Recent Goods Receipts Sidebar */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-md flex flex-col space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">Penerimaan Terbaru</h3>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">Live</span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 max-h-[500px]">
            {recentGoodsReceipts.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-10">Belum ada transaksi penerimaan.</p>
            ) : (
              recentGoodsReceipts.map((tx) => (
                <div key={tx.transactionId} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-1 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-bold text-slate-800">{tx.stockCode}</span>
                    <span className="text-emerald-600 font-extrabold">+{tx.quantity}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 truncate">{tx.sparepartDescription}</p>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-200/60">
                    <span>Wh: <strong className="text-slate-700">{tx.destinationWarehouse}</strong></span>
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
