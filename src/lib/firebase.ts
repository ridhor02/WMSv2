import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDocFromServer,
  Firestore,
} from 'firebase/firestore';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  updatePassword,
  signOut,
  sendPasswordResetEmail,
  Auth,
  setPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const cfg = firebaseConfig as {
  projectId?: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
};

export const EXPECTED_PROJECT_ID = (cfg.projectId || 'dynamic-anthem-18kj5').trim();
export const DEFAULT_DATABASE_ID = (
  cfg.firestoreDatabaseId || 'ai-studio-cylinderinventor-4c335ef9-62ce-4f51-b5c2-d434b115c212'
).trim();

const resolvedProjectId = EXPECTED_PROJECT_ID;
const dbId = DEFAULT_DATABASE_ID;
const firebaseApiKey = (cfg.apiKey || '').trim();

if (!resolvedProjectId || !dbId || resolvedProjectId === dbId) {
  throw new Error(
    `Invalid Firebase frontend configuration: projectId "${resolvedProjectId}" and firestoreDatabaseId "${dbId}" must both be defined and distinct.`
  );
}

// Single primary Firebase App instance (Starter Tier compliant)
export const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Named Firestore database bound directly from firebase-applet-config.json
export const db: Firestore = getFirestore(app, dbId);

// Firebase Storage
export const storage: FirebaseStorage = getStorage(app);

// Firebase Auth bound to the single primary Firebase App instance
export const auth: Auth = getAuth(app);
setPersistence(auth, browserSessionPersistence).catch((err) => {
  console.warn('Failed to set auth session persistence:', err);
});
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMsg = error instanceof Error ? error.message : String(error);
  const currentUser = auth.currentUser;

  const errInfo: FirestoreErrorInfo = {
    error: rawMsg,
    operationType,
    path,
    authInfo: {
      userId: currentUser?.uid || null,
      email: currentUser?.email || null,
      emailVerified: currentUser?.emailVerified || false,
      isAnonymous: currentUser?.isAnonymous || false,
      tenantId: currentUser?.tenantId || null,
      providerInfo:
        currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };

  console.error('Firestore Error Details:', JSON.stringify(errInfo));

  if (rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions')) {
    throw new Error(
      `Akses Ditolak oleh Firestore Security Rules pada '${path || 'database'}'. Pastikan akun aktif, role/warehouse sesuai, dan tabung tidak dalam status Safety HOLD.`
    );
  } else if (rawMsg.includes('not-found')) {
    throw new Error(`Data tidak ditemukan (404) pada path '${path || 'database'}'.`);
  } else if (rawMsg.includes('offline') || rawMsg.includes('unavailable') || rawMsg.includes('temporarily unavailable')) {
    throw new Error(`Layanan Firestore mengalami gangguan koneksi sementara (${rawMsg}). Silakan coba beberapa saat lagi.`);
  }

  throw new Error(`Gagal ${operationType} data pada '${path || 'database'}': ${rawMsg}`);
}

export async function withFirestoreRetry<T>(
  operation: () => Promise<T>,
  maxAttempts: number = 3,
  initialDelayMs: number = 300
): Promise<T> {
  let lastError: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error: any) {
      lastError = error;
      const rawMsg = (error instanceof Error ? error.message : String(error)).toLowerCase();

      const isTransient =
        rawMsg.includes('unavailable') ||
        rawMsg.includes('temporarily unavailable') ||
        rawMsg.includes('retry with exponential backoff') ||
        rawMsg.includes('deadline-exceeded') ||
        rawMsg.includes('failed-precondition') ||
        rawMsg.includes('resource-exhausted') ||
        rawMsg.includes('internal') ||
        rawMsg.includes('offline') ||
        rawMsg.includes('network error');

      if (!isTransient || attempt === maxAttempts) {
        throw error;
      }

      const backoff = initialDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }
  }
  throw lastError;
}

export async function testConnection(): Promise<boolean> {
  const hasSession =
    Boolean(auth.currentUser) ||
    (typeof window !== 'undefined' && sessionStorage.getItem('cylinder_session_active') === 'true');
  if (!hasSession) {
    return true;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase client is offline or network restricted.');
      return false;
    }
    return true;
  }
}

export async function loginWithGoogle() {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function loginWithEmailPassword(email: string, pass: string) {
  const result = await signInWithEmailAndPassword(auth, email, pass);
  return result.user;
}

export async function logoutUser() {
  await signOut(auth);
}

export async function resetPassword(email: string) {
  await sendPasswordResetEmail(auth, email);
}

/**
 * Registers a new Email/Password user in Firebase Authentication via Identity Toolkit REST signUp
 * without replacing the current Admin session and without initializing a secondary Firebase App.
 */
export async function createAuthUserByAdmin(email: string, pass: string): Promise<string> {
  if (!firebaseApiKey) {
    throw new Error('Firebase API key tidak tersedia.');
  }
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: pass,
        returnSecureToken: false,
      }),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    localId?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.localId) {
    const code = data?.error?.message || `HTTP_${res.status}`;
    if (code.includes('OPERATION_NOT_ALLOWED') || code.includes('PASSWORD_LOGIN_DISABLED')) {
      throw new Error(
        'Provider Email/Password belum diaktifkan di Firebase Console (Authentication > Sign-in method > Email/Password). Aktifkan terlebih dahulu atau gunakan login Google.'
      );
    }
    if (code.includes('EMAIL_EXISTS')) {
      throw new Error(`Email '${email}' sudah terdaftar di Firebase Authentication.`);
    }
    throw new Error(`Gagal mendaftarkan user di Firebase Authentication (${code}).`);
  }
  return data.localId;
}

export async function updateUserPassword(newPass: string): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Tidak ada pengguna yang sedang login di Firebase Authentication.');
  }
  await updatePassword(auth.currentUser, newPass);
}

export async function getRequiredFirebaseIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Autentikasi Firebase tidak aktif. Silakan login ulang terlebih dahulu.');
  }
  const token = await user.getIdToken();
  if (!token) {
    throw new Error('Token autentikasi Firebase tidak tersedia.');
  }
  return token;
}

export async function authenticatedBackendPost<T = unknown>(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<T> {
  const token = await getRequiredFirebaseIdToken();
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Permintaan server gagal (${res.status}).`);
  }
  return data;
}
