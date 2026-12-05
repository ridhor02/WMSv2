import React, { useState, useMemo } from 'react';
import {
  Boxes,
  Search,
  Plus,
  Filter,
  Eye,
  Edit,
  Trash2,
  Barcode,
  CheckCircle2,
  AlertCircle,
  Database,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { InventorySparepart } from '../../types';
import { deleteSparepart, seedInitialSpareparts } from '../../services/inventoryService';
import { useAuth } from '../../context/AuthContext';

interface MasterSparepartPageProps {
  spareparts: InventorySparepart[];
  onOpenAddModal: () => void;
  onOpenEditModal: (sparepart: InventorySparepart) => void;
  onOpenDetailModal: (sparepart: InventorySparepart) => void;
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const MasterSparepartPage: React.FC<MasterSparepartPageProps> = ({
  spareparts,
  onOpenAddModal,
  onOpenEditModal,
  onOpenDetailModal,
  onRefresh,
  showToast,
}) => {
  const { userProfile, currentRole } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [uomFilter, setUomFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [seeding, setSeeding] = useState(false);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  // Unique UOM list for filter
  const uomList = useMemo(() => {
    const set = new Set<string>();
    spareparts.forEach((s) => {
      if (s.uom) set.add(s.uom);
    });
    return Array.from(set).sort();
  }, [spareparts]);

  // Filtered spareparts
  const filteredSpareparts = useMemo(() => {
    return spareparts.filter((s) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        s.stockCode.toLowerCase().includes(q) ||
        (s.partNumber || '').toLowerCase().includes(q) ||
        (s.oemPartNumber || '').toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.brand || '').toLowerCase().includes(q);

      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && s.isActive) ||
        (statusFilter === 'INACTIVE' && !s.isActive);

      const matchUom = uomFilter === 'ALL' || s.uom === uomFilter;

      return matchQuery && matchStatus && matchUom;
    });
  }, [spareparts, searchQuery, statusFilter, uomFilter]);

  // Pagination
  const totalPages = Math.ceil(filteredSpareparts.length / itemsPerPage) || 1;
  const paginatedSpareparts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredSpareparts.slice(start, start + itemsPerPage);
  }, [filteredSpareparts, currentPage]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const count = await seedInitialSpareparts({
        uid: userProfile?.uid || 'sys-user',
        email: userProfile?.email || 'admin@warehouse.hub',
        name: userProfile?.displayName || 'Administrator',
      });
      if (count > 0) {
        showToast(`Berhasil menambahkan ${count} data contoh sparepart!`);
        onRefresh();
      } else {
        showToast('Data sparepart sudah ada, tidak perlu seed.', 'error');
      }
    } catch (err: any) {
      console.error('Seed error:', err);
      showToast(err.message || 'Gagal seed data sparepart', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleDelete = async (stockCode: string) => {
    if (!window.confirm(`Apakah Anda yakin ingin menghapus sparepart dengan Stock Code "${stockCode}"?`)) {
      return;
    }
    setDeletingCode(stockCode);
    try {
      await deleteSparepart(stockCode);
      showToast(`Sparepart ${stockCode} berhasil dihapus.`);
      onRefresh();
    } catch (err: any) {
      console.error('Delete error:', err);
      showToast(err.message || 'Gagal menghapus sparepart.', 'error');
    } finally {
      setDeletingCode(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold border border-amber-200 mb-2">
            <Boxes className="w-3.5 h-3.5 text-amber-600" />
            <span>Master Katalog Sparepart</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Master Sparepart Inventaris
          </h2>
          <p className="text-xs text-slate-500">
            Kelola data unik sparepart, nomor bagian OEM, dan konfigurasi satuan.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {spareparts.length === 0 && (
            <button
              onClick={handleSeed}
              disabled={seeding}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition flex items-center gap-2"
            >
              <Database className="w-4 h-4 text-amber-600" />
              <span>{seeding ? 'Memuat Demo...' : 'Load Data Contoh'}</span>
            </button>
          )}
          <button
            onClick={onOpenAddModal}
            className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm transition flex items-center gap-2 shadow-md shadow-amber-600/20"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Sparepart</span>
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Search Bar */}
          <div className="relative flex items-center sm:col-span-1">
            <Search className="absolute left-3.5 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari Stock Code, Part Number, Deskripsi..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            >
              <option value="ALL">Semua Status (Active & Inactive)</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Inactive Only</option>
            </select>
          </div>

          {/* UOM Filter */}
          <div>
            <select
              value={uomFilter}
              onChange={(e) => {
                setUomFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            >
              <option value="ALL">Semua UOM (Satuan)</option>
              {uomList.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Table Data */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        {paginatedSpareparts.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <Boxes className="w-12 h-12 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">Tidak ada sparepart yang ditemukan.</p>
            <p className="text-xs text-slate-500">Coba ubah kata kunci pencarian atau filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-bold bg-slate-50">
                  <th className="p-4">Stock Code</th>
                  <th className="p-4">Part Number / OEM</th>
                  <th className="p-4">Deskripsi</th>
                  <th className="p-4">Brand</th>
                  <th className="p-4">UOM</th>
                  <th className="p-4">Min Stock</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedSpareparts.map((item) => (
                  <tr key={item.stockCode} className="hover:bg-slate-50/80 transition">
                    <td className="p-4 font-mono font-bold text-amber-700">{item.stockCode}</td>
                    <td className="p-4 font-mono text-slate-600">
                      {item.partNumber || '-'}
                      {item.oemPartNumber && (
                        <span className="block text-[10px] text-slate-400">OEM: {item.oemPartNumber}</span>
                      )}
                    </td>
                    <td className="p-4 font-semibold text-slate-900 max-w-xs truncate" title={item.description}>
                      {item.description}
                    </td>
                    <td className="p-4 text-slate-600">{item.brand || '-'}</td>
                    <td className="p-4 font-mono font-bold text-slate-700">{item.uom}</td>
                    <td className="p-4 font-mono text-slate-600">{item.minStockLevel ?? 5}</td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${item.isActive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'}`}>
                        {item.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => onOpenDetailModal(item)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition"
                          title="Lihat Detail"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onOpenEditModal(item)}
                          className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 transition"
                          title="Edit Sparepart"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        {(currentRole === 'ADMIN' || currentRole === 'SUPERVISOR') && (
                          <button
                            onClick={() => handleDelete(item.stockCode)}
                            disabled={deletingCode === item.stockCode}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition disabled:opacity-50"
                            title="Hapus Sparepart"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <p className="text-xs text-slate-500 font-mono">
            Menampilkan {(currentPage - 1) * itemsPerPage + 1} - {Math.min(currentPage * itemsPerPage, filteredSpareparts.length)} dari {filteredSpareparts.length} sparepart
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition text-slate-700"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-slate-700 font-mono px-2">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition text-slate-700"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
