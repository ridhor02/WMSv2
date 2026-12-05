import React, { useState, useEffect } from 'react';
import {
  Cylinder,
  TransactionType,
  CylinderStatus,
  Warehouse,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { executeCylinderTransaction } from '../services/cylinderService';
import {
  X,
  ArrowRightLeft,
  CheckCircle2,
  AlertTriangle,
  PlayCircle,
  Building2,
  Wrench,
  RotateCcw,
} from 'lucide-react';

interface Props {
  cylinder: Cylinder | null;
  defaultType?: TransactionType;
  onClose: () => void;
  onSuccess: () => void;
}

export const TransactionModal: React.FC<Props> = ({
  cylinder,
  defaultType,
  onClose,
  onSuccess,
}) => {
  const { currentUser, currentRole, selectedWarehouse } = useAuth();

  const [transactionType, setTransactionType] = useState<TransactionType>(
    defaultType || 'ISSUE'
  );

  // Form states
  const [destinationWarehouse, setDestinationWarehouse] = useState<Warehouse>('LBCT');
  const [usedBy, setUsedBy] = useState('');
  const [equipment, setEquipment] = useState('');
  const [locationDetail, setLocationDetail] = useState('');
  const [referenceDocNumber, setReferenceDocNumber] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [targetStatus, setTargetStatus] = useState<CylinderStatus>('AVAILABLE');
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resetForm = () => {
    setUsedBy('');
    setEquipment('');
    setLocationDetail('');
    setReferenceDocNumber('');
    setVendorName('');
    setNotes('');
    setErrorMessage(null);
  };

  const handleCloseModal = () => {
    resetForm();
    onClose();
  };

  // Set default contextual values based on cylinder status & transaction type
  useEffect(() => {
    if (!cylinder) {
      resetForm();
      return;
    }

    if (defaultType) {
      setTransactionType(defaultType);
    } else {
      if (cylinder.status === 'AVAILABLE') {
        setTransactionType('ISSUE');
      } else if (cylinder.status === 'IN_USE') {
        setTransactionType('RETURN');
      } else if (cylinder.status === 'TRANSFER') {
        setTransactionType('RECEIVE_TRANSFER');
      } else {
        setTransactionType('ADJUSTMENT');
      }
    }

    // Default destination warehouse to a different warehouse
    const otherWh: Warehouse = cylinder.currentWarehouse === 'IDMG' ? 'LBCT' : 'IDMG';
    setDestinationWarehouse(otherWh);

    if (cylinder.status === 'IN_USE') {
      setUsedBy(cylinder.currentUser || '');
      setEquipment(cylinder.currentEquipment || '');
      setTargetStatus('EMPTY');
    }
  }, [cylinder, defaultType]);

  if (!cylinder) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const performer = {
        uid: currentUser?.uid || 'local-operator',
        email: currentUser?.email || `${currentRole.toLowerCase()}@cylinder.system`,
        displayName: currentUser?.displayName || `${currentRole} Operator`,
      };

      await executeCylinderTransaction({
        cylinderNumber: cylinder.cylinderNumber,
        transactionType,
        sourceWarehouse: cylinder.currentWarehouse,
        destinationWarehouse:
          transactionType === 'TRANSFER' || transactionType === 'RECEIVE_TRANSFER'
            ? destinationWarehouse
            : cylinder.currentWarehouse,
        newStatus: targetStatus,
        usedBy,
        equipment,
        locationDetail,
        referenceDocNumber,
        vendorName,
        notes,
        performer,
      });

      resetForm();
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Transaction execution failed:', err);
      setErrorMessage(err.message || 'Gagal memproses transaksi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const warehouses: Warehouse[] = ['IDMG', 'LBCT', 'SPCT'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-950 border border-cyan-800 text-cyan-400">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Transaksi Tabung: <span className="text-cyan-400 font-mono">{cylinder.cylinderNumber}</span>
              </h2>
              <p className="text-xs text-slate-400">
                Status saat ini: <strong className="text-slate-200">{cylinder.status}</strong> • Warehouse: <strong className="text-slate-200">{cylinder.currentWarehouse}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseModal}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Transaction Type Tabs */}
        <div className="p-3 bg-slate-950/90 border-b border-slate-800 flex flex-wrap gap-1.5">
          {[
            { type: 'ISSUE', label: 'ISSUE (Keluar)', icon: PlayCircle, allow: cylinder.status === 'AVAILABLE' },
            { type: 'RETURN', label: 'RETURN (Kembali)', icon: RotateCcw, allow: cylinder.status === 'IN_USE' },
            { type: 'TRANSFER', label: 'TRANSFER (Antar WH)', icon: ArrowRightLeft, allow: cylinder.status === 'AVAILABLE' },
            { type: 'RECEIVE_TRANSFER', label: 'RECEIVE TRANSFER', icon: CheckCircle2, allow: cylinder.status === 'TRANSFER' },
            { type: 'RECEIVE', label: 'RECEIVE (Vendor)', icon: Building2, allow: true },
            { type: 'ADJUSTMENT', label: 'ADJUSTMENT (Supervisor)', icon: Wrench, allow: currentRole !== 'STOREMAN' },
          ].map((tab) => {
            const Icon = tab.icon;
            const isSelected = transactionType === tab.type;
            const isRestrictedForRole = tab.type === 'ADJUSTMENT' && currentRole === 'STOREMAN';
            return (
              <button
                key={tab.type}
                type="button"
                onClick={() => {
                  if (isRestrictedForRole) {
                    setErrorMessage('Akses Ditolak: Transaksi ADJUSTMENT hanya dapat dilakukan oleh SUPERVISOR atau ADMIN.');
                    return;
                  }
                  setTransactionType(tab.type as TransactionType);
                  setErrorMessage(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  isRestrictedForRole
                    ? 'opacity-40 bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed'
                    : isSelected
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
                title={isRestrictedForRole ? 'Khusus Supervisor & Admin' : tab.label}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Role Access Warning for Storeman */}
          {currentRole === 'STOREMAN' && cylinder && cylinder.currentWarehouse !== selectedWarehouse && selectedWarehouse !== 'ALL' && (
            <div className="p-2.5 bg-amber-950/80 border border-amber-700 rounded-lg text-[11px] text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Catatan: Anda bertugas di Warehouse {selectedWarehouse}. Tabung berada di Warehouse {cylinder.currentWarehouse}.
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-red-950/80 border border-red-700 rounded-xl text-red-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Form fields based on transaction type */}

          {/* 1. ISSUE: Requires Used By, Equipment, Location */}
          {transactionType === 'ISSUE' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-sky-950/40 border border-sky-900 rounded-xl text-xs text-sky-200">
                Tabung akan dialokasikan keluar dari gudang ke tim/pemakai spesifik dengan pelacakan unit equipment.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nama Pemakai / Departemen <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={usedBy}
                  onChange={(e) => setUsedBy(e.target.value)}
                  placeholder="Contoh: Budi Santoso (Welding Dept)"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Equipment / Nomor Unit Terpasang <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={equipment}
                  onChange={(e) => setEquipment(e.target.value)}
                  placeholder="Contoh: Excavator EX-201 / Cutting Rig #03 / Workshop Bay 2"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Detail Lokasi Fisik di Site
                </label>
                <input
                  type="text"
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="Contoh: Pit 3 South / Fabrication Shop"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  No. Surat Permintaan / Work Order / SPK
                </label>
                <input
                  type="text"
                  value={referenceDocNumber}
                  onChange={(e) => setReferenceDocNumber(e.target.value)}
                  placeholder="Contoh: WO-2026-0991"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          )}

          {/* 2. RETURN: Returns cylinder to warehouse, checks condition */}
          {transactionType === 'RETURN' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-emerald-950/40 border border-emerald-900 rounded-xl text-xs text-emerald-200">
                Mengembalikan tabung dari pemakaian lapangan kembali ke gudang {cylinder.currentWarehouse}.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Kondisi Tabung Setelah Kembali
                </label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as CylinderStatus)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  <option value="EMPTY">EMPTY (Kosong - Siap Refill ke Vendor)</option>
                  <option value="AVAILABLE">AVAILABLE (Siap Pakai / Masih Ada Isi Terverifikasi)</option>
                  <option value="DAMAGED">DAMAGED (Rusak / Butuh Perbaikan Valve)</option>
                  <option value="INSPECTION">INSPECTION (Perlu Inspeksi QC / Hydrotest)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Rak / Lokasi Penyimpanan di Gudang
                </label>
                <input
                  type="text"
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="Contoh: Rack Bay B-04"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  No. Bukti Pengembalian / Log
                </label>
                <input
                  type="text"
                  value={referenceDocNumber}
                  onChange={(e) => setReferenceDocNumber(e.target.value)}
                  placeholder="Contoh: RET-2026-102"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          )}

          {/* 3. TRANSFER: Source to Destination Warehouse */}
          {transactionType === 'TRANSFER' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-indigo-950/40 border border-indigo-900 rounded-xl text-xs text-indigo-200">
                Transfer tabung dari warehouse asal ke warehouse tujuan. Tabung akan berstatus <strong>TRANSFER</strong> selama dalam perjalanan.
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Warehouse Asal
                  </label>
                  <input
                    type="text"
                    disabled
                    value={cylinder.currentWarehouse || ''}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-400 font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Warehouse Tujuan <span className="text-red-400">*</span>
                  </label>
                  <select
                    value={destinationWarehouse}
                    onChange={(e) => setDestinationWarehouse(e.target.value as Warehouse)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {warehouses
                      .filter((wh) => wh !== cylinder.currentWarehouse)
                      .map((wh) => (
                        <option key={wh} value={wh}>
                          {wh}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  No. Surat Jalan / Delivery Order Ekspedisi <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={referenceDocNumber}
                  onChange={(e) => setReferenceDocNumber(e.target.value)}
                  placeholder="Contoh: SJ-IDMG-202610-09"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Ekspedisi / Kendaraan Pengangkut
                </label>
                <input
                  type="text"
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="Contoh: Truk Ekspedisi B-9241-K / Supir Pak Joko"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          )}

          {/* 4. RECEIVE_TRANSFER: Confirm receipt at destination */}
          {transactionType === 'RECEIVE_TRANSFER' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-cyan-950/40 border border-cyan-900 rounded-xl text-xs text-cyan-200">
                Konfirmasi fisik tabung telah tiba dan diterima di warehouse tujuan. Status akan kembali menjadi <strong>AVAILABLE</strong>.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Warehouse Penerima
                </label>
                <select
                  value={destinationWarehouse}
                  onChange={(e) => setDestinationWarehouse(e.target.value as Warehouse)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  {warehouses.map((wh) => (
                    <option key={wh} value={wh}>
                      Warehouse {wh}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Lokasi Rak Penyimpanan
                </label>
                <input
                  type="text"
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="Contoh: Bay Reception Rack 1"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  No. Bukti Penerimaan Barang (GR / LPB)
                </label>
                <input
                  type="text"
                  value={referenceDocNumber}
                  onChange={(e) => setReferenceDocNumber(e.target.value)}
                  placeholder="Contoh: GR-LBCT-202610-01"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          )}

          {/* 5. RECEIVE: Vendor / Refill */}
          {transactionType === 'RECEIVE' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-purple-950/40 border border-purple-900 rounded-xl text-xs text-purple-200">
                Penerimaan tabung dari supplier / pengisian gas ulang (Vendor Reconciliation).
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nama Vendor Gas <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="Contoh: PT Samator Gas Industri / PT Aneka Gas"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  No. Delivery Order (DO) Vendor / Invoice
                </label>
                <input
                  type="text"
                  value={referenceDocNumber}
                  onChange={(e) => setReferenceDocNumber(e.target.value)}
                  placeholder="Contoh: DO-VND-8891"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          )}

          {/* 6. ADJUSTMENT */}
          {transactionType === 'ADJUSTMENT' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-amber-950/40 border border-amber-900 rounded-xl text-xs text-amber-200">
                Penyesuaian status tabung khusus (Stock Opname, Status Rusak, Hilang, atau Afkir).
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Target Status Baru
                </label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as CylinderStatus)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  <option value="AVAILABLE">AVAILABLE (Tersedia / Siap Pakai)</option>
                  <option value="VENDOR">VENDOR (Sedang di Vendor)</option>
                  <option value="DAMAGED">DAMAGED (Rusak / Karantina)</option>
                  <option value="LOST">LOST (Hilang / Investigasi)</option>
                  <option value="RETIRED">RETIRED (Afkir / Habis Masa Pakai)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Alasan Wajib Adjustment <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Hasil Stock Opname Q4 / Valve mengalami kebocoran"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          )}

          {/* General Notes for other types */}
          {transactionType !== 'ADJUSTMENT' && (
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Catatan Tambahan
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan inspeksi visual tabung, tekanan, atau keterangan lain..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500 resize-none"
              />
            </div>
          )}

          {/* Submit buttons */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold shadow-md transition flex items-center gap-2"
            >
              {isSubmitting ? 'Memproses...' : 'Simpan Transaksi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
