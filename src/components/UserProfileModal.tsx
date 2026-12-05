import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  connectGoogleDrive,
  getDriveAccessToken,
} from '../services/googleDriveService';
import {
  X,
  User,
  Shield,
  MapPin,
  Calendar,
  LogOut,
  Mail,
  CheckCircle2,
  Clock,
  Cloud,
  RefreshCw,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const UserProfileModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const {
    currentUser,
    userProfile,
    currentRole,
    assignedWarehouse,
    logout,
  } = useAuth();

  const [hasDriveToken, setHasDriveToken] = useState<boolean>(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setHasDriveToken(Boolean(getDriveAccessToken()));
    }
  }, [isOpen]);

  const handleConnectDrive = async () => {
    setIsConnectingDrive(true);
    try {
      await connectGoogleDrive();
      setHasDriveToken(true);
    } catch (err) {
      console.error('Drive connection error:', err);
    } finally {
      setIsConnectingDrive(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-[#E2E8F0] overflow-hidden flex flex-col animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="p-4 border-b border-[#E2E8F0] flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <User className="w-5 h-5 text-[#2563EB]" />
            <span className="font-bold text-sm text-[#0F172A]">Profil Pengguna & Sesi</span>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#64748B] flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Avatar & Main Info */}
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#2563EB] flex items-center justify-center text-white text-xl font-black border border-blue-400/30 shadow-md shadow-blue-600/20 shrink-0 uppercase">
              {userProfile?.displayName ? userProfile.displayName.slice(0, 2) : 'US'}
            </div>
            <div className="overflow-hidden">
              <h3 className="text-base font-bold text-[#0F172A] truncate">
                {userProfile?.displayName || 'User Operasional'}
              </h3>
              <p className="text-xs text-[#64748B] font-mono mt-0.5 truncate">
                @{userProfile?.username || userProfile?.uid?.slice(0, 10)}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-blue-50 text-[#2563EB] border border-blue-200">
                  ROLE: {currentRole}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 text-[#334155] border border-slate-200">
                  WH: {assignedWarehouse}
                </span>
              </div>
            </div>
          </div>

          {/* Details table */}
          <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0] text-xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Username:</span>
              <span className="font-mono font-bold text-[#0F172A]">
                {userProfile?.username || '-'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Status Otorisasi:</span>
              <span className="text-emerald-700 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Aktif & Terverifikasi
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Waktu Pendaftaran:</span>
              <span className="text-[#0F172A] font-mono">
                {userProfile?.createdAt
                  ? new Date(userProfile.createdAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
                  : 'Sesi Terverifikasi'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Login Terakhir:</span>
              <span className="text-[#0F172A] font-mono">
                {userProfile?.lastLoginAt
                  ? new Date(userProfile.lastLoginAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                  : 'Sesi Ini'}
              </span>
            </div>
          </div>

          {/* Google Drive Status Section */}
          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-100 text-[#2563EB] rounded-lg">
                <Cloud className="w-4 h-4" />
              </div>
              <div>
                <span className="font-bold text-[#0F172A] block">Google Drive Cloud Storage</span>
                <span className="text-[11px] text-[#64748B]">
                  {hasDriveToken ? 'Terhubung & Siap Mengunggah Foto' : 'Belum Terhubung'}
                </span>
              </div>
            </div>
            <button
              onClick={handleConnectDrive}
              disabled={isConnectingDrive}
              className="px-3 py-1.5 bg-[#2563EB] hover:bg-blue-700 text-white font-bold text-xs rounded-lg transition shadow-2xs shrink-0 flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isConnectingDrive ? 'animate-spin' : ''}`} />
              <span>{hasDriveToken ? 'Hubungkan Ulang' : 'Hubungkan Drive'}</span>
            </button>
          </div>

          {/* Logout Action */}
          <button
            onClick={() => {
              onClose();
              logout();
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar dari Akun (Logout)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
