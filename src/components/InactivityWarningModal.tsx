import React, { useEffect, useState } from 'react';
import { Clock, ShieldAlert, LogOut, RefreshCw } from 'lucide-react';

interface Props {
  isOpen: boolean;
  remainingSeconds: number;
  onStayLoggedIn: () => void;
  onLogoutNow: () => void;
}

export const InactivityWarningModal: React.FC<Props> = ({
  isOpen,
  remainingSeconds,
  onStayLoggedIn,
  onLogoutNow,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-amber-200 space-y-5 animate-in fade-in zoom-in duration-200 text-[#0F172A]">
        {/* Header Icon & Title */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0 shadow-xs">
            <Clock className="w-6 h-6 animate-pulse text-amber-600" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#0F172A]">
              Peringatan Inaktivitas Sesi
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Tidak ada aktivitas terdeteksi selama 4 menit.
            </p>
          </div>
        </div>

        {/* Notice Message */}
        <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-xl space-y-2 text-xs text-amber-900">
          <p className="font-semibold">
            Anda tidak aktif selama 4 menit. Sesi akan berakhir dalam{' '}
            <span className="font-mono font-bold text-amber-700 text-sm px-1.5 py-0.5 bg-amber-100 rounded border border-amber-300">
              {remainingSeconds} detik
            </span>.
          </p>
          <p className="text-[11px] text-amber-800/90">
            Lakukan interaksi, klik tombol <strong>"Tetap Login"</strong>, atau tekan sembarang tombol untuk melanjutkan pekerjaan Anda secara aman.
          </p>
        </div>

        {/* Countdown visual bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-bold text-[#64748B] font-mono">
            <span>Sisa Waktu Otomatis Logout</span>
            <span className="text-amber-700 font-bold">{remainingSeconds}s</span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              style={{ width: `${Math.max(0, Math.min(100, (remainingSeconds / 60) * 100))}%` }}
              className="h-full bg-gradient-to-r from-amber-500 to-rose-600 rounded-full transition-all duration-1000"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#F1F5F9]">
          <button
            type="button"
            onClick={onLogoutNow}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 transition flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4 text-rose-600" />
            <span>Logout Sekarang</span>
          </button>
          <button
            type="button"
            onClick={onStayLoggedIn}
            className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Tetap Login</span>
          </button>
        </div>
      </div>
    </div>
  );
};
