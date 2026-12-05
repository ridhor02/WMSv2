import { doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AuditLog, UserRole } from '../types';

export interface RecordAuditParams {
  action:
    | 'LOGIN'
    | 'LOGOUT'
    | 'CREATE CYLINDER'
    | 'EDIT CYLINDER'
    | 'RECEIVE'
    | 'ISSUE'
    | 'RETURN'
    | 'TRANSFER'
    | 'RECEIVE TRANSFER'
    | 'ADJUSTMENT'
    | 'UPLOAD PHOTO'
    | 'APPROVAL'
    | 'EXPORT REPORT'
    | string;
  module: 'AUTH' | 'CYLINDER_MASTER' | 'TRANSACTIONS' | 'PHOTOS' | 'REPORTS' | string;
  recordId: string;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole | string;
  };
  oldValue?: any;
  newValue?: any;
  details?: Record<string, any>;
}

export function removeUndefinedRecursively<T = any>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => removeUndefinedRecursively(item)) as any;
  }
  const result: any = {};
  for (const key of Object.keys(obj)) {
    const value = (obj as any)[key];
    if (value !== undefined) {
      result[key] = removeUndefinedRecursively(value);
    }
  }
  return result;
}

export function buildAuditLogObject(params: {
  logId?: string;
  action: string;
  module: string;
  recordId: string;
  entityType?: string;
  entityId?: string;
  user: { uid: string; email: string; displayName?: string; role?: UserRole | string };
  details?: any;
  oldValue?: any;
  newValue?: any;
}): AuditLog {
  const logId = params.logId || `AUD-${Date.now().toString().slice(-7)}-${Math.floor(Math.random() * 900 + 100)}`;
  const nowIso = new Date().toISOString();
  const deviceInfo = typeof navigator !== 'undefined' ? navigator.userAgent : 'Web Browser';

  const rawLog: AuditLog = {
    logId,
    action: params.action,
    module: params.module,
    recordId: params.recordId,
    entityType: params.entityType || params.module || 'MASTER_VENDOR',
    entityId: params.entityId || params.recordId || 'SYSTEM',
    userId: params.user?.uid || 'anonymous',
    userName: params.user?.displayName || params.user?.email || 'Anonymous User',
    role: params.user?.role || 'STOREMAN',
    timestamp: nowIso,
    oldValue: params.oldValue !== undefined ? params.oldValue : null,
    newValue: params.newValue !== undefined ? params.newValue : (params.details !== undefined ? params.details : null),
    deviceInfo,
    details: params.details || {},
    performedBy: params.user?.displayName || params.user?.email || 'Anonymous',
    performedByUid: params.user?.uid || 'anonymous',
  };

  return removeUndefinedRecursively(rawLog);
}

export async function recordAudit(params: RecordAuditParams): Promise<void> {
  try {
    const auditDoc = buildAuditLogObject(params);
    await setDoc(doc(db, 'audit_logs', auditDoc.logId), auditDoc);
  } catch (err) {
    console.warn('Failed to record audit log:', err);
    // Fail silently in background so transactional flows are never broken by analytics logging
  }
}
