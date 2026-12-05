import {
  collection,
  getDocs,
  doc,
  writeBatch,
  setDoc,
} from 'firebase/firestore';
import { db, withFirestoreRetry, handleFirestoreError, OperationType } from '../lib/firebase';
import { UserProfile, AuditLog } from '../types';

export interface OperationalBackupData {
  backupTimestamp: string;
  backupVersion: string;
  backupBy: string;
  cylinders: any[];
  transactions: any[];
  cylinderHistory: any[];
  transfers: any[];
  vendorReturns: any[];
  cylinderPhotos: any[];
  auditLogs: any[];
  attachments: any[];
}

export interface CollectionResetSummary {
  collectionName: string;
  displayName: string;
  count: number;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
  error?: string;
}

export interface OperationalResetResult {
  processId: string;
  timestamp: string;
  performedBy: string;
  summaries: CollectionResetSummary[];
  drivePhotosDeletedCount: number;
  isUsersPreserved: boolean;
  isWarehousesPreserved: boolean;
  isVendorsPreserved: boolean;
  isDriveConfigPreserved: boolean;
}

/**
 * Fetch current record counts for operational data categories including sub-collections
 */
export async function getOperationalDataCounts(): Promise<Record<string, number>> {
  const categories = [
    'cylinders',
    'transactions',
    'cylinder_history',
    'transfers',
    'vendor_returns',
    'cylinder_photos',
    'audit_logs',
    'attachments',
  ];

  const counts: Record<string, number> = {};

  for (const cat of categories) {
    try {
      const snap = await withFirestoreRetry(() => getDocs(collection(db, cat)));
      counts[cat] = snap.size;
    } catch (err) {
      console.warn(`Could not fetch count for collection ${cat}:`, err);
      counts[cat] = 0;
    }
  }

  return counts;
}

/**
 * Generate full operational backup JSON and trigger client download
 */
export async function downloadOperationalBackup(adminUser: UserProfile): Promise<OperationalBackupData> {
  const fetchCategory = async (catName: string) => {
    try {
      const snap = await withFirestoreRetry(() => getDocs(collection(db, catName)));
      const list: any[] = [];
      snap.forEach((d) => list.push({ _id: d.id, ...d.data() }));
      return list;
    } catch {
      return [];
    }
  };

  const cylinders = await fetchCategory('cylinders');
  const transactions = await fetchCategory('transactions');
  const cylinderHistory = await fetchCategory('cylinder_history');
  const transfers = await fetchCategory('transfers');
  const vendorReturns = await fetchCategory('vendor_returns');
  const cylinderPhotos = await fetchCategory('cylinder_photos');
  const auditLogs = await fetchCategory('audit_logs');
  const attachments = await fetchCategory('attachments');

  const nowIso = new Date().toISOString();
  const backupData: OperationalBackupData = {
    backupTimestamp: nowIso,
    backupVersion: '1.0.0',
    backupBy: adminUser.displayName || adminUser.email || adminUser.username || 'ADMIN',
    cylinders,
    transactions,
    cylinderHistory,
    transfers,
    vendorReturns,
    cylinderPhotos,
    auditLogs,
    attachments,
  };

  // Trigger browser JSON file download
  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateSlug = nowIso.slice(0, 10).replace(/-/g, '');
  const timeSlug = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
  a.href = url;
  a.download = `backup_cylinder_operational_${dateSlug}_${timeSlug}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return backupData;
}

/**
 * Robustly delete documents from a Firestore collection and any potential nested sub-collections
 * using batched writes (`writeBatch`) with exponential retry backoff.
 */
async function deleteCollectionInBatches(
  collectionName: string,
  onBatchDeleted?: (deletedCount: number) => void
): Promise<number> {
  let snap;
  try {
    snap = await withFirestoreRetry(() => getDocs(collection(db, collectionName)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }

  if (!snap || snap.docs.length === 0) return 0;

  const docs = snap.docs;
  let totalDeleted = 0;
  const BATCH_SIZE = 400; // Safe threshold below Firestore limit of 500 operations per batch

  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const chunk = docs.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);

    for (const docSnap of chunk) {
      // 1. Delete the document reference itself
      batch.delete(docSnap.ref);

      // 2. Check for common known sub-collections per document if applicable (e.g., history, sub-items)
      // For general resilience, we check sub-collection references if any exist
      try {
        const subColNames = ['history', 'items', 'attachments', 'logs'];
        for (const subName of subColNames) {
          try {
            const subSnap = await getDocs(collection(db, `${collectionName}/${docSnap.id}/${subName}`));
            if (!subSnap.empty) {
              subSnap.forEach((subDoc) => {
                batch.delete(subDoc.ref);
                totalDeleted++;
              });
            }
          } catch {
            // Ignore if sub-collection doesn't exist
          }
        }
      } catch {
        // Continue even if subcollection check fails
      }
    }

    try {
      await withFirestoreRetry(() => batch.commit());
      totalDeleted += chunk.length;
      if (onBatchDeleted) onBatchDeleted(totalDeleted);
    } catch (batchErr) {
      handleFirestoreError(batchErr, OperationType.DELETE, collectionName);
    }
  }

  return totalDeleted;
}

/**
 * Executes full operational database reset while strictly preserving user accounts,
 * roles, permissions, warehouse masters, vendor masters, and configuration settings.
 */
export async function executeOperationalReset(
  adminUser: UserProfile,
  options: {
    deleteDriveFiles: boolean;
    driveAccessToken?: string | null;
    onProgress?: (stage: string, percentage: number) => void;
  }
): Promise<OperationalResetResult> {
  if (adminUser.role !== 'ADMIN') {
    throw new Error('Akses Ditolak (403): Hanya role ADMIN terautentikasi yang diizinkan mereset database.');
  }

  const processId = `PROC-RESET-${Date.now()}`;
  const nowIso = new Date().toISOString();
  const summaries: CollectionResetSummary[] = [];
  let drivePhotosDeletedCount = 0;

  const updateProgress = (stage: string, pct: number) => {
    if (options.onProgress) options.onProgress(stage, pct);
  };

  updateProgress('Mempersiapkan operasi reset database operasional...', 5);

  // 1. Delete Drive Files if explicitly requested
  if (options.deleteDriveFiles && options.driveAccessToken) {
    updateProgress('Mengidentifikasi & menghapus file foto operasional di Google Drive...', 10);
    try {
      const photosSnap = await withFirestoreRetry(() => getDocs(collection(db, 'cylinder_photos')));
      const driveFileIds: string[] = [];
      photosSnap.forEach((d) => {
        const data = d.data();
        if (data.driveFileId) driveFileIds.push(data.driveFileId);
      });

      for (const fileId of driveFileIds) {
        try {
          await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${options.driveAccessToken}` },
          });
          drivePhotosDeletedCount++;
        } catch (driveErr) {
          console.warn(`Could not delete Drive file ${fileId}:`, driveErr);
        }
      }
    } catch (err) {
      console.warn('Error fetching cylinder_photos for Drive deletion:', err);
    }
  }

  // Define operational collections list to reset
  const targets = [
    { cat: 'cylinders', name: 'Master Tabung Gas (cylinders)', startPct: 20, endPct: 32 },
    { cat: 'transactions', name: 'Transaksi Operasional (transactions)', startPct: 32, endPct: 45 },
    { cat: 'cylinder_history', name: 'Histori Perpindahan (cylinder_history)', startPct: 45, endPct: 58 },
    { cat: 'transfers', name: 'Transfer Antar-Warehouse (transfers)', startPct: 58, endPct: 70 },
    { cat: 'vendor_returns', name: 'Pengembalian & Rekonsiliasi Vendor (vendor_returns)', startPct: 70, endPct: 80 },
    { cat: 'cylinder_photos', name: 'Metadata Foto Operasional (cylinder_photos)', startPct: 80, endPct: 88 },
    { cat: 'attachments', name: 'Lampiran Dokumen (attachments)', startPct: 88, endPct: 93 },
    { cat: 'audit_logs', name: 'Log Audit Operasional (audit_logs)', startPct: 93, endPct: 96 },
  ];

  for (const t of targets) {
    updateProgress(`Memproses pembersihan koleksi ${t.name}...`, t.startPct);
    try {
      const deletedCount = await deleteCollectionInBatches(t.cat);
      summaries.push({
        collectionName: t.cat,
        displayName: t.name,
        count: deletedCount,
        status: 'SUCCESS',
      });
    } catch (err: any) {
      console.error(`Failed to reset collection ${t.cat}:`, err);
      summaries.push({
        collectionName: t.cat,
        displayName: t.name,
        count: 0,
        status: 'FAILED',
        error: err.message || 'Gagal menghapus koleksi.',
      });
    }
  }

  updateProgress('Mencatat log audit reset database resmi...', 98);

  // Write permanent official security audit log record for reset operation
  const auditId = `AUD-RESET-${Date.now()}`;
  const resetAuditLog: AuditLog = {
    id: auditId,
    logId: auditId,
    action: 'SYSTEM_MAINTENANCE_RESET',
    module: 'SYSTEM_MAINTENANCE',
    entityType: 'SYSTEM',
    entityId: processId,
    details: {
      processId,
      deletedSummaries: summaries,
      drivePhotosDeletedCount,
      deleteDriveFilesOption: options.deleteDriveFiles,
      systemNotice: 'Database operasional telah dibersihkan secara aman oleh Administrator.',
    },
    performedBy: adminUser.displayName || adminUser.username || adminUser.email,
    performedByUid: adminUser.uid,
    timestamp: nowIso,
  };

  try {
    await withFirestoreRetry(() => setDoc(doc(db, 'audit_logs', auditId), resetAuditLog));
  } catch (auditErr) {
    console.warn('Could not save reset audit log:', auditErr);
  }

  updateProgress('Reset database operasional selesai 100%!', 100);

  return {
    processId,
    timestamp: nowIso,
    performedBy: adminUser.displayName || adminUser.username || adminUser.email,
    summaries,
    drivePhotosDeletedCount,
    isUsersPreserved: true,
    isWarehousesPreserved: true,
    isVendorsPreserved: true,
    isDriveConfigPreserved: true,
  };
}
