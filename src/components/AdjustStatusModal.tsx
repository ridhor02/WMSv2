import React, { useState, useEffect } from 'react';
import { Cylinder, CylinderStatus } from '../types';
import { useAuth } from '../context/AuthContext';
import { executeStatusAdjustment } from '../services/cylinderDbService';
import { ShieldAlert, X, Sliders, CheckCircle2, AlertTriangle } from 'lucide-react';

interface Props {
  cylinder: Cylinder | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AdjustStatusModal: React.FC<Props> = ({
  cylinder,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { userProfile, currentRole } = useAuth();
  const isAdmin = currentRole === 'ADMIN';

  const [newStatus, setNewStatus] = useState<CylinderStatus>('AVAILABLE');
  const [newCondition, setNewCondition] = useState<string>('GOOD');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!cylinder || !isOpen) {
      setNewStatus('AVAILABLE');
      setNewCondition('GOOD');
      setNotes('');
      setErrorMessage(null);
      return;
    }
    const current = cylinder.currentStatus || cylinder.status || 'AVAILABLE';
    setNewStatus(current as CylinderStatus);
    setNewCondition(cylinder.condition || 'GOOD');
    setNotes('');
    setErrorMessage(null);
  }, [cylinder, isOpen]);

  if (!isOpen || !cylinder) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isAdmin) {
      setErrorMessage('Akses Ditolak: Fitur Penyesuaian Status Tabung khusus untuk Administrator.');
      return;
    }

    if (!notes.trim()) {
      setErrorMessage('Alasan penyesuaian (notes) wajib diisi untuk audit trail!');
      return;
    }

    setIsSubmitting(true);
    try {
      const performer = userProfile || {
        uid: 'admin-override',
        email: 'admin@cylinder.internal',
        displayName: 'Administrator',
        role: 'ADMIN',
      };

      await executeStatusAdjustment(cylinder.cylinderNumber || cylinder.id || '', {
        newStatus,
        newCondition: newCondition.trim(),
        notes: notes.trim(),
        user: performer as any,
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to adjust cylinder status:', err);
      setErrorMessage(err.message || 'Gagal menyesuaikan status tabung.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const statusOptions: { label: string; value: CylinderStatus }[] = [
    { label: 'AVAILABLE (Tersedia di Gudang)', value: 'AVAILABLE' },
    { label: 'EMPTY (Kosong)', value: 'EMPTY' },
    { label: 'IN_USE (Sedang Dipakai / Terpakai)', value: 'IN_USE' },
    { label: 'SCRAP (Rusak Total / Dibuang)', value: 'SCRAP' },
    { label: 'MAINTENANCE (Perawatan / Perbaikan)', value: 'MAINTENANCE' },
    { label: 'INSPECTION (Perlu Inspeksi QC)', value: 'INSPECTION' },
    { label: 'RETURNED_TO_VENDOR (Dikembalikan ke Vendor)', value: 'RETURNED_TO_VENDOR' },
  ];

  const conditionOptions = ['GOOD', 'EMPTY', 'DAMAGED', 'NEED_INSPECTION'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Admin Status Adjustment</h2>
              <p className="text-xs text-slate-300">Penyesuaian manual status tabung #{cylinder.cylinderNumber}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warning Banner */}
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-3 flex items-start gap-3 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Mode Administrator:</span> Tindakan ini akan mengesampingkan alur transaksi normal dan langsung mengubah status tabung di sistem serta dicatat permanen dalam Audit Trail.
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Current Info */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Nomor Tabung:</span>
              <span className="font-bold text-slate-900 font-mono text-sm">{cylinder.cylinderNumber}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Status Saat Ini:</span>
              <span className="font-bold text-blue-700">{cylinder.currentStatus || cylinder.status || 'AVAILABLE'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Warehouse:</span>
              <span className="font-bold text-slate-800">{cylinder.currentWarehouse || '-'}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Kondisi:</span>
              <span className="font-bold text-slate-800">{cylinder.condition || 'GOOD'}</span>
            </div>
          </div>

          {/* New Status Select */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Status Baru Tabung *</label>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as CylinderStatus)}
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* New Condition Select */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Kondisi Fisik Baru *</label>
            <select
              value={newCondition}
              onChange={(e) => setNewCondition(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            >
              {conditionOptions.map((cond) => (
                <option key={cond} value={cond}>
                  {cond}
                </option>
              ))}
            </select>
          </div>

          {/* Reason / Notes */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Alasan Penyesuaian Status (Audit Notes) *</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Koreksi fisik di lapangan, tabung sebenarnya sudah kosong..."
              className="w-full p-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 resize-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-md disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Menyimpan...' : 'Simpan Penyesuaian Status'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
