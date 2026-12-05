import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Warehouse, UserRole } from '../types';
import {
  Boxes,
  Shield,
  MapPin,
  QrCode,
  PlusCircle,
  FileText,
  User as UserIcon,
  LogIn,
  LogOut,
  Database,
  Building2,
  Lock,
  HardHat,
  ClipboardCheck,
  PackagePlus,
  PlayCircle,
  RotateCcw,
  Truck,
  History,
  Clock,
  Scale,
  TrendingUp,
  Bell,
  Sparkles,
} from 'lucide-react';

interface Props {
  onOpenManagementDashboard?: () => void;
  onOpenAddModal: () => void;
  onOpenReceiveModal?: () => void;
  onOpenIssueModal?: () => void;
  onOpenReturnModal?: () => void;
  onOpenTransferModal?: (mode?: 'DISPATCH' | 'LIST' | 'RECEIVE') => void;
  onOpenHistoryModal?: () => void;
  onOpenStockOnHandModal?: () => void;
  onOpenAgingPage?: () => void;
  onOpenReconciliation?: () => void;
  onOpenQrScanner: () => void;
  onOpenAuditLogs: () => void;
  onOpenProfile: () => void;
  onOpenNotificationCenter: () => void;
  onSeedData: () => void;
  isSeeding: boolean;
  cylinderCount: number;
  unreadNotificationCount?: number;
  onOpenAiAnalyst: () => void;
}

export const Navbar: React.FC<Props> = ({
  onOpenManagementDashboard,
  onOpenAddModal,
  onOpenReceiveModal,
  onOpenIssueModal,
  onOpenReturnModal,
  onOpenTransferModal,
  onOpenHistoryModal,
  onOpenStockOnHandModal,
  onOpenAgingPage,
  onOpenReconciliation,
  onOpenQrScanner,
  onOpenAuditLogs,
  onOpenProfile,
  onOpenNotificationCenter,
  onSeedData,
  isSeeding,
  cylinderCount,
  unreadNotificationCount,
  onOpenAiAnalyst,
}) => {
  const {
    userProfile,
    currentUser,
    currentRole,
    assignedWarehouse,
    selectedWarehouse,
    switchWarehouse,
    switchRole,
    logout,
  } = useAuth();

  const warehouses: (Warehouse | 'ALL')[] = ['ALL', 'IDMG', 'LBCT', 'SPCT'];
  const roles: UserRole[] = ['ADMIN', 'STOREMAN', 'SUPERVISOR'];

  const getRoleBadgeStyle = (role: UserRole) => {
    switch (role) {
      case 'ADMIN':
        return 'bg-rose-950 text-rose-300 border-rose-800';
      case 'SUPERVISOR':
        return 'bg-amber-950 text-amber-300 border-amber-800';
      case 'STOREMAN':
        return 'bg-cyan-950 text-cyan-300 border-cyan-800';
    }
  };

  const getRoleIcon = (role: UserRole) => {
    switch (role) {
      case 'ADMIN':
        return <Shield className="w-3.5 h-3.5 text-rose-400" />;
      case 'SUPERVISOR':
        return <ClipboardCheck className="w-3.5 h-3.5 text-amber-400" />;
      case 'STOREMAN':
        return <HardHat className="w-3.5 h-3.5 text-cyan-400" />;
    }
  };

  return (
    <header className="bg-slate-900 border-b border-slate-800 text-white sticky top-0 z-30 shadow-md">
      {/* Top Banner Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand & Logo */}
          <div
            onClick={onOpenManagementDashboard}
            className={`flex items-center gap-3 ${
              onOpenManagementDashboard ? 'cursor-pointer hover:opacity-90 transition' : ''
            }`}
            title="Kembali ke Management Dashboard"
          >
            <div className="w-10 h-10 rounded-lg bg-gradient-to-tr from-cyan-600 to-blue-500 flex items-center justify-center shadow-lg shadow-cyan-500/20 shrink-0">
              <Boxes className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base sm:text-lg tracking-wider text-slate-100">
                  CYLINDER INVENTORY
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800 font-semibold tracking-normal hidden sm:inline">
                  TRACKING SYSTEM
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Multi-Warehouse Logistics: IDMG • LBCT • SPCT
              </p>
            </div>
          </div>

          {/* Action Tools based on Role */}
          <div className="flex items-center gap-2">
            {/* Quick Management Dashboard */}
            {onOpenManagementDashboard && (
              <button
                onClick={onOpenManagementDashboard}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-950 hover:bg-cyan-900 text-cyan-300 text-xs font-semibold border border-cyan-800 transition shadow-xs"
                title="Buka Executive Management Dashboard (Semua KPI, Aging Chart, Vendor Recon, & Feeds)"
              >
                <TrendingUp className="w-4 h-4 text-cyan-400" />
                <span className="hidden sm:inline">Management Dashboard</span>
                <span className="sm:hidden">Dashboard</span>
              </button>
            )}

            {/* Quick QR Scanner (Available for all roles, especially Storeman) */}
            <button
              onClick={onOpenQrScanner}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
              title="Scan QR Code tabung menggunakan scanner barcode atau input cepat"
            >
              <QrCode className="w-4 h-4 text-cyan-400" />
              <span className="hidden md:inline">Scan QR Tabung</span>
            </button>

            {/* Notification Center Bell Button */}
            <button
              onClick={onOpenNotificationCenter}
              className="relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
              title="Buka Notification Center (Aging, Transfer Pending, Damage, Anomaly)"
            >
              <Bell className="w-4 h-4 text-amber-400" />
              <span className="hidden xl:inline">Notifikasi</span>
              {(unreadNotificationCount || 0) > 0 && (
                <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-red-600 text-white animate-pulse">
                  {unreadNotificationCount}
                </span>
              )}
            </button>

            {/* AI Cylinder Analyst Button */}
            <button
              onClick={onOpenAiAnalyst}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-950 to-blue-950 hover:from-cyan-900 hover:to-blue-900 text-cyan-200 text-xs font-semibold border border-cyan-700/60 transition shadow-sm"
              title="Tanya AI Cylinder Analyst (Gemini) mengenai aging, vendor, stock, dan pergerakan tabung"
            >
              <Sparkles className="w-4 h-4 text-cyan-400 animate-pulse" />
              <span className="hidden sm:inline">AI Analyst</span>
            </button>

            {/* Cylinder History (Available for all roles) */}
            {onOpenHistoryModal && (
              <button
                onClick={onOpenHistoryModal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-purple-300 text-xs font-medium border border-slate-700 transition"
                title="Pencarian & Riwayat Alur Perpindahan Tabung (Cylinder History)"
              >
                <History className="w-4 h-4 text-purple-400" />
                <span className="hidden xl:inline">Cylinder History</span>
              </button>
            )}

            {/* Stock on Hand Matrix & Analytics */}
            {onOpenStockOnHandModal && (
              <button
                onClick={onOpenStockOnHandModal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-medium border border-slate-700 transition"
                title="Laporan & Matriks Stock on Hand (SOH)"
              >
                <Boxes className="w-4 h-4 text-cyan-400" />
                <span className="hidden lg:inline">Stock On Hand</span>
              </button>
            )}

            {/* Aging Monitoring */}
            {onOpenAgingPage && (
              <button
                onClick={onOpenAgingPage}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-medium border border-slate-700 transition"
                title="Halaman & Laporan Aging Monitoring Tabung Gas (holdingStartDate basis)"
              >
                <Clock className="w-4 h-4 text-amber-400" />
                <span className="hidden md:inline">Aging Monitoring</span>
              </button>
            )}

            {/* Vendor Reconciliation */}
            {onOpenReconciliation && (
              <button
                onClick={onOpenReconciliation}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-purple-300 text-xs font-medium border border-slate-700 transition"
                title="Modul Rekonsiliasi Tabung Vendor (Received - Returned = Outstanding)"
              >
                <Scale className="w-4 h-4 text-purple-400" />
                <span className="hidden xl:inline">Vendor Reconciliation</span>
                <span className="xl:hidden hidden md:inline">Rekonsiliasi</span>
              </button>
            )}

            {/* Audit Log (Supervisor & Admin Only) */}
            {(currentRole === 'ADMIN' || currentRole === 'SUPERVISOR') && (
              <button
                onClick={onOpenAuditLogs}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
                title="Buka jejak audit (Audit Trail) aktivitas transaksi"
              >
                <FileText className="w-4 h-4 text-emerald-400" />
                <span className="hidden lg:inline">Audit Trail</span>
              </button>
            )}

            {/* Receive from Vendor (Storeman & Admin) */}
            {(currentRole === 'STOREMAN' || currentRole === 'ADMIN') && onOpenReceiveModal && (
              <button
                onClick={onOpenReceiveModal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-xs transition"
                title="Transaksi Penerimaan Tabung dari Vendor (Flow: Vendor → Warehouse → Cylinder)"
              >
                <PackagePlus className="w-4 h-4" />
                <span className="hidden sm:inline">Receive (Vendor)</span>
                <span className="sm:hidden">Receive</span>
              </button>
            )}

            {/* Issue to User / Field (Storeman & Admin) */}
            {(currentRole === 'STOREMAN' || currentRole === 'ADMIN') && onOpenIssueModal && (
              <button
                onClick={onOpenIssueModal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-xs transition"
                title="Transaksi Pengeluaran Tabung (Flow: Warehouse → In Use)"
              >
                <PlayCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Issue (Pemakaian)</span>
                <span className="sm:hidden">Issue</span>
              </button>
            )}

            {/* Return from In Use to Warehouse (Storeman & Admin) */}
            {(currentRole === 'STOREMAN' || currentRole === 'ADMIN') && onOpenReturnModal && (
              <button
                onClick={onOpenReturnModal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold shadow-xs transition"
                title="Transaksi Pengembalian Tabung (Flow: In Use → Warehouse)"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="hidden sm:inline">Return (Gudang)</span>
                <span className="sm:hidden">Return</span>
              </button>
            )}

            {/* Transfer Inter-Warehouse (Storeman & Admin) */}
            {(currentRole === 'STOREMAN' || currentRole === 'ADMIN') && onOpenTransferModal && (
              <button
                onClick={() => onOpenTransferModal('DISPATCH')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs transition"
                title="Modul Transfer Tabung Antar-Warehouse (IDMG, LBCT, SPCT)"
              >
                <Truck className="w-4 h-4" />
                <span className="hidden sm:inline">Transfer WH</span>
                <span className="sm:hidden">Transfer</span>
              </button>
            )}

            {/* Add Cylinder (Admin & Storeman) */}
            <button
              onClick={onOpenAddModal}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shadow-xs transition"
              title="Registrasi tabung baru ke master data"
            >
              <PlusCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Registrasi Tabung</span>
              <span className="sm:hidden">+ Tabung</span>
            </button>

            {/* Seed Demo Data if database has 0 items */}
            {cylinderCount === 0 && currentRole === 'ADMIN' && (
              <button
                onClick={onSeedData}
                disabled={isSeeding}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium shadow-sm transition animate-pulse"
                title="Muat data contoh tabung gas untuk ketiga warehouse"
              >
                <Database className="w-4 h-4" />
                <span>{isSeeding ? 'Memuat...' : 'Isi Data Contoh'}</span>
              </button>
            )}

            {/* User Profile Button & Role Tag */}
            <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
              <button
                onClick={onOpenProfile}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition text-left"
                title="Buka profil pengguna & informasi sesi"
              >
                <div className="w-6 h-6 rounded-full bg-cyan-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {userProfile?.displayName ? userProfile.displayName.charAt(0).toUpperCase() : 'U'}
                </div>
                <div className="hidden sm:block text-right">
                  <div className="text-xs font-semibold text-slate-200 truncate max-w-[110px]">
                    {userProfile?.displayName?.split(' ')[0] || 'User'}
                  </div>
                  <div className="text-[10px] text-cyan-400 font-mono flex items-center gap-1 justify-end">
                    {getRoleIcon(currentRole)}
                    <span>{currentRole}</span>
                  </div>
                </div>
              </button>

              {/* Logout Button */}
              <button
                onClick={() => logout()}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-950/60 hover:text-red-400 text-slate-400 border border-slate-700 transition"
                title="Keluar (Logout)"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Control Bar: Warehouse Context & Role Switcher */}
      <div className="bg-slate-950/90 border-t border-slate-800/80 px-4 sm:px-6 lg:px-8 py-2">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Warehouse Selector */}
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-slate-400 font-medium">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              Warehouse Filter:
            </span>
            <div className="inline-flex rounded-md shadow-xs bg-slate-900 p-0.5 border border-slate-800">
              {warehouses.map((wh) => (
                <button
                  key={wh}
                  onClick={() => switchWarehouse(wh)}
                  className={`px-3 py-1 rounded text-xs font-medium transition ${
                    selectedWarehouse === wh
                      ? 'bg-cyan-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {wh === 'ALL' ? 'Semua Warehouse' : wh}
                </button>
              ))}
            </div>
            {currentRole === 'STOREMAN' && assignedWarehouse !== 'ALL' && (
              <span className="text-[11px] text-amber-400/90 hidden md:inline ml-2">
                (Penugasan Anda: Warehouse {assignedWarehouse})
              </span>
            )}
          </div>

          {/* Role Access Simulation Switcher (Essential for evaluating role rules) */}
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 text-slate-400 font-medium">
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              Simulasi Role RBAC:
            </span>
            <div className="inline-flex rounded-md shadow-xs bg-slate-900 p-0.5 border border-slate-800">
              {roles.map((r) => (
                <button
                  key={r}
                  onClick={() => switchRole(r)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold tracking-wide transition ${
                    currentRole === r
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
