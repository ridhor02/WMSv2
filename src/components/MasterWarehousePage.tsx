import React, { useState, useMemo } from 'react';
import {
  Building2,
  MapPin,
  User,
  Phone,
  Edit3,
  CheckCircle2,
  XCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  Boxes,
  ShieldCheck,
  X,
  Check,
  RefreshCw,
  AlertCircle,
  Info,
} from 'lucide-react';
import { WarehouseModel, Cylinder } from '../types';
import { updateWarehouse } from '../services/cylinderDbService';
import { useAuth } from '../context/AuthContext';

interface MasterWarehousePageProps {
  warehouses: WarehouseModel[];
  cylinders: Cylinder[];
  onBackToDashboard: () => void;
  onRefresh?: () => void;
}

export const MasterWarehousePage: React.FC<MasterWarehousePageProps> = ({
  warehouses,
  cylinders,
  onBackToDashboard,
  onRefresh,
}) => {
  const { userProfile, hasPermission } = useAuth();
  const canUpdate = hasPermission('MASTER_WAREHOUSE', 'update');

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Modals state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedWarehouse, setSelectedWarehouse] = useState<WarehouseModel | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    picName: '',
    phone: '',
    address: '',
    isActive: true,
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Cylinder count per warehouse
  const warehouseCylinderStats = useMemo(() => {
    const stats: Record<string, number> = {};
    warehouses.forEach((w) => {
      stats[w.warehouseCode] = 0;
    });

    cylinders.forEach((cyl) => {
      const wh = cyl.currentWarehouse;
      if (wh && stats[wh] !== undefined) {
        if (['AVAILABLE', 'IN_USE', 'DAMAGED', 'INSPECTION'].includes(cyl.currentStatus || '')) {
          stats[wh] += 1;
        }
      }
    });

    return stats;
  }, [warehouses, cylinders]);

  // Overall statistics
  const summaryCounters = useMemo(() => {
    const total = warehouses.length;
    const active = warehouses.filter((w) => w.isActive !== false).length;
    let totalCylindersStored = 0;
    Object.values(warehouseCylinderStats).forEach((count) => {
      totalCylindersStored += count;
    });
    return { total, active, totalCylindersStored };
  }, [warehouses, warehouseCylinderStats]);

  // Filtered warehouses
  const filteredWarehouses = useMemo(() => {
    return warehouses.filter((w) => {
      const matchesSearch =
        (w.warehouseCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.picName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.address || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (w.phone || '').toLowerCase().includes(searchTerm.toLowerCase());

      const isWActive = w.isActive !== false;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && isWActive) ||
        (statusFilter === 'INACTIVE' && !isWActive);

      return matchesSearch && matchesStatus;
    });
  }, [warehouses, searchTerm, statusFilter]);

  const handleOpenEdit = (wh: WarehouseModel) => {
    setSelectedWarehouse(wh);
    setFormData({
      name: wh.name || '',
      picName: wh.picName || '',
      phone: wh.phone || '',
      address: wh.address || '',
      isActive: wh.isActive !== false,
    });
    setFormError(null);
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWarehouse) return;

    if (!formData.name.trim()) {
      setFormError('Nama Warehouse wajib diisi.');
      return;
    }
    if (!formData.picName.trim()) {
      setFormError('Nama PIC Warehouse wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      await updateWarehouse(
        selectedWarehouse.warehouseCode,
        {
          name: formData.name.trim(),
          picName: formData.picName.trim(),
          phone: formData.phone.trim(),
          address: formData.address.trim(),
          isActive: formData.isActive,
        },
        { email: userProfile?.email || 'admin@cylinder.system' }
      );

      showToast(`Master Warehouse ${selectedWarehouse.warehouseCode} berhasil diperbarui.`);
      setIsEditModalOpen(false);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Gagal memperbarui master warehouse.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg border flex items-center space-x-3 animate-fade-in ${
            toastMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
          )}
          <span className="text-xs font-semibold">{toastMessage.text}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-indigo-400 text-xs font-bold uppercase tracking-wider mb-1">
              <Building2 className="w-4 h-4" />
              <span>Master Data & Operasional</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Master Warehouse & PIC Management</h1>
            <p className="text-slate-300 text-xs mt-1 max-w-2xl">
              Kelola informasi gudang operasional, sesuaikan nama PIC gudang (Penanggung Jawab), nomor kontak, dan alamat secara real-time.
            </p>
          </div>
          <div className="flex items-center space-x-3">
            {onRefresh && (
              <button
                onClick={onRefresh}
                className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold flex items-center space-x-2 transition border border-white/10"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Data</span>
              </button>
            )}
            <button
              onClick={onBackToDashboard}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center space-x-2 transition shadow-lg shadow-indigo-600/30"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Kembali ke Dashboard</span>
            </button>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex items-center space-x-4">
          <div className="w-12 h-12 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Warehouse</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-0.5">{summaryCounters.total}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex items-center space-x-4">
          <div className="w-12 h-12 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Warehouse Aktif</p>
            <p className="text-2xl font-extrabold text-emerald-600 mt-0.5">{summaryCounters.active}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex items-center space-x-4">
          <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
            <Boxes className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Tabung Tercatat</p>
            <p className="text-2xl font-extrabold text-blue-600 mt-0.5">{summaryCounters.totalCylindersStored}</p>
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari kode gudang, nama, PIC, atau alamat..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
        <div className="flex items-center space-x-3 w-full md:w-auto justify-end">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Non-Aktif</option>
          </select>
        </div>
      </div>

      {/* Warehouse Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredWarehouses.length === 0 ? (
          <div className="col-span-full py-16 text-center bg-white rounded-2xl border border-slate-200">
            <Building2 className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-600 font-semibold text-sm">Tidak ada warehouse yang ditemukan</p>
            <p className="text-slate-400 text-xs mt-1">Coba sesuaikan kata kunci pencarian Anda.</p>
          </div>
        ) : (
          filteredWarehouses.map((wh) => {
            const isWActive = wh.isActive !== false;
            const cylCount = warehouseCylinderStats[wh.warehouseCode] || 0;

            return (
              <div
                key={wh.warehouseCode}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all flex flex-col justify-between overflow-hidden group"
              >
                <div className="p-6 space-y-4">
                  {/* Top Bar: Code & Status */}
                  <div className="flex items-center justify-between">
                    <span className="px-3 py-1 bg-indigo-50 text-indigo-700 font-extrabold text-xs rounded-xl border border-indigo-100 tracking-wider">
                      {wh.warehouseCode}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold flex items-center space-x-1 ${
                        isWActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {isWActive ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      <span>{isWActive ? 'AKTIF' : 'NON-AKTIF'}</span>
                    </span>
                  </div>

                  {/* Warehouse Name */}
                  <div>
                    <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 transition">
                      {wh.name}
                    </h3>
                  </div>

                  {/* Details */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                    <div className="flex items-center space-x-2.5">
                      <div className="w-7 h-7 bg-indigo-50 rounded-lg flex items-center justify-center text-indigo-600 flex-shrink-0">
                        <User className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-semibold uppercase">PIC Gudang</span>
                        <span className="font-bold text-slate-800">{wh.picName || 'Belum diatur'}</span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2.5">
                      <div className="w-7 h-7 bg-emerald-50 rounded-lg flex items-center justify-center text-emerald-600 flex-shrink-0">
                        <Phone className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-semibold uppercase">No. Kontak / Telepon</span>
                        <span className="font-semibold text-slate-800">{wh.phone || '-'}</span>
                      </div>
                    </div>

                    <div className="flex items-start space-x-2.5">
                      <div className="w-7 h-7 bg-amber-50 rounded-lg flex items-center justify-center text-amber-600 flex-shrink-0 mt-0.5">
                        <MapPin className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block font-semibold uppercase">Alamat / Lokasi Yard</span>
                        <span className="font-medium text-slate-700 line-clamp-2">{wh.address || '-'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Bar: Cylinder Stock & Edit Action */}
                <div className="px-6 py-3.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 text-xs text-slate-600">
                    <Boxes className="w-4 h-4 text-indigo-600" />
                    <span>Stok Tabung:</span>
                    <strong className="text-indigo-700 font-extrabold">{cylCount}</strong>
                  </div>
                  <button
                    onClick={() => handleOpenEdit(wh)}
                    className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition shadow-sm"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Ubah PIC & Detail</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Edit Warehouse Modal */}
      {isEditModalOpen && selectedWarehouse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Building2 className="w-5 h-5 text-indigo-400" />
                <h3 className="font-bold text-sm">Ubah Master Warehouse ({selectedWarehouse.warehouseCode})</h3>
              </div>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="p-1 hover:bg-white/10 rounded-lg transition text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kode Gudang (Tidak dapat diubah)</label>
                <input
                  type="text"
                  disabled
                  value={selectedWarehouse.warehouseCode}
                  className="w-full px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-bold text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Warehouse <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  placeholder="Contoh: IDMG Central Yard & Fabrication Warehouse"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama PIC Gudang (Penanggung Jawab) <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.picName}
                  onChange={(e) => setFormData({ ...formData, picName: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  placeholder="Contoh: Bambang Wijaya"
                />
                <p className="text-[10px] text-slate-400 mt-1">Nama PIC ini akan otomatis menyesuaikan pada laporan dan dokumen gudang.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">No. Kontak / Telepon PIC</label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  placeholder="Contoh: +62811000111"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Alamat / Lokasi Yard</label>
                <textarea
                  rows={2}
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
                  placeholder="Contoh: Kawasan IDMG Site Sector A"
                />
              </div>

              <div className="flex items-center space-x-3 pt-2">
                <input
                  type="checkbox"
                  id="isActiveToggle"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                />
                <label htmlFor="isActiveToggle" className="text-xs font-bold text-slate-700 cursor-pointer">
                  Gudang Aktif (Dapat digunakan untuk transaksi operasional)
                </label>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition shadow-md shadow-indigo-600/20 flex items-center space-x-2 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Simpan Perubahan</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
