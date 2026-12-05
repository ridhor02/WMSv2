import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { AdminBootstrapModal } from '../components/AdminBootstrapModal';
import { Boxes, Flame, Lock, User, Eye, EyeOff, AlertCircle, ShieldCheck, KeyRound } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const {
    signInUsernamePassword,
    isLoading,
    loginError,
    clearLoginError,
    checkHasAdminUser,
    bootstrapFirstAdmin,
  } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasAdmin, setHasAdmin] = useState<boolean | null>(null);
  const [isBootstrapOpen, setIsBootstrapOpen] = useState(false);

  useEffect(() => {
    let active = true;
    checkHasAdminUser().then((exists) => {
      if (active) setHasAdmin(exists);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;

    setIsSubmitting(true);
    try {
      await signInUsernamePassword(username, password);
    } catch (err) {
      console.error('Login submit error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[30rem] h-[30rem] bg-blue-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Header Branding */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center relative z-10 mb-6">
        <div className="w-16 h-16 rounded-2xl bg-[#2563EB] flex items-center justify-center shadow-xl shadow-blue-600/20 mx-auto mb-4 border border-blue-400/30">
          <Boxes className="w-9 h-9 text-white" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-[#0F172A] tracking-wider uppercase font-mono">
          Cylinder Inventory
        </h1>
        <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#2563EB] text-xs font-semibold mt-1">
          <Flame className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>TRACKING &amp; AUDIT SYSTEM</span>
        </div>
        <p className="mt-2 text-xs text-[#64748B] font-medium">
          Sistem Logistik &amp; Inventaris Tabung Multi-Warehouse
        </p>
        <p className="text-[11px] text-[#94A3B8] font-mono mt-0.5">
          IDMG • LBCT • SPCT
        </p>
      </div>

      {/* Login Card */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="bg-white py-8 px-6 sm:px-10 shadow-xl rounded-2xl border border-[#E2E8F0] space-y-6">
          <div className="border-b border-[#F1F5F9] pb-4 text-center">
            <h2 className="text-base font-bold text-[#0F172A]">Masuk ke Sistem</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Masukkan Username &amp; Password akun Anda
            </p>
          </div>

          {loginError && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2.5 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span className="font-semibold block">{loginError}</span>
              </div>
            </div>
          )}

          {/* Username & Password Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                Username
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#94A3B8]">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (loginError) clearLoginError();
                  }}
                  placeholder="Masukkan username"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] transition font-medium"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#94A3B8]">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (loginError) clearLoginError();
                  }}
                  placeholder="Masukkan password"
                  className="w-full pl-10 pr-10 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] transition font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#94A3B8] hover:text-[#334155] transition"
                  title={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || isSubmitting}
              className="w-full py-3 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-md shadow-blue-600/20 transition transform active:scale-[0.99] flex items-center justify-center gap-2 mt-2"
            >
              {isLoading || isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Memverifikasi Kredensial...</span>
                </>
              ) : (
                <span>Masuk Ke Sistem</span>
              )}
            </button>
          </form>

          {hasAdmin === false && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2 animate-in fade-in duration-300">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                <KeyRound className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Inisialisasi Akun Admin Pertama</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                Sistem mendeteksi belum ada akun ADMIN terkonfigurasi untuk login Username &amp; Password. Silakan lakukan inisialisasi akun ADMIN pertama oleh operator berwenang.
              </p>
              <button
                type="button"
                onClick={() => setIsBootstrapOpen(true)}
                className="w-full py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow transition"
              >
                Inisialisasi Akun Admin Pertama
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-[#F1F5F9]">
            <div className="bg-slate-50 border border-[#E2E8F0] rounded-xl p-3 text-[11px] text-[#64748B] flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#0F172A] block mb-0.5">Akses Terkontrol Administrator</span>
                <span>
                  Seluruh pendaftaran username, penetapan role (ADMIN, STOREMAN, SUPERVISOR), dan hak akses warehouse (IDMG, LBCT, SPCT) dikendalikan penuh oleh Administrator. Silakan hubungi ADMIN apabila Anda belum memiliki username.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <AdminBootstrapModal
        isOpen={isBootstrapOpen}
        onClose={() => setIsBootstrapOpen(false)}
        onRunBootstrap={bootstrapFirstAdmin}
        onBootstrapSuccess={(createdUsername) => {
          setIsBootstrapOpen(false);
          setHasAdmin(true);
          setUsername(createdUsername);
        }}
      />
    </div>
  );
};
