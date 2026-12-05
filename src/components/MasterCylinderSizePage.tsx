import React, { useState, useMemo } from 'react';
import {
  Boxes,
  Plus,
  Search,
  Edit3,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  X,
  Check,
  RefreshCw,
  ShieldCheck,
  Scale,
  Info,
} from 'lucide-react';
import { Cylinder, CylinderSizeModel } from '../types';
import {
  createCylinderSizeMaster,
  updateCylinderSizeMaster,
  deleteCylinderSizeMaster,
} from '../services/cylinderService';
import { useAuth } from '../context/AuthContext';

interface MasterCylinderSizePageProps {
  cylinderSizes: CylinderSizeModel[];
  cylinders: Cylinder[];
  onBackToDashboard: () => void;
  onRefresh?: () => void;
}

export const MasterCylinderSizePage: React.FC<MasterCylinderSizePageProps> = ({
  cylinderSizes,
  cylinders,
  onBackToDashboard,
  onRefresh,
}) => {
  const { userProfile, hasPermission } = useAuth();
  const canCreate = hasPermission('MASTER_CYLINDER_SIZE', 'create');
  const canUpdate = hasPermission('MASTER_CYLINDER_SIZE', 'update');
  const canDelete = hasPermission('MASTER_CYLINDER_SIZE', 'delete');

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Modals state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingSize, setEditingSize] = useState<CylinderSizeModel | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [sizeToDelete, setSizeToDelete] = useState<CylinderSizeModel | null>(null);

  // Form State
  const [sizeNameInput, setSizeNameInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(true);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Usage stats per size name
  const sizeUsageStats = useMemo(() => {
    const counts: Record<string, number> = {};
    cylinderSizes.forEach((s) => {
      counts[s.sizeName.trim()] = 0;
    });

    cylinders.forEach((cyl) => {
      const sz = (cyl.cylinderSize || cyl.capacity || '').trim();
      if (sz) {
        counts[sz] = (counts[sz] || 0) + 1;
      }
    });

    return counts;
  }, [cylinderSizes, cylinders]);

  // Summary counters
  const summaryCounters = useMemo(() => {
    const total = cylinderSizes.length;
    const active = cylinderSizes.filter((s) => s.isActive !== false).length;
    const inactive = total - active;
    let totalCylindersAssigned = 0;
    Object.values(sizeUsageStats).forEach((cnt) => {
      totalCylindersAssigned += cnt;
    });
    return { total, active, inactive, totalCylindersAssigned };
  }, [cylinderSizes, sizeUsageStats]);

  // Filtered sizes
  const filteredSizes = useMemo(() => {
    return cylinderSizes.filter((s) => {
      const matchesSearch =
        s.sizeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (s.description || '').toLowerCase().includes(searchTerm.toLowerCase());

      const isSActive = s.isActive !== false;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && isSActive) ||
        (statusFilter === 'INACTIVE' && !isSActive);

      return matchesSearch && matchesStatus;
    });
  }, [cylinderSizes, searchTerm, statusFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredSizes.length / itemsPerPage) || 1;
  const paginatedSizes = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredSizes.slice(start, start + itemsPerPage);
  }, [filteredSizes, currentPage]);

  const handleOpenAdd = () => {
    setEditingSize(null);
    setSizeNameInput('');
    setDescriptionInput('');
    setIsActiveInput(true);
    setFormError(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (s: CylinderSizeModel) => {
    setEditingSize(s);
    setSizeNameInput(s.sizeName);
    setDescriptionInput(s.description || '');
    setIsActiveInput(s.isActive !== false);
    setFormError(null);
    setIsFormModalOpen(true);
  };

  const handleSaveSize = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sizeNameInput.trim();
    if (!clean) {
      setFormError('Nama ukuran / kapasitas tabung wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const performer = userProfile || { email: 'operator@cylinder.internal', uid: 'admin' };
      if (editingSize) {
        await updateCylinderSizeMaster(
          editingSize.sizeId,
          {
            sizeName: clean,
            description: descriptionInput.trim(),
            isActive: isActiveInput,
          },
          performer
        );
        showToast(`Berhasil memperbarui ukuran tabung "${clean}".`);
      } else {
        await createCylinderSizeMaster(clean, performer);
        showToast(`Berhasil menambahkan ukuran tabung baru: "${clean}".`);
      }

      if (onRefresh) onRefresh();
      setIsFormModalOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'Gagal menyimpan ukuran tabung.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!sizeToDelete) return;
    try {
      await deleteCylinderSizeMaster(sizeToDelete.sizeId);
      showToast(`Berhasil menghapus ukuran tabung "${sizeToDelete.sizeName}".`);
      if (onRefresh) onRefresh();
      setIsDeleteModalOpen(false);
      setSizeToDelete(null);
    } catch (err: any) {
      showToast(err.message || 'Gagal menghapus ukuran tabung.', 'error');
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in text-xs sm:text-sm">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-3 text-xs font-bold animate-bounce ${
            toastMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 rounded-3xl p-6 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3.5 bg-white/10 border border-white/20 rounded-2xl backdrop-blur-md text-cyan-400">
            <Scale className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-widest">
                Master Data Relasi
              </span>
              <span className="text-slate-400 text-xs">• Total: {summaryCounters.total} Ukuran</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white mt-1 tracking-tight">
              Master Ukuran & Kapasitas Tabung
            </h1>
            <p className="text-slate-300 text-xs mt-0.5">
              Kelola data master ukuran tabung yang terelasi secara otomatis ke seluruh form transaksi dan filter sistem.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto">
          <button
            onClick={onBackToDashboard}
            className="flex-1 md:flex-none px-4 py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold rounded-xl text-xs transition-all flex items-center justify-center gap-2"
          >
            <ChevronLeft className="w-4 h-4" /> Kembali
          </button>
          {canCreate && (
            <button
              onClick={handleOpenAdd}
              className="flex-1 md:flex-none px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-cyan-500/25 transition-all flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" /> Tambah Ukuran Baru
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wider">Total Ukuran Master</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{summaryCounters.total}</p>
          <span className="text-slate-400 text-[10px]">Terkoneksi database</span>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <p className="text-emerald-600 text-[11px] font-bold uppercase tracking-wider">Status Aktif</p>
          <p className="text-2xl font-black text-emerald-700 mt-1">{summaryCounters.active}</p>
          <span className="text-slate-400 text-[10px]">Tersedia di dropdown</span>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <p className="text-rose-600 text-[11px] font-bold uppercase tracking-wider">Status Nonaktif</p>
          <p className="text-2xl font-black text-rose-700 mt-1">{summaryCounters.inactive}</p>
          <span className="text-slate-400 text-[10px]">Disembunyikan dari form</span>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <p className="text-indigo-600 text-[11px] font-bold uppercase tracking-wider">Tabung Terkait</p>
          <p className="text-2xl font-black text-indigo-700 mt-1">{summaryCounters.totalCylindersAssigned}</p>
          <span className="text-slate-400 text-[10px]">Total unit tabung terdaftar</span>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari ukuran atau deskripsi..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500 font-medium"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <button
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              statusFilter === 'ALL'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua ({cylinderSizes.length})
          </button>
          <button
            onClick={() => setStatusFilter('ACTIVE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              statusFilter === 'ACTIVE'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Aktif
          </button>
          <button
            onClick={() => setStatusFilter('INACTIVE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              statusFilter === 'INACTIVE'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Nonaktif
          </button>
        </div>
      </div>

      {/* Sizes Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-extrabold text-[11px] uppercase tracking-wider">
                <th className="py-3 px-4">No</th>
                <th className="py-3 px-4">Ukuran / Kapasitas Master</th>
                <th className="py-3 px-4">Deskripsi</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Jumlah Tabung Terkait</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 text-xs">
              {paginatedSizes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                    Tidak ada data master ukuran tabung ditemukan.
                  </td>
                </tr>
              ) : (
                paginatedSizes.map((s, idx) => {
                  const isSActive = s.isActive !== false;
                  const count = sizeUsageStats[s.sizeName.trim()] || 0;
                  const itemNo = (currentPage - 1) * itemsPerPage + idx + 1;

                  return (
                    <tr key={s.sizeId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-slate-400 font-semibold">{itemNo}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 flex items-center gap-2">
                        <div className="p-1.5 bg-cyan-50 border border-cyan-200 text-cyan-600 rounded-lg">
                          <Boxes className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-mono text-sm">{s.sizeName}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{s.description || '-'}</td>
                      <td className="py-3 px-4 text-center">
                        {isSActive ? (
                          <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full text-[10px] font-extrabold">
                            AKTIF
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-rose-700 rounded-full text-[10px] font-extrabold">
                            NONAKTIF
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2.5 py-1 bg-slate-100 border border-slate-200 text-slate-800 rounded-lg font-mono font-bold text-xs">
                          {count} Unit
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          onClick={() => handleOpenEdit(s)}
                          disabled={!canUpdate}
                          className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl font-bold transition-all inline-flex items-center gap-1 disabled:opacity-50"
                          title="Edit Master Ukuran"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          onClick={() => {
                            setSizeToDelete(s);
                            setIsDeleteModalOpen(true);
                          }}
                          disabled={!canDelete}
                          className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold transition-all inline-flex items-center gap-1 disabled:opacity-50"
                          title="Hapus Master Ukuran"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">
              Menampilkan {paginatedSizes.length} dari {filteredSizes.length} ukuran master
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                disabled={currentPage === 1}
                className="p-1.5 bg-white border border-slate-200 rounded-xl text-slate-600 disabled:opacity-40 hover:bg-slate-100"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-bold text-slate-700 px-2">
                Hal {currentPage} dari {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="p-1.5 bg-white border border-slate-200 rounded-xl text-slate-600 disabled:opacity-40 hover:bg-slate-100"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Form Modal */}
      {isFormModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-white">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-cyan-50 border border-cyan-200 text-cyan-600 rounded-xl">
                  <Boxes className="w-4 h-4" />
                </div>
                <h3 className="font-extrabold text-sm text-slate-900">
                  {editingSize ? `Edit Master Ukuran: ${editingSize.sizeName}` : 'Tambah Master Ukuran Baru'}
                </h3>
              </div>
              <button
                onClick={() => setIsFormModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSize} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Nama Ukuran / Kapasitas <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: 6 m³ (40L) atau 15 kg"
                  value={sizeNameInput}
                  onChange={(e) => setSizeNameInput(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-medium focus:outline-none focus:ring-2 focus:ring-cyan-500 text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Deskripsi</label>
                <input
                  type="text"
                  placeholder="Keterangan singkat..."
                  value={descriptionInput}
                  onChange={(e) => setDescriptionInput(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-cyan-500 text-slate-900"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="isActiveCheck"
                  checked={isActiveInput}
                  onChange={(e) => setIsActiveInput(e.target.checked)}
                  className="w-4 h-4 text-cyan-600 border-slate-300 rounded focus:ring-cyan-500"
                />
                <label htmlFor="isActiveCheck" className="text-xs font-bold text-slate-700">
                  Status Aktif (Tampil di Form Transaksi)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition-all"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl text-xs shadow-md shadow-cyan-600/20 transition-all flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Check className="w-4 h-4" /> {isSubmitting ? 'Menyimpan...' : 'Simpan Master'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && sizeToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden p-6 text-center space-y-4">
            <div className="w-12 h-12 bg-rose-50 border border-rose-200 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-black text-base text-slate-900">Hapus Master Ukuran?</h3>
              <p className="text-xs text-slate-500 mt-1">
                Apakah Anda yakin ingin menghapus ukuran master <strong className="text-slate-800 font-mono">"{sizeToDelete.sizeName}"</strong>?
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setIsDeleteModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition-all"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmDelete}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs shadow-md shadow-rose-600/25 transition-all"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
