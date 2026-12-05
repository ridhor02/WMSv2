import React from 'react';
import { X, Boxes, Barcode, Calendar, User, Tag, ShieldCheck } from 'lucide-react';
import { InventorySparepart } from '../../types';

interface SparepartDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  sparepart: InventorySparepart | null;
  onEdit: (sparepart: InventorySparepart) => void;
}

export const SparepartDetailModal: React.FC<SparepartDetailModalProps> = ({
  isOpen,
  onClose,
  sparepart,
  onEdit,
}) => {
  if (!isOpen || !sparepart) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl overflow-hidden border border-slate-200 animate-fade-in flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-900 flex items-center justify-center font-bold">
              <Boxes className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Detail Sparepart: {sparepart.stockCode}</h3>
              <p className="text-[10px] text-slate-400">Informasi spesifikasi lengkap & metadata audit</p>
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
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Top Summary Card */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-50 to-amber-100/50 border border-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-amber-600 text-white">
                  {sparepart.stockCode}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${sparepart.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                  {sparepart.isActive ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
              <h4 className="text-base font-extrabold text-slate-900">{sparepart.description}</h4>
              <p className="text-xs text-slate-600 font-mono">
                Brand: <strong className="text-slate-800">{sparepart.brand || '-'}</strong> &bull; UOM: <strong className="text-slate-800">{sparepart.uom}</strong>
              </p>
            </div>
            <div className="p-3 bg-white rounded-xl shadow-xs border border-amber-200 text-center shrink-0">
              <Barcode className="w-8 h-8 text-slate-800 mx-auto mb-1" />
              <span className="text-[10px] font-mono text-slate-500">{sparepart.barcodeValue || sparepart.stockCode}</span>
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Part Number</p>
              <p className="text-xs font-mono font-bold text-slate-800">{sparepart.partNumber || '-'}</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">OEM / Vendor Part Number</p>
              <p className="text-xs font-mono font-bold text-slate-800">{sparepart.oemPartNumber || '-'}</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Minimum Stock Level</p>
              <p className="text-xs font-mono font-bold text-amber-700">{sparepart.minStockLevel ?? 5} {sparepart.uom}</p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Authorized Warehouses</p>
              <p className="text-xs font-mono font-bold text-slate-800">
                {sparepart.authorizedWarehouses ? sparepart.authorizedWarehouses.join(', ') : 'IDMG, LBCT, SPCT'}
              </p>
            </div>
          </div>

          {sparepart.notes && (
            <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-100 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Catatan Tambahan</p>
              <p className="text-xs text-slate-700 leading-relaxed">{sparepart.notes}</p>
            </div>
          )}

          {/* Audit Metadata */}
          <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-slate-400" /> Dibuat pada:</span>
              <span className="font-mono">{new Date(sparepart.createdAt || Date.now()).toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-slate-400" /> Dibuat oleh:</span>
              <span className="font-semibold text-slate-700">{sparepart.createdBy || 'System'}</span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs transition"
          >
            Tutup
          </button>
          <button
            onClick={() => {
              onClose();
              onEdit(sparepart);
            }}
            className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition shadow-md shadow-amber-600/20"
          >
            Edit Sparepart
          </button>
        </div>
      </div>
    </div>
  );
};
