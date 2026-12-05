import { doc, getDoc, updateDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { generateSalt, hashPasswordWebCrypto } from '../lib/authCrypto';
import { removeUndefinedRecursively } from './auditService';
import { UserProfile } from '../types';

export interface ResetPasswordRequest {
  performingAdmin: UserProfile | null;
  targetUid: string;
  newPasswordVal: string;
  forcePasswordChangeOnNextLogin: boolean;
}

export interface ResetPasswordResponse {
  success: boolean;
  message: string;
  errorDetails?: string;
}

/**
 * Original Admin Password Reset Service:
 * Generates a fresh Web Crypto salted SHA-256 passwordHash in Firestore `users/{targetUid}`
 * and records an immutable audit log entry.
 */
export async function executeAdminPasswordReset(
  req: ResetPasswordRequest
): Promise<ResetPasswordResponse> {
  const { performingAdmin, targetUid, newPasswordVal, forcePasswordChangeOnNextLogin } = req;

  if (!performingAdmin) {
    return {
      success: false,
      message: 'Akses ditolak: Permintaan reset password memerlukan autentikasi Admin.',
      errorDetails: 'UNAUTHENTICATED_REQUEST',
    };
  }

  if (performingAdmin.role !== 'ADMIN') {
    return {
      success: false,
      message: 'Akses ditolak: Hanya akun berkewenangan ADMIN yang diizinkan melakukan reset password pengguna lain.',
      errorDetails: 'INSUFFICIENT_PERMISSIONS_NOT_ADMIN',
    };
  }

  if (performingAdmin.status !== 'ACTIVE' && performingAdmin.isActive === false) {
    return {
      success: false,
      message: 'Akses ditolak: Akun Admin Anda saat ini tidak aktif.',
      errorDetails: 'ADMIN_ACCOUNT_NOT_ACTIVE',
    };
  }

  if (!newPasswordVal || newPasswordVal.length < 6) {
    return {
      success: false,
      message: 'Validasi gagal: Password baru minimal harus 6 karakter.',
      errorDetails: 'PASSWORD_TOO_SHORT',
    };
  }

  const nowIso = new Date().toISOString();

  try {
    const targetRef = doc(db, 'users', targetUid.trim());
    const targetSnap = await getDoc(targetRef);
    if (!targetSnap.exists()) {
      return {
        success: false,
        message: `Pengguna target dengan ID '${targetUid}' tidak ditemukan dalam basis data Firestore.`,
        errorDetails: 'TARGET_USER_NOT_FOUND',
      };
    }

    const targetData = targetSnap.data() as UserProfile;
    const salt = generateSalt();
    const passwordHash = await hashPasswordWebCrypto(newPasswordVal, salt);

    await updateDoc(targetRef, {
      passwordHash,
      passwordSalt: salt,
      requirePasswordChange: Boolean(forcePasswordChangeOnNextLogin),
      updatedAt: nowIso,
      updatedBy: performingAdmin.username || performingAdmin.displayName || performingAdmin.email,
    });

    const auditId = `AUD-USR-RST-${Date.now().toString().slice(-6)}`;
    const auditLog = {
      logId: auditId,
      action: 'USER_PASSWORD_RESET_BY_ADMIN',
      module: 'USER_MANAGEMENT',
      entityType: 'USER',
      entityId: targetUid.trim(),
      details: {
        targetUsername: targetData.username || targetData.email,
        targetUserUid: targetUid.trim(),
        targetDisplayName: targetData.displayName,
        forceChangeOnNextLogin: Boolean(forcePasswordChangeOnNextLogin),
        resetByAdmin: performingAdmin.username || performingAdmin.email,
        resetByAdminUid: performingAdmin.uid,
        status: 'SUCCESS',
      },
      performedBy: performingAdmin.displayName || performingAdmin.username || performingAdmin.email,
      performedByUid: performingAdmin.uid,
      timestamp: nowIso,
    };
    await setDoc(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));

    return {
      success: true,
      message: `Reset password untuk pengguna '${targetData.username || targetData.displayName}' berhasil diproses secara resmi oleh Admin.`,
    };
  } catch (err: any) {
    console.error('Error executing admin password reset:', err);
    return {
      success: false,
      message: 'Gagal melakukan reset password pada basis data: ' + (err?.message || String(err)),
      errorDetails: err?.code || err?.message || String(err),
    };
  }
}
