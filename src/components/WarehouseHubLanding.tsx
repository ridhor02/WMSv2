import React from 'react';
import {
  Boxes,
  Barcode,
  ArrowRight,
  Shield,
  HardHat,
  ClipboardCheck,
  Building2,
  Sparkles,
  Layers,
  CheckCircle2,
  Clock,
  LogOut,
} from 'lucide-react';
import { UserProfile, UserRole, Warehouse } from '../types';

interface WarehouseHubLandingProps {
  userProfile: UserProfile | null;
  currentRole: UserRole;
  assignedWarehouse: Warehouse | 'ALL';
  onSelectModule: (module: 'CYLINDER' | 'INVENTORY' | 'INVENTORY_COMING_SOON') => void;
  onLogout: () => void;
}

export const WarehouseHubLanding: React.FC<WarehouseHubLandingProps> = ({
  userProfile,
  currentRole,
  assignedWarehouse,
  onSelectModule,
  onLogout,
}) => {
  const getRoleBadgeStyle = (role: UserRole) => {
    switch (role) {
      case 'ADMIN':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'SUPERVISOR':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'STOREMAN':
        return 'bg-blue-50 text-blue-700 border-blue-200';
    }
  };

  const getRoleIcon = (role: UserRole) => {
    switch (role) {
      case 'ADMIN':
        return <Shield className="w-3.5 h-3.5 text-rose-600" />;
      case 'SUPERVISOR':
        return <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" />;
      case 'STOREMAN':
        return <HardHat className="w-3.5 h-3.5 text-blue-600" />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col font-sans">
      {/* Top Hub Navigation Bar */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 sm:px-8 py-4 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-md shadow-blue-600/20">
            <Boxes className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
              Warehouse Hub
            </h1>
            <p className="text-xs text-[#64748B]">
              Unified Enterprise Warehouse & Fleet Management Platform
            </p>
          </div>
        </div>

        {/* User profile info & logout */}
        <div className="flex items-center gap-3">
          {userProfile && (
            <div className="hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                {userProfile.displayName ? userProfile.displayName.charAt(0).toUpperCase() : 'U'}
              </span>
              <div className="text-left">
                <p className="text-xs font-bold text-slate-800 leading-tight">
                  {userProfile.displayName || userProfile.email}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${getRoleBadgeStyle(currentRole)}`}>
                    {getRoleIcon(currentRole)}
                    {currentRole}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Wh: {assignedWarehouse}
                  </span>
                </div>
              </div>
            </div>
          )}
          <button
            onClick={onLogout}
            className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition flex items-center gap-1.5 text-xs font-semibold"
            title="Keluar Sesi"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden md:inline">Keluar</span>
          </button>
        </div>
      </header>

      {/* Main Hub Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        {/* Welcome Banner */}
        <div className="bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-900 rounded-3xl p-6 sm:p-10 text-white shadow-xl relative overflow-hidden">
          <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-10 pointer-events-none flex items-center justify-end pr-10">
            <Boxes className="w-64 h-64 text-white" />
          </div>
          <div className="relative z-10 max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/30 border border-blue-400/30 text-blue-200 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-blue-300" />
              <span>Selamat Datang di Portal Warehouse Hub</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
              Pilih Modul Operasional Gudang
            </h2>
            <p className="text-sm sm:text-base text-blue-100 font-normal leading-relaxed">
              Kelola armada tabung gas bertekanan tinggi secara real-time atau akses sistem inventaris sparepart dan barcode terpusat dalam satu sesi autentikasi yang aman.
            </p>
          </div>
        </div>

        {/* Module Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Card 1: Cylinder Management (Active) */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between group relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-blue-600" />
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-110 transition duration-300 shadow-inner">
                  <Boxes className="w-7 h-7" />
                </div>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Aktif & Siap Digunakan
                </span>
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-black text-slate-900 group-hover:text-blue-600 transition">
                  Cylinder Management
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Sistem pelacakan armada tabung gas multi-gudang (IDMG, LBCT, SPCT). Meliputi transaksi Penerimaan, Pengeluaran, Pengembalian, Transfer Antar Gudang, Pengembalian Vendor (RTV), Aging Monitoring, dan Audit Trail.
                </p>
              </div>
            </div>
            <div className="pt-6 mt-6 border-t border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Layers className="w-4 h-4 text-blue-600" />
                <span>Manajemen Fleet & Compliance</span>
              </div>
              <button
                onClick={() => onSelectModule('CYLINDER')}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm transition flex items-center gap-2 shadow-md shadow-blue-600/20 group-hover:translate-x-1"
              >
                <span>Buka Modul</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Card 2: Kartu Stock & Barcode (Coming Soon) */}
          <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between group relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-amber-500" />
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center group-hover:scale-110 transition duration-300 shadow-inner">
                  <Barcode className="w-7 h-7" />
                </div>
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />
                  Aktif (Stage 2)
                </span>
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-black text-slate-900 group-hover:text-amber-600 transition">
                  Kartu Stock & Barcode
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Modul inventaris terpusat untuk sparepart dan suku cadang. Menyediakan Master Sparepart CRUD, validasi stock code, pencarian, filter, dan persiapan pencetakan label Barcode Code-128 ukuran 70x50 mm.
                </p>
              </div>
            </div>
            <div className="pt-6 mt-6 border-t border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Building2 className="w-4 h-4 text-amber-600" />
                <span>Inventory & Barcode Suite</span>
              </div>
              <button
                onClick={() => onSelectModule('INVENTORY')}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs sm:text-sm transition flex items-center gap-2 shadow-md shadow-amber-600/20 group-hover:translate-x-1"
              >
                <span>Buka Modul</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="text-center pt-6 pb-4 border-t border-slate-200">
          <p className="text-xs text-slate-500">
            Warehouse Hub Enterprise Platform &bull; Terintegrasi dengan Firebase Authentication & Firestore Security Rules
          </p>
        </div>
      </main>
    </div>
  );
};
