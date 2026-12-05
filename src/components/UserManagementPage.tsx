import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  getDocs,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
  query,
  where,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { generateSalt, hashPasswordWebCrypto } from '../lib/authCrypto';
import { executeAdminPasswordReset } from '../services/adminAuthService';
import { useAuth } from '../context/AuthContext';
import { UserProfile, UserRole, Warehouse, UserAccountStatus, AuditLog } from '../types';
import { removeUndefinedRecursively } from '../services/auditService';
import { canUserAccessModuleSelection } from '../lib/permissions';
import { UserAccessControlModal } from './UserAccessControlModal';
import {
  Users,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  HardHat,
  MapPin,
  Edit,
  Save,
  X,
  AlertTriangle,
  UserCheck,
  UserPlus,
  Filter,
  RefreshCw,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  UserX,
  Check,
  Sliders,
} from 'lucide-react';

export const UserManagementPage: React.FC = () => {
  const { userProfile, currentRole } = useAuth();
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'ACTIVE' | 'SUSPENDED'>('ALL');

  // Modal State 1: Create User Modal
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [newAuthMode, setNewAuthMode] = useState<'GOOGLE_EMAIL' | 'EMAIL_PASSWORD'>('EMAIL_PASSWORD');
  const [newEmail, setNewEmail] = useState<string>('');
  const [newDisplayName, setNewDisplayName] = useState<string>('');
  const [newUsername, setNewUsername] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [showNewPassword, setShowNewPassword] = useState<boolean>(false);
  const [newRole, setNewRole] = useState<UserRole>('STOREMAN');
  const [newWarehouse, setNewWarehouse] = useState<Warehouse | 'ALL'>('IDMG');
  const [newStatus, setNewStatus] = useState<UserAccountStatus>('ACTIVE');
  const [newForcePasswordChange, setNewForcePasswordChange] = useState<boolean>(false);
  const [newAllowModuleSelection, setNewAllowModuleSelection] = useState<boolean>(false);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Modal State 2: Edit User Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('STOREMAN');
  const [editWarehouse, setEditWarehouse] = useState<Warehouse | 'ALL'>('IDMG');
  const [editStatus, setEditStatus] = useState<UserAccountStatus>('ACTIVE');
  const [editForcePasswordChange, setEditForcePasswordChange] = useState<boolean>(false);
  const [editAllowModuleSelection, setEditAllowModuleSelection] = useState<boolean>(false);
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Modal State 3: Reset Password Modal
  const [resetTargetUser, setResetTargetUser] = useState<UserProfile | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState<string>('');
  const [showResetPasswordVal, setShowResetPasswordVal] = useState<boolean>(false);
  const [resetForceChange, setResetForceChange] = useState<boolean>(true);
  const [isResettingPass, setIsResettingPass] = useState<boolean>(false);
  const [resetPassError, setResetPassError] = useState<string | null>(null);

  // Modal State 4: Granular Access Control Modal
  const [permissionTargetUser, setPermissionTargetUser] = useState<UserProfile | null>(null);

  const fetchUsers = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list: UserProfile[] = [];
      snap.forEach((d) => {
        list.push({ ...d.data(), uid: d.id } as UserProfile);
      });
      // Sort by createdAt descending
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setUsersList(list);
    } catch (err: any) {
      console.error('Error fetching users list:', err);
      setError('Gagal memuat daftar pengguna dari basis data: ' + (err.message || String(err)));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const filteredUsers = useMemo(() => {
    return usersList.filter((u) => {
      const matchSearch =
        u.displayName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.uid?.toLowerCase().includes(searchTerm.toLowerCase());

      let matchStatus = true;
      if (statusFilter === 'PENDING') {
        matchStatus = u.status === 'PENDING_APPROVAL' || u.status === 'PENDING_EMAIL_VERIFICATION';
      } else if (statusFilter === 'ACTIVE') {
        matchStatus = u.status === 'ACTIVE' || (!u.status && u.isActive === true);
      } else if (statusFilter === 'SUSPENDED') {
        matchStatus = u.status === 'SUSPENDED' || u.status === 'REJECTED' || u.isActive === false;
      }

      return matchSearch && matchStatus;
    });
  }, [usersList, searchTerm, statusFilter]);

  // Open Create User Modal
  const handleOpenCreateModal = () => {
    setNewAuthMode('EMAIL_PASSWORD');
    setNewEmail('');
    setNewDisplayName('');
    setNewUsername('');
    setNewPassword('');
    setShowNewPassword(false);
    setNewRole('STOREMAN');
    setNewWarehouse('IDMG');
    setNewStatus('ACTIVE');
    setNewForcePasswordChange(true);
    setCreateError(null);
    setShowCreateModal(true);
  };

  // Submit Create User (Original Salted Hash in Firestore users & usernames)
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;

    const normUsername = newUsername.trim().toLowerCase().replace(/\s+/g, '_');
    const cleanEmailInput = newEmail.trim().toLowerCase();

    if (!newDisplayName.trim()) {
      setCreateError('Nama lengkap wajib diisi.');
      return;
    }
    if (!normUsername || normUsername.length < 3) {
      setCreateError('Username minimal 3 karakter.');
      return;
    }
    if (!/^[a-zA-Z0-9_\-]+$/.test(normUsername)) {
      setCreateError('Username hanya boleh berisi huruf, angka, garis bawah (_), dan tanda hubung (-).');
      return;
    }

    if (newAuthMode === 'GOOGLE_EMAIL') {
      if (!cleanEmailInput || !cleanEmailInput.includes('@')) {
        setCreateError('Alamat email Google resmi wajib diisi untuk metode Login Google.');
        return;
      }
    } else {
      if (!newPassword || newPassword.length < 6) {
        setCreateError('Password minimal 6 karakter.');
        return;
      }
    }

    // Check duplicate username or email locally
    const isDupLocal = usersList.some((u) => u.username?.toLowerCase() === normUsername);
    if (isDupLocal) {
      setCreateError(`Username '${normUsername}' sudah digunakan. Gunakan username lain.`);
      return;
    }

    const targetEmail =
      newAuthMode === 'GOOGLE_EMAIL'
        ? cleanEmailInput
        : cleanEmailInput && cleanEmailInput.includes('@')
        ? cleanEmailInput
        : `${normUsername}@cylinder.internal`;

    const isDupEmailLocal = usersList.some((u) => u.email?.toLowerCase() === targetEmail);
    if (isDupEmailLocal) {
      setCreateError(`Email '${targetEmail}' sudah terdaftar pada sistem.`);
      return;
    }

    setIsCreating(true);
    setCreateError(null);

    const nowIso = new Date().toISOString();

    try {
      // 1. Check duplicate username & email in Firestore
      const snapCheck = await getDocs(query(collection(db, 'users'), where('username', '==', normUsername)));
      if (!snapCheck.empty) {
        setCreateError(`Username '${normUsername}' sudah terdaftar dalam sistem.`);
        setIsCreating(false);
        return;
      }
      const snapEmailCheck = await getDocs(query(collection(db, 'users'), where('email', '==', targetEmail)));
      if (!snapEmailCheck.empty) {
        setCreateError(`Email '${targetEmail}' sudah terdaftar dalam sistem.`);
        setIsCreating(false);
        return;
      }

      // 2. Generate UID and salted Web Crypto SHA-256 password hash
      const createdUid = `usr_${normUsername}_${Date.now()}`;
      const passwordSalt = newPassword ? generateSalt() : undefined;
      const passwordHash =
        newPassword && passwordSalt ? await hashPasswordWebCrypto(newPassword, passwordSalt) : undefined;

      // 3. Prepare UserProfile document
      const newProfile: UserProfile = removeUndefinedRecursively({
        uid: createdUid,
        username: normUsername,
        email: targetEmail,
        displayName: newDisplayName.trim(),
        role: newRole,
        assignedWarehouse: newWarehouse,
        status: newStatus,
        emailVerified: true,
        isActive: newStatus === 'ACTIVE',
        requirePasswordChange: newAuthMode === 'EMAIL_PASSWORD' ? newForcePasswordChange : false,
        passwordHash,
        passwordSalt,
        allowModuleSelection: newAllowModuleSelection,
        permissions: newAllowModuleSelection ? { MODULE_SELECTION: ['view'] } : {},
        createdAt: nowIso,
        createdBy: userProfile.username || userProfile.displayName || userProfile.email,
        createdByUid: auth.currentUser?.uid || userProfile.uid,
        lastLoginAt: null,
      }) as UserProfile;

      // 4. Batch write user doc, username doc, and audit log
      const auditId = `AUD-USR-CREATE-${Date.now().toString().slice(-6)}`;
      const auditLog: AuditLog = {
        logId: auditId,
        action: 'USER_CREATED_BY_ADMIN',
        module: 'USER_MANAGEMENT',
        entityType: 'USER',
        entityId: createdUid,
        details: {
          createdUsername: normUsername,
          createdEmail: targetEmail,
          authMode: newAuthMode,
          createdFullName: newDisplayName.trim(),
          role: newRole,
          assignedWarehouse: newWarehouse,
          status: newStatus,
          createdByAdmin: userProfile.username || userProfile.email,
          allowModuleSelection: newAllowModuleSelection,
        },
        performedBy: userProfile.displayName || userProfile.username || userProfile.email,
        performedByUid: auth.currentUser?.uid || userProfile.uid,
        timestamp: nowIso,
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', createdUid), newProfile);
      batch.set(doc(db, 'usernames', normUsername), {
        uid: createdUid,
        username: normUsername,
        createdAt: nowIso,
      });
      batch.set(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));
      await batch.commit();

      setSuccessMsg(
        newAuthMode === 'GOOGLE_EMAIL'
          ? `Akun pengguna '${normUsername}' (${targetEmail}) berhasil didaftarkan. Pengguna dapat langsung login dengan Google Sign-In menggunakan email tersebut.`
          : `Akun pengguna Firebase '${normUsername}' (${targetEmail}) berhasil dibuat oleh Admin.`
      );
      setNewEmail('');
      setNewDisplayName('');
      setNewUsername('');
      setNewPassword('');
      setShowNewPassword(false);
      setNewRole('STOREMAN');
      setNewWarehouse('IDMG');
      setNewStatus('ACTIVE');
      setNewForcePasswordChange(false);
      setNewAllowModuleSelection(false);
      setCreateError(null);
      setShowCreateModal(false);
      await fetchUsers();
    } catch (err: any) {
      console.error('Error creating user by admin:', err);
      setCreateError('Gagal membuat akun pengguna: ' + (err.message || String(err)));
    } finally {
      setIsCreating(false);
    }
  };

  // Open Edit User Modal
  const handleOpenEditModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditRole(u.role || 'STOREMAN');
    setEditWarehouse(u.assignedWarehouse || 'IDMG');
    setEditStatus(u.status || (u.isActive ? 'ACTIVE' : 'PENDING_APPROVAL'));
    setEditForcePasswordChange(Boolean(u.requirePasswordChange));
    setEditAllowModuleSelection(
      u.allowModuleSelection !== undefined
        ? Boolean(u.allowModuleSelection)
        : canUserAccessModuleSelection(u)
    );
    setShowConfirmModal(false);
  };

  // Save Edit User Profile & Status
  const handleSaveUserPermissions = async () => {
    if (!editingUser || !userProfile) return;

    // Protection: Last Admin Account Protection
    const activeAdmins = usersList.filter(
      (u) => u.role === 'ADMIN' && (u.status === 'ACTIVE' || (!u.status && u.isActive !== false))
    );
    const isLastAdmin = activeAdmins.length <= 1 && activeAdmins.some((u) => u.uid === editingUser.uid);

    if (isLastAdmin && (editRole !== 'ADMIN' || editStatus !== 'ACTIVE')) {
      setError(
        'Tindakan Ditolak: Akun ini adalah Administrator aktif terakhir pada sistem. Akun Administrator terakhir tidak dapat dinonaktifkan atau diubah perannya.'
      );
      setShowConfirmModal(false);
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);

    const nowIso = new Date().toISOString();
    const userDocRef = doc(db, 'users', editingUser.uid);

    const isNewActive = editStatus === 'ACTIVE';

    const updatedPermissions = { ...(editingUser.permissions || {}) };
    if (editAllowModuleSelection) {
      updatedPermissions['MODULE_SELECTION'] = ['view'];
    } else {
      delete updatedPermissions['MODULE_SELECTION'];
    }

    const updatedProfile: Partial<UserProfile> = {
      role: editRole,
      assignedWarehouse: editWarehouse,
      status: editStatus,
      isActive: isNewActive,
      allowModuleSelection: editAllowModuleSelection,
      permissions: updatedPermissions,
      requirePasswordChange: editForcePasswordChange,
      updatedAt: nowIso,
      updatedBy: userProfile.username || userProfile.displayName || userProfile.email,
      ...(editStatus === 'ACTIVE' && editingUser.status !== 'ACTIVE'
        ? { approvedBy: userProfile.username || userProfile.email, approvedAt: nowIso }
        : {}),
    };

    // Audit log
    const auditId = `AUD-USR-${Date.now().toString().slice(-6)}`;
    const auditLog: AuditLog = {
      logId: auditId,
      action: 'USER_PERMISSIONS_UPDATED',
      module: 'USER_MANAGEMENT',
      entityType: 'USER',
      entityId: editingUser.uid,
      oldValue: {
        role: editingUser.role,
        assignedWarehouse: editingUser.assignedWarehouse,
        status: editingUser.status || (editingUser.isActive ? 'ACTIVE' : 'PENDING'),
        allowModuleSelection: editingUser.allowModuleSelection,
      },
      newValue: {
        role: editRole,
        assignedWarehouse: editWarehouse,
        status: editStatus,
        forcePasswordChange: editForcePasswordChange,
        allowModuleSelection: editAllowModuleSelection,
      },
      details: {
        targetUsername: editingUser.username || editingUser.email,
        targetUserUid: editingUser.uid,
        previousRole: editingUser.role,
        newRole: editRole,
        previousWarehouse: editingUser.assignedWarehouse,
        newWarehouse: editWarehouse,
        previousStatus: editingUser.status || (editingUser.isActive ? 'ACTIVE' : 'PENDING'),
        newStatus: editStatus,
        forcePasswordChange: editForcePasswordChange,
        allowModuleSelection: editAllowModuleSelection,
      },
      performedBy: userProfile.displayName || userProfile.username || userProfile.email,
      performedByUid: userProfile.uid,
      timestamp: nowIso,
    };

    try {
      const batch = writeBatch(db);
      batch.update(userDocRef, updatedProfile);
      batch.set(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));
      await batch.commit();

      setSuccessMsg(
        `Hak akses pengguna ${editingUser.username || editingUser.email} berhasil diperbarui (Role: ${editRole}, Warehouse: ${editWarehouse}, Status: ${editStatus}).`
      );
      setEditingUser(null);
      setShowConfirmModal(false);
      await fetchUsers();
    } catch (err: any) {
      console.error('Error updating user permissions:', err);
      setError('Gagal memperbarui hak akses pengguna: ' + (err.message || String(err)));
    } finally {
      setIsSaving(false);
    }
  };

  // Open Reset Password Modal
  const handleOpenResetModal = (u: UserProfile) => {
    setResetTargetUser(u);
    setResetPasswordVal('');
    setShowResetPasswordVal(false);
    setResetForceChange(true);
    setResetPassError(null);
  };

  // Submit Admin Reset Password
  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser) {
      setResetPassError('Error: User target tidak ditemukan.');
      return;
    }

    if (!userProfile) {
      setResetPassError('Akses Ditolak: Sesi Admin tidak valid atau tidak terautentikasi.');
      return;
    }

    if (!resetPasswordVal || resetPasswordVal.length < 6) {
      setResetPassError('Password baru minimal 6 karakter.');
      return;
    }

    setIsResettingPass(true);
    setResetPassError(null);

    try {
      const res = await executeAdminPasswordReset({
        performingAdmin: userProfile,
        targetUid: resetTargetUser.uid,
        newPasswordVal: resetPasswordVal,
        forcePasswordChangeOnNextLogin: resetForceChange,
      });

      if (res.success) {
        setSuccessMsg(res.message);
        setResetPasswordVal('');
        setShowResetPasswordVal(false);
        setResetForceChange(true);
        setResetPassError(null);
        setResetTargetUser(null);
        await fetchUsers();
      } else {
        setResetPassError(res.message || 'Gagal mereset password.');
      }
    } catch (err: any) {
      console.error('Error resetting password by admin:', err);
      setResetPassError('Terjadi kesalahan sistem saat mereset password: ' + (err.message || String(err)));
    } finally {
      setIsResettingPass(false);
    }
  };

  const activeCount = usersList.filter((u) => u.status === 'ACTIVE' || (!u.status && u.isActive)).length;
  const suspendedCount = usersList.filter((u) => u.status === 'SUSPENDED' || u.status === 'REJECTED' || u.isActive === false).length;
  const pendingCount = usersList.filter((u) => u.status === 'PENDING_APPROVAL').length;

  if (currentRole !== 'ADMIN') {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center text-red-600 mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-red-900">Akses Terbatas — Khusus Administrator</h2>
          <p className="text-xs text-red-700 max-w-md mx-auto">
            Halaman Manajemen Pengguna (RBAC) hanya dapat diakses oleh akun berkewenangan ADMIN. Anda tidak memiliki izin untuk mengelola profil pengguna lain.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 border border-[#E2E8F0] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-black text-[#0F172A] tracking-tight">
                Manajemen Pengguna & Hak Akses (RBAC)
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Otorisasi Terpusat • Pendaftaran Username • Hak Akses Warehouse IDMG, LBCT, & SPCT
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchUsers}
            disabled={isLoading}
            className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-[#334155] rounded-xl text-xs font-bold transition flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
          <button
            onClick={handleOpenCreateModal}
            className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md shadow-blue-600/20 transition flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>Tambah Pengguna Baru</span>
          </button>
        </div>
      </div>

      {/* Alert Messages */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 font-bold text-xs">✕</button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-600 hover:text-emerald-800 font-bold text-xs">✕</button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#64748B]">Total Akun Aktif</p>
            <p className="text-2xl font-black text-[#0F172A] mt-0.5">{activeCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#64748B]">Akun Dinonaktifkan</p>
            <p className="text-2xl font-black text-rose-600 mt-0.5">{suspendedCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
            <UserX className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-[#64748B]">Menunggu Persetujuan</p>
            <p className="text-2xl font-black text-amber-600 mt-0.5">{pendingCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-2xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama, username, atau UID..."
            className="w-full pl-10 pr-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-[#64748B] shrink-0" />
          <span className="text-xs font-bold text-[#64748B] shrink-0">Filter Status:</span>
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-medium focus:outline-none focus:border-[#2563EB]"
          >
            <option value="ALL">Semua Status</option>
            <option value="ACTIVE">Aktif (Active)</option>
            <option value="SUSPENDED">Nonaktif (Suspended)</option>
            <option value="PENDING">Pending Approval</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                <th className="py-3.5 px-4">Pengguna / Username</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Scope Warehouse</th>
                <th className="py-3.5 px-4">Status Akun</th>
                <th className="py-3.5 px-4">Waktu Pembuatan / Oleh</th>
                <th className="py-3.5 px-4">Login Terakhir</th>
                <th className="py-3.5 px-4 text-right">Aksi Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#64748B]">
                    <div className="flex items-center justify-center gap-2.5">
                      <div className="w-4 h-4 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
                      <span>Memuat daftar pengguna dari Firestore...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#64748B]">
                    Tidak ditemukan data pengguna yang sesuai dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isUserActive = u.status === 'ACTIVE' || (!u.status && u.isActive === true);
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/80 transition">
                      {/* Name & Username */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-[#2563EB] font-bold flex items-center justify-center shrink-0 uppercase text-xs">
                            {u.displayName ? u.displayName.slice(0, 2) : 'US'}
                          </div>
                          <div>
                            <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                              <span>{u.displayName || 'Pengguna Operasional'}</span>
                              {u.requirePasswordChange && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-mono">
                                  Wajib Ganti Password
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B] font-mono flex items-center gap-1 mt-0.5">
                              <span>@{u.username || u.uid.slice(0, 10)}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Role & Pilihan Modul Info */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold font-mono border ${
                                u.role === 'ADMIN'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : u.role === 'SUPERVISOR'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}
                            >
                              {u.role === 'ADMIN' ? <Shield className="w-3 h-3" /> : u.role === 'SUPERVISOR' ? <ShieldCheck className="w-3 h-3" /> : <HardHat className="w-3 h-3" />}
                              <span>{u.role}</span>
                            </span>
                          </div>
                          <div>
                            {canUserAccessModuleSelection(u) ? (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded" title="Pengguna dapat memilih modul (Warehouse Hub) setelah login">
                                <span>Pilihan Modul: Aktif</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded" title="Setelah login langsung masuk Cylinder Management tanpa pilihan modul">
                                <span>Langsung Cylinder</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Warehouse */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-[#0F172A] border border-slate-200 text-[10px] font-bold font-mono">
                          <MapPin className="w-3 h-3 text-[#2563EB]" />
                          <span>{u.assignedWarehouse || 'IDMG'}</span>
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        {isUserActive ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>AKTIF</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                            <XCircle className="w-3 h-3" />
                            <span>NONAKTIF</span>
                          </span>
                        )}
                      </td>

                      {/* Created Date / By */}
                      <td className="py-3.5 px-4 text-[11px] text-[#64748B]">
                        <div className="font-mono">
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                        </div>
                        {u.createdBy && (
                          <div className="text-[10px] text-[#94A3B8]">
                            Oleh: <strong className="text-[#334155]">{u.createdBy}</strong>
                          </div>
                        )}
                      </td>

                      {/* Last Login */}
                      <td className="py-3.5 px-4 text-[11px] text-[#64748B] font-mono">
                        {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Belum Login'}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setPermissionTargetUser(u)}
                          className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition inline-flex items-center gap-1 shadow-xs"
                          title="Pengaturan Hak Akses Checklist Granular"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                          <span>Hak Akses</span>
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(u)}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#334155] rounded-lg text-xs font-bold transition inline-flex items-center gap-1 border border-slate-200"
                          title="Edit Role, Warehouse & Status"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>Edit Profil</span>
                        </button>
                        <button
                          onClick={() => handleOpenResetModal(u)}
                          className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded-lg text-xs font-bold transition inline-flex items-center gap-1"
                          title="Reset Password Pengguna"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                          <span>Reset Pass</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: Create New User Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E2E8F0] space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">Tambah Pengguna Baru</h3>
                  <p className="text-xs text-[#64748B]">Pendaftaran Username & Hak Akses Terkontrol Admin</p>
                </div>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#64748B] flex items-center justify-center transition"
              >
                ✕
              </button>
            </div>

            {createError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-4">
              {/* Firebase Auth Method Selector */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setNewAuthMode('GOOGLE_EMAIL')}
                  className={`py-2 px-3 rounded-lg text-[11px] font-bold transition ${
                    newAuthMode === 'GOOGLE_EMAIL'
                      ? 'bg-white text-[#2563EB] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Akun Google (Email)
                </button>
                <button
                  type="button"
                  onClick={() => setNewAuthMode('EMAIL_PASSWORD')}
                  className={`py-2 px-3 rounded-lg text-[11px] font-bold transition ${
                    newAuthMode === 'EMAIL_PASSWORD'
                      ? 'bg-white text-[#2563EB] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Email & Password Firebase
                </button>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Nama Lengkap Pengguna <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="Contoh: Ahmad Hidayat"
                  className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {/* Username */}
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Username Unik <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                  placeholder="Contoh: storeman_idmg"
                  className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-mono focus:outline-none focus:border-[#2563EB]"
                />
                <p className="text-[10px] text-[#64748B] mt-1">
                  Username bersifat unik (huruf kecil, tanpa spasi).
                </p>
              </div>

              {/* Email Input */}
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  {newAuthMode === 'GOOGLE_EMAIL' ? (
                    <>
                      Email Akun Google <span className="text-red-500">*</span>
                    </>
                  ) : (
                    'Email Login Firebase (Opsional)'
                  )}
                </label>
                <input
                  type="email"
                  required={newAuthMode === 'GOOGLE_EMAIL'}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={
                    newAuthMode === 'GOOGLE_EMAIL'
                      ? 'contoh: operator@gmail.com'
                      : 'Kosongkan untuk <username>@cylinder.internal'
                  }
                  className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {/* Password Awal (Only for EMAIL_PASSWORD mode) */}
              {newAuthMode === 'EMAIL_PASSWORD' && (
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Password Awal <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#94A3B8] hover:text-[#334155]"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Role & Warehouse Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">Role Pengguna</label>
                  <select
                    value={newRole}
                    onChange={(e: any) => setNewRole(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-medium focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="STOREMAN">STOREMAN</option>
                    <option value="SUPERVISOR">SUPERVISOR</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">Assigned Warehouse</label>
                  <select
                    value={newWarehouse}
                    onChange={(e: any) => setNewWarehouse(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-medium focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="IDMG">IDMG</option>
                    <option value="LBCT">LBCT</option>
                    <option value="SPCT">SPCT</option>
                    <option value="ALL">ALL (Semua Warehouse)</option>
                  </select>
                </div>
              </div>

              {/* Account Status & Force Change Password */}
              <div className="space-y-2 pt-1 border-t border-[#F1F5F9]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#0F172A]">Status Akun Awal</label>
                  <select
                    value={newStatus}
                    onChange={(e: any) => setNewStatus(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-xs font-bold text-[#0F172A]"
                  >
                    <option value="ACTIVE">AKTIF (Active)</option>
                    <option value="SUSPENDED">NONAKTIF (Suspended)</option>
                    <option value="PENDING_APPROVAL">PENDING APPROVAL</option>
                  </select>
                </div>

                {newAuthMode === 'EMAIL_PASSWORD' && (
                  <label className="flex items-center gap-2.5 text-xs text-[#334155] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={newForcePasswordChange}
                      onChange={(e) => setNewForcePasswordChange(e.target.checked)}
                      className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB]"
                    />
                    <span>Wajibkan pengguna mengganti password saat login pertama kali</span>
                  </label>
                )}

                {/* Hak Akses Pilihan Modul */}
                <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-xl space-y-1">
                  <label className="flex items-center gap-2.5 text-xs text-[#0F172A] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newAllowModuleSelection}
                      onChange={(e) => setNewAllowModuleSelection(e.target.checked)}
                      className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB]"
                    />
                    <span>Izinkan Pilihan Modul (Warehouse Hub Landing)</span>
                  </label>
                  <p className="text-[11px] text-[#64748B] pl-6.5">
                    {newAllowModuleSelection
                      ? 'Aktif: Setelah login pengguna dapat memilih modul (Cylinder Management atau Kartu Stock).'
                      : 'Nonaktif: Setelah login pengguna langsung masuk ke Cylinder Management tanpa pilihan modul.'}
                  </p>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#334155] border border-[#CBD5E1] rounded-xl text-xs font-bold transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow transition"
                >
                  {isCreating ? 'Mendaftarkan Akun...' : 'Buat Akun Pengguna'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E2E8F0] space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
                  <Edit className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">Edit Hak Akses Pengguna</h3>
                  <p className="text-xs text-[#64748B]">@{editingUser.username || editingUser.email}</p>
                </div>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#64748B] flex items-center justify-center transition"
              >
                ✕
              </button>
            </div>

            {!showConfirmModal ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">Role Operasional</label>
                  <select
                    value={editRole}
                    onChange={(e: any) => setEditRole(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-medium focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="STOREMAN">STOREMAN (Petugas Gudang Operasional)</option>
                    <option value="SUPERVISOR">SUPERVISOR (Pengawas & Approval)</option>
                    <option value="ADMIN">ADMIN (Administrator Sistem Utama)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">Cakupan Warehouse Allowed</label>
                  <select
                    value={editWarehouse}
                    onChange={(e: any) => setEditWarehouse(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-medium focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="IDMG">IDMG (Warehouse IDMG)</option>
                    <option value="LBCT">LBCT (Warehouse LBCT)</option>
                    <option value="SPCT">SPCT (Warehouse SPCT)</option>
                    <option value="ALL">ALL (Akses Multi-Warehouse)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">Status Akun</label>
                  <select
                    value={editStatus}
                    onChange={(e: any) => setEditStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="ACTIVE">AKTIF (Dapat Melakukan Transaksi)</option>
                    <option value="SUSPENDED">NONAKTIF (Ditolak Masuk & Transaksi)</option>
                    <option value="PENDING_APPROVAL">PENDING APPROVAL</option>
                  </select>
                </div>

                <label className="flex items-center gap-2.5 text-xs text-[#334155] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={editForcePasswordChange}
                    onChange={(e) => setEditForcePasswordChange(e.target.checked)}
                    className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB]"
                  />
                  <span>Wajibkan pengguna mengganti password saat login berikutnya</span>
                </label>

                {/* Hak Akses Pilihan Modul */}
                <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-xl space-y-1">
                  <label className="flex items-center gap-2.5 text-xs text-[#0F172A] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editAllowModuleSelection}
                      onChange={(e) => setEditAllowModuleSelection(e.target.checked)}
                      className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB]"
                    />
                    <span>Izinkan Pilihan Modul (Warehouse Hub Landing)</span>
                  </label>
                  <p className="text-[11px] text-[#64748B] pl-6.5">
                    {editAllowModuleSelection
                      ? 'Aktif: Setelah login pengguna dapat memilih modul (Cylinder Management atau Kartu Stock).'
                      : 'Nonaktif: Setelah login pengguna langsung masuk ke Cylinder Management tanpa pilihan modul.'}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#F1F5F9]">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#334155] border border-[#CBD5E1] rounded-xl text-xs font-bold transition"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(true)}
                    className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow transition"
                  >
                    Lanjutkan Konfirmasi
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-xs">
                  <div className="font-bold text-amber-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Konfirmasi Perubahan Hak Akses Pengguna
                  </div>
                  <p className="text-amber-800">
                    Anda akan memperbarui konfigurasi otorisasi pengguna pada basis data Firestore:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 font-mono text-[11px] text-amber-900">
                    <li>Role Baru: <strong className="text-[#0F172A]">{editRole}</strong></li>
                    <li>Warehouse Scope: <strong className="text-[#0F172A]">{editWarehouse}</strong></li>
                    <li>Status Akun: <strong className="text-[#0F172A]">{editStatus}</strong></li>
                  </ul>
                  <p className="text-[11px] text-amber-700 pt-1">
                    Tindakan ini akan dicatat ke dalam audit trail bersama identitas Admin ({userProfile?.email || 'Admin'}).
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(false)}
                    disabled={isSaving}
                    className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#334155] border border-[#CBD5E1] rounded-xl text-xs font-bold transition"
                  >
                    Kembali
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveUserPermissions}
                    disabled={isSaving}
                    className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2"
                  >
                    {isSaving ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <span>Simpan Perubahan Resmi</span>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: Reset Password Modal */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E2E8F0] space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">Reset Password Akun</h3>
                  <p className="text-xs text-[#64748B]">
                    Pengguna: <strong className="text-[#0F172A]">@{resetTargetUser.username || resetTargetUser.displayName}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setResetTargetUser(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#64748B] flex items-center justify-center transition"
              >
                ✕
              </button>
            </div>

            {resetPassError && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{resetPassError}</span>
              </div>
            )}

            <form onSubmit={handleResetUserPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-1">
                  Password Baru <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showResetPasswordVal ? 'text' : 'password'}
                    required
                    value={resetPasswordVal}
                    onChange={(e) => setResetPasswordVal(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPasswordVal(!showResetPasswordVal)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#94A3B8] hover:text-[#334155]"
                  >
                    {showResetPasswordVal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#334155] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={resetForceChange}
                  onChange={(e) => setResetForceChange(e.target.checked)}
                  className="w-4 h-4 text-[#2563EB] rounded border-[#CBD5E1] focus:ring-[#2563EB]"
                />
                <span>Wajibkan pengguna mengganti password saat login pertama kali</span>
              </label>

              <div className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl text-[11px] text-[#64748B]">
                Pemberitahuan: Nilai password baru tidak akan pernah dicatat dalam plaintext di database maupun audit trail.
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#F1F5F9]">
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#334155] border border-[#CBD5E1] rounded-xl text-xs font-bold transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isResettingPass}
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow transition"
                >
                  {isResettingPass ? 'Memproses Reset...' : 'Konfirmasi Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Granular Access Control Modal */}
      {userProfile && (
        <UserAccessControlModal
          isOpen={Boolean(permissionTargetUser)}
          onClose={() => setPermissionTargetUser(null)}
          targetUser={permissionTargetUser}
          usersList={usersList}
          performingAdmin={userProfile}
          onSuccess={(msg) => {
            setSuccessMsg(msg);
            fetchUsers();
          }}
        />
      )}
    </div>
  );
};
