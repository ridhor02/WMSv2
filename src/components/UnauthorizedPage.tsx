import React from 'react';
import { useAuth } from '../context/AuthContext';
import { ShieldAlert, ArrowLeft, Lock, HardHat } from 'lucide-react';

interface Props {
  onBackToDashboard: () => void;
  requiredRole?: string;
  attemptedAction?: string;
}

export const UnauthorizedPage: React.FC<Props> = ({
  onBackToDashboard,
  requiredRole = 'ADMIN / SUPERVISOR',
  attemptedAction = 'Akses Modul Terproteksi',
}) => {
  const { currentRole, userProfile } = useAuth();

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 sm:p-12 text-center max-w-2xl mx-auto shadow-2xl my-8">
      <div className="w-16 h-16 rounded-2xl bg-rose-950/80 border border-rose-700 text-rose-400 flex items-center justify-center mx-auto mb-4 shadow-lg shadow-rose-950/40">
        <ShieldAlert className="w-9 h-9" />
      </div>

      <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wide">
        Akses Ditolak (403 Unauthorized)
      </h2>
      <p className="text-xs sm:text-sm text-slate-400 mt-2 max-w-md mx-auto">
        Anda tidak memiliki izin untuk mengakses <strong className="text-slate-200">{attemptedAction}</strong>. Fitur ini dibatasi khusus untuk peran{' '}
        <strong className="text-amber-300">{requiredRole}</strong>.
      </p>

      {/* Role details */}
      <div className="mt-6 p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs inline-block text-left max-w-md w-full">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <span className="text-slate-400">Pengguna Aktif:</span>
          <span className="font-semibold text-slate-200">
            {userProfile?.displayName || userProfile?.email}
          </span>
        </div>
        <div className="flex items-center justify-between py-2 border-b border-slate-800">
          <span className="text-slate-400">Peran Sistem (Role):</span>
          <span className="px-2 py-0.5 rounded font-mono font-bold text-[11px] bg-slate-800 text-cyan-300 border border-slate-700">
            {currentRole}
          </span>
        </div>
        <div className="flex items-center justify-between pt-2">
          <span className="text-slate-400">Warehouse Penugasan:</span>
          <span className="font-semibold text-slate-200 font-mono">
            {userProfile?.assignedWarehouse || 'Semua'}
          </span>
        </div>
      </div>

      {/* Return button */}
      <div className="mt-8">
        <button
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-xl shadow-md transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Dashboard Saya</span>
        </button>
      </div>
    </div>
  );
};
