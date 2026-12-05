import React, { useState } from 'react';
import { ArrowRightLeft, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { InventorySparepart, InventoryBalance, Warehouse, InventoryTransaction } from '../../types';
import { recordWarehouseTransfer } from '../../services/inventoryService';
import { useAuth } from '../../context/AuthContext';

interface TransferWarehousePageProps {
  spareparts: InventorySparepart[];
  balances: InventoryBalance[];
  transactions: InventoryTransaction[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const TransferWarehousePage: React.FC<TransferWarehousePageProps> = ({
  spareparts,
  balances,
  transactions,
  showToast,
}) => {
  const { userProfile } = useAuth();
  const [stockCode, setStockCode] = useState('');
  const [quantity, setQuantity] = useState<number | ''>('');
  const [sourceWarehouse, setSourceWarehouse] = useState<Warehouse>('IDMG');
  const [destinationWarehouse, setDestinationWarehouse] = useState<Warehouse>('LBCT');
  const [documentNumber, setDocumentNumber] = useState('');
  const [referenceDoc, setReferenceDoc] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const selectedSparepart = spareparts.find((s) => s.stockCode === stockCode);
  const currentSourceBalance = balances.find((b) => b.stockCode === stockCode && b.warehouse === sourceWarehouse)?.quantity || 0;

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
      setErrorMsg('Quantity transfer harus bernilai positif (> 0).');
      return;
    }
    if (!sourceWarehouse || !destinationWarehouse) {
      setErrorMsg('Warehouse asal dan tujuan wajib dipilih.');
      return;
    }
    if (sourceWarehouse === destinationWarehouse) {
      setErrorMsg('Warehouse asal dan tujuan tidak boleh sama.');
      return;
    }
    if (Number(quantity) > currentSourceBalance) {
      setErrorMsg(`Stok tidak mencukupi di gudang asal ${sourceWarehouse}. Tersedia: ${currentSourceBalance}, Diminta: ${quantity}.`);
      return;
    }
    if (!documentNumber.trim()) {
      setErrorMsg('Nomor Surat Jalan Transfer wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await recordWarehouseTransfer(
        {
          stockCode,
          quantity: Number(quantity),
          sourceWarehouse,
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

      showToast(`Transfer ${stockCode} (${quantity} unit) dari ${sourceWarehouse} ke ${destinationWarehouse} berhasil!`);
      resetForm();
    } catch (err: any) {
      console.error('Failed to record transfer:', err);
      setErrorMsg(err.message || 'Gagal merekam transfer antar gudang.');
    } finally {
      setSubmitting(false);
    }
  };

  const recentTransfers = transactions.filter((t) => t.transactionType === 'WAREHOUSE_TRANSFER').slice(0, 10);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-amber-900 via-amber-800 to-yellow-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex items-center justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/30 border border-amber-400/30 text-amber-200 text-xs font-semibold">
            <ArrowRightLeft className="w-3.5 h-3.5 text-amber-300" />
            <span>Warehouse Transfer</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Transfer Sparepart Antar Gudang</h2>
          <p className="text-xs sm:text-sm text-amber-100 max-w-xl">
            Pindahkan stok sparepart antar gudang (IDMG, LBCT, SPCT) secara konsisten dan atomik dengan pencatatan ledger penuh.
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

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Pilih Sparepart (Stock Code) *</label>
              <select
                value={stockCode}
                onChange={(e) => setStockCode(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              >
                <option value="">-- Pilih Stock Code --</option>
                {spareparts.map((sp) => (
                  <option key={sp.stockCode} value={sp.stockCode}>
                    {sp.stockCode} - {sp.description} ({sp.uom})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Gudang Asal (Source) *</label>
                <select
                  value={sourceWarehouse}
                  onChange={(e) => setSourceWarehouse(e.target.value as Warehouse)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                >
                  <option value="IDMG">IDMG (Indramayu)</option>
                  <option value="LBCT">LBCT (Lambur)</option>
                  <option value="SPCT">SPCT (Subang)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Gudang Tujuan (Destination) *</label>
                <select
                  value={destinationWarehouse}
                  onChange={(e) => setDestinationWarehouse(e.target.value as Warehouse)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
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
                  <p className="text-slate-500">Satuan: <span className="font-bold text-slate-700">{selectedSparepart.uom}</span></p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">Stok di {sourceWarehouse}</span>
                  <span className={`text-base font-black font-mono ${currentSourceBalance > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {currentSourceBalance} {selectedSparepart.uom}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Quantity Transfer *</label>
                <input
                  type="number"
                  min="1"
                  max={currentSourceBalance}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="Contoh: 10"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700">Nomor Surat Jalan Transfer *</label>
                <input
                  type="text"
                  required
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="Contoh: TRF-WH-2026-05"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Catatan / Keterangan Transfer</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Alasan transfer antar gudang..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 resize-none"
              />
            </div>

            <div className="pt-3">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition shadow-md shadow-amber-600/20 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>{submitting ? 'Memproses Transfer...' : 'Kirim Transfer Antar Gudang'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Recent Transfers Sidebar */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-md flex flex-col space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">Transfer Terbaru</h3>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold">Live</span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 max-h-[500px]">
            {recentTransfers.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-10">Belum ada transaksi transfer.</p>
            ) : (
              recentTransfers.map((tx) => (
                <div key={tx.transactionId} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-1 text-xs">
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-bold text-slate-800">{tx.stockCode}</span>
                    <span className="text-amber-600 font-extrabold">{tx.quantity} unit</span>
                  </div>
                  <p className="text-[11px] text-slate-600 truncate">{tx.sparepartDescription}</p>
                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-200/60">
                    <span>{tx.sourceWarehouse} <ArrowRight className="w-3 h-3 inline text-amber-600" /> {tx.destinationWarehouse}</span>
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
