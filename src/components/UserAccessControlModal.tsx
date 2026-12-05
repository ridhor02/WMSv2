import React, { useState, useEffect, useMemo } from 'react';
import {
  doc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  UserProfile,
  PermissionAction,
  UserPermissions,
  AuditLog,
} from '../types';
import {
  APP_MENU_DEFINITIONS,
  getDefaultPermissionsForRole,
} from '../lib/permissions';
import { removeUndefinedRecursively } from '../services/auditService';
import {
  ShieldCheck,
  ShieldAlert,
  CheckSquare,
  Square,
  Copy,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  X,
  Search,
  Filter,
  Save,
  Lock,
  User,
  Sliders,
  Layers,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  targetUser: UserProfile | null;
  usersList: UserProfile[];
  performingAdmin: UserProfile;
  onSuccess: (msg: string) => void;
}

const ACTION_LABELS: Record<PermissionAction, { label: string; desc: string; color: string }> = {
  view: { label: 'View (Melihat)', desc: 'Melihat data & halaman', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  create: { label: 'Create (Tambah)', desc: 'Membuat data & transaksi baru', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  update: { label: 'Update (Ubah)', desc: 'Mengedit data & status', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  delete: { label: 'Delete (Hapus)', desc: 'Menghapus data master', color: 'bg-red-50 text-red-700 border-red-200' },
  export: { label: 'Export (Ekspor)', desc: 'Mengunduh laporan Excel', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  approve: { label: 'Approve (Setujui)', desc: 'Menyetujui transaksi / approval', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  cancel: { label: 'Cancel (Batalkan)', desc: 'Membatalkan transaksi', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  manage: { label: 'Manage (Kelola)', desc: 'Mengelola hak akses & konfigurasi', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
};

export const UserAccessControlModal: React.FC<Props> = ({
  isOpen,
  onClose,
  targetUser,
  usersList,
  performingAdmin,
  onSuccess,
}) => {
  const [draftPermissions, setDraftPermissions] = useState<UserPermissions>({});
  const [copySourceUserId, setCopySourceUserId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Initialize draft permissions when target user changes
  useEffect(() => {
    if (targetUser) {
      if (targetUser.permissions && Object.keys(targetUser.permissions).length > 0) {
        const perms: UserPermissions = JSON.parse(JSON.stringify(targetUser.permissions));
        if (targetUser.allowModuleSelection !== undefined) {
          if (targetUser.allowModuleSelection) {
            perms['MODULE_SELECTION'] = ['view'];
          } else {
            delete perms['MODULE_SELECTION'];
          }
        }
        setDraftPermissions(perms);
      } else {
        const defaultPerms = getDefaultPermissionsForRole(targetUser.role);
        const perms: UserPermissions = JSON.parse(JSON.stringify(defaultPerms));
        if (targetUser.allowModuleSelection !== undefined) {
          if (targetUser.allowModuleSelection) {
            perms['MODULE_SELECTION'] = ['view'];
          } else {
            delete perms['MODULE_SELECTION'];
          }
        }
        setDraftPermissions(perms);
      }
      setErrorMsg(null);
      setShowConfirmModal(false);
      setSearchTerm('');
      setSelectedCategory('ALL');
      setCopySourceUserId('');
    }
  }, [targetUser]);

  // Check if target user is the last active admin on the system
  const isLastActiveAdmin = useMemo(() => {
    if (!targetUser || targetUser.role !== 'ADMIN') return false;
    const activeAdmins = usersList.filter(
      (u) => u.role === 'ADMIN' && (u.status === 'ACTIVE' || (!u.status && u.isActive !== false))
    );
    return activeAdmins.length <= 1 && activeAdmins.some((u) => u.uid === targetUser.uid);
  }, [targetUser, usersList]);

  if (!isOpen || !targetUser) return null;

  // Filter menus based on search term & category filter
  const filteredMenus = APP_MENU_DEFINITIONS.filter((m) => {
    const matchSearch =
      m.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchCat = selectedCategory === 'ALL' || m.category === selectedCategory;
    return matchSearch && matchCat;
  });

  // Toggle single action for a menu
  const handleToggleAction = (menuId: string, action: PermissionAction) => {
    setDraftPermissions((prev) => {
      const currentActions = prev[menuId] || [];
      const hasAct = currentActions.includes(action);
      const updatedActions = hasAct
        ? currentActions.filter((a) => a !== action)
        : [...currentActions, action];

      return {
        ...prev,
        [menuId]: updatedActions,
      };
    });
  };

  // Toggle all available actions for a specific menu
  const handleToggleMenuAll = (menuId: string, availableActions: PermissionAction[]) => {
    setDraftPermissions((prev) => {
      const currentActions = prev[menuId] || [];
      const isAllChecked = availableActions.every((a) => currentActions.includes(a));

      return {
        ...prev,
        [menuId]: isAllChecked ? [] : [...availableActions],
      };
    });
  };

  // Check if all available actions across ALL menus are enabled
  const isAllMenusGranted = APP_MENU_DEFINITIONS.every((menu) => {
    const currentActions = draftPermissions[menu.id] || [];
    return menu.availableActions.every((a) => currentActions.includes(a));
  });

  // Toggle ALL actions across ALL menus
  const handleToggleSelectAllMenus = () => {
    if (isAllMenusGranted) {
      setDraftPermissions({});
    } else {
      const fullPerms: UserPermissions = {};
      APP_MENU_DEFINITIONS.forEach((menu) => {
        fullPerms[menu.id] = [...menu.availableActions];
      });
      setDraftPermissions(fullPerms);
    }
  };

  // Enable all access
  const handleEnableAllAccess = () => {
    const fullPerms: UserPermissions = {};
    APP_MENU_DEFINITIONS.forEach((menu) => {
      fullPerms[menu.id] = [...menu.availableActions];
    });
    setDraftPermissions(fullPerms);
  };

  // Clear all access
  const handleClearAllAccess = () => {
    if (isLastActiveAdmin) {
      setErrorMsg('Perhatian: Akun ini adalah Administrator aktif terakhir. Akses kelola tidak dapat dikosongkan total.');
      return;
    }
    setDraftPermissions({});
  };

  // Copy access from another user
  const handleCopyAccess = () => {
    if (!copySourceUserId) return;
    const sourceUser = usersList.find((u) => u.uid === copySourceUserId);
    if (!sourceUser) return;

    let sourcePerms: UserPermissions = {};
    if (sourceUser.permissions && Object.keys(sourceUser.permissions).length > 0) {
      sourcePerms = JSON.parse(JSON.stringify(sourceUser.permissions));
    } else {
      sourcePerms = getDefaultPermissionsForRole(sourceUser.role);
    }

    setDraftPermissions(sourcePerms);
    setErrorMsg(`Hak akses berhasil disalin dari pengguna @${sourceUser.username || sourceUser.displayName}.`);
  };

  // Save changes handler
  const handleSavePermissions = async () => {
    if (!targetUser) return;

    // Safety validation for last active admin
    if (isLastActiveAdmin) {
      const userMgmtPerms = draftPermissions['USER_MANAGEMENT'] || [];
      const settingsPerms = draftPermissions['SETTINGS'] || [];
      if (!userMgmtPerms.includes('view') || !userMgmtPerms.includes('manage')) {
        setErrorMsg('Akses Ditolak: Administrator terakhir wajib mempertahankan izin Pengelolaan User & Sistem.');
        setShowConfirmModal(false);
        return;
      }
    }

    setIsSaving(true);
    setErrorMsg(null);

    const nowIso = new Date().toISOString();
    const userDocRef = doc(db, 'users', targetUser.uid);

    const auditId = `AUD-PERM-${Date.now().toString().slice(-6)}`;
    const auditLog: AuditLog = {
      logId: auditId,
      action: 'USER_GRANULAR_PERMISSIONS_UPDATED',
      module: 'USER_MANAGEMENT',
      entityType: 'USER',
      entityId: targetUser.uid,
      details: {
        targetUsername: targetUser.username || targetUser.email,
        targetUserUid: targetUser.uid,
        targetRole: targetUser.role,
        targetWarehouse: targetUser.assignedWarehouse,
        performingAdmin: performingAdmin.username || performingAdmin.email,
        permissionsBefore: targetUser.permissions || getDefaultPermissionsForRole(targetUser.role),
        permissionsAfter: draftPermissions,
      },
      performedBy: performingAdmin.displayName || performingAdmin.username || performingAdmin.email,
      performedByUid: performingAdmin.uid,
      timestamp: nowIso,
    };

    try {
      const allowModSelection = Boolean(draftPermissions['MODULE_SELECTION']?.includes('view'));
      const batch = writeBatch(db);
      batch.update(userDocRef, {
        permissions: draftPermissions,
        allowModuleSelection: allowModSelection,
        updatedAt: nowIso,
        updatedBy: performingAdmin.username || performingAdmin.email,
      });
      batch.set(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));
      await batch.commit();

      onSuccess(
        `Hak akses granular untuk pengguna @${targetUser.username || targetUser.displayName} berhasil diperbarui.`
      );
      setIsSaving(false);
      onClose();
    } catch (err: any) {
      console.error('Error saving granular permissions:', err);
      setErrorMsg('Gagal menyimpan hak akses: ' + (err.message || String(err)));
      setIsSaving(false);
    }
  };

  // Calculate total granted actions count
  const totalGrantedActionsCount = Object.values(draftPermissions).reduce(
    (sum, actions) => sum + actions.length,
    0
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[#E2E8F0] overflow-hidden animate-in fade-in zoom-in duration-200">
        
        {/* Modal Header */}
        <div className="p-5 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-tight">
                  Pengaturan Hak Akses Granular Menu & Aksi
                </h2>
                {isLastActiveAdmin && (
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">
                    Last Admin (Protected)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                <span>Pengguna: <strong className="text-white">@{targetUser.username || targetUser.displayName}</strong></span>
                <span>•</span>
                <span>Role: <strong className="text-blue-300">{targetUser.role}</strong></span>
                <span>•</span>
                <span>Warehouse: <strong className="text-emerald-300">{targetUser.assignedWarehouse}</strong></span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status / Error Banner */}
        {errorMsg && (
          <div className="p-3.5 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs font-medium flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button onClick={() => setErrorMsg(null)} className="text-amber-600 font-bold hover:underline text-[11px]">
              Tutup
            </button>
          </div>
        )}

        {/* Quick Toolbar */}
        <div className="p-4 bg-slate-50 border-b border-[#E2E8F0] shrink-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Master Select All Checkbox */}
            <label className="flex items-center gap-2 text-xs font-bold text-[#0F172A] cursor-pointer bg-white px-3 py-2 rounded-xl border border-[#CBD5E1] hover:bg-slate-50 transition shadow-xs">
              <input
                type="checkbox"
                checked={isAllMenusGranted}
                onChange={handleToggleSelectAllMenus}
                className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB]"
              />
              <span>Pilih Semua Menu & Aksi</span>
            </label>

            {/* Quick Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleEnableAllAccess}
                className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Aktifkan Semua Akses</span>
              </button>

              <button
                type="button"
                onClick={handleClearAllAccess}
                className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Hapus Semua Akses</span>
              </button>
            </div>
          </div>

          {/* Copy From User & Search Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
            {/* Copy From Other User */}
            <div className="sm:col-span-7 flex items-center gap-2">
              <div className="relative flex-1">
                <select
                  value={copySourceUserId}
                  onChange={(e) => setCopySourceUserId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="">-- Salin Hak Akses Dari Pengguna Lain --</option>
                  {usersList
                    .filter((u) => u.uid !== targetUser.uid)
                    .map((u) => (
                      <option key={u.uid} value={u.uid}>
                        @{u.username || u.email} ({u.displayName}) [{u.role}]
                      </option>
                    ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleCopyAccess}
                disabled={!copySourceUserId}
                className="px-3 py-2 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 text-[#2563EB] border border-blue-200 rounded-xl text-xs font-bold transition flex items-center gap-1 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin</span>
              </button>
            </div>

            {/* Filter & Search */}
            <div className="sm:col-span-5 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="text"
                  placeholder="Cari menu..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-2.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-medium focus:outline-none focus:border-[#2563EB]"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="OVERVIEW">Overview</option>
                <option value="INVENTORY">Inventory</option>
                <option value="TRANSACTIONS">Transactions</option>
                <option value="MANAGEMENT">Management</option>
                <option value="REPORTS">Reports</option>
                <option value="SYSTEM">System</option>
              </select>
            </div>
          </div>
        </div>

        {/* Menu Checklist Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar bg-[#F8FAFC]">
          {/* Highlighted Banner: Hak Akses Pilihan Modul */}
          <div className="bg-white rounded-2xl border border-blue-200 p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-gradient-to-r from-blue-50/60 to-indigo-50/40">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  draftPermissions['MODULE_SELECTION']?.includes('view')
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-200 text-slate-500'
                }`}
              >
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-xs font-bold text-slate-900">Hak Akses Pilihan Modul (Warehouse Hub Landing)</h4>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                      draftPermissions['MODULE_SELECTION']?.includes('view')
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-slate-100 text-slate-600 border-slate-300'
                    }`}
                  >
                    {draftPermissions['MODULE_SELECTION']?.includes('view')
                      ? 'AKTIF (Bisa Pilih Modul)'
                      : 'NONAKTIF (Langsung Masuk Cylinder)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  {draftPermissions['MODULE_SELECTION']?.includes('view')
                    ? 'Setelah login, pengguna diarahkan ke layar Warehouse Hub untuk memilih modul Cylinder Management atau Kartu Stock & Barcode.'
                    : 'Setelah login, pengguna langsung diarahkan masuk ke Cylinder Management tanpa ada pilihan modul atau tombol kembali ke Hub.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleToggleAction('MODULE_SELECTION', 'view')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition shrink-0 flex items-center gap-1.5 shadow-xs ${
                draftPermissions['MODULE_SELECTION']?.includes('view')
                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {draftPermissions['MODULE_SELECTION']?.includes('view')
                ? 'Nonaktifkan Pilihan Modul'
                : 'Aktifkan Pilihan Modul'}
            </button>
          </div>
          {filteredMenus.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              Tidak ada menu yang sesuai dengan kata kunci pencarian.
            </div>
          ) : (
            filteredMenus.map((menu) => {
              const activeActions = draftPermissions[menu.id] || [];
              const isAllMenuActionsChecked = menu.availableActions.every((a) =>
                activeActions.includes(a)
              );
              const isPartialChecked =
                activeActions.length > 0 && !isAllMenuActionsChecked;

              return (
                <div
                  key={menu.id}
                  className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden transition hover:border-blue-300"
                >
                  {/* Menu Title Row */}
                  <div className="px-4 py-3 bg-slate-50 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isAllMenuActionsChecked}
                          ref={(input) => {
                            if (input) input.indeterminate = isPartialChecked;
                          }}
                          onChange={() =>
                            handleToggleMenuAll(menu.id, menu.availableActions)
                          }
                          className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB]"
                        />
                        <span className="font-extrabold text-xs text-[#0F172A]">
                          {menu.label}
                        </span>
                      </label>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 text-[#475569] font-bold">
                        {menu.category}
                      </span>
                    </div>

                    <div className="text-[11px] font-medium text-[#64748B]">
                      <span className="font-bold text-[#2563EB]">{activeActions.length}</span> dari {menu.availableActions.length} aksi diizinkan
                    </div>
                  </div>

                  {/* Actions Checkboxes */}
                  <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white">
                    {menu.availableActions.map((action) => {
                      const isChecked = activeActions.includes(action);
                      const info = ACTION_LABELS[action];

                      return (
                        <label
                          key={action}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition cursor-pointer ${
                            isChecked
                              ? `${info.color} shadow-2xs`
                              : 'bg-white border-[#E2E8F0] text-[#64748B] hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleAction(menu.id, action)}
                            className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB] mt-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              {info.label}
                            </div>
                            <p className="text-[10px] opacity-80 leading-tight mt-0.5">
                              {info.desc}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-white border-t border-[#E2E8F0] flex items-center justify-between shrink-0">
          <div className="text-xs text-[#64748B]">
            Total Akses Aktif: <strong className="text-[#2563EB]">{totalGrantedActionsCount}</strong> Aksi Granular
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-slate-50 text-[#334155] border border-[#CBD5E1] rounded-xl text-xs font-bold transition"
            >
              Batalkan
            </button>

            <button
              type="button"
              onClick={() => setShowConfirmModal(true)}
              className="px-5 py-2 bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-600/20 transition flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Perubahan</span>
            </button>
          </div>
        </div>

        {/* Confirmation Overlay Modal */}
        {showConfirmModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E2E8F0] space-y-4 animate-in fade-in zoom-in duration-200">
              <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">Konfirmasi Hak Akses Granular</h3>
                  <p className="text-xs text-[#64748B]">Pengguna: @{targetUser.username || targetUser.displayName}</p>
                </div>
              </div>

              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-xs text-amber-900">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Pembaruan Otorisasi Keamanan
                </p>
                <p>
                  Perubahan konfigurasi checklist permission akan segera diperbarui secara real-time pada basis data Firestore dan sesi aktif pengguna:
                </p>
                <ul className="list-disc pl-4 space-y-1 font-mono text-[11px]">
                  <li>Target User: @{targetUser.username || targetUser.displayName}</li>
                  <li>Total Aksi Diizinkan: {totalGrantedActionsCount} Aksi Granular</li>
                  <li>Admin Pelaksana: {performingAdmin.username || performingAdmin.displayName}</li>
                </ul>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  disabled={isSaving}
                  className="px-4 py-2 bg-white hover:bg-slate-50 text-[#334155] border border-[#CBD5E1] rounded-xl text-xs font-bold transition"
                >
                  Kembali Edit
                </button>

                <button
                  type="button"
                  onClick={handleSavePermissions}
                  disabled={isSaving}
                  className="px-5 py-2 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2"
                >
                  {isSaving ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Konfirmasi & Simpan</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
