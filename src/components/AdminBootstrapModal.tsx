import React, { useState } from 'react';
import { ShieldCheck, Lock, User, Eye, EyeOff, AlertTriangle, CheckCircle2, KeyRound } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onBootstrapSuccess: (username: string) => void;
  onRunBootstrap: (
    fullName: string,
    username: string,
    pass: string
  ) => Promise<{ success: boolean; message: string }>;
}

export const AdminBootstrapModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onBootstrapSuccess,
  onRunBootstrap,
}) => {
  const [fullName, setFullName] = useState('Administrator Utama');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Nama lengkap administrator wajib diisi.');
      return;
    }
    const normUser = username.trim().toLowerCase().replace(/\s+/g, '_');
    if (!normUser || normUser.length < 3) {
      setError('Username minimal 3 karakter.');
      return;
    }
    if (!password || password.length < 6) {
      setError('Password minimal 6 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await onRunBootstrap(fullName.trim(), normUser, password);
      if (res.success) {
        setSuccess(res.message);
        setPassword('');
        setConfirmPassword('');
        setError(null);
        setTimeout(() => {
          onBootstrapSuccess(normUser);
        }, 1500);
      } else {
        setError(res.message);
      }
    } catch (err: any) {
      console.error('Bootstrap submit error:', err);
      setError('Gagal membuat akun Admin: ' + (err.message || String(err)));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E2E8F0] space-y-5 animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#0F172A]">Inisialisasi Akun Admin Pertama</h3>
              <p className="text-xs text-[#64748B]">Mekanisme Bootstrap Terkontrol Operator Sistem</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#64748B] flex items-center justify-center transition"
          >
            ✕
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Success Alert */}
        {success ? (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <span className="font-bold block mb-0.5">Admin Berhasil Dibuat!</span>
              <span>{success}</span>
              <p className="text-[11px] text-emerald-700 mt-1 font-mono">
                Mengarahkan ke form login...
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Nama Lengkap Administrator <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Contoh: Administrator Utama"
                className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            {/* Admin Username */}
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Username Admin <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                  placeholder="Contoh: admin"
                  className="w-full pl-3.5 pr-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] font-mono focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <p className="text-[10px] text-[#64748B] mt-1">
                Username akan digunakan untuk login operasional Admin.
              </p>
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full pl-3.5 pr-10 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#94A3B8] hover:text-[#334155]"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Konfirmasi Password <span className="text-red-500">*</span>
              </label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang password"
                className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl text-[11px] text-[#64748B] space-y-1">
              <div className="font-bold text-[#0F172A]">Ketentuan Keamanan Bootstrap:</div>
              <ul className="list-disc pl-3.5 space-y-0.5">
                <li>Kredensial disimpan secara aman di Firebase Authentication (tidak plaintext di Firestore).</li>
                <li>Setelah Admin pertama dibuat, mekanisme bootstrap ini akan **dinonaktifkan secara otomatis**.</li>
              </ul>
            </div>

            {/* Submit */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#F1F5F9]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-white hover:bg-slate-50 text-[#334155] border border-[#CBD5E1] rounded-xl text-xs font-bold transition"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Membuat Admin...</span>
                  </>
                ) : (
                  <span>Buat Akun ADMIN Pertama</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
