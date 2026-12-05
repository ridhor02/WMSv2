import React, { useState } from 'react';
import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { UserProfile } from '../types';
import {
  X,
  UserPlus,
  Mail,
  Lock,
  User,
  Hash,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (email: string) => void;
}

export const RegisterModal: React.FC<Props> = ({ isOpen, onClose, onSuccess }) => {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const resetForm = () => {
    setDisplayName('');
    setEmail('');
    setEmployeeNumber('');
    setPassword('');
    setConfirmPassword('');
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleCloseModal = () => {
    resetForm();
    onClose();
  };

  if (!isOpen) return null;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanName = displayName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanEmpNo = employeeNumber.trim();

    if (!cleanName || !cleanEmail || !password) {
      setErrorMessage('Nama lengkap, email, dan password wajib diisi!');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password minimal harus 6 karakter.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi password tidak cocok dengan password.');
      return;
    }

    setIsSubmitting(true);

    try {
      // 1. Create Firebase Auth user
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      const user = userCredential.user;

      // 2. Send verification email
      await sendEmailVerification(user);

      // 3. Create Firestore user profile with PENDING_EMAIL_VERIFICATION
      const newProfile: UserProfile = {
        uid: user.uid,
        email: cleanEmail,
        displayName: cleanName,
        employeeNumber: cleanEmpNo || undefined,
        role: 'STOREMAN', // Default role; Admin will assign final role and warehouse scope
        assignedWarehouse: 'IDMG',
        status: 'PENDING_EMAIL_VERIFICATION',
        emailVerified: false,
        createdAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'users', user.uid), newProfile);

      // Sign out immediately so they don't enter dashboard until verified & approved
      await signOut(auth);

      setSuccessMessage(
        'Pendaftaran berhasil! Email verifikasi telah dikirim ke ' + cleanEmail + '. Silakan verifikasi email Anda dan tunggu persetujuan Administrator.'
      );

      setDisplayName('');
      setEmail('');
      setEmployeeNumber('');
      setPassword('');
      setConfirmPassword('');
      setErrorMessage(null);

      setTimeout(() => {
        onSuccess(cleanEmail);
        handleCloseModal();
      }, 4000);
    } catch (err: any) {
      console.error('Registration error:', err);
      let msg = 'Gagal melakukan pendaftaran akun.';
      if (err.code === 'auth/email-already-in-use') {
        msg = 'Email sudah terdaftar dalam sistem. Gunakan email lain atau menu Lupa Password.';
      } else if (err.code === 'auth/invalid-email') {
        msg = 'Format email tidak valid.';
      } else if (err.code === 'auth/weak-password') {
        msg = 'Password terlalu lemah. Gunakan minimal 6 karakter.';
      } else if (err.message) {
        msg = err.message;
      }
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-[520px] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 border border-blue-200 text-[#2563EB] rounded-xl shadow-xs">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-[#0F172A]">
                Pendaftaran Akun Baru
              </h3>
              <p className="text-[11px] text-[#64748B]">
                Cylinder Inventory &amp; Tracking System (Workflow Aktivasi &amp; Approval Admin)
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseModal}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleRegister} className="p-5 overflow-y-auto space-y-4 bg-white">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-rose-900">Pendaftaran Gagal</span>
                {errorMessage}
              </div>
            </div>
          )}

          {successMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-emerald-900">Berhasil</span>
                {successMessage}
              </div>
            </div>
          )}

          {/* Full Name */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Nama Lengkap *</span>
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          {/* Company Email */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Email Perusahaan *</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@company.com"
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          {/* Employee Number */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1 flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Nomor Pegawai / NIK (Opsional)</span>
            </label>
            <input
              type="text"
              value={employeeNumber}
              onChange={(e) => setEmployeeNumber(e.target.value)}
              placeholder="Contoh: EMP-2026-991"
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Password *</span>
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Konfirmasi Password *</span>
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password"
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-[#0F172A] space-y-1">
            <span className="font-bold block text-[#2563EB]">Workflow Aktivasi:</span>
            <p className="text-[#64748B] leading-relaxed">
              Setelah mendaftar, Anda akan menerima email verifikasi. Begitu terverifikasi, akun akan menunggu persetujuan Admin sebelum dapat digunakan untuk transaksi operasional.
            </p>
          </div>

          {/* Footer buttons */}
          <div className="pt-3 border-t border-[#CBD5E1] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] text-xs font-semibold transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Mendaftarkan...</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Daftar Akun</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
