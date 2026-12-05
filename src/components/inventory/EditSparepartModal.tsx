import React, { useState, useEffect } from 'react';
import { X, Boxes, AlertCircle } from 'lucide-react';
import { InventorySparepart } from '../../types';
import { updateSparepart } from '../../services/inventoryService';
import { useAuth } from '../../context/AuthContext';

interface EditSparepartModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  sparepart: InventorySparepart | null;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const EditSparepartModal: React.FC<EditSparepartModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  sparepart,
  showToast,
}) => {
  const { userProfile } = useAuth();
  const [description, setDescription] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [oemPartNumber, setOemPartNumber] = useState('');
  const [brand, setBrand] = useState('');
  const [uom, setUom] = useState('PCS');
  const [minStockLevel, setMinStockLevel] = useState<number>(5);
  const [isActive, setIsActive] = useState<boolean>(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (sparepart) {
      setDescription(sparepart.description || '');
      setPartNumber(sparepart.partNumber || '');
      setOemPartNumber(sparepart.oemPartNumber || '');
      setBrand(sparepart.brand || '');
      setUom(sparepart.uom || 'PCS');
      setMinStockLevel(sparepart.minStockLevel ?? 5);
      setIsActive(sparepart.isActive ?? true);
      setNotes(sparepart.notes || '');
    }
  }, [sparepart]);

  if (!isOpen || !sparepart) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!description.trim()) {
      setErrorMsg('Deskripsi sparepart wajib diisi.');
      return;
    }
    if (!uom.trim()) {
      setErrorMsg('UOM wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await updateSparepart(
        sparepart.stockCode,
        {
          description: description.trim(),
          partNumber: partNumber.trim(),
          oemPartNumber: oemPartNumber.trim(),
          brand: brand.trim(),
          uom: uom.trim().toUpperCase(),
          minStockLevel: Number(minStockLevel) || 0,
          isActive,
          notes: notes.trim(),
        },
        {
          uid: userProfile?.uid || 'sys-user',
          email: userProfile?.email || 'admin@warehouse.hub',
          name: userProfile?.displayName || 'Administrator',
        }
      );

      showToast(`Sparepart ${sparepart.stockCode} berhasil diperbarui!`);
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to update sparepart:', err);
      setErrorMsg(err.message || 'Gagal memperbarui sparepart.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200 animate-fade-in flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-900 flex items-center justify-center font-bold">
              <Boxes className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Edit Sparepart: {sparepart.stockCode}</h3>
              <p className="text-[10px] text-slate-400">Perbarui spesifikasi item inventaris</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Stock Code (Read-only)</label>
              <input
                type="text"
                disabled
                value={sparepart.stockCode}
                className="w-full px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-mono font-bold text-slate-500 cursor-not-allowed"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">UOM (Satuan) *</label>
              <select
                value={uom}
                onChange={(e) => setUom(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              >
                <option value="PCS">PCS (Pieces)</option>
                <option value="SET">SET</option>
                <option value="MTR">MTR (Meter)</option>
                <option value="LTR">LTR (Liter)</option>
                <option value="BOX">BOX</option>
                <option value="ROLL">ROLL</option>
                <option value="PACK">PACK</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Deskripsi Sparepart *</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Part Number</label>
              <input
                type="text"
                value={partNumber}
                onChange={(e) => setPartNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">OEM / Vendor Part Number</label>
              <input
                type="text"
                value={oemPartNumber}
                onChange={(e) => setOemPartNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Brand</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Min Stock</label>
              <input
                type="number"
                min="0"
                value={minStockLevel}
                onChange={(e) => setMinStockLevel(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Status Item</label>
              <select
                value={isActive ? 'active' : 'inactive'}
                onChange={(e) => setIsActive(e.target.value === 'active')}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Catatan / Keterangan</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 resize-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition shadow-md shadow-amber-600/20 disabled:opacity-50"
            >
              {submitting ? 'Menyimpan...' : 'Perbarui Sparepart'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
