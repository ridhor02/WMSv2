import React, { useState, useEffect } from 'react';
import { X, Boxes, AlertCircle, CheckCircle2 } from 'lucide-react';
import { InventorySparepart, Warehouse } from '../../types';
import { createSparepart } from '../../services/inventoryService';
import { useAuth } from '../../context/AuthContext';

interface AddSparepartModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const AddSparepartModal: React.FC<AddSparepartModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  showToast,
}) => {
  const { userProfile } = useAuth();
  const [stockCode, setStockCode] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [oemPartNumber, setOemPartNumber] = useState('');
  const [description, setDescription] = useState('');
  const [brand, setBrand] = useState('');
  const [uom, setUom] = useState('PCS');
  const [barcodeValue, setBarcodeValue] = useState('');
  const [minStockLevel, setMinStockLevel] = useState<number>(5);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const resetForm = () => {
    setStockCode('');
    setPartNumber('');
    setOemPartNumber('');
    setDescription('');
    setBrand('');
    setUom('PCS');
    setBarcodeValue('');
    setMinStockLevel(5);
    setNotes('');
    setErrorMsg('');
    setSubmitting(false);
  };

  useEffect(() => {
    if (isOpen) {
      resetForm();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!stockCode.trim()) {
      setErrorMsg('Stock Code wajib diisi.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Deskripsi sparepart wajib diisi.');
      return;
    }
    if (!uom.trim()) {
      setErrorMsg('UOM (Satuan) wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      await createSparepart(
        {
          stockCode: stockCode.trim().toUpperCase(),
          partNumber: partNumber.trim(),
          oemPartNumber: oemPartNumber.trim(),
          description: description.trim(),
          brand: brand.trim(),
          uom: uom.trim().toUpperCase(),
          barcodeValue: barcodeValue.trim() || stockCode.trim().toUpperCase(),
          authorizedWarehouses: ['IDMG', 'LBCT', 'SPCT'],
          minStockLevel: Number(minStockLevel) || 0,
          isActive: true,
          notes: notes.trim(),
        },
        {
          uid: userProfile?.uid || 'sys-user',
          email: userProfile?.email || 'admin@warehouse.hub',
          name: userProfile?.displayName || 'Administrator',
        }
      );

      showToast(`Sparepart ${stockCode.toUpperCase()} berhasil ditambahkan!`);
      // Reset form fields only after successful save to Firestore
      resetForm();
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to create sparepart:', err);
      setErrorMsg(err.message || 'Gagal menambahkan sparepart.');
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
              <h3 className="text-sm font-bold">Tambah Master Sparepart Baru</h3>
              <p className="text-[10px] text-slate-400">Pendaftaran item inventaris dengan Stock Code unik</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Stock Code *</label>
              <input
                type="text"
                required
                value={stockCode}
                onChange={(e) => setStockCode(e.target.value.toUpperCase())}
                placeholder="Contoh: SP-VALVE-01"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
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
              placeholder="Contoh: High Pressure Brass Cylinder Valve"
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
                placeholder="Contoh: VLV-CYL-88"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">OEM / Vendor Part Number</label>
              <input
                type="text"
                value={oemPartNumber}
                onChange={(e) => setOemPartNumber(e.target.value)}
                placeholder="Contoh: OEM-VLV-01"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Brand / Pabrikan</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Contoh: Swagelok / Wika"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">Minimum Stock Level</label>
              <input
                type="number"
                min="0"
                value={minStockLevel}
                onChange={(e) => setMinStockLevel(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Catatan / Keterangan</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan spesifikasi teknis..."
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
              {submitting ? 'Menyimpan...' : 'Simpan Sparepart'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
