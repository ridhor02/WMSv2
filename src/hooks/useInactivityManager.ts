import { useState, useEffect, useRef, useCallback } from 'react';

export const INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
export const WARNING_TIMEOUT_MS = 4 * 60 * 1000;    // 4 minutes
export const STORAGE_KEY_LAST_ACTIVITY = 'cylinder_last_activity_ts';
export const STORAGE_KEY_LOGOUT_EVENT = 'cylinder_logout_event_ts';

export function useInactivityManager(
  isAuthenticated: boolean,
  onLogout: (reasonMessage: string) => void
) {
  const [isWarningOpen, setIsWarningOpen] = useState<boolean>(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(60);

  const isLoggingOutRef = useRef<boolean>(false);
  const lastEventTimeRef = useRef<number>(0);

  // Update last activity timestamp both in memory and localStorage (multi-tab sync)
  const updateActivityTimestamp = useCallback(() => {
    if (!isAuthenticated || isLoggingOutRef.current) return;

    const now = Date.now();
    // Throttle writing to localStorage to once every 1000ms
    if (now - lastEventTimeRef.current < 1000) return;
    lastEventTimeRef.current = now;

    try {
      localStorage.setItem(STORAGE_KEY_LAST_ACTIVITY, String(now));
    } catch {
      // ignore
    }

    // If warning modal is open, user activity closes warning & resets timer
    setIsWarningOpen((prev) => {
      if (prev) return false;
      return false;
    });
  }, [isAuthenticated]);

  // Force reset activity timer (e.g. "Tetap Login" button click)
  const resetActivityTimer = useCallback(() => {
    const now = Date.now();
    lastEventTimeRef.current = now;
    try {
      localStorage.setItem(STORAGE_KEY_LAST_ACTIVITY, String(now));
    } catch {}
    setIsWarningOpen(false);
  }, []);

  // Execute actual logout
  const triggerAutoLogout = useCallback(
    (reasonMsg: string) => {
      if (isLoggingOutRef.current) return;
      isLoggingOutRef.current = true;

      try {
        localStorage.setItem(STORAGE_KEY_LOGOUT_EVENT, String(Date.now()));
      } catch {}

      setIsWarningOpen(false);
      onLogout(reasonMsg);
    },
    [onLogout]
  );

  // Check elapsed inactive time
  const checkInactivity = useCallback(() => {
    if (!isAuthenticated || isLoggingOutRef.current) return;

    let lastActivity = Number(localStorage.getItem(STORAGE_KEY_LAST_ACTIVITY));
    if (!lastActivity || isNaN(lastActivity)) {
      lastActivity = Date.now();
      try {
        localStorage.setItem(STORAGE_KEY_LAST_ACTIVITY, String(lastActivity));
      } catch {}
    }

    const elapsed = Date.now() - lastActivity;

    // Minute 5 (>= 300,000 ms): Logout
    if (elapsed >= INACTIVITY_TIMEOUT_MS) {
      triggerAutoLogout('Sesi berakhir karena tidak ada aktivitas selama 5 menit. Silakan login kembali.');
      return;
    }

    // Minute 4 (>= 240,000 ms): Show Warning Modal
    if (elapsed >= WARNING_TIMEOUT_MS) {
      const remainingMs = INACTIVITY_TIMEOUT_MS - elapsed;
      const secs = Math.max(1, Math.ceil(remainingMs / 1000));
      setRemainingSeconds(secs);
      setIsWarningOpen(true);
    } else {
      setIsWarningOpen(false);
    }
  }, [isAuthenticated, triggerAutoLogout]);

  // Attach DOM interaction event listeners
  useEffect(() => {
    if (!isAuthenticated) {
      setIsWarningOpen(false);
      isLoggingOutRef.current = false;
      return;
    }

    // Reset timestamp on initial login
    const now = Date.now();
    lastEventTimeRef.current = now;
    try {
      localStorage.setItem(STORAGE_KEY_LAST_ACTIVITY, String(now));
    } catch {}

    const handleUserInteraction = () => {
      updateActivityTimestamp();
    };

    const events = ['click', 'keydown', 'pointerdown', 'touchstart', 'scroll', 'mousemove'];
    events.forEach((evt) => {
      window.addEventListener(evt, handleUserInteraction, { passive: true });
    });

    // Check inactivity every 1 second
    const intervalId = setInterval(() => {
      checkInactivity();
    }, 1000);

    // Immediate check when tab becomes visible or focused
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkInactivity();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    // Multi-tab synchronization
    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY_LAST_ACTIVITY && e.newValue) {
        // Activity occurred in another tab!
        setIsWarningOpen(false);
      } else if (e.key === STORAGE_KEY_LOGOUT_EVENT && e.newValue) {
        // Logout occurred in another tab!
        triggerAutoLogout('Sesi telah diakhiri dari tab browser lain.');
      }
    };

    window.addEventListener('storage', handleStorageEvent);

    return () => {
      events.forEach((evt) => {
        window.removeEventListener(evt, handleUserInteraction);
      });
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, [isAuthenticated, updateActivityTimestamp, checkInactivity, triggerAutoLogout]);

  return {
    isWarningOpen,
    remainingSeconds,
    resetActivityTimer,
    triggerAutoLogout,
  };
}
