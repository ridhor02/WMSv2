import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  doc,
  getDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  loginWithEmailPassword,
  logoutUser,
  resetPassword,
  updateUserPassword,
  withFirestoreRetry,
} from '../lib/firebase';
import { generateSalt, hashPasswordWebCrypto } from '../lib/authCrypto';
import { UserProfile, UserRole, Warehouse, PermissionAction } from '../types';
import { checkUserPermission, checkUserWarehouseAccess } from '../lib/permissions';
import { recordAudit } from '../services/auditService';

interface AuthContextType {
  currentUser: User | null;
  userProfile: UserProfile | null;
  currentRole: UserRole;
  assignedWarehouse: Warehouse | 'ALL';
  selectedWarehouse: Warehouse | 'ALL';
  isAuthenticated: boolean;
  isLoading: boolean;
  loginError: string | null;
  hasPermission: (menuId: string, action?: PermissionAction) => boolean;
  canAccessWarehouse: (targetWh?: Warehouse | 'ALL' | null) => boolean;
  signInUsernamePassword: (usernameInput: string, passwordInput: string) => Promise<boolean>;
  signInGoogle: () => Promise<void>;
  signInDemoRole: (role: UserRole, warehouse: Warehouse | 'ALL', name: string, email: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>;
  logout: (reasonMsg?: string) => Promise<void>;
  switchRole: (role: UserRole) => void;
  switchWarehouse: (warehouse: Warehouse | 'ALL') => void;
  clearLoginError: () => void;
  reloadUserProfile: () => Promise<void>;
  checkHasAdminUser: () => Promise<boolean>;
  bootstrapFirstAdmin: (
    fullName: string,
    username: string,
    pass: string
  ) => Promise<{ success: boolean; message: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [currentRole, setCurrentRole] = useState<UserRole>('STOREMAN');
  const [assignedWarehouse, setAssignedWarehouse] = useState<Warehouse | 'ALL'>('ALL');
  const [selectedWarehouse, setSelectedWarehouse] = useState<Warehouse | 'ALL'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Strict Session Policy: clear session on hard page reload or new tab; restore only within active session
  useEffect(() => {
    const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const isReload = navEntry?.type === 'reload' || (performance as any).navigation?.type === 1;
    const sessionActive = sessionStorage.getItem('cylinder_session_active');

    if (isReload || !sessionActive) {
      logoutUser().catch(() => {});
      sessionStorage.clear();
      localStorage.removeItem('cylinder_user_profile');
      localStorage.removeItem('cylinder_user_role');
      localStorage.removeItem('cylinder_user_warehouse');
      localStorage.removeItem('cylinder_session_active');
      setUserProfile(null);
      setCurrentUser(null);
    } else {
      const savedProfileStr = sessionStorage.getItem('cylinder_user_profile');
      const savedRole = sessionStorage.getItem('cylinder_user_role') as UserRole | null;
      const savedWh = sessionStorage.getItem('cylinder_user_warehouse') as (Warehouse | 'ALL') | null;
      if (savedProfileStr) {
        try {
          const parsed = JSON.parse(savedProfileStr) as UserProfile;
          setUserProfile(parsed);
          setCurrentRole(parsed.role);
          setAssignedWarehouse(parsed.assignedWarehouse);
          setSelectedWarehouse(parsed.assignedWarehouse === 'ALL' ? 'ALL' : parsed.assignedWarehouse);
        } catch (err) {
          console.warn('Failed to parse saved profile:', err);
        }
      } else if (savedRole) {
        setCurrentRole(savedRole);
        if (savedWh) {
          setAssignedWarehouse(savedWh);
          setSelectedWarehouse(savedWh);
        }
      }
    }

    const handleBeforeUnload = () => {
      sessionStorage.removeItem('cylinder_session_active');
      localStorage.removeItem('cylinder_user_profile');
      localStorage.removeItem('cylinder_user_role');
      localStorage.removeItem('cylinder_user_warehouse');
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, []);

  const getDeviceType = (): 'WEB' | 'ANDROID' => {
    const isAndroid =
      typeof window !== 'undefined' &&
      ((window as any).Capacitor?.isNativePlatform?.() || /android/i.test(navigator.userAgent));
    return isAndroid ? 'ANDROID' : 'WEB';
  };

  const fetchProfileByUid = async (uid: string): Promise<UserProfile | null> => {
    try {
      const userDoc = await withFirestoreRetry(() => getDoc(doc(db, 'users', uid)), 3, 200);
      if (userDoc.exists()) {
        const profile = { ...userDoc.data(), uid } as UserProfile;
        if (profile.status === 'SUSPENDED' || profile.status === 'REJECTED' || profile.isActive === false) {
          await logoutUser().catch(() => {});
          setUserProfile(null);
          setLoginError('Akun Anda saat ini dinonaktifkan atau belum diaktifkan oleh Administrator.');
          return null;
        }
        setUserProfile(profile);
        setCurrentRole(profile.role);
        setAssignedWarehouse(profile.assignedWarehouse);
        setSelectedWarehouse(profile.assignedWarehouse === 'ALL' ? 'ALL' : profile.assignedWarehouse);
        sessionStorage.setItem('cylinder_user_profile', JSON.stringify(profile));
        return profile;
      }
    } catch (error) {
      console.warn('Firestore user doc read error:', error);
    }
    return null;
  };

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        await fetchProfileByUid(user.uid);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Real-time listener for active user profile document updates & single-device session enforcement
  useEffect(() => {
    if (!userProfile?.uid) return;

    const userDocRef = doc(db, 'users', userProfile.uid);
    const unsub = onSnapshot(
      userDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const updated = { ...docSnap.data(), uid: docSnap.id } as UserProfile;
          if (updated.status === 'SUSPENDED' || updated.status === 'REJECTED' || updated.isActive === false) {
            setUserProfile(null);
            setLoginError('Akses akun Anda telah dinonaktifkan oleh Administrator.');
            sessionStorage.removeItem('cylinder_user_profile');
            logoutUser().catch(() => {});
            return;
          }

          const localSessionId = sessionStorage.getItem('cylinder_active_session_id');
          if (updated.activeSessionId && localSessionId && updated.activeSessionId !== localSessionId) {
            logout('Akun Anda telah login di perangkat lain (Android/Web). Sesi ini diakhiri demi keamanan.');
            return;
          }

          setUserProfile(updated);
          setCurrentRole(updated.role);
          setAssignedWarehouse(updated.assignedWarehouse);
          sessionStorage.setItem('cylinder_user_profile', JSON.stringify(updated));
        }
      },
      (err) => {
        console.warn('Realtime user profile snapshot error:', err);
      }
    );

    const verifySessionOnResume = async () => {
      const localSessionId = sessionStorage.getItem('cylinder_active_session_id');
      if (!localSessionId || !userProfile?.uid) return;
      try {
        const snap = await getDoc(userDocRef);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          if (data.activeSessionId && data.activeSessionId !== localSessionId) {
            logout('Akun Anda telah login di perangkat lain (Android/Web). Sesi ini diakhiri demi keamanan.');
          }
        }
      } catch {
        // Ignore transient network glitches
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        verifySessionOnResume();
      }
    };

    window.addEventListener('focus', verifySessionOnResume);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsub();
      window.removeEventListener('focus', verifySessionOnResume);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [userProfile?.uid]);

  const reloadUserProfile = async () => {
    const uid = currentUser?.uid || userProfile?.uid;
    if (uid) {
      await fetchProfileByUid(uid);
    }
  };

  const hasPermission = (menuId: string, action: PermissionAction = 'view'): boolean => {
    return checkUserPermission(userProfile, menuId, action);
  };

  const canAccessWarehouse = (targetWh?: Warehouse | 'ALL' | null): boolean => {
    return checkUserWarehouseAccess(userProfile, targetWh);
  };

  const checkHasAdminUser = async (): Promise<boolean> => {
    try {
      const qAdmin = query(
        collection(db, 'users'),
        where('role', '==', 'ADMIN'),
        where('status', '==', 'ACTIVE')
      );
      const snap = await withFirestoreRetry(() => getDocs(qAdmin), 2, 200);
      return (
        !snap.empty &&
        snap.docs.some((d) => {
          const data = d.data();
          return data.username && typeof data.username === 'string' && data.username.trim().length > 0;
        })
      );
    } catch (err) {
      console.error('Error checking active admin existence:', err);
      return true;
    }
  };

  const bootstrapFirstAdmin = async (
    fullName: string,
    username: string,
    pass: string
  ): Promise<{ success: boolean; message: string }> => {
    setIsLoading(true);
    setLoginError(null);
    try {
      if (await checkHasAdminUser()) {
        setIsLoading(false);
        return {
          success: false,
          message: 'Mekanisme bootstrap telah dinonaktifkan secara otomatis karena akun ADMIN telah terkonfigurasi.',
        };
      }
      const normUser = username.trim().toLowerCase().replace(/\s+/g, '_');
      if (!normUser || normUser.length < 3) {
        setIsLoading(false);
        return { success: false, message: 'Username Admin minimal 3 karakter.' };
      }
      if (!pass || pass.length < 6) {
        setIsLoading(false);
        return { success: false, message: 'Password Admin minimal 6 karakter.' };
      }

      const salt = generateSalt();
      const hash = await hashPasswordWebCrypto(pass, salt);
      const uid = `usr_admin_${Date.now()}`;
      const nowIso = new Date().toISOString();

      const adminDoc: UserProfile = {
        uid,
        username: normUser,
        email: `${normUser}@cylinder.internal`,
        displayName: fullName.trim() || 'Administrator Utama',
        role: 'ADMIN',
        assignedWarehouse: 'ALL',
        status: 'ACTIVE',
        emailVerified: true,
        isActive: true,
        requirePasswordChange: false,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: nowIso,
        createdBy: 'SYSTEM_INITIAL_BOOTSTRAP',
        createdByUid: 'BOOTSTRAP',
        lastLoginAt: null,
      };

      const auditId = `AUD-BOOTSTRAP-${Date.now().toString().slice(-6)}`;
      const auditDoc = {
        logId: auditId,
        action: 'ADMIN_INITIAL_BOOTSTRAP',
        module: 'SYSTEM_BOOTSTRAP',
        entityType: 'USER',
        entityId: uid,
        details: {
          adminUsername: normUser,
          displayName: fullName.trim(),
          systemNotice: 'Initial Admin account bootstrapped with Web Crypto salted hash.',
        },
        performedBy: fullName.trim() || normUser,
        performedByUid: uid,
        timestamp: nowIso,
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid), adminDoc);
      batch.set(doc(db, 'usernames', normUser), {
        uid,
        username: normUser,
        createdAt: nowIso,
      });
      batch.set(doc(db, 'audit_logs', auditId), auditDoc);
      await batch.commit();

      setIsLoading(false);
      return {
        success: true,
        message: `Akun ADMIN pertama (@${normUser}) telah berhasil dibuat dan dikonfigurasi secara aman.`,
      };
    } catch (err: any) {
      console.error('Error during initial admin bootstrap:', err);
      setIsLoading(false);
      return {
        success: false,
        message: 'Gagal melakukan bootstrap Admin pertama: ' + (err?.message || String(err)),
      };
    }
  };

  // Original Username & Password Login Workflow against existing Firestore users & usernames collections
  const signInUsernamePassword = async (usernameInput: string, passwordInput: string): Promise<boolean> => {
    setIsLoading(true);
    setLoginError(null);

    const normInput = usernameInput.trim().toLowerCase();
    if (!normInput || !passwordInput) {
      setLoginError('Username dan password wajib diisi.');
      setIsLoading(false);
      return false;
    }

    try {
      let foundUser: UserProfile | null = null;

      // 1. Direct lookup via usernames mapping collection (if present)
      try {
        const usernameMapSnap = await withFirestoreRetry(() => getDoc(doc(db, 'usernames', normInput)), 2, 200);
        if (usernameMapSnap.exists()) {
          const mappedUid = usernameMapSnap.data()?.uid as string | undefined;
          if (mappedUid) {
            const byMappedUidSnap = await withFirestoreRetry(() => getDoc(doc(db, 'users', mappedUid)), 2, 200);
            if (byMappedUidSnap.exists()) {
              foundUser = { ...byMappedUidSnap.data(), uid: byMappedUidSnap.id } as UserProfile;
            }
          }
        }
      } catch {
        // Fallback to users collection query
      }

      // 2. Lookup by username field in users collection
      if (!foundUser) {
        const byUsernameSnap = await withFirestoreRetry(
          () => getDocs(query(collection(db, 'users'), where('username', '==', normInput))),
          2,
          200
        );
        if (!byUsernameSnap.empty) {
          const d = byUsernameSnap.docs[0];
          foundUser = { ...d.data(), uid: d.id } as UserProfile;
        }
      }

      // 3. Fallback lookup by email field in users collection
      if (!foundUser) {
        const byEmailSnap = await withFirestoreRetry(
          () => getDocs(query(collection(db, 'users'), where('email', '==', normInput))),
          2,
          200
        );
        if (!byEmailSnap.empty) {
          const d = byEmailSnap.docs[0];
          foundUser = { ...d.data(), uid: d.id } as UserProfile;
        }
      }

      // 4. Fallback direct lookup by document ID in users collection
      if (!foundUser) {
        const byIdSnap = await withFirestoreRetry(() => getDoc(doc(db, 'users', normInput)), 2, 200);
        if (byIdSnap.exists()) {
          foundUser = { ...byIdSnap.data(), uid: byIdSnap.id } as UserProfile;
        }
      }

      if (!foundUser) {
        setLoginError('Username atau password tidak valid.');
        setIsLoading(false);
        return false;
      }

      // Verify password via original Web Crypto salted SHA-256 hash (or Firebase Auth fallback if no stored hash)
      let passwordVerified = false;
      if (foundUser.passwordHash && foundUser.passwordSalt) {
        const computedHash = await hashPasswordWebCrypto(passwordInput, foundUser.passwordSalt);
        if (computedHash === foundUser.passwordHash) {
          passwordVerified = true;
        }
      } else {
        try {
          await loginWithEmailPassword(foundUser.email || `${normInput}@cylinder.internal`, passwordInput);
          passwordVerified = true;
        } catch (authErr) {
          console.warn('Firebase auth signIn error:', authErr);
        }
      }

      if (!passwordVerified) {
        setLoginError('Username atau password tidak valid.');
        setIsLoading(false);
        return false;
      }

      if (foundUser.status === 'SUSPENDED' || foundUser.status === 'REJECTED' || foundUser.isActive === false) {
        setLoginError('Akun Anda saat ini dinonaktifkan atau belum diaktifkan oleh Administrator.');
        setIsLoading(false);
        return false;
      }

      // Single-device concurrent login guard (Web vs Android within 20 minutes)
      const currentDevice = getDeviceType();
      const existingDevice = foundUser.activeDeviceType;
      const lastActiveMs = foundUser.lastSessionActiveAt
        ? new Date(foundUser.lastSessionActiveAt).getTime()
        : 0;
      const isRecentlyActive = Date.now() - lastActiveMs < 20 * 60 * 1000;
      if (existingDevice && existingDevice !== currentDevice && isRecentlyActive) {
        setLoginError(
          `Akun ini sedang aktif digunakan pada perangkat ${existingDevice}. 1 akun tidak boleh digunakan secara bersamaan dari Web dan Android.`
        );
        setIsLoading(false);
        return false;
      }

      const nowIso = new Date().toISOString();
      const sessionId = `ses_${Date.now()}_${Math.random().toString(36).slice(2)}`;

      try {
        await updateDoc(doc(db, 'users', foundUser.uid), {
          lastLoginAt: nowIso,
          activeDeviceType: currentDevice,
          activeSessionId: sessionId,
          lastSessionActiveAt: nowIso,
        });
        foundUser.lastLoginAt = nowIso;
        foundUser.activeDeviceType = currentDevice;
        foundUser.activeSessionId = sessionId;
        foundUser.lastSessionActiveAt = nowIso;
      } catch (sessionUpdateErr) {
        console.warn('Could not update session info:', sessionUpdateErr);
      }

      recordAudit({
        action: 'LOGIN',
        module: 'AUTH',
        recordId: foundUser.uid,
        user: {
          uid: foundUser.uid,
          email: foundUser.email,
          displayName: foundUser.displayName || foundUser.username || foundUser.email,
          role: foundUser.role,
        },
        details: {
          authMethod: 'USERNAME_PASSWORD',
          deviceType: currentDevice,
          sessionId,
          timestamp: nowIso,
        },
      }).catch(() => {});

      setUserProfile(foundUser);
      setCurrentRole(foundUser.role);
      setAssignedWarehouse(foundUser.assignedWarehouse);
      setSelectedWarehouse(foundUser.assignedWarehouse === 'ALL' ? 'ALL' : foundUser.assignedWarehouse);

      sessionStorage.setItem('cylinder_session_active', 'true');
      sessionStorage.setItem('cylinder_active_session_id', sessionId);
      sessionStorage.setItem('cylinder_user_profile', JSON.stringify(foundUser));
      sessionStorage.setItem('cylinder_user_role', foundUser.role);
      sessionStorage.setItem('cylinder_user_warehouse', foundUser.assignedWarehouse);

      setIsLoading(false);
      return true;
    } catch (err) {
      console.error('Login error:', err);
      setLoginError('Terjadi kesalahan saat verifikasi login. Silakan coba lagi.');
      setIsLoading(false);
      return false;
    }
  };

  const signInGoogle = async () => {
    setLoginError('Login Google telah dinonaktifkan. Silakan gunakan Username dan Password.');
  };

  const signInDemoRole = async () => {
    setLoginError('Login demo telah dinonaktifkan pada lingkungan ini.');
  };

  // Original password change flow updating salted Web Crypto hash in Firestore (and Firebase Auth if signed in)
  const changePassword = async (newPassword: string) => {
    if (!userProfile) {
      throw new Error('Pengguna belum terautentikasi.');
    }
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }

    const salt = generateSalt();
    const hash = await hashPasswordWebCrypto(newPassword, salt);
    const nowIso = new Date().toISOString();

    await updateDoc(doc(db, 'users', userProfile.uid), {
      passwordHash: hash,
      passwordSalt: salt,
      requirePasswordChange: false,
      updatedAt: nowIso,
      updatedBy: userProfile.username || userProfile.email,
    });

    if (auth.currentUser) {
      try {
        await updateUserPassword(newPassword);
      } catch {
        // Non-fatal if user signed in via Firestore username/password flow
      }
    }

    const updatedProfile: UserProfile = {
      ...userProfile,
      passwordHash: hash,
      passwordSalt: salt,
      requirePasswordChange: false,
    };
    setUserProfile(updatedProfile);
    sessionStorage.setItem('cylinder_user_profile', JSON.stringify(updatedProfile));
  };

  const logout = async (reasonMsg?: string) => {
    setIsLoading(true);
    try {
      if (userProfile) {
        recordAudit({
          action: 'LOGOUT',
          module: 'AUTH',
          recordId: userProfile.uid,
          user: {
            uid: auth.currentUser?.uid || userProfile.uid,
            email: userProfile.email,
            displayName: userProfile.displayName || userProfile.username || userProfile.email,
            role: userProfile.role,
          },
          oldValue: {
            sessionId: userProfile.activeSessionId || null,
            deviceType: userProfile.activeDeviceType || null,
            lastLoginAt: userProfile.lastLoginAt || null,
            role: userProfile.role,
            status: userProfile.status || 'ACTIVE',
          },
          newValue: {
            status: 'LOGGED_OUT',
            loggedOutAt: new Date().toISOString(),
            reason: reasonMsg || 'Pengguna keluar secara manual',
          },
          details: {
            reason: reasonMsg || 'Pengguna keluar secara manual',
            deviceType: userProfile.activeDeviceType || 'WEB',
            timestamp: new Date().toISOString(),
          },
        }).catch(() => {});
      }

      if (currentUser || auth.currentUser) {
        await logoutUser();
      }
      setCurrentUser(null);
      setUserProfile(null);
      sessionStorage.removeItem('cylinder_user_profile');
      sessionStorage.removeItem('cylinder_user_role');
      sessionStorage.removeItem('cylinder_user_warehouse');
      sessionStorage.removeItem('cylinder_gdrive_access_token');
      sessionStorage.removeItem('cylinder_last_activity_ts');
      sessionStorage.removeItem('cylinder_active_session_id');
      sessionStorage.removeItem('cylinder_session_active');
      localStorage.removeItem('cylinder_active_session_id');
      localStorage.removeItem('cylinder_user_profile');
      localStorage.removeItem('cylinder_user_role');
      localStorage.removeItem('cylinder_user_warehouse');
      localStorage.removeItem('cylinder_session_active');
      if (reasonMsg) {
        setLoginError(reasonMsg);
      }
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (email: string) => {
    setIsLoading(true);
    setLoginError(null);
    try {
      await resetPassword(email);
    } finally {
      setIsLoading(false);
    }
  };

  const switchRole = (role: UserRole) => {
    if (userProfile?.role === 'ADMIN') {
      setCurrentRole(role);
      sessionStorage.setItem('cylinder_user_role', role);
      if (userProfile) {
        const updated = { ...userProfile, role };
        setUserProfile(updated);
        sessionStorage.setItem('cylinder_user_profile', JSON.stringify(updated));
      }
    }
  };

  const switchWarehouse = (warehouse: Warehouse | 'ALL') => {
    setSelectedWarehouse(warehouse);
    sessionStorage.setItem('cylinder_active_warehouse', warehouse);
  };

  const clearLoginError = () => setLoginError(null);

  const isAuthenticated = Boolean(currentUser || userProfile);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        currentRole,
        assignedWarehouse,
        selectedWarehouse,
        isAuthenticated,
        isLoading,
        loginError,
        hasPermission,
        canAccessWarehouse,
        signInUsernamePassword,
        signInGoogle,
        signInDemoRole,
        resetPassword: handleResetPassword,
        changePassword,
        logout,
        switchRole,
        switchWarehouse,
        clearLoginError,
        reloadUserProfile,
        checkHasAdminUser,
        bootstrapFirstAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
