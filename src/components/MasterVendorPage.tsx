import React, { useState, useMemo } from 'react';
import {
  Building2,
  Plus,
  Search,
  Filter,
  Eye,
  Edit3,
  Power,
  Trash2,
  Phone,
  Mail,
  MapPin,
  FileText,
  Boxes,
  Truck,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  History,
  ShieldCheck,
  Calendar,
  X,
  RefreshCw,
  Info,
  Clock,
  Check,
} from 'lucide-react';
import { VendorModel, VendorType, VendorStatus, Cylinder, Transaction, UserRole, isCylinderReturnedToVendor } from '../types';
import { createVendor, updateVendor, toggleVendorStatus, deleteVendor } from '../services/cylinderService';
import { useAuth } from '../context/AuthContext';

interface MasterVendorPageProps {
  vendors: VendorModel[];
  cylinders: Cylinder[];
  transactions: Transaction[];
  onBackToDashboard: () => void;
  onRefresh?: () => void;
  onViewCylinderDetail?: (cylinder: Cylinder) => void;
}

export const MasterVendorPage: React.FC<MasterVendorPageProps> = ({
  vendors,
  cylinders,
  transactions,
  onBackToDashboard,
  onRefresh,
  onViewCylinderDetail,
}) => {
  const { userProfile, currentRole, hasPermission } = useAuth();

  const canCreateVendor = hasPermission('MASTER_VENDOR', 'create');
  const canUpdateVendor = hasPermission('MASTER_VENDOR', 'update');
  const canDeleteVendor = hasPermission('MASTER_VENDOR', 'delete');

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'name' | 'code' | 'outstanding' | 'createdAt'>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Modals state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorModel | null>(null);

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedVendorForDetail, setSelectedVendorForDetail] = useState<VendorModel | null>(null);
  const [detailTab, setDetailTab] = useState<'PROFILE' | 'OUTSTANDING' | 'RETURNED' | 'HISTORY'>('PROFILE');

  const [isToggleModalOpen, setIsToggleModalOpen] = useState(false);
  const [vendorToToggle, setVendorToToggle] = useState<VendorModel | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [vendorToDelete, setVendorToDelete] = useState<VendorModel | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    vendorCode: '',
    vendorName: '',
    vendorType: 'GAS SUPPLIER' as VendorType,
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    taxId: '',
    status: 'ACTIVE' as VendorStatus,
    notes: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Helper: map cylinders to vendor
  const vendorCylinderStats = useMemo(() => {
    const stats: Record<string, { outstanding: Cylinder[]; returned: Cylinder[] }> = {};

    vendors.forEach((v) => {
      stats[v.vendorId] = { outstanding: [], returned: [] };
    });

    cylinders.forEach((cyl) => {
      const vId = cyl.vendorId;
      if (vId && stats[vId]) {
        const st = (cyl.status || cyl.currentStatus || '').trim().toUpperCase();
        if (st === 'RETURNED_TO_VENDOR' || isCylinderReturnedToVendor(cyl)) {
          stats[vId].returned.push(cyl);
        } else if (['AVAILABLE', 'IN_USE', 'EMPTY', 'TRANSFER', 'VENDOR', 'INSPECTION', 'DAMAGED'].includes(st)) {
          stats[vId].outstanding.push(cyl);
        }
      }
    });

    return stats;
  }, [vendors, cylinders]);

  // Overall statistics counters
  const summaryCounters = useMemo(() => {
    const total = vendors.length;
    const active = vendors.filter((v) => v.status === 'ACTIVE' || (v.status === undefined && v.isActive !== false)).length;
    const inactive = total - active;

    let totalOutstanding = 0;
    let totalReturned = 0;
    Object.values(vendorCylinderStats).forEach((s) => {
      totalOutstanding += s.outstanding.length;
      totalReturned += s.returned.length;
    });

    return { total, active, inactive, totalOutstanding, totalReturned };
  }, [vendors, vendorCylinderStats]);

  // Filtered and sorted vendors
  const filteredVendors = useMemo(() => {
    return vendors
      .filter((v) => {
        const matchesSearch =
          (v.vendorCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (v.vendorName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (v.contactPerson || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (v.email || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (v.phone || '').toLowerCase().includes(searchTerm.toLowerCase());

        const isVActive = v.status === 'ACTIVE' || (v.status === undefined && v.isActive !== false);
        const matchesStatus =
          statusFilter === 'ALL' ||
          (statusFilter === 'ACTIVE' && isVActive) ||
          (statusFilter === 'INACTIVE' && !isVActive);

        const vType = v.vendorType || 'GAS SUPPLIER';
        const matchesType = typeFilter === 'ALL' || vType === typeFilter;

        return matchesSearch && matchesStatus && matchesType;
      })
      .sort((a, b) => {
        let diff = 0;
        if (sortBy === 'name') {
          diff = a.vendorName.localeCompare(b.vendorName);
        } else if (sortBy === 'code') {
          diff = (a.vendorCode || a.vendorId).localeCompare(b.vendorCode || b.vendorId);
        } else if (sortBy === 'outstanding') {
          const countA = vendorCylinderStats[a.vendorId]?.outstanding.length || 0;
          const countB = vendorCylinderStats[b.vendorId]?.outstanding.length || 0;
          diff = countA - countB;
        } else if (sortBy === 'createdAt') {
          diff = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
        }
        return sortDirection === 'asc' ? diff : -diff;
      });
  }, [vendors, searchTerm, statusFilter, typeFilter, sortBy, sortDirection, vendorCylinderStats]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(filteredVendors.length / itemsPerPage));
  const paginatedVendors = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredVendors.slice(start, start + itemsPerPage);
  }, [filteredVendors, currentPage, itemsPerPage]);

  const resetVendorForm = () => {
    setFormData({
      vendorCode: '',
      vendorName: '',
      vendorType: 'GAS SUPPLIER',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      taxId: '',
      status: 'ACTIVE',
      notes: '',
    });
    setEditingVendor(null);
    setFormError(null);
  };

  const handleCloseFormModal = () => {
    resetVendorForm();
    setIsFormModalOpen(false);
  };

  // Handle open add modal
  const handleOpenAddModal = () => {
    resetVendorForm();
    setIsFormModalOpen(true);
  };

  // Handle open edit modal
  const handleOpenEditModal = (vendor: VendorModel) => {
    setEditingVendor(vendor);
    setFormData({
      vendorCode: vendor.vendorCode || vendor.vendorId.replace(/^VND-/, ''),
      vendorName: vendor.vendorName,
      vendorType: vendor.vendorType || 'GAS SUPPLIER',
      contactPerson: vendor.contactPerson || '',
      phone: vendor.phone || '',
      email: vendor.email || '',
      address: vendor.address || '',
      taxId: vendor.taxId || '',
      status: vendor.status || (vendor.isActive ? 'ACTIVE' : 'INACTIVE'),
      notes: vendor.notes || '',
    });
    setFormError(null);
    setIsFormModalOpen(true);
  };

  // Handle submit form (Create or Update)
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.vendorCode.trim()) {
      setFormError('Kode Vendor (Vendor Code) wajib diisi.');
      return;
    }
    if (!formData.vendorName.trim()) {
      setFormError('Nama Vendor (Vendor Name) wajib diisi.');
      return;
    }
    if (!formData.contactPerson.trim()) {
      setFormError('Nama Contact Person / PIC wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const userParam = {
        uid: userProfile?.uid || 'sys-user',
        email: userProfile?.email || 'admin@cylinder.app',
        displayName: userProfile?.displayName || 'Administrator',
        role: currentRole,
      };

      if (editingVendor) {
        await updateVendor(editingVendor.vendorId, formData, userParam);
        showToast(`Vendor "${formData.vendorName}" berhasil diperbarui!`, 'success');
      } else {
        await createVendor(formData, userParam);
        showToast(`Vendor baru "${formData.vendorName}" berhasil didaftarkan!`, 'success');
      }

      resetVendorForm();
      setIsFormModalOpen(false);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      console.error('Error saving vendor:', err);
      setFormError(err.message || 'Gagal menyimpan vendor');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle toggle status (Soft activate / deactivate)
  const handleConfirmToggleStatus = async () => {
    if (!vendorToToggle) return;
    setIsSubmitting(true);
    try {
      const currentActive =
        vendorToToggle.status === 'ACTIVE' || (vendorToToggle.status === undefined && vendorToToggle.isActive !== false);
      const newStatus: VendorStatus = currentActive ? 'INACTIVE' : 'ACTIVE';

      await toggleVendorStatus(vendorToToggle.vendorId, newStatus, {
        uid: userProfile?.uid || 'sys-user',
        email: userProfile?.email || 'admin@cylinder.app',
        displayName: userProfile?.displayName || 'Administrator',
        role: currentRole,
      });

      showToast(
        `Status vendor "${vendorToToggle.vendorName}" berhasil diubah menjadi ${newStatus}.`,
        'success'
      );
      setIsToggleModalOpen(false);
      setVendorToToggle(null);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      console.error('Failed to toggle vendor status:', err);
      showToast(err.message || 'Gagal mengubah status vendor', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle confirm delete
  const handleConfirmDelete = async () => {
    if (!vendorToDelete) return;
    setIsSubmitting(true);
    try {
      await deleteVendor(vendorToDelete.vendorId, {
        uid: userProfile?.uid || 'sys-user',
        email: userProfile?.email || 'admin@cylinder.app',
        displayName: userProfile?.displayName || 'Administrator',
        role: currentRole,
      });

      showToast(`Vendor "${vendorToDelete.vendorName}" berhasil dihapus.`, 'success');
      setIsDeleteModalOpen(false);
      setVendorToDelete(null);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      console.error('Failed to delete vendor:', err);
      showToast(err.message || 'Gagal menghapus vendor', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Vendor Type badge color helper
  const getVendorTypeBadge = (type?: VendorType) => {
    switch (type) {
      case 'GAS SUPPLIER':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'CYLINDER SUPPLIER':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'REFILL SERVICE':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  // Transactions specific to selected vendor in detail modal
  const selectedVendorTransactions = useMemo(() => {
    if (!selectedVendorForDetail) return [];
    const vId = selectedVendorForDetail.vendorId;
    return transactions.filter(
      (tx) => tx.vendorId === vId || tx.destinationVendorId === vId || (tx as any).vendor === selectedVendorForDetail.vendorName
    );
  }, [selectedVendorForDetail, transactions]);

  return (
    <div className="space-y-6 animate-fade-in text-[#0F172A]">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 animate-fade-in">
          <div
            className={`px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-semibold text-white border ${
              toastMessage.type === 'success' ? 'bg-emerald-600 border-emerald-500' : 'bg-red-600 border-red-500'
            }`}
          >
            {toastMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
        </div>
      )}

      {/* TOP HEADER & ACTION BAR */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="p-2 bg-blue-50 text-[#2563EB] border border-blue-100 rounded-xl">
              <Building2 className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">
              MASTER DATA VENDOR
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#64748B]">
            Pengelolaan direktori mitra vendor gas & tabung, kontak PIC, dan pemantauan peredaran silinder.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {onRefresh && (
            <button
              onClick={onRefresh}
              title="Perbarui Data"
              className="px-3.5 py-2.5 bg-[#F8FAFC] hover:bg-slate-100 border border-[#CBD5E1] text-[#475569] rounded-xl text-xs font-semibold flex items-center gap-2 transition"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Refresh</span>
            </button>
          )}

          {canCreateVendor && (
            <button
              onClick={handleOpenAddModal}
              className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Vendor Baru</span>
            </button>
          )}

          <button
            onClick={onBackToDashboard}
            className="px-3.5 py-2.5 bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#475569] rounded-xl text-xs font-semibold flex items-center gap-2 transition"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Dashboard</span>
          </button>
        </div>
      </div>

      {/* SUMMARY STAT CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
        <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#64748B]">Total Vendor</span>
            <div className="p-1.5 bg-slate-100 text-[#475569] rounded-lg">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#0F172A] font-mono">{summaryCounters.total}</p>
          <span className="text-[11px] text-[#64748B]">Mitra terdaftar di sistem</span>
        </div>

        <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#64748B]">Vendor Aktif</span>
            <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-emerald-600 font-mono">{summaryCounters.active}</p>
          <span className="text-[11px] text-[#64748B]">Siap untuk transaksi</span>
        </div>

        <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#64748B]">Vendor Nonaktif</span>
            <div className="p-1.5 bg-slate-100 text-slate-500 rounded-lg">
              <XCircle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-slate-500 font-mono">{summaryCounters.inactive}</p>
          <span className="text-[11px] text-[#64748B]">Diblokir dari form baru</span>
        </div>

        <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#64748B]">Outstanding Tabung</span>
            <div className="p-1.5 bg-blue-50 text-[#2563EB] rounded-lg">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-[#2563EB] font-mono">{summaryCounters.totalOutstanding}</p>
          <span className="text-[11px] text-[#64748B]">Di gudang IDMG/LBCT/SPCT</span>
        </div>

        <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#64748B]">Total Dikembalikan</span>
            <div className="p-1.5 bg-purple-50 text-purple-600 rounded-lg">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-purple-600 font-mono">{summaryCounters.totalReturned}</p>
          <span className="text-[11px] text-[#64748B]">Status Return to Vendor</span>
        </div>
      </div>

      {/* FILTER & SEARCH CONTROL BAR */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {/* Search bar */}
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              placeholder="Cari kode vendor, nama perusahaan, PIC, email, atau no. telepon..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-4 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder-[#94A3B8] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] outline-none transition"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#0F172A]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] outline-none transition"
            >
              <option value="ALL">Semua Status (Aktif & Nonaktif)</option>
              <option value="ACTIVE">Hanya Vendor Aktif (ACTIVE)</option>
              <option value="INACTIVE">Hanya Vendor Nonaktif (INACTIVE)</option>
            </select>
          </div>

          {/* Vendor Type filter */}
          <div>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] outline-none transition"
            >
              <option value="ALL">Semua Jenis Vendor</option>
              <option value="GAS SUPPLIER">GAS SUPPLIER</option>
              <option value="CYLINDER SUPPLIER">CYLINDER SUPPLIER</option>
              <option value="REFILL SERVICE">REFILL SERVICE</option>
              <option value="OTHER">OTHER</option>
            </select>
          </div>
        </div>

        {/* Sort & Stats subrow */}
        <div className="flex flex-wrap items-center justify-between text-xs text-[#64748B] pt-2 border-t border-[#F1F5F9]">
          <div className="flex items-center gap-2">
            <span>Urutkan:</span>
            <button
              onClick={() => {
                if (sortBy === 'name') setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
                else {
                  setSortBy('name');
                  setSortDirection('asc');
                }
              }}
              className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1 transition ${
                sortBy === 'name' ? 'bg-blue-50 border-blue-200 text-[#2563EB] font-semibold' : 'border-[#CBD5E1] text-[#475569]'
              }`}
            >
              Nama Vendor {sortBy === 'name' && (sortDirection === 'asc' ? '↑' : '↓')}
            </button>
            <button
              onClick={() => {
                if (sortBy === 'code') setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
                else {
                  setSortBy('code');
                  setSortDirection('asc');
                }
              }}
              className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1 transition ${
                sortBy === 'code' ? 'bg-blue-50 border-blue-200 text-[#2563EB] font-semibold' : 'border-[#CBD5E1] text-[#475569]'
              }`}
            >
              Kode {sortBy === 'code' && (sortDirection === 'asc' ? '↑' : '↓')}
            </button>
            <button
              onClick={() => {
                if (sortBy === 'outstanding') setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
                else {
                  setSortBy('outstanding');
                  setSortDirection('desc');
                }
              }}
              className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1 transition ${
                sortBy === 'outstanding' ? 'bg-blue-50 border-blue-200 text-[#2563EB] font-semibold' : 'border-[#CBD5E1] text-[#475569]'
              }`}
            >
              Outstanding Tabung {sortBy === 'outstanding' && (sortDirection === 'asc' ? '↑' : '↓')}
            </button>
          </div>

          <div>
            Menampilkan <span className="font-semibold text-[#0F172A]">{filteredVendors.length}</span> vendor ditemukan
          </div>
        </div>
      </div>

      {/* MASTER VENDOR DATA TABLE */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F1F5F9] border-b border-[#CBD5E1] text-[#475569] font-semibold uppercase tracking-wider">
                <th className="py-3 px-4">Vendor Code</th>
                <th className="py-3 px-4">Vendor Name</th>
                <th className="py-3 px-4">Vendor Type</th>
                <th className="py-3 px-4">Contact Person</th>
                <th className="py-3 px-4">Phone / Kontak</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Outstanding Cylinder</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-[#0F172A]">
              {paginatedVendors.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#64748B]">
                    <Building2 className="w-10 h-10 mx-auto text-[#CBD5E1] mb-2" />
                    <p className="font-semibold text-[#0F172A]">Tidak ada data vendor ditemukan</p>
                    <p className="text-xs text-[#64748B] mt-1">
                      Coba ganti kata kunci pencarian atau tambah vendor baru melalui tombol di atas.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedVendors.map((vendor) => {
                  const isActive =
                    vendor.status === 'ACTIVE' || (vendor.status === undefined && vendor.isActive !== false);
                  const stats = vendorCylinderStats[vendor.vendorId] || { outstanding: [], returned: [] };
                  const code = vendor.vendorCode || vendor.vendorId.replace(/^VND-/, '');

                  return (
                    <tr
                      key={vendor.vendorId}
                      className="hover:bg-slate-50 transition-colors group"
                    >
                      {/* Vendor Code */}
                      <td className="py-3 px-4">
                        <span className="font-mono font-bold px-2.5 py-1 bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F172A] rounded-lg">
                          {code}
                        </span>
                      </td>

                      {/* Vendor Name */}
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0F172A]">{vendor.vendorName}</div>
                        {vendor.address && (
                          <div className="text-[11px] text-[#64748B] truncate max-w-xs flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0 text-[#94A3B8]" />
                            <span>{vendor.address}</span>
                          </div>
                        )}
                      </td>

                      {/* Vendor Type */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getVendorTypeBadge(
                            vendor.vendorType
                          )}`}
                        >
                          {vendor.vendorType || 'GAS SUPPLIER'}
                        </span>
                      </td>

                      {/* Contact Person */}
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">{vendor.contactPerson || '-'}</div>
                        {vendor.email && (
                          <div className="text-[11px] text-[#64748B] flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3 shrink-0 text-[#94A3B8]" />
                            <span>{vendor.email}</span>
                          </div>
                        )}
                      </td>

                      {/* Phone */}
                      <td className="py-3 px-4">
                        {vendor.phone ? (
                          <div className="font-mono text-[#475569] flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                            <span>{vendor.phone}</span>
                          </div>
                        ) : (
                          <span className="text-[#94A3B8]">-</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        {isActive ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            ACTIVE
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            INACTIVE
                          </span>
                        )}
                      </td>

                      {/* Outstanding Cylinder */}
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => {
                            setSelectedVendorForDetail(vendor);
                            setDetailTab('OUTSTANDING');
                            setIsDetailModalOpen(true);
                          }}
                          title="Klik untuk melihat daftar tabung di gudang"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#2563EB] border border-blue-200 font-mono font-bold transition"
                        >
                          <Boxes className="w-3.5 h-3.5" />
                          <span>{stats.outstanding.length}</span>
                        </button>
                      </td>

                      {/* Action buttons */}
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Detail */}
                          <button
                            onClick={() => {
                              setSelectedVendorForDetail(vendor);
                              setDetailTab('PROFILE');
                              setIsDetailModalOpen(true);
                            }}
                            title="Detail Profil & Histori Vendor"
                            className="p-1.5 text-[#475569] hover:text-[#2563EB] hover:bg-blue-50 rounded-lg border border-transparent hover:border-blue-200 transition"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Edit */}
                          <button
                            onClick={() => handleOpenEditModal(vendor)}
                            title="Edit Data Vendor"
                            className="p-1.5 text-[#475569] hover:text-[#2563EB] hover:bg-blue-50 rounded-lg border border-transparent hover:border-blue-200 transition"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          {/* Toggle Status (Soft Active / Deactive) */}
                          <button
                            onClick={() => {
                              setVendorToToggle(vendor);
                              setIsToggleModalOpen(true);
                            }}
                            title={isActive ? 'Nonaktifkan Vendor (Soft Deactivate)' : 'Aktifkan Vendor Kembali'}
                            className={`p-1.5 rounded-lg border border-transparent transition ${
                              isActive
                                ? 'text-emerald-700 hover:text-amber-700 hover:bg-amber-50 hover:border-amber-200'
                                : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200'
                            }`}
                          >
                            <Power className="w-4 h-4" />
                          </button>

                          {/* Delete (Safe check) */}
                          <button
                            onClick={() => {
                              setVendorToDelete(vendor);
                              setIsDeleteModalOpen(true);
                            }}
                            title="Hapus Vendor"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg border border-transparent hover:border-rose-200 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION FOOTER */}
        {totalPages > 1 && (
          <div className="p-4 bg-white border-t border-[#CBD5E1] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
            <div>
              Menampilkan{' '}
              <span className="font-semibold text-[#0F172A]">
                {(currentPage - 1) * itemsPerPage + 1} -{' '}
                {Math.min(currentPage * itemsPerPage, filteredVendors.length)}
              </span>{' '}
              dari <span className="font-semibold text-[#0F172A]">{filteredVendors.length}</span> vendor
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                Sebelumnya
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-8 h-8 rounded-lg text-xs font-semibold border transition ${
                    currentPage === page
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-white border-[#CBD5E1] text-[#475569] hover:bg-slate-50'
                  }`}
                >
                  {page}
                </button>
              ))}

              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                Selanjutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: TAMBAH / EDIT VENDOR */}
      {/* ========================================================================= */}
      {isFormModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
          <div className="relative w-full max-w-2xl bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden my-8">
            {/* Header */}
            <div className="flex items-center justify-between p-5 border-b border-[#E2E8F0] bg-white">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 text-[#2563EB] rounded-xl border border-blue-100">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                    {editingVendor ? 'EDIT DATA MASTER VENDOR' : 'TAMBAH MASTER VENDOR BARU'}
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    {editingVendor
                      ? `Perbarui informasi mitra vendor "${editingVendor.vendorName}"`
                      : 'Daftarkan mitra pemasok gas / silinder baru ke dalam sistem inventory'}
                  </p>
                </div>
              </div>
              <button
                onClick={handleCloseFormModal}
                className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error banner */}
            {formError && (
              <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmitForm} className="p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Vendor Code */}
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Kode Vendor (Vendor Code) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: SAMATOR, LINDE, AGI"
                    value={formData.vendorCode}
                    onChange={(e) => setFormData({ ...formData, vendorCode: e.target.value.toUpperCase() })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] font-mono uppercase outline-none transition"
                  />
                  <span className="text-[11px] text-[#64748B] mt-1 block">
                    Harus unik, huruf kapital & angka.
                  </span>
                </div>

                {/* Vendor Type */}
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Jenis Vendor (Vendor Type) <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={formData.vendorType}
                    onChange={(e) => setFormData({ ...formData, vendorType: e.target.value as VendorType })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition"
                  >
                    <option value="GAS SUPPLIER">GAS SUPPLIER (Pemasok Gas)</option>
                    <option value="CYLINDER SUPPLIER">CYLINDER SUPPLIER (Pemasok Tabung)</option>
                    <option value="REFILL SERVICE">REFILL SERVICE (Layanan Refill)</option>
                    <option value="OTHER">OTHER (Lainnya)</option>
                  </select>
                </div>
              </div>

              {/* Vendor Name */}
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Nama Resmi Vendor (Vendor Name) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: PT Samator Gas Industri Tbk"
                  value={formData.vendorName}
                  onChange={(e) => setFormData({ ...formData, vendorName: e.target.value })}
                  className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition"
                />
              </div>

              {/* PIC & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Contact Person / PIC <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Nama PIC vendor..."
                    value={formData.contactPerson}
                    onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Nomor Telepon / WhatsApp
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: +628123456789"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition font-mono"
                  />
                </div>
              </div>

              {/* Email & Tax ID */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Email Resmi
                  </label>
                  <input
                    type="email"
                    placeholder="Contoh: order@vendor.co.id"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    NPWP / Tax ID
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: 01.234.567.8-012.000"
                    value={formData.taxId}
                    onChange={(e) => setFormData({ ...formData, taxId: e.target.value })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition font-mono"
                  />
                </div>
              </div>

              {/* Address */}
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Alamat Kantor / Depo Pengisian
                </label>
                <textarea
                  rows={2}
                  placeholder="Alamat lengkap depo / pabrik vendor..."
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2 text-xs text-[#0F172A] outline-none transition resize-none"
                />
              </div>

              {/* Status & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Status Operasional
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as VendorStatus })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition font-semibold"
                  >
                    <option value="ACTIVE">ACTIVE (Aktif)</option>
                    <option value="INACTIVE">INACTIVE (Nonaktif)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                    Catatan / Syarat Khusus (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ketentuan pengembalian, standar mutu, masa sewa..."
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full bg-white border border-[#CBD5E1] focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] rounded-xl px-3.5 py-2.5 text-xs text-[#0F172A] outline-none transition"
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={handleCloseFormModal}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#475569] rounded-xl text-xs font-semibold transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center gap-2 transition disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>{editingVendor ? 'Perbarui Vendor' : 'Daftarkan Vendor'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: DETAIL VENDOR LENGKAP (PROFIL, OUTSTANDING, RETURNED, HISTORI) */}
      {/* ========================================================================= */}
      {isDetailModalOpen && selectedVendorForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
          <div className="relative w-full max-w-4xl bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden my-8">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-[#E2E8F0] bg-white">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 text-[#2563EB] rounded-xl border border-blue-100">
                  <Building2 className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-[#0F172A]">
                      {selectedVendorForDetail.vendorName}
                    </h2>
                    <span className="font-mono text-xs px-2 py-0.5 bg-[#F8FAFC] border border-[#CBD5E1] font-bold rounded">
                      {selectedVendorForDetail.vendorCode || selectedVendorForDetail.vendorId}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        selectedVendorForDetail.status === 'ACTIVE' || selectedVendorForDetail.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-300'
                      }`}
                    >
                      {selectedVendorForDetail.status || (selectedVendorForDetail.isActive ? 'ACTIVE' : 'INACTIVE')}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B]">
                    PIC: {selectedVendorForDetail.contactPerson} • {selectedVendorForDetail.phone || 'No phone'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsDetailModalOpen(false)}
                className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-[#E2E8F0] bg-white px-5 gap-2 overflow-x-auto text-xs">
              <button
                onClick={() => setDetailTab('PROFILE')}
                className={`py-3 px-3.5 font-semibold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  detailTab === 'PROFILE'
                    ? 'border-[#2563EB] text-[#2563EB] bg-blue-50/50'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <Info className="w-4 h-4" />
                <span>1. Profil & Legalitas</span>
              </button>

              <button
                onClick={() => setDetailTab('OUTSTANDING')}
                className={`py-3 px-3.5 font-semibold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  detailTab === 'OUTSTANDING'
                    ? 'border-[#2563EB] text-[#2563EB] bg-blue-50/50'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <Boxes className="w-4 h-4" />
                <span>
                  2. Outstanding Tabung di Gudang (
                  {vendorCylinderStats[selectedVendorForDetail.vendorId]?.outstanding.length || 0})
                </span>
              </button>

              <button
                onClick={() => setDetailTab('RETURNED')}
                className={`py-3 px-3.5 font-semibold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  detailTab === 'RETURNED'
                    ? 'border-[#2563EB] text-[#2563EB] bg-blue-50/50'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <Truck className="w-4 h-4" />
                <span>
                  3. Tabung Dikembalikan (
                  {vendorCylinderStats[selectedVendorForDetail.vendorId]?.returned.length || 0})
                </span>
              </button>

              <button
                onClick={() => setDetailTab('HISTORY')}
                className={`py-3 px-3.5 font-semibold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap ${
                  detailTab === 'HISTORY'
                    ? 'border-[#2563EB] text-[#2563EB] bg-blue-50/50'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <History className="w-4 h-4" />
                <span>4. Histori Transaksi ({selectedVendorTransactions.length})</span>
              </button>
            </div>

            {/* TAB CONTENT */}
            <div className="p-5 sm:p-6 max-h-[68vh] overflow-y-auto">
              {/* TAB 1: PROFIL & INFORMASI LEGAL */}
              {detailTab === 'PROFILE' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
                      <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#2563EB]" />
                        <span>Informasi Perusahaan</span>
                      </h3>

                      <div className="text-xs space-y-2">
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">Kode Vendor:</span>
                          <span className="font-mono font-bold text-[#0F172A]">
                            {selectedVendorForDetail.vendorCode || selectedVendorForDetail.vendorId}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">Nama Vendor:</span>
                          <span className="font-semibold text-[#0F172A]">
                            {selectedVendorForDetail.vendorName}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">Jenis Vendor:</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getVendorTypeBadge(
                              selectedVendorForDetail.vendorType
                            )}`}
                          >
                            {selectedVendorForDetail.vendorType || 'GAS SUPPLIER'}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">NPWP / Tax ID:</span>
                          <span className="font-mono text-[#0F172A]">
                            {selectedVendorForDetail.taxId || '-'}
                          </span>
                        </div>
                        <div className="flex justify-between py-1">
                          <span className="text-[#64748B]">Alamat:</span>
                          <span className="text-right text-[#0F172A] max-w-[200px]">
                            {selectedVendorForDetail.address || '-'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
                      <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider flex items-center gap-2">
                        <Phone className="w-4 h-4 text-[#2563EB]" />
                        <span>Kontak & Operasional</span>
                      </h3>

                      <div className="text-xs space-y-2">
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">Contact Person (PIC):</span>
                          <span className="font-semibold text-[#0F172A]">
                            {selectedVendorForDetail.contactPerson}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">Telepon:</span>
                          <span className="font-mono text-[#0F172A]">
                            {selectedVendorForDetail.phone || '-'}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">Email:</span>
                          <span className="text-[#0F172A]">{selectedVendorForDetail.email || '-'}</span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-[#E2E8F0]">
                          <span className="text-[#64748B]">Status:</span>
                          <span className="font-semibold text-emerald-700">
                            {selectedVendorForDetail.status || 'ACTIVE'}
                          </span>
                        </div>
                        <div className="flex justify-between py-1">
                          <span className="text-[#64748B]">Catatan:</span>
                          <span className="text-right text-[#0F172A] max-w-[200px]">
                            {selectedVendorForDetail.notes || '-'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Audit information */}
                  <div className="p-3 bg-slate-50 border border-[#CBD5E1] rounded-xl text-xs text-[#64748B] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      Dibuat pada:{' '}
                      <span className="font-semibold text-[#0F172A]">
                        {selectedVendorForDetail.createdAt
                          ? new Date(selectedVendorForDetail.createdAt).toLocaleString('id-ID')
                          : '-'}
                      </span>{' '}
                      oleh{' '}
                      <span className="font-semibold text-[#0F172A]">
                        {selectedVendorForDetail.createdBy || 'SYSTEM'}
                      </span>
                    </div>

                    {selectedVendorForDetail.updatedAt && (
                      <div>
                        Terakhir diubah:{' '}
                        <span className="font-semibold text-[#0F172A]">
                          {new Date(selectedVendorForDetail.updatedAt).toLocaleString('id-ID')}
                        </span>{' '}
                        oleh{' '}
                        <span className="font-semibold text-[#0F172A]">
                          {selectedVendorForDetail.updatedBy || '-'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: OUTSTANDING CYLINDERS */}
              {detailTab === 'OUTSTANDING' && (
                <div className="space-y-4">
                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-[#2563EB] flex items-center gap-2">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>
                      Daftar tabung milik vendor ini yang saat ini masih berada di armada gudang internal (IDMG / LBCT / SPCT) dengan status siap pakai atau sedang digunakan.
                    </span>
                  </div>

                  <div className="border border-[#CBD5E1] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F1F5F9] border-b border-[#CBD5E1] text-[#475569] font-semibold">
                        <tr>
                          <th className="p-3">No. Tabung</th>
                          <th className="p-3">Gas Type</th>
                          <th className="p-3">Ukuran</th>
                          <th className="p-3">Gudang</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">PIC / Lokasi Detail</th>
                          <th className="p-3 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {(vendorCylinderStats[selectedVendorForDetail.vendorId]?.outstanding || []).length === 0 ? (
                          <tr>
                            <td colSpan={7} className="p-8 text-center text-[#64748B]">
                              Tidak ada tabung outstanding untuk vendor ini.
                            </td>
                          </tr>
                        ) : (
                          (vendorCylinderStats[selectedVendorForDetail.vendorId]?.outstanding || []).map((cyl) => (
                            <tr key={cyl.cylinderId} className="hover:bg-slate-50">
                              <td className="p-3 font-mono font-bold text-[#0F172A]">
                                {cyl.cylinderNumber}
                              </td>
                              <td className="p-3 font-semibold text-[#2563EB]">{cyl.gasType}</td>
                              <td className="p-3">{cyl.cylinderSize || cyl.capacity}</td>
                              <td className="p-3 font-semibold text-[#0F172A]">{cyl.currentWarehouse}</td>
                              <td className="p-3">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  {cyl.currentStatus}
                                </span>
                              </td>
                              <td className="p-3 text-[#64748B]">
                                {cyl.currentPIC || cyl.locationDetail || '-'}
                              </td>
                              <td className="p-3 text-center">
                                {onViewCylinderDetail && (
                                  <button
                                    onClick={() => {
                                      setIsDetailModalOpen(false);
                                      onViewCylinderDetail(cyl);
                                    }}
                                    className="px-2.5 py-1 text-xs bg-white border border-[#CBD5E1] hover:border-[#2563EB] text-[#2563EB] rounded-lg transition"
                                  >
                                    Lihat Tabung
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: CYLINDERS RETURNED TO VENDOR */}
              {detailTab === 'RETURNED' && (
                <div className="space-y-4">
                  <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl text-xs text-purple-700 flex items-center gap-2">
                    <Truck className="w-4 h-4 shrink-0" />
                    <span>
                      Daftar tabung yang telah selesai digunakan dan berhasil dikembalikan langsung kepada vendor ini.
                    </span>
                  </div>

                  <div className="border border-[#CBD5E1] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F1F5F9] border-b border-[#CBD5E1] text-[#475569] font-semibold">
                        <tr>
                          <th className="p-3">No. Tabung</th>
                          <th className="p-3">Gas Type</th>
                          <th className="p-3">Gudang Pengirim</th>
                          <th className="p-3">Status Terakhir</th>
                          <th className="p-3">Tanggal Pengembalian</th>
                          <th className="p-3 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {(vendorCylinderStats[selectedVendorForDetail.vendorId]?.returned || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-[#64748B]">
                              Belum ada tabung yang dikembalikan ke vendor ini.
                            </td>
                          </tr>
                        ) : (
                          (vendorCylinderStats[selectedVendorForDetail.vendorId]?.returned || []).map((cyl) => (
                            <tr key={cyl.cylinderId} className="hover:bg-slate-50">
                              <td className="p-3 font-mono font-bold text-[#0F172A]">
                                {cyl.cylinderNumber}
                              </td>
                              <td className="p-3 font-semibold text-[#2563EB]">{cyl.gasType}</td>
                              <td className="p-3 font-semibold text-[#0F172A]">{cyl.currentWarehouse}</td>
                              <td className="p-3">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                  {cyl.currentStatus}
                                </span>
                              </td>
                              <td className="p-3 text-[#64748B]">
                                {cyl.lastMovementDate
                                  ? new Date(cyl.lastMovementDate).toLocaleDateString('id-ID')
                                  : '-'}
                              </td>
                              <td className="p-3 text-center">
                                {onViewCylinderDetail && (
                                  <button
                                    onClick={() => {
                                      setIsDetailModalOpen(false);
                                      onViewCylinderDetail(cyl);
                                    }}
                                    className="px-2.5 py-1 text-xs bg-white border border-[#CBD5E1] hover:border-[#2563EB] text-[#2563EB] rounded-lg transition"
                                  >
                                    Lihat Detail
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 4: TRANSACTION HISTORY */}
              {detailTab === 'HISTORY' && (
                <div className="space-y-4">
                  <div className="border border-[#CBD5E1] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F1F5F9] border-b border-[#CBD5E1] text-[#475569] font-semibold">
                        <tr>
                          <th className="p-3">Waktu Transaksi</th>
                          <th className="p-3">Jenis Transaksi</th>
                          <th className="p-3">No. Tabung</th>
                          <th className="p-3">No. Dokumen / Surat Jalan</th>
                          <th className="p-3">Gudang</th>
                          <th className="p-3">PIC / Operator</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {selectedVendorTransactions.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-[#64748B]">
                              Belum ada catatan histori transaksi dengan vendor ini.
                            </td>
                          </tr>
                        ) : (
                          selectedVendorTransactions.map((tx) => (
                            <tr key={tx.transactionId} className="hover:bg-slate-50">
                              <td className="p-3 font-mono text-[#475569]">
                                {new Date(tx.transactionDate || tx.createdAt || 0).toLocaleString('id-ID', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </td>
                              <td className="p-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    tx.transactionType === 'RECEIVE'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : tx.transactionType === 'RETURN_TO_VENDOR'
                                      ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                                  }`}
                                >
                                  {tx.transactionType}
                                </span>
                              </td>
                              <td className="p-3 font-mono font-bold text-[#0F172A]">
                                {tx.cylinderNumber}
                              </td>
                              <td className="p-3 font-mono text-[#0F172A]">
                                {tx.deliveryNoteNumber || tx.documentNumber || '-'}
                              </td>
                              <td className="p-3 font-semibold text-[#0F172A]">
                                {tx.toWarehouse || tx.fromWarehouse || tx.sourceWarehouse || '-'}
                              </td>
                              <td className="p-3 text-[#64748B]">{tx.PIC || tx.createdBy || '-'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between p-4 bg-slate-50 border-t border-[#E2E8F0]">
              <button
                onClick={() => {
                  setIsDetailModalOpen(false);
                  handleOpenEditModal(selectedVendorForDetail);
                }}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-[#CBD5E1] text-[#2563EB] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Vendor Ini</span>
              </button>

              <button
                onClick={() => setIsDetailModalOpen(false)}
                className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: TOGGLE STATUS (SOFT DEACTIVATION / ACTIVATION) */}
      {/* ========================================================================= */}
      {isToggleModalOpen && vendorToToggle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs animate-fade-in">
          <div className="relative w-full max-w-md bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl p-6 text-center">
            <div
              className={`w-12 h-12 rounded-2xl mx-auto mb-4 flex items-center justify-center border ${
                vendorToToggle.status === 'ACTIVE' || (vendorToToggle.status === undefined && vendorToToggle.isActive !== false)
                  ? 'bg-amber-50 text-amber-600 border-amber-200'
                  : 'bg-emerald-50 text-emerald-600 border-emerald-200'
              }`}
            >
              <Power className="w-6 h-6" />
            </div>

            <h3 className="text-base font-bold text-[#0F172A] mb-2">
              {vendorToToggle.status === 'ACTIVE' || (vendorToToggle.status === undefined && vendorToToggle.isActive !== false)
                ? 'Nonaktifkan Vendor?'
                : 'Aktifkan Kembali Vendor?'}
            </h3>

            <p className="text-xs text-[#64748B] mb-5 leading-relaxed">
              {vendorToToggle.status === 'ACTIVE' || (vendorToToggle.status === undefined && vendorToToggle.isActive !== false)
                ? `Vendor "${vendorToToggle.vendorName}" akan dinonaktifkan (INACTIVE). Vendor ini tidak akan bisa dipilih untuk transaksi penerimaan atau pengembalian baru, namun seluruh histori tabung tetap tersimpan aman.`
                : `Vendor "${vendorToToggle.vendorName}" akan diaktifkan kembali (ACTIVE) dan dapat dipilih pada transaksi Receive from Vendor dan Return to Vendor.`}
            </p>

            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => setIsToggleModalOpen(false)}
                disabled={isSubmitting}
                className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#475569] rounded-xl text-xs font-semibold transition"
              >
                Batal
              </button>

              <button
                onClick={handleConfirmToggleStatus}
                disabled={isSubmitting}
                className={`px-5 py-2.5 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center gap-2 transition ${
                  vendorToToggle.status === 'ACTIVE' || (vendorToToggle.status === undefined && vendorToToggle.isActive !== false)
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <span>
                    {vendorToToggle.status === 'ACTIVE' || (vendorToToggle.status === undefined && vendorToToggle.isActive !== false)
                      ? 'Ya, Nonaktifkan'
                      : 'Ya, Aktifkan'}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: HAPUS VENDOR (CEK KEAMANAN INTEGRITAS TRANSAKSI) */}
      {/* ========================================================================= */}
      {isDeleteModalOpen && vendorToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs animate-fade-in">
          <div className="relative w-full max-w-md bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl p-6 text-center">
            <div className="w-12 h-12 rounded-2xl mx-auto mb-4 flex items-center justify-center bg-rose-50 text-rose-600 border border-rose-200">
              <Trash2 className="w-6 h-6" />
            </div>

            <h3 className="text-base font-bold text-[#0F172A] mb-2">Hapus Vendor Permanen?</h3>

            {/* Check if has existing records */}
            {(vendorCylinderStats[vendorToDelete.vendorId]?.outstanding.length || 0) > 0 ||
            (vendorCylinderStats[vendorToDelete.vendorId]?.returned.length || 0) > 0 ? (
              <div className="space-y-4">
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 text-left space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Penghapusan Tidak Diizinkan</span>
                  </p>
                  <p>
                    Vendor <strong>"{vendorToDelete.vendorName}"</strong> memiliki{' '}
                    <strong>
                      {(vendorCylinderStats[vendorToDelete.vendorId]?.outstanding.length || 0) +
                        (vendorCylinderStats[vendorToDelete.vendorId]?.returned.length || 0)}
                    </strong>{' '}
                    data tabung atau histori transaksi terkait.
                  </p>
                  <p className="text-[11px] text-amber-700">
                    Sesuai kepatuhan audit inventory, vendor yang memiliki histori tidak dapat dihapus secara permanen. Gunakan fitur <strong>Nonaktifkan (Soft Deactivate)</strong>.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-3">
                  <button
                    onClick={() => setIsDeleteModalOpen(false)}
                    className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#475569] rounded-xl text-xs font-semibold transition"
                  >
                    Tutup
                  </button>
                  <button
                    onClick={() => {
                      setIsDeleteModalOpen(false);
                      setVendorToToggle(vendorToDelete);
                      setIsToggleModalOpen(true);
                    }}
                    className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold transition"
                  >
                    Nonaktifkan Saja
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Apakah Anda yakin ingin menghapus vendor <strong>"{vendorToDelete.vendorName}"</strong> secara permanen?
                  Vendor ini belum memiliki histori transaksi dan data tabung.
                </p>

                <div className="flex items-center justify-center gap-3">
                  <button
                    onClick={() => setIsDeleteModalOpen(false)}
                    disabled={isSubmitting}
                    className="px-4 py-2.5 bg-white hover:bg-slate-50 border border-[#CBD5E1] text-[#475569] rounded-xl text-xs font-semibold transition"
                  >
                    Batal
                  </button>
                  <button
                    onClick={handleConfirmDelete}
                    disabled={isSubmitting}
                    className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center gap-2 transition"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Menghapus...</span>
                      </>
                    ) : (
                      <span>Hapus Permanen</span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
