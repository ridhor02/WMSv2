import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  runTransaction,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, withFirestoreRetry } from '../lib/firebase';
import { checkUserPermission, checkUserWarehouseAccess } from '../lib/permissions';
import { recordAudit, buildAuditLogObject } from './auditService';
import { isCancellationTransaction } from '../utils/cancellationUtils';
import { isCylinderBlockedBySafetyHold } from './inspectionService';
import {
  Cylinder,
  Transaction,
  AuditLog,
  Warehouse,
  CylinderStatus,
  TransactionType,
  UserProfile,
  VendorModel,
  UserRole,
  TransferRecord,
  ReturnCondition,
  VendorType,
  VendorStatus,
} from '../types';

export interface CreateCylinderInput {
  cylinderNumber: string;
  serialNumber?: string | null;
  gasType: string;
  capacity: string;
  cylinderSize?: string;
  warehouse: Warehouse;
  vendorId?: string | null;
  locationDetail?: string;
  notes?: string;
  photoUrl?: string;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  initialStatus?: CylinderStatus;
}

export {
  updateCylinder,
  executeReceiveTransaction,
  executeBulkReceiveTransaction,
  executeIssueTransaction,
  executeBulkIssueTransaction,
  executeReturnTransaction,
  executeCreateTransferTransaction,
  executeBulkCreateTransferTransaction,
  executeReceiveTransferTransaction,
  executeCancelTransferTransaction,
  getTransfersList,
  getTransferById,
  initDefaultVendors,
  getDepartments,
  initDefaultDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  getLatestReceiveRecordForCylinder,
  getCylinderSizesMaster,
  initDefaultCylinderSizesMaster,
  createCylinderSizeMaster,
  updateCylinderSizeMaster,
  deleteCylinderSizeMaster,
  type CylinderSizeModel,
  type ReceiveCylinderDTO,
  type ReceiveCylinderResult,
  type BulkReceiveCylinderDTO,
  type BulkReceiveResult,
  type IssueCylinderDTO,
  type IssueCylinderResult,
  type BulkIssueCylinderDTO,
  type BulkIssueResult,
  type ReturnCylinderDTO,
  type ReturnCylinderResult,
  type CreateTransferDTO,
  type CreateTransferResult,
  type BulkCreateTransferDTO,
  type BulkCreateTransferResult,
  type ReceiveTransferDTO,
  type ReceiveTransferResult,
  type CancelTransferDTO,
} from './cylinderDbService';

export interface ExecuteTransactionInput {
  cylinderNumber: string;
  transactionType: TransactionType;
  sourceWarehouse?: Warehouse | null;
  destinationWarehouse?: Warehouse | null;
  newStatus?: CylinderStatus;
  usedBy?: string;
  equipment?: string;
  locationDetail?: string;
  vendorName?: string;
  referenceDocNumber?: string;
  notes?: string;
  photoUrl?: string;
  performer: {
    uid: string;
    email: string;
    displayName: string;
  };
}

// Generate normalized ID for cylinder document
export function normalizeCylinderId(cylinderNumber: string): string {
  return cylinderNumber.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
}

/**
 * Real-time listener for cylinders
 */
export function subscribeToCylinders(
  callback: (cylinders: Cylinder[]) => void,
  warehouseFilter?: Warehouse | 'ALL'
): Unsubscribe {
  const cylindersRef = collection(db, 'cylinders');
  const q = warehouseFilter && warehouseFilter !== 'ALL'
    ? query(cylindersRef, where('currentWarehouse', '==', warehouseFilter))
    : query(cylindersRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const cylinders: Cylinder[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as any;
        const status = data.currentStatus || data.status || 'AVAILABLE';
        const capacity = data.cylinderSize || data.capacity || '';
        const cleanNum = (data.cylinderNumber || docSnap.id).replace(/[^A-Z0-9]/g, '');
        cylinders.push({
          id: docSnap.id,
          cylinderId: docSnap.id,
          ...data,
          status,
          currentStatus: status,
          capacity,
          cylinderSize: capacity,
          barcode: data.barcode || `BC-${cleanNum}`,
          serialNumber: data.serialNumber || `SN-2024-${cleanNum}`,
        } as Cylinder);
      });
      // Sort in-memory to prevent requiring composite indexing
      cylinders.sort((a, b) => (a.cylinderNumber || '').localeCompare(b.cylinderNumber || ''));
      callback(cylinders);
    },
    (error) => {
      console.error('Cylinders snapshot listener error:', error);
      try {
        handleFirestoreError(error, OperationType.GET, 'cylinders');
      } catch (err) {
        // Caught to prevent React app crash on snapshot error
      }
    }
  );
}

/**
 * Fetch a single cylinder by its number
 */
export async function getCylinderByNumber(cylinderNumber: string): Promise<Cylinder | null> {
  const rawInput = (cylinderNumber || '').trim();
  if (!rawInput) return null;
  const docId = normalizeCylinderId(rawInput);
  const cleanUpper = rawInput.toUpperCase();
  try {
    const docSnap = await withFirestoreRetry(() => getDoc(doc(db, 'cylinders', docId)));
    if (docSnap.exists()) {
      return { id: docSnap.id, cylinderId: docSnap.id, ...docSnap.data() } as Cylinder;
    }
    if (rawInput !== docId) {
      const rawSnap = await withFirestoreRetry(() => getDoc(doc(db, 'cylinders', rawInput)));
      if (rawSnap.exists()) {
        return { id: rawSnap.id, cylinderId: rawSnap.id, ...rawSnap.data() } as Cylinder;
      }
    }
    const qNum = query(
      collection(db, 'cylinders'),
      where('cylinderNumber', '==', cleanUpper),
      limit(1)
    );
    const numSnap = await withFirestoreRetry(() => getDocs(qNum));
    if (!numSnap.empty) {
      const found = numSnap.docs[0];
      return { id: found.id, cylinderId: found.id, ...found.data() } as Cylinder;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `cylinders/${docId}`);
  }
}

/**
 * Check if a cylinder number already exists (pencegahan duplikasi)
 */
export async function checkCylinderExists(cylinderNumber: string): Promise<boolean> {
  const docId = normalizeCylinderId(cylinderNumber);
  try {
    const docSnap = await withFirestoreRetry(() => getDoc(doc(db, 'cylinders', docId)));
    return docSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `cylinders/${docId}`);
  }
}

/**
 * Register a new cylinder with verification against duplicates
 */
export async function registerCylinder(
  input: CreateCylinderInput,
  performer: { uid: string; email: string; displayName: string; role?: any; permissions?: any; assignedWarehouse?: any }
): Promise<Cylinder> {
  // 0. Permission & Warehouse Enforcement
  if (!checkUserPermission(performer as any, 'CYLINDER_MASTER', 'create')) {
    throw new Error('Akses Ditolak (403): Sesi Anda tidak memiliki izin Create (Tambah Tabung Baru) dari Administrator.');
  }
  if (!checkUserWarehouseAccess(performer as any, input.warehouse)) {
    throw new Error(`Akses Ditolak (403): Sesi Anda tidak memiliki akses ke warehouse ${input.warehouse}.`);
  }

  const cleanNumber = input.cylinderNumber.trim().toUpperCase();
  const docId = normalizeCylinderId(cleanNumber);

  // 1. Prevent duplicate cylinder number
  const exists = await checkCylinderExists(cleanNumber);
  if (exists) {
    throw new Error(`Nomor tabung "${cleanNumber}" sudah terdaftar di sistem! Gunakan nomor unik lain.`);
  }

  const initStatus = input.initialStatus || 'AVAILABLE';
  const nowIso = new Date().toISOString();
  const newCylinder: Cylinder = {
    id: docId,
    cylinderId: docId,
    cylinderNumber: cleanNumber,
    serialNumber: input.serialNumber?.trim() || null,
    snNumber: input.serialNumber?.trim() || null,
    gasType: input.gasType.trim(),
    cylinderSize: (input.cylinderSize || input.capacity).trim(),
    capacity: (input.capacity || input.cylinderSize || '').trim(),
    vendorId: input.vendorId || null,
    currentStatus: initStatus,
    status: initStatus,
    currentWarehouse: input.warehouse,
    currentLocationDetail: input.locationDetail?.trim() || 'Main Storage Rack',
    locationDetail: input.locationDetail?.trim() || 'Main Storage Rack',
    currentUser: '',
    currentPIC: '',
    currentEquipment: '',
    statusChangedAt: nowIso,
    holdingStartDate: nowIso,
    lastMovementDate: nowIso,
    qrCodeData: JSON.stringify({ cyl: cleanNumber, type: input.gasType, cap: input.capacity, vendor: input.vendorId || 'INTERNAL' }),
    photoUrl: input.photoUrl || '',
    photoMetadataId: input.photoMetadataId || null,
    photoStoragePath: input.photoStoragePath || null,
    notes: input.notes?.trim() || '',
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: performer.email,
    updatedBy: performer.email,
  };

  const trxId = `TRX-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const initialTransaction: Transaction = {
    id: trxId,
    transactionId: trxId,
    transactionNumber: trxId,
    cylinderId: docId,
    cylinderNumber: cleanNumber,
    transactionType: 'RECEIVE',
    fromWarehouse: null,
    toWarehouse: input.warehouse,
    sourceWarehouse: null,
    destinationWarehouse: input.warehouse,
    vendorId: input.vendorId || null,
    previousStatus: initStatus,
    newStatus: initStatus,
    locationDetail: newCylinder.currentLocationDetail,
    referenceDocNumber: 'INITIAL-REGISTRATION',
    documentNumber: 'INITIAL-REGISTRATION',
    notes: input.notes?.trim() || `Pendaftaran tabung ke warehouse ${input.warehouse} (${initStatus})`,
    photoUrl: input.photoUrl,
    photoMetadataId: input.photoMetadataId || null,
    photoStoragePath: input.photoStoragePath || null,
    performedBy: performer.displayName || performer.email,
    performedByUid: performer.uid,
    createdBy: performer.email,
    timestamp: nowIso,
    transactionDate: nowIso,
    createdAt: nowIso,
  };

  const histId = `HIST-${docId}-${Date.now().toString().slice(-4)}`;
  const historySnapshot = {
    historyId: histId,
    cylinderId: docId,
    cylinderNumber: cleanNumber,
    transactionId: trxId,
    transactionType: 'RECEIVE',
    previousState: {},
    newState: {
      status: 'AVAILABLE',
      warehouse: input.warehouse,
      location: newCylinder.currentLocationDetail,
    },
    recordedAt: nowIso,
    recordedBy: performer.email,
  };

  const auditLog = buildAuditLogObject({
    action: 'CYLINDER_REGISTERED',
    module: 'CYLINDER_MASTER',
    recordId: cleanNumber,
    entityType: 'CYLINDER',
    entityId: cleanNumber,
    user: performer,
    details: {
      cylinderNumber: cleanNumber,
      gasType: input.gasType,
      capacity: input.capacity,
      cylinderSize: input.cylinderSize || input.capacity,
      warehouse: input.warehouse,
      vendorId: input.vendorId || null,
    },
  });
  const auditId = auditLog.logId;

  // Atomic batch write across collections
  const batch = writeBatch(db);
  batch.set(doc(db, 'cylinders', docId), removeUndefinedRecursively(newCylinder));
  batch.set(doc(db, 'transactions', trxId), removeUndefinedRecursively(initialTransaction));
  batch.set(doc(db, 'cylinder_history', histId), removeUndefinedRecursively(historySnapshot));
  batch.set(doc(db, 'audit_logs', auditId), removeUndefinedRecursively(auditLog));

  try {
    await withFirestoreRetry(() => batch.commit());
    return newCylinder;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cylinders/${docId}`);
  }
}

/**
 * Execute a valid state-changing transaction on a cylinder
 * Guarantees consistency between cylinder status, history transaction, and audit trail
 */
export async function executeCylinderTransaction(input: ExecuteTransactionInput): Promise<Transaction> {
  const cleanNumber = (input.cylinderNumber || '').trim().toUpperCase();
  if (!cleanNumber) {
    throw new Error('Nomor tabung wajib diisi.');
  }
  const docId = normalizeCylinderId(cleanNumber);
  const authUid = auth.currentUser?.uid || input.performer.uid;
  const nowIso = new Date().toISOString();
  const trxId = `TRX-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-${docId}-${Date.now().toString().slice(-5)}`;

  let savedTrx: Transaction | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const cylRef = doc(db, 'cylinders', docId);
      const cylSnap = await tx.get(cylRef);
      if (!cylSnap.exists()) {
        throw new Error(`Tabung "${cleanNumber}" tidak ditemukan di database.`);
      }

      const freshCyl = { ...(cylSnap.data() as Cylinder), id: cylSnap.id, cylinderId: cylSnap.id };
      const prevStatus = freshCyl.currentStatus || freshCyl.status;

      if (['ISSUE', 'TRANSFER', 'RECEIVE_TRANSFER', 'RETURN_TO_VENDOR'].includes(input.transactionType)) {
        const holdCheck = isCylinderBlockedBySafetyHold(freshCyl);
        if (holdCheck.blocked) {
          throw new Error(`TRANSAKSI ${input.transactionType} DIBLOKIR: ${holdCheck.reason}`);
        }
      }

      let targetStatus: CylinderStatus = input.newStatus || prevStatus;
      let targetWarehouse: Warehouse | null = freshCyl.currentWarehouse;
      let targetUser = freshCyl.currentUser || '';
      let targetEquip = freshCyl.currentEquipment || '';
      let targetLoc = input.locationDetail?.trim() || freshCyl.locationDetail || '';

      switch (input.transactionType) {
        case 'ISSUE':
          if (prevStatus !== 'AVAILABLE') {
            throw new Error(`Hanya tabung berstatus AVAILABLE yang dapat di-ISSUE (saat ini: ${prevStatus}).`);
          }
          targetStatus = 'IN_USE';
          targetUser = input.usedBy?.trim() || '';
          targetEquip = input.equipment?.trim() || '';
          break;
        case 'RETURN':
          if (prevStatus !== 'IN_USE' && prevStatus !== 'DAMAGED') {
            throw new Error(`Hanya tabung IN_USE yang dapat di-RETURN (saat ini: ${prevStatus}).`);
          }
          targetStatus = input.newStatus || 'AVAILABLE';
          targetUser = '';
          targetEquip = '';
          break;
        case 'TRANSFER':
          if (prevStatus !== 'AVAILABLE' && prevStatus !== 'EMPTY') {
            throw new Error(`Hanya tabung AVAILABLE atau EMPTY yang dapat di-TRANSFER (saat ini: ${prevStatus}).`);
          }
          targetStatus = 'TRANSFER';
          break;
        case 'RECEIVE_TRANSFER':
          if (prevStatus !== 'TRANSFER') {
            throw new Error(`Hanya tabung TRANSFER yang dapat diterima (saat ini: ${prevStatus}).`);
          }
          targetStatus = freshCyl.underlyingStatus === 'EMPTY' ? 'EMPTY' : 'AVAILABLE';
          if (input.destinationWarehouse) targetWarehouse = input.destinationWarehouse;
          break;
        case 'RETURN_TO_VENDOR':
          targetStatus = 'RETURNED_TO_VENDOR';
          targetUser = '';
          targetEquip = '';
          break;
        case 'RECEIVE':
          targetStatus = input.newStatus || 'AVAILABLE';
          if (input.destinationWarehouse) targetWarehouse = input.destinationWarehouse;
          targetUser = '';
          targetEquip = '';
          break;
        case 'ADJUSTMENT':
          targetStatus = input.newStatus || prevStatus;
          if (input.destinationWarehouse) targetWarehouse = input.destinationWarehouse;
          break;
        default:
          throw new Error(`Tipe transaksi "${input.transactionType}" tidak valid.`);
      }

      const trxRecord: Transaction = {
        id: trxId,
        transactionId: trxId,
        transactionNumber: trxId,
        cylinderId: docId,
        cylinderNumber: freshCyl.cylinderNumber,
        transactionType: input.transactionType,
        fromWarehouse: input.sourceWarehouse || freshCyl.currentWarehouse,
        toWarehouse: input.destinationWarehouse || targetWarehouse,
        sourceWarehouse: input.sourceWarehouse || freshCyl.currentWarehouse,
        destinationWarehouse: input.destinationWarehouse || targetWarehouse,
        vendorId: freshCyl.vendorId || null,
        vendorName: input.vendorName || freshCyl.vendorName || undefined,
        usedBy: targetUser,
        PIC: targetUser,
        equipment: targetEquip,
        locationDetail: targetLoc,
        previousStatus: prevStatus,
        newStatus: targetStatus,
        referenceDocNumber: input.referenceDocNumber?.trim(),
        documentNumber: input.referenceDocNumber?.trim(),
        notes: input.notes?.trim() || '',
        photoUrl: input.photoUrl,
        performedBy: input.performer.displayName || input.performer.email,
        performedByUid: authUid,
        createdBy: input.performer.email,
        timestamp: nowIso,
        transactionDate: nowIso,
        createdAt: nowIso,
      };

      const updatedCylinder: Partial<Cylinder> = {
        currentStatus: targetStatus,
        status: targetStatus,
        currentWarehouse: targetWarehouse,
        currentUser: targetUser,
        currentPIC: targetUser,
        currentEquipment: targetEquip,
        locationDetail: targetLoc,
        currentLocationDetail: targetLoc,
        ...(input.transactionType === 'TRANSFER' ? { underlyingStatus: prevStatus } : {}),
        ...(input.transactionType === 'RECEIVE_TRANSFER' ? { underlyingStatus: null } : {}),
        lastMovementDate: nowIso,
        statusChangedAt: nowIso,
        updatedAt: nowIso,
        updatedBy: input.performer.email,
      };

      const histDoc = {
        historyId: histId,
        cylinderId: docId,
        cylinderNumber: freshCyl.cylinderNumber,
        transactionId: trxId,
        transactionType: input.transactionType,
        previousState: { status: prevStatus, warehouse: freshCyl.currentWarehouse },
        newState: { status: targetStatus, warehouse: targetWarehouse },
        recordedAt: nowIso,
        recordedBy: input.performer.email,
      };

      const auditLog = buildAuditLogObject({
        action: `TRANSACTION_${input.transactionType}`,
        module: 'TRANSACTIONS',
        recordId: trxId,
        entityType: 'TRANSACTION',
        entityId: trxId,
        user: { ...input.performer, uid: authUid },
        details: {
          cylinderNumber: freshCyl.cylinderNumber,
          previousStatus: prevStatus,
          newStatus: targetStatus,
          warehouse: targetWarehouse,
        },
      });

      tx.update(cylRef, removeUndefinedRecursively(updatedCylinder));
      tx.set(doc(db, 'transactions', trxId), removeUndefinedRecursively(trxRecord));
      tx.set(doc(db, 'cylinder_history', histId), removeUndefinedRecursively(histDoc));
      tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedRecursively(auditLog));

      savedTrx = trxRecord;
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('DIBLOKIR') || err.message.includes('tidak ditemukan') || err.message.includes('Hanya tabung'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `cylinders/${docId}`);
  }

  if (!savedTrx) {
    throw new Error('Gagal memproses transaksi tabung.');
  }
  return savedTrx;
}

/**
 * Fetch movement history for a specific cylinder (Sorted chronological newest first)
 */
export async function getCylinderHistory(cylinderNumber: string): Promise<Transaction[]> {
  try {
    const cleanNum = cylinderNumber.trim().toUpperCase();
    const cleanId = normalizeCylinderId(cleanNum);

    // Query by cylinderNumber
    const qNum = query(
      collection(db, 'transactions'),
      where('cylinderNumber', '==', cleanNum)
    );
    const snapNum = await getDocs(qNum);
    const map = new Map<string, Transaction>();

    snapNum.forEach((d) => {
      const data = d.data() as Transaction;
      const key = d.id || data.transactionId || data.id || `TRX-${Math.random()}`;
      map.set(key, { id: d.id, ...data });
    });

    // Also check by cylinderId to catch any historical records
    if (map.size === 0) {
      const qId = query(
        collection(db, 'transactions'),
        where('cylinderId', '==', cleanId)
      );
      const snapId = await getDocs(qId);
      snapId.forEach((d) => {
        const data = d.data() as Transaction;
        const key = d.id || data.transactionId || data.id || `TRX-${Math.random()}`;
        map.set(key, { id: d.id, ...data });
      });
    }

    // Also check historical CANCELLED transfers for this cylinder so cancellations
    // recorded before transaction-level cancellation logging still appear in mutasi tabung.
    try {
      let trfSnap = await getDocs(
        query(collection(db, 'transfers'), where('cylinderNumber', '==', cleanNum))
      );
      if (trfSnap.empty) {
        trfSnap = await getDocs(
          query(collection(db, 'transfers'), where('cylinderId', '==', cleanId))
        );
      }

      const existingValues = Array.from(map.values());
      trfSnap.forEach((d) => {
        const tr = d.data() as TransferRecord;
        if (tr.status !== 'CANCELLED') return;

        const trId = tr.transferId || d.id;
        const alreadyRecorded = existingValues.some((existing) => {
          if (!isCancellationTransaction(existing)) return false;
          if (existing.referenceDocNumber === trId) return true;
          if ((existing.transactionId || existing.id || '').includes(trId)) return true;
          if (
            tr.documentNumber &&
            existing.documentNumber &&
            existing.documentNumber.trim() === tr.documentNumber.trim()
          ) {
            return true;
          }
          return false;
        });

        if (!alreadyRecorded) {
          const cancelKey = `CANCEL-${trId}`;
          const restoredStatus: CylinderStatus =
            tr.previousStatus && tr.previousStatus !== 'TRANSFER'
              ? tr.previousStatus
              : 'AVAILABLE';
          const cancelTime = tr.cancelledAt || tr.updatedAt || tr.createdAt || new Date().toISOString();
          const reason = (tr.cancelReason || 'Transfer dibatalkan oleh petugas').trim();

          map.set(cancelKey, {
            id: cancelKey,
            transactionId: cancelKey,
            transactionType: 'ADJUSTMENT',
            isCancellation: true,
            cancelledActivity: 'TRANSFER',
            cancelReason: reason,
            cylinderId: tr.cylinderId || cleanId,
            cylinderNumber: tr.cylinderNumber || cleanNum,
            fromWarehouse: tr.sourceWarehouse,
            toWarehouse: tr.sourceWarehouse,
            sourceWarehouse: tr.sourceWarehouse,
            destinationWarehouse: tr.destinationWarehouse,
            documentNumber: tr.documentNumber,
            referenceDocNumber: trId,
            transactionDate: cancelTime,
            timestamp: cancelTime,
            createdAt: cancelTime,
            previousStatus: 'TRANSFER',
            newStatus: restoredStatus,
            locationDetail: `Warehouse ${tr.sourceWarehouse} (Transfer Dibatalkan)`,
            notes: `PEMBATALAN TRANSFER (${tr.sourceWarehouse} → ${tr.destinationWarehouse}, Dok: ${tr.documentNumber}): ${reason} | Status tabung dikembalikan ke ${restoredStatus}`,
            performedBy: tr.cancelledBy || tr.updatedBy || tr.createdBy || 'System',
            createdBy: tr.cancelledBy || tr.updatedBy || tr.createdBy || 'System',
          });
        }
      });
    } catch {
      // Non-fatal: continue returning transactions already loaded
    }

    const history = Array.from(map.values());
    // In-memory sort newest first
    history.sort((a, b) => {
      const dateA = new Date(a.timestamp || a.transactionDate || a.createdAt || 0).getTime();
      const dateB = new Date(b.timestamp || b.transactionDate || b.createdAt || 0).getTime();
      return dateB - dateA;
    });

    return history;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'transactions');
  }
}

/**
 * Real-time listener for all immutable transactions (audit ledger & reconciliation)
 */
export function subscribeToTransactions(
  callback: (transactions: Transaction[]) => void,
  maxLimit: number = 500
): Unsubscribe {
  const q = query(collection(db, 'transactions'), limit(maxLimit));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Transaction[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Transaction);
      });
      list.sort((a, b) => {
        const dateA = new Date(a.transactionDate || a.timestamp || a.createdAt || 0).getTime();
        const dateB = new Date(b.transactionDate || b.timestamp || b.createdAt || 0).getTime();
        return dateB - dateA;
      });
      callback(list);
    },
    (error) => {
      console.error('Transactions snapshot listener error:', error);
    }
  );
}

/**
 * Fetch all transactions once
 */
export async function getAllTransactions(maxLimit: number = 500): Promise<Transaction[]> {
  try {
    const q = query(collection(db, 'transactions'), limit(maxLimit));
    const snap = await getDocs(q);
    const list: Transaction[] = [];
    snap.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() } as Transaction);
    });
    list.sort((a, b) => {
      const dateA = new Date(a.transactionDate || a.timestamp || a.createdAt || 0).getTime();
      const dateB = new Date(b.transactionDate || b.timestamp || b.createdAt || 0).getTime();
      return dateB - dateA;
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'transactions');
    return [];
  }
}

/**
 * Real-time listener for vendors
 */
export function subscribeToVendors(
  callback: (vendors: VendorModel[]) => void
): Unsubscribe {
  const q = collection(db, 'vendors');
  return onSnapshot(
    q,
    (snapshot) => {
      const list: VendorModel[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as any;
        const normalized: VendorModel = {
          vendorId: data.vendorId || docSnap.id,
          vendorCode: data.vendorCode || (data.vendorId ? data.vendorId.replace(/^VND-/, '') : docSnap.id),
          vendorName: data.vendorName || 'Unnamed Vendor',
          vendorType: (data.vendorType as VendorType) || 'GAS SUPPLIER',
          contactPerson: data.contactPerson || '-',
          phone: data.phone || '',
          email: data.email || '',
          address: data.address || '',
          taxId: data.taxId || '',
          status: (data.status as VendorStatus) || (data.isActive !== false ? 'ACTIVE' : 'INACTIVE'),
          isActive: data.status ? data.status === 'ACTIVE' : (data.isActive !== false),
          notes: data.notes || '',
          createdAt: data.createdAt || new Date().toISOString(),
          createdBy: data.createdBy || '',
          updatedAt: data.updatedAt || '',
          updatedBy: data.updatedBy || '',
        };
        list.push(normalized);
      });
      list.sort((a, b) => a.vendorName.localeCompare(b.vendorName));
      callback(list);
    },
    (error) => {
      console.error('Vendors snapshot listener error:', error);
    }
  );
}

/**
 * Fetch all vendors once
 */
export async function getVendors(): Promise<VendorModel[]> {
  try {
    const snap = await getDocs(collection(db, 'vendors'));
    const list: VendorModel[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as any;
      list.push({
        vendorId: data.vendorId || docSnap.id,
        vendorCode: data.vendorCode || (data.vendorId ? data.vendorId.replace(/^VND-/, '') : docSnap.id),
        vendorName: data.vendorName || 'Unnamed Vendor',
        vendorType: (data.vendorType as VendorType) || 'GAS SUPPLIER',
        contactPerson: data.contactPerson || '-',
        phone: data.phone || '',
        email: data.email || '',
        address: data.address || '',
        taxId: data.taxId || '',
        status: (data.status as VendorStatus) || (data.isActive !== false ? 'ACTIVE' : 'INACTIVE'),
        isActive: data.status ? data.status === 'ACTIVE' : (data.isActive !== false),
        notes: data.notes || '',
        createdAt: data.createdAt || new Date().toISOString(),
        createdBy: data.createdBy || '',
        updatedAt: data.updatedAt || '',
        updatedBy: data.updatedBy || '',
      });
    });
    list.sort((a, b) => a.vendorName.localeCompare(b.vendorName));
    return list;
  } catch (err) {
    console.error('Failed to get vendors:', err);
    return [];
  }
}

/**
 * Create a new Vendor
 */
export async function createVendor(
  input: {
    vendorCode: string;
    vendorName: string;
    vendorType: VendorType;
    contactPerson: string;
    phone?: string;
    email?: string;
    address?: string;
    taxId?: string;
    status?: VendorStatus;
    notes?: string;
  },
  user: { uid: string; email?: string; displayName?: string; role?: string }
): Promise<VendorModel> {
  if (user.role !== 'ADMIN') {
    throw new Error('Akses ditolak: Hanya role ADMIN yang memiliki izin untuk mendaftarkan vendor baru.');
  }

  const code = input.vendorCode.trim().toUpperCase();
  const name = input.vendorName.trim();
  const pic = input.contactPerson ? input.contactPerson.trim() : '';

  if (!code) throw new Error('Kode Vendor (Vendor Code) wajib diisi.');
  if (!name) throw new Error('Nama Vendor (Vendor Name) wajib diisi.');
  if (!pic) throw new Error('Nama Contact Person / PIC wajib diisi.');

  // Check code uniqueness
  const existing = await getVendors();
  const duplicate = existing.find((v) => v.vendorCode?.toUpperCase() === code);
  if (duplicate) {
    throw new Error(`Kode vendor "${code}" sudah digunakan oleh "${duplicate.vendorName}". Harap gunakan kode unik.`);
  }

  const vendorId = `VND-${code.replace(/[^A-Z0-9]/g, '') || Date.now()}`;
  const now = new Date().toISOString();
  const status: VendorStatus = input.status || 'ACTIVE';

  const newVendor: VendorModel = {
    vendorId,
    vendorCode: code,
    vendorName: name,
    vendorType: input.vendorType || 'GAS SUPPLIER',
    contactPerson: pic,
    phone: input.phone?.trim() || '',
    email: input.email?.trim() || '',
    address: input.address?.trim() || '',
    taxId: input.taxId?.trim() || '',
    status,
    isActive: status === 'ACTIVE',
    notes: input.notes?.trim() || '',
    createdAt: now,
    createdBy: user.displayName || user.email || user.uid,
    updatedAt: now,
    updatedBy: user.displayName || user.email || user.uid,
  };

  try {
    await setDoc(doc(db, 'vendors', vendorId), newVendor);
  } catch (error: any) {
    handleFirestoreError(error, OperationType.CREATE, `vendors/${vendorId}`);
  }

  // Record audit log
  await recordAudit({
    action: 'CREATE VENDOR',
    module: 'MASTER_VENDOR',
    recordId: vendorId,
    user: {
      uid: user.uid,
      email: user.email || 'unknown',
      displayName: user.displayName || 'User',
      role: (user.role as UserRole) || 'ADMIN',
    },
    newValue: newVendor,
    details: { vendorCode: code, vendorName: name, vendorType: newVendor.vendorType },
  });

  return newVendor;
}

/**
 * Update an existing Vendor
 */
export async function updateVendor(
  vendorId: string,
  input: {
    vendorCode?: string;
    vendorName?: string;
    vendorType?: VendorType;
    contactPerson?: string;
    phone?: string;
    email?: string;
    address?: string;
    taxId?: string;
    status?: VendorStatus;
    notes?: string;
  },
  user: { uid: string; email?: string; displayName?: string; role?: string }
): Promise<void> {
  if (user.role !== 'ADMIN') {
    throw new Error('Akses ditolak: Hanya role ADMIN yang memiliki izin untuk mengubah data vendor.');
  }

  const docRef = doc(db, 'vendors', vendorId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error(`Vendor dengan ID "${vendorId}" tidak ditemukan.`);
  }

  const current = snap.data() as VendorModel;

  // If vendorCode is being changed, verify uniqueness
  if (input.vendorCode && input.vendorCode.trim().toUpperCase() !== current.vendorCode?.toUpperCase()) {
    const code = input.vendorCode.trim().toUpperCase();
    const existing = await getVendors();
    const duplicate = existing.find((v) => v.vendorId !== vendorId && v.vendorCode?.toUpperCase() === code);
    if (duplicate) {
      throw new Error(`Kode vendor "${code}" sudah digunakan oleh "${duplicate.vendorName}". Harap gunakan kode unik.`);
    }
  }

  const now = new Date().toISOString();
  const updatedStatus = input.status !== undefined ? input.status : (current.status || (current.isActive ? 'ACTIVE' : 'INACTIVE'));

  const updatePayload: Partial<VendorModel> = {
    updatedAt: now,
    updatedBy: user.displayName || user.email || user.uid,
  };

  if (input.vendorCode !== undefined) updatePayload.vendorCode = input.vendorCode.trim().toUpperCase();
  if (input.vendorName !== undefined) updatePayload.vendorName = input.vendorName.trim();
  if (input.vendorType !== undefined) updatePayload.vendorType = input.vendorType;
  if (input.contactPerson !== undefined) updatePayload.contactPerson = input.contactPerson.trim();
  if (input.phone !== undefined) updatePayload.phone = input.phone.trim();
  if (input.email !== undefined) updatePayload.email = input.email.trim();
  if (input.address !== undefined) updatePayload.address = input.address.trim();
  if (input.taxId !== undefined) updatePayload.taxId = input.taxId.trim();
  if (input.notes !== undefined) updatePayload.notes = input.notes.trim();
  if (input.status !== undefined) {
    updatePayload.status = updatedStatus;
    updatePayload.isActive = updatedStatus === 'ACTIVE';
  }

  try {
    await updateDoc(docRef, updatePayload);
  } catch (error: any) {
    handleFirestoreError(error, OperationType.UPDATE, `vendors/${vendorId}`);
  }

  // Record audit log
  await recordAudit({
    action: 'EDIT VENDOR',
    module: 'MASTER_VENDOR',
    recordId: vendorId,
    user: {
      uid: user.uid,
      email: user.email || 'unknown',
      displayName: user.displayName || 'User',
      role: (user.role as UserRole) || 'ADMIN',
    },
    oldValue: current,
    newValue: { ...current, ...updatePayload },
    details: updatePayload,
  });
}

/**
 * Toggle Vendor Status (Soft Activation / Deactivation)
 */
export async function toggleVendorStatus(
  vendorId: string,
  newStatus: VendorStatus,
  user: { uid: string; email?: string; displayName?: string; role?: string }
): Promise<void> {
  if (user.role !== 'ADMIN') {
    throw new Error('Akses ditolak: Hanya role ADMIN yang memiliki izin untuk mengubah status aktif vendor.');
  }

  const docRef = doc(db, 'vendors', vendorId);
  const now = new Date().toISOString();
  const isActive = newStatus === 'ACTIVE';

  try {
    await updateDoc(docRef, {
      status: newStatus,
      isActive,
      updatedAt: now,
      updatedBy: user.displayName || user.email || user.uid,
    });
  } catch (error: any) {
    handleFirestoreError(error, OperationType.UPDATE, `vendors/${vendorId}`);
  }

  await recordAudit({
    action: newStatus === 'ACTIVE' ? 'ACTIVATE VENDOR' : 'DEACTIVATE VENDOR',
    module: 'MASTER_VENDOR',
    recordId: vendorId,
    user: {
      uid: user.uid,
      email: user.email || 'unknown',
      displayName: user.displayName || 'User',
      role: (user.role as UserRole) || 'ADMIN',
    },
    details: { newStatus, isActive },
  });
}

/**
 * Delete Vendor (Forbidden if has transaction history or associated cylinders)
 */
export async function deleteVendor(
  vendorId: string,
  user: { uid: string; email?: string; displayName?: string; role?: string }
): Promise<void> {
  if (user.role !== 'ADMIN') {
    throw new Error('Akses ditolak: Hanya role ADMIN yang memiliki izin untuk menghapus vendor.');
  }

  // Check if cylinders exist with this vendor
  const cylSnap = await getDocs(query(collection(db, 'cylinders'), where('vendorId', '==', vendorId), limit(1)));
  if (!cylSnap.empty) {
    throw new Error('Vendor tidak dapat dihapus karena sudah memiliki data tabung terdaftar. Silakan gunakan opsi Nonaktifkan (Soft Deactivate) agar histori data tetap utuh.');
  }

  // Check if transactions exist with this vendor
  const trxSnap1 = await getDocs(query(collection(db, 'transactions'), where('vendorId', '==', vendorId), limit(1)));
  const trxSnap2 = await getDocs(query(collection(db, 'transactions'), where('destinationVendorId', '==', vendorId), limit(1)));
  if (!trxSnap1.empty || !trxSnap2.empty) {
    throw new Error('Vendor tidak dapat dihapus karena sudah memiliki histori transaksi. Silakan gunakan opsi Nonaktifkan (Soft Deactivate) agar histori transaksi tetap utuh.');
  }

  const docRef = doc(db, 'vendors', vendorId);
  try {
    await deleteDoc(docRef);
  } catch (error: any) {
    handleFirestoreError(error, OperationType.DELETE, `vendors/${vendorId}`);
  }

  await recordAudit({
    action: 'DELETE VENDOR',
    module: 'MASTER_VENDOR',
    recordId: vendorId,
    user: {
      uid: user.uid,
      email: user.email || 'unknown',
      displayName: user.displayName || 'User',
      role: (user.role as UserRole) || 'ADMIN',
    },
    details: { vendorId },
  });
}

/**
 * Real-time listener for Inter-Warehouse Transfers (IDMG <-> LBCT <-> SPCT)
 */
export function subscribeToTransfers(
  callback: (transfers: TransferRecord[]) => void,
  maxLimit: number = 200
): Unsubscribe {
  const q = query(collection(db, 'transfers'), limit(maxLimit));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: TransferRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as TransferRecord);
      });
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      callback(list);
    },
    (error) => {
      console.error('Transfers snapshot listener error:', error);
    }
  );
}

export interface ReturnToVendorDTO {
  cylinderNumbers: string[];
  sourceWarehouse: Warehouse;
  vendorId: string;
  vendorName?: string;
  documentNumber: string;
  deliveryNoteNumber?: string;
  condition?: ReturnCondition;
  returnDate?: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  notes?: string;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse?: Warehouse | 'ALL';
  };
}

/**
 * Recursively removes properties with value `undefined` from objects and arrays.
 * Strictly preserves `null`, `false`, `0`, empty arrays `[]`, and empty strings `""`.
 */
export function removeUndefinedRecursively<T = any>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (obj instanceof Date) {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => removeUndefinedRecursively(item)) as any;
  }
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj as Record<string, any>)) {
    if (value !== undefined) {
      result[key] = removeUndefinedRecursively(value);
    }
  }
  return result as T;
}

/**
 * Validates and sanitizes an AuditLog payload before Firestore write operations.
 * Ensures required attributes are present and all undefined properties are removed.
 */
export function validateAndCleanAuditLog(rawLog: AuditLog): AuditLog {
  if (!rawLog) {
    throw new Error('AuditLog: Payload tidak boleh null atau undefined.');
  }
  if (!rawLog.logId || typeof rawLog.logId !== 'string') {
    throw new Error('AuditLog: Field logId wajib diisi berupa string.');
  }
  if (!rawLog.action || typeof rawLog.action !== 'string') {
    throw new Error('AuditLog: Field action wajib diisi berupa string.');
  }
  if (!rawLog.timestamp || typeof rawLog.timestamp !== 'string') {
    throw new Error('AuditLog: Field timestamp wajib diisi berupa string ISO.');
  }

  const cleaned = removeUndefinedRecursively(rawLog);

  if (!cleaned.logId || !cleaned.action || !cleaned.timestamp) {
    throw new Error('AuditLog: Field wajib hilang setelah proses pembersihan payload.');
  }

  return cleaned;
}

/**
 * Execute Return to Vendor Transaction (RTV)
 * Flow: WAREHOUSE -> RETURN TO VENDOR -> VENDOR
 * Tabung keluar dari penguasaan warehouse perusahaan dan dikembalikan kepada vendor.
 */
export async function executeReturnToVendorTransaction(
  dto: ReturnToVendorDTO
): Promise<{ success: boolean; count: number; transactions: Transaction[] }> {
  if (!dto.cylinderNumbers || dto.cylinderNumbers.length === 0) {
    throw new Error('Pilih minimal satu nomor tabung yang akan diretur ke vendor!');
  }
  if (!dto.documentNumber?.trim()) {
    throw new Error('Nomor Surat Jalan Retur Vendor wajib diisi!');
  }

  if (
    dto.user.role === 'STOREMAN' &&
    dto.user.assignedWarehouse &&
    dto.user.assignedWarehouse !== 'ALL' &&
    dto.user.assignedWarehouse !== dto.sourceWarehouse
  ) {
    throw new Error(
      `Akses Ditolak: Anda bertugas di warehouse ${dto.user.assignedWarehouse}. Tidak dapat melakukan Return to Vendor dari ${dto.sourceWarehouse}.`
    );
  }

  const authUid = auth.currentUser?.uid || dto.user.uid;
  const uniqueNumbers = Array.from(
    new Set(dto.cylinderNumbers.map((n) => n.trim().toUpperCase()).filter(Boolean))
  );
  const nowIso = new Date().toISOString();
  let txDateIso = nowIso;
  if (dto.returnDate) {
    const parsed = new Date(dto.returnDate);
    if (!isNaN(parsed.getTime())) {
      txDateIso = parsed.toISOString();
    }
  }

  const createdTransactions: Transaction[] = [];

  for (const cleanNumber of uniqueNumbers) {
    const cylId = normalizeCylinderId(cleanNumber);
    const trxId = `TRX-RTV-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
    const histId = `HIST-RTV-${cylId}-${Date.now().toString().slice(-5)}`;

    try {
      await runTransaction(db, async (tx) => {
        const cylRef = doc(db, 'cylinders', cylId);
        const cylSnap = await tx.get(cylRef);
        if (!cylSnap.exists()) {
          throw new Error(`Tabung "${cleanNumber}" tidak ditemukan di database.`);
        }

        const freshCyl = { ...(cylSnap.data() as Cylinder), id: cylSnap.id, cylinderId: cylSnap.id };

        // Strictly block Safety HOLD / INSPECTION cylinders from ordinary Return to Vendor
        const holdCheck = isCylinderBlockedBySafetyHold(freshCyl);
        if (holdCheck.blocked) {
          throw new Error(`RETURN TO VENDOR DIBLOKIR (${freshCyl.cylinderNumber}): ${holdCheck.reason}`);
        }

        if (freshCyl.currentWarehouse !== dto.sourceWarehouse) {
          throw new Error(
            `Tabung ${freshCyl.cylinderNumber} berada di warehouse ${freshCyl.currentWarehouse}, bukan ${dto.sourceWarehouse}.`
          );
        }

        const prevStatus = freshCyl.currentStatus || freshCyl.status;
        if (['IN_USE', 'TRANSFER', 'RETURNED_TO_VENDOR'].includes(prevStatus)) {
          throw new Error(
            `Tabung ${freshCyl.cylinderNumber} berstatus "${prevStatus}" dan tidak dapat diretur ke vendor.`
          );
        }

        const trxRecord: Transaction = {
          id: trxId,
          transactionId: trxId,
          transactionNumber: trxId,
          transactionType: 'RETURN_TO_VENDOR',
          cylinderId: cylId,
          cylinderNumber: freshCyl.cylinderNumber,
          fromWarehouse: dto.sourceWarehouse,
          toWarehouse: null,
          sourceWarehouse: dto.sourceWarehouse,
          destinationWarehouse: null,
          vendorId: dto.vendorId,
          vendorName: dto.vendorName || dto.vendorId,
          documentNumber: dto.documentNumber.trim(),
          deliveryNoteNumber: dto.deliveryNoteNumber || dto.documentNumber.trim(),
          referenceDocNumber: dto.documentNumber.trim(),
          condition: dto.condition,
          transactionDate: txDateIso,
          timestamp: nowIso,
          previousStatus: prevStatus,
          newStatus: 'RETURNED_TO_VENDOR',
          notes:
            dto.notes?.trim() ||
            `Pengembalian tabung ke Vendor ${dto.vendorName || dto.vendorId} (SJ: ${dto.documentNumber.trim()})`,
          photoUrl: dto.photoUrl || null,
          photoMetadataId: dto.photoMetadataId || null,
          photoStoragePath: dto.photoStoragePath || null,
          performedBy: dto.user.displayName || dto.user.email,
          performedByUid: authUid,
          createdBy: dto.user.email,
          createdAt: nowIso,
        };

        const histDoc = {
          historyId: histId,
          cylinderId: cylId,
          cylinderNumber: freshCyl.cylinderNumber,
          transactionId: trxId,
          transactionType: 'RETURN_TO_VENDOR',
          previousState: {
            warehouse: freshCyl.currentWarehouse,
            status: prevStatus,
          },
          newState: {
            status: 'RETURNED_TO_VENDOR',
            vendorId: dto.vendorId,
            documentNumber: dto.documentNumber.trim(),
          },
          recordedAt: nowIso,
          recordedBy: dto.user.email,
        };

        const auditLog = buildAuditLogObject({
          action: 'TRANSACTION_RETURN_TO_VENDOR',
          module: 'TRANSACTIONS',
          recordId: trxId,
          entityType: 'TRANSACTION',
          entityId: trxId,
          user: { ...dto.user, uid: authUid },
          details: {
            cylinderNumber: freshCyl.cylinderNumber,
            sourceWarehouse: dto.sourceWarehouse,
            vendorId: dto.vendorId,
            vendorName: dto.vendorName || dto.vendorId,
            documentNumber: dto.documentNumber.trim(),
          },
        });

        const cylUpdates: Partial<Cylinder> = {
          currentStatus: 'RETURNED_TO_VENDOR',
          status: 'RETURNED_TO_VENDOR',
          returnToVendorId: dto.vendorId,
          returnToVendorDate: txDateIso,
          returnDocumentNumber: dto.documentNumber.trim(),
          currentPIC: null,
          currentUser: null,
          currentEquipment: null,
          lastMovementDate: txDateIso,
          statusChangedAt: txDateIso,
          updatedAt: nowIso,
          updatedBy: dto.user.email,
        };

        tx.update(cylRef, removeUndefinedRecursively(cylUpdates));
        tx.set(doc(db, 'transactions', trxId), removeUndefinedRecursively(trxRecord));
        tx.set(doc(db, 'cylinder_history', histId), removeUndefinedRecursively(histDoc));
        tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedRecursively(auditLog));

        createdTransactions.push(trxRecord);
      });
    } catch (err) {
      if (err instanceof Error && (err.message.includes('DIBLOKIR') || err.message.includes('tidak ditemukan') || err.message.includes('berada di warehouse') || err.message.includes('tidak dapat diretur'))) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, `cylinders/${cylId}`);
    }
  }

  return {
    success: true,
    count: createdTransactions.length,
    transactions: createdTransactions,
  };
}

/**
 * Fetch recent audit logs (up to 100)
 */
export async function getRecentAuditLogs(): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'audit_logs'), limit(100));
    const snap = await getDocs(q);
    const logs: AuditLog[] = [];
    snap.forEach((d) => {
      logs.push({ id: d.id, ...d.data() } as AuditLog);
    });
    logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return logs;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'audit_logs');
  }
}

/**
 * Seed realistic initial data across IDMG, LBCT, and SPCT warehouses
 * Covers various gases, aging brackets (NORMAL, MONITOR, WARNING, and >90 OVERDUE),
 * and statuses (AVAILABLE, IN_USE, TRANSFER, VENDOR).
 */
export async function seedInitialDemoData(performer: { uid: string; email: string; displayName: string }): Promise<number> {
  const now = new Date();
  const subDays = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();

  const demoCylinders: any[] = [
    // IDMG Warehouse
    {
      cylinderNumber: 'CYL-OX-101',
      gasType: 'Oxygen (O2)',
      capacity: '6 m³ (40L)',
      status: 'AVAILABLE',
      currentWarehouse: 'IDMG',
      currentLocationDetail: 'Rack Bay A-01',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(8), // NORMAL (8 days)
      qrCodeData: JSON.stringify({ cyl: 'CYL-OX-101', type: 'Oxygen (O2)' }),
      notes: 'Tekanan penuh 150 bar, segel utuh',
      createdAt: subDays(8),
      updatedAt: subDays(8),
      createdBy: 'system@inventory.idmg',
    },
    {
      cylinderNumber: 'CYL-AC-102',
      gasType: 'Acetylene (C2H2)',
      capacity: '40 L',
      status: 'IN_USE',
      currentWarehouse: 'IDMG',
      currentLocationDetail: 'Workshop Fabrication Bay 2',
      currentUser: 'Budi Santoso (Welding Dept)',
      currentEquipment: 'Cutting Torch Rig #04',
      statusChangedAt: subDays(45), // MONITOR (45 days)
      qrCodeData: JSON.stringify({ cyl: 'CYL-AC-102', type: 'Acetylene (C2H2)' }),
      notes: 'Dipakai pemotongan pelat baja workshop',
      createdAt: subDays(45),
      updatedAt: subDays(45),
      createdBy: 'system@inventory.idmg',
    },
    {
      cylinderNumber: 'CYL-AR-103',
      gasType: 'Argon (Ar)',
      capacity: '6 m³ (40L)',
      status: 'IN_USE',
      currentWarehouse: 'IDMG',
      currentLocationDetail: 'Piping Site Sector 4',
      currentUser: 'Rahmat Hidayat (Piping Team)',
      currentEquipment: 'TIG Welding Rig Miller-300',
      statusChangedAt: subDays(95), // OVERDUE (>90 days: 95 days!)
      qrCodeData: JSON.stringify({ cyl: 'CYL-AR-103', type: 'Argon (Ar)' }),
      notes: 'PERINGATAN: Tabung berada di site >90 hari tanpa pergantian!',
      createdAt: subDays(95),
      updatedAt: subDays(95),
      createdBy: 'system@inventory.idmg',
    },
    {
      cylinderNumber: 'CYL-N2-104',
      gasType: 'Nitrogen (N2)',
      capacity: '50 L',
      status: 'TRANSFER',
      currentWarehouse: 'IDMG',
      currentLocationDetail: 'In Transit Truck B-9241-K',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(2), // NORMAL
      qrCodeData: JSON.stringify({ cyl: 'CYL-N2-104', type: 'Nitrogen (N2)' }),
      notes: 'Surat Jalan SJ-IDMG-202610-09 menuju LBCT',
      createdAt: subDays(2),
      updatedAt: subDays(2),
      createdBy: 'system@inventory.idmg',
    },
    {
      cylinderNumber: 'ABC123',
      gasType: 'Oxygen (O2)',
      capacity: '6 m³ (40L)',
      status: 'IN_USE',
      currentWarehouse: 'IDMG',
      vendorId: 'VND-SAMATOR',
      currentLocationDetail: 'Fabrication Bay Section 2',
      currentUser: 'Hendri Kurniawan (Maintenance)',
      currentEquipment: 'Cutting Rig Oxy-Fuel #02',
      statusChangedAt: subDays(84), // 84 DAYS AGING! Will reach 90 days within 7 days (Remaining: 6 days)
      qrCodeData: JSON.stringify({ cyl: 'ABC123', type: 'Oxygen (O2)' }),
      notes: 'Mendekati batas toleransi 90 hari (Current Aging: 84 days, Remaining: 6 days)',
      createdAt: subDays(84),
      updatedAt: subDays(84),
      createdBy: 'system@inventory.idmg',
    },

    {
      cylinderNumber: 'CYL-OX-105',
      gasType: 'Oxygen (O2)',
      capacity: '6 m³ (40L)',
      status: 'EMPTY',
      currentWarehouse: 'IDMG',
      vendorId: 'VND-SAMATOR',
      currentLocationDetail: 'Rack Bay A-02 (Area Kosong)',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(12),
      qrCodeData: JSON.stringify({ cyl: 'CYL-OX-105', type: 'Oxygen (O2)' }),
      notes: 'Tabung kosong siap kirim refill ke vendor PT Samator',
      createdAt: subDays(12),
      updatedAt: subDays(12),
      createdBy: 'system@inventory.idmg',
    },

    // LBCT Warehouse
    {
      cylinderNumber: 'CYL-OX-201',
      gasType: 'Oxygen (O2)',
      capacity: '6 m³ (40L)',
      status: 'AVAILABLE',
      currentWarehouse: 'LBCT',
      vendorId: 'VND-ANEKAGAS',
      currentLocationDetail: 'Storage Yard Zone B',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(15), // NORMAL (15 days)
      qrCodeData: JSON.stringify({ cyl: 'CYL-OX-201', type: 'Oxygen (O2)' }),
      notes: 'Tabung siap pakai',
      createdAt: subDays(15),
      updatedAt: subDays(15),
      createdBy: 'system@inventory.lbct',
    },
    {
      cylinderNumber: 'CYL-CO2-202',
      gasType: 'CO2 Carbon Dioxide',
      capacity: '25 kg',
      status: 'IN_USE',
      currentWarehouse: 'LBCT',
      vendorId: 'VND-ANEKAGAS',
      currentLocationDetail: 'MIG Station 1',
      currentUser: 'Agus Pratama (Maintenance)',
      currentEquipment: 'MIG Welder Kemppi FastMig',
      statusChangedAt: subDays(72), // WARNING (72 days)
      qrCodeData: JSON.stringify({ cyl: 'CYL-CO2-202', type: 'CO2 Carbon Dioxide' }),
      notes: 'Status warning mendekati 90 hari',
      createdAt: subDays(72),
      updatedAt: subDays(72),
      createdBy: 'system@inventory.lbct',
    },
    {
      cylinderNumber: 'CYL-CO2-204',
      gasType: 'CO2 Carbon Dioxide',
      capacity: '25 kg',
      status: 'EMPTY',
      currentWarehouse: 'LBCT',
      vendorId: 'VND-ANEKAGAS',
      currentLocationDetail: 'Storage Yard Zone B (Area Kosong)',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(10),
      qrCodeData: JSON.stringify({ cyl: 'CYL-CO2-204', type: 'CO2 Carbon Dioxide' }),
      notes: 'Tabung CO2 kosong siap proses pengembalian refill',
      createdAt: subDays(10),
      updatedAt: subDays(10),
      createdBy: 'system@inventory.lbct',
    },
    {
      cylinderNumber: 'CYL-AR-203',
      gasType: 'Argon (Ar)',
      capacity: '6 m³ (40L)',
      status: 'VENDOR',
      currentWarehouse: 'LBCT',
      vendorId: 'VND-SAMATOR',
      currentLocationDetail: 'PT Samator Gas Refill Facility',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(20), // NORMAL
      qrCodeData: JSON.stringify({ cyl: 'CYL-AR-203', type: 'Argon (Ar)' }),
      notes: 'Pengisian ulang vendor DO-VND-8891',
      createdAt: subDays(20),
      updatedAt: subDays(20),
      createdBy: 'system@inventory.lbct',
    },

    // SPCT Warehouse
    {
      cylinderNumber: 'CYL-OX-301',
      gasType: 'Oxygen (O2)',
      capacity: '6 m³ (40L)',
      status: 'AVAILABLE',
      currentWarehouse: 'SPCT',
      vendorId: 'VND-LINDE',
      currentLocationDetail: 'Warehouse SPCT Bay 1',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(5), // NORMAL (5 days)
      qrCodeData: JSON.stringify({ cyl: 'CYL-OX-301', type: 'Oxygen (O2)' }),
      notes: 'Stock ready',
      createdAt: subDays(5),
      updatedAt: subDays(5),
      createdBy: 'system@inventory.spct',
    },
    {
      cylinderNumber: 'CYL-AR-304',
      gasType: 'Argon (Ar)',
      capacity: '6 m³ (40L)',
      status: 'EMPTY',
      currentWarehouse: 'SPCT',
      vendorId: 'VND-LINDE',
      currentLocationDetail: 'Quarantine & Empty Bay SPCT',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(14),
      qrCodeData: JSON.stringify({ cyl: 'CYL-AR-304', type: 'Argon (Ar)' }),
      notes: 'Tabung argon kosong siap refill vendor PT Linde Indonesia',
      createdAt: subDays(14),
      updatedAt: subDays(14),
      createdBy: 'system@inventory.spct',
    },
    {
      cylinderNumber: 'CYL-AC-302',
      gasType: 'Acetylene (C2H2)',
      capacity: '40 L',
      status: 'IN_USE',
      currentWarehouse: 'SPCT',
      vendorId: 'VND-LINDE',
      currentLocationDetail: 'Heavy Equipment Workshop SPCT',
      currentUser: 'Doni Wijaya (Heavy Plant)',
      currentEquipment: 'Dump Truck CAT 777D Body Repair',
      statusChangedAt: subDays(110), // OVERDUE (>90 days: 110 days!)
      qrCodeData: JSON.stringify({ cyl: 'CYL-AC-302', type: 'Acetylene (C2H2)' }),
      notes: 'PERINGATAN SEGERA: Tabung di DT Repair melebihi 90 hari!',
      createdAt: subDays(110),
      updatedAt: subDays(110),
      createdBy: 'system@inventory.spct',
    },
    {
      cylinderNumber: 'CYL-N2-303',
      gasType: 'Nitrogen (N2)',
      capacity: '50 L',
      status: 'DAMAGED',
      currentWarehouse: 'SPCT',
      vendorId: 'VND-SAMATOR',
      currentLocationDetail: 'Quarantine Area Q-3',
      currentUser: '',
      currentEquipment: '',
      statusChangedAt: subDays(35), // MONITOR
      qrCodeData: JSON.stringify({ cyl: 'CYL-N2-303', type: 'Nitrogen (N2)' }),
      notes: 'Valve bocor halus, perlu perbaikan sebelum pengisian',
      createdAt: subDays(35),
      updatedAt: subDays(35),
      createdBy: 'system@inventory.spct',
    },
  ];

  const batch = writeBatch(db);
  let count = 0;

  // 1. Seed Warehouses
  const defaultWarehouses = [
    { warehouseCode: 'IDMG', name: 'IDMG Central Yard & Fabrication Warehouse', picName: 'Bambang Wijaya', isActive: true, createdAt: now.toISOString() },
    { warehouseCode: 'LBCT', name: 'LBCT Coal Terminal Warehouse', picName: 'Suryadi Pratama', isActive: true, createdAt: now.toISOString() },
    { warehouseCode: 'SPCT', name: 'SPCT Port & Maintenance Warehouse', picName: 'Agus Santoso', isActive: true, createdAt: now.toISOString() },
  ];
  for (const wh of defaultWarehouses) {
    batch.set(doc(db, 'warehouses', wh.warehouseCode), wh);
  }

  // 2. Seed Vendors
  const defaultVendors = [
    {
      vendorId: 'VND-SAMATOR',
      vendorCode: 'SAMATOR',
      vendorName: 'PT Samator Gas Industri Tbk',
      vendorType: 'GAS SUPPLIER',
      contactPerson: 'Hendro Siswanto',
      phone: '+628123456001',
      email: 'order@samator.co.id',
      address: 'Jl. Rungkut Industri III No. 45, Surabaya',
      taxId: '01.234.567.8-012.000',
      status: 'ACTIVE',
      isActive: true,
      notes: 'Pemasok utama Oxygen, Nitrogen, & Argon dengan tabung berstandar ISO.',
      createdAt: now.toISOString(),
      createdBy: performer.displayName || performer.email || 'SYSTEM',
    },
    {
      vendorId: 'VND-ANEKAGAS',
      vendorCode: 'AGI',
      vendorName: 'PT Aneka Gas Industri',
      vendorType: 'GAS SUPPLIER',
      contactPerson: 'Budi Hartono',
      phone: '+628123456002',
      email: 'cs@anekagas.co.id',
      address: 'Jl. Pulo Gadung No. 12, Kawasan Industri Pulogadung, Jakarta Timur',
      taxId: '01.345.678.9-013.000',
      status: 'ACTIVE',
      isActive: true,
      notes: 'Penyedia gas industri & medis terkemuka dengan fasilitas uji hidrostatik.',
      createdAt: now.toISOString(),
      createdBy: performer.displayName || performer.email || 'SYSTEM',
    },
    {
      vendorId: 'VND-LINDE',
      vendorCode: 'LINDE',
      vendorName: 'PT Linde Indonesia',
      vendorType: 'GAS SUPPLIER',
      contactPerson: 'David Kurniawan',
      phone: '+628123456003',
      email: 'supply@linde.co.id',
      address: 'Kawasan Industri MM2100, Cikarang Barat, Bekasi',
      taxId: '01.456.789.0-014.000',
      status: 'ACTIVE',
      isActive: true,
      notes: 'Spesialis gas ultra high purity (UHP) dan campuran gas khusus (Specialty Gas).',
      createdAt: now.toISOString(),
      createdBy: performer.displayName || performer.email || 'SYSTEM',
    },
    {
      vendorId: 'VND-AIRPRODUCTS',
      vendorCode: 'AIRPROD',
      vendorName: 'PT Air Products Indonesia',
      vendorType: 'GAS SUPPLIER',
      contactPerson: 'Siti Rahmawati',
      phone: '+628123456004',
      email: 'sales.id@airproducts.com',
      address: 'Kawasan Industri Jababeka V, Cikarang, Bekasi',
      taxId: '01.567.890.1-015.000',
      status: 'ACTIVE',
      isActive: true,
      notes: 'Mitra pasokan bulk gas dan silinder volume besar.',
      createdAt: now.toISOString(),
      createdBy: performer.displayName || performer.email || 'SYSTEM',
    },
    {
      vendorId: 'VND-MEGAHCYL',
      vendorCode: 'MEGAH',
      vendorName: 'PT Megah Cylinder Sentosa',
      vendorType: 'CYLINDER SUPPLIER',
      contactPerson: 'Agus Salim',
      phone: '+628123456005',
      email: 'info@megahcylinder.co.id',
      address: 'Jl. Industri Raya Blok C-8, Tangerang',
      taxId: '02.123.456.7-021.000',
      status: 'ACTIVE',
      isActive: true,
      notes: 'Pabrikan tabung seamless steel dan penyedia sertifikasi depnaker.',
      createdAt: now.toISOString(),
      createdBy: performer.displayName || performer.email || 'SYSTEM',
    },
  ];
  for (const vnd of defaultVendors) {
    batch.set(doc(db, 'vendors', vnd.vendorId), vnd);
  }

  // 3. Seed Cylinders & History
  for (const item of demoCylinders) {
    const docId = normalizeCylinderId(item.cylinderNumber);
    const vendorId = item.vendorId || (count % 3 === 0 ? 'VND-SAMATOR' : count % 3 === 1 ? 'VND-ANEKAGAS' : 'VND-LINDE');
    const vendorName = vendorId === 'VND-SAMATOR' ? 'PT Samator Gas Industri Tbk' : vendorId === 'VND-ANEKAGAS' ? 'PT Aneka Gas Industri' : 'PT Linde Indonesia';

    const cleanNum = item.cylinderNumber.replace(/[^A-Z0-9]/g, '');
    const fullCylinder: Cylinder = {
      id: docId,
      cylinderId: docId,
      cylinderNumber: item.cylinderNumber,
      barcode: item.barcode || `BC-${cleanNum}`,
      serialNumber: item.serialNumber || `SN-2024-${cleanNum}`,
      gasType: item.gasType || 'Oxygen (O2)',
      cylinderSize: item.capacity || '6 m³ (40L)',
      capacity: item.capacity || '6 m³ (40L)',
      currentStatus: (item.status as CylinderStatus) || 'AVAILABLE',
      status: (item.status as CylinderStatus) || 'AVAILABLE',
      currentWarehouse: item.currentWarehouse || 'IDMG',
      vendorId: vendorId,
      vendorName: vendorName,
      currentLocationDetail: item.currentLocationDetail || 'Main Storage Rack',
      locationDetail: item.currentLocationDetail || 'Main Storage Rack',
      currentUser: item.currentUser || '',
      currentPIC: item.currentUser || '',
      currentEquipment: item.currentEquipment || '',
      holdingStartDate: item.statusChangedAt || now.toISOString(),
      lastMovementDate: item.statusChangedAt || now.toISOString(),
      statusChangedAt: item.statusChangedAt || now.toISOString(),
      qrCodeData: item.qrCodeData || '',
      photoUrl: '',
      notes: item.notes || '',
      createdAt: item.createdAt || now.toISOString(),
      createdBy: item.createdBy || performer.email,
      updatedAt: item.updatedAt || now.toISOString(),
      updatedBy: item.createdBy || performer.email,
    };
    batch.set(doc(db, 'cylinders', docId), fullCylinder);

    const trxId = `TRX-SEED-${item.cylinderNumber}`;
    batch.set(doc(db, 'transactions', trxId), {
      id: trxId,
      transactionId: trxId,
      transactionNumber: trxId,
      cylinderId: docId,
      cylinderNumber: item.cylinderNumber,
      transactionType: item.status === 'IN_USE' ? 'ISSUE' : 'RECEIVE',
      fromWarehouse: null,
      toWarehouse: item.currentWarehouse,
      sourceWarehouse: null,
      destinationWarehouse: item.currentWarehouse,
      previousStatus: 'AVAILABLE',
      newStatus: item.status,
      vendorId: vendorId,
      vendorName: vendorName,
      PIC: item.currentUser || '',
      usedBy: item.currentUser || '',
      equipment: item.currentEquipment || '',
      purpose: 'Initial Demo Seed Allocation',
      documentNumber: 'SEED-DATA-INIT',
      referenceDocNumber: 'SEED-DATA-INIT',
      locationDetail: item.currentLocationDetail,
      notes: item.notes,
      performedBy: performer.displayName || performer.email,
      performedByUid: performer.uid,
      createdBy: performer.email,
      timestamp: item.statusChangedAt,
      transactionDate: item.statusChangedAt,
      createdAt: item.statusChangedAt,
      quantity: 1,
    });

    const histId = `HIST-SEED-${item.cylinderNumber}`;
    batch.set(doc(db, 'cylinder_history', histId), {
      historyId: histId,
      cylinderId: docId,
      cylinderNumber: item.cylinderNumber,
      transactionId: trxId,
      transactionType: item.status === 'IN_USE' ? 'ISSUE' : 'RECEIVE',
      previousState: { status: 'AVAILABLE', warehouse: item.currentWarehouse },
      newState: { status: item.status, warehouse: item.currentWarehouse, PIC: item.currentUser, equipment: item.currentEquipment },
      recordedAt: item.statusChangedAt,
      recordedBy: performer.email,
    });

    count++;
  }

  // 4. Seed Historical Vendor Reconciliation Ledger Transactions
  // PT Samator Gas Industri Tbk: Received 250, Returned 80 => Outstanding 170
  const reconLedgerSeeds = [
    {
      id: 'TRX-RECON-SAM-REC1',
      transactionType: 'RECEIVE' as TransactionType,
      vendorId: 'VND-SAMATOR',
      vendorName: 'PT Samator Gas Industri Tbk',
      documentNumber: 'DO-SAM-2026-001',
      notes: 'Penerimaan Delivery Order Tahap 1 (Gas O2 & C2H2)',
      quantity: 150,
      newStatus: 'AVAILABLE' as CylinderStatus,
      transactionDate: subDays(120),
    },
    {
      id: 'TRX-RECON-SAM-REC2',
      transactionType: 'RECEIVE' as TransactionType,
      vendorId: 'VND-SAMATOR',
      vendorName: 'PT Samator Gas Industri Tbk',
      documentNumber: 'DO-SAM-2026-002',
      notes: 'Penerimaan Delivery Order Tahap 2 (Gas Ar & CO2)',
      quantity: 100,
      newStatus: 'AVAILABLE' as CylinderStatus,
      transactionDate: subDays(90),
    },
    {
      id: 'TRX-RECON-SAM-RET1',
      transactionType: 'RETURN' as TransactionType,
      vendorId: 'VND-SAMATOR',
      vendorName: 'PT Samator Gas Industri Tbk',
      documentNumber: 'SJ-RET-SAM-2026-001',
      notes: 'Surat Jalan Retur Tabung Kosong Samator Batch 1',
      quantity: 50,
      newStatus: 'VENDOR' as CylinderStatus,
      transactionDate: subDays(60),
    },
    {
      id: 'TRX-RECON-SAM-RET2',
      transactionType: 'RETURN' as TransactionType,
      vendorId: 'VND-SAMATOR',
      vendorName: 'PT Samator Gas Industri Tbk',
      documentNumber: 'SJ-RET-SAM-2026-002',
      notes: 'Surat Jalan Retur Tabung Kosong Samator Batch 2',
      quantity: 30,
      newStatus: 'VENDOR' as CylinderStatus,
      transactionDate: subDays(30),
    },
    // PT Aneka Gas Industri: Received 120, Returned 40 => Outstanding 80
    {
      id: 'TRX-RECON-AGI-REC1',
      transactionType: 'RECEIVE' as TransactionType,
      vendorId: 'VND-ANEKAGAS',
      vendorName: 'PT Aneka Gas Industri',
      documentNumber: 'DO-AGI-2026-01',
      notes: 'Penerimaan Batch Aneka Gas Supply',
      quantity: 120,
      newStatus: 'AVAILABLE' as CylinderStatus,
      transactionDate: subDays(100),
    },
    {
      id: 'TRX-RECON-AGI-RET1',
      transactionType: 'RETURN' as TransactionType,
      vendorId: 'VND-ANEKAGAS',
      vendorName: 'PT Aneka Gas Industri',
      documentNumber: 'SJ-RET-AGI-2026-01',
      notes: 'Retur Tabung Kosong Aneka Gas',
      quantity: 40,
      newStatus: 'VENDOR' as CylinderStatus,
      transactionDate: subDays(40),
    },
    // PT Linde Indonesia: Received 90, Returned 25 => Outstanding 65
    {
      id: 'TRX-RECON-LND-REC1',
      transactionType: 'RECEIVE' as TransactionType,
      vendorId: 'VND-LINDE',
      vendorName: 'PT Linde Indonesia',
      documentNumber: 'DO-LND-2026-01',
      notes: 'Penerimaan Batch Nitrogen PT Linde',
      quantity: 90,
      newStatus: 'AVAILABLE' as CylinderStatus,
      transactionDate: subDays(80),
    },
    {
      id: 'TRX-RECON-LND-RET1',
      transactionType: 'RETURN' as TransactionType,
      vendorId: 'VND-LINDE',
      vendorName: 'PT Linde Indonesia',
      documentNumber: 'SJ-RET-LND-2026-01',
      notes: 'Retur Tabung Kosong PT Linde',
      quantity: 25,
      newStatus: 'VENDOR' as CylinderStatus,
      transactionDate: subDays(25),
    },
  ];

  for (const rTrx of reconLedgerSeeds) {
    batch.set(doc(db, 'transactions', rTrx.id), {
      id: rTrx.id,
      transactionId: rTrx.id,
      transactionNumber: rTrx.id,
      cylinderId: `BATCH-${rTrx.vendorId}`,
      cylinderNumber: `BATCH-${rTrx.documentNumber}`,
      transactionType: rTrx.transactionType,
      vendorId: rTrx.vendorId,
      vendorName: rTrx.vendorName,
      documentNumber: rTrx.documentNumber,
      referenceDocNumber: rTrx.documentNumber,
      notes: rTrx.notes,
      quantity: rTrx.quantity,
      fromWarehouse: rTrx.transactionType === 'RECEIVE' ? null : (rTrx.vendorId === 'VND-SAMATOR' ? 'IDMG' : rTrx.vendorId === 'VND-ANEKAGAS' ? 'LBCT' : 'SPCT'),
      toWarehouse: rTrx.transactionType === 'RECEIVE' ? (rTrx.vendorId === 'VND-SAMATOR' ? 'IDMG' : rTrx.vendorId === 'VND-ANEKAGAS' ? 'LBCT' : 'SPCT') : null,
      sourceWarehouse: rTrx.transactionType === 'RECEIVE' ? null : (rTrx.vendorId === 'VND-SAMATOR' ? 'IDMG' : rTrx.vendorId === 'VND-ANEKAGAS' ? 'LBCT' : 'SPCT'),
      destinationWarehouse: rTrx.transactionType === 'RECEIVE' ? (rTrx.vendorId === 'VND-SAMATOR' ? 'IDMG' : rTrx.vendorId === 'VND-ANEKAGAS' ? 'LBCT' : 'SPCT') : null,
      previousStatus: rTrx.transactionType === 'RECEIVE' ? 'VENDOR' : 'AVAILABLE',
      newStatus: rTrx.newStatus,
      purpose: `Reconciliation Ledger: ${rTrx.notes}`,
      performedBy: performer.displayName || performer.email,
      performedByUid: performer.uid,
      createdBy: performer.email,
      timestamp: rTrx.transactionDate,
      transactionDate: rTrx.transactionDate,
      createdAt: rTrx.transactionDate,
    });
  }

  const auditId = `AUD-SEED-${Date.now()}`;
  batch.set(
    doc(db, 'audit_logs', auditId),
    removeUndefinedRecursively({
      id: auditId,
      logId: auditId,
      action: 'INITIAL_DEMO_DATA_SEEDED',
      entityType: 'SYSTEM',
      entityId: 'SYSTEM',
      details: { count, warehouses: ['IDMG', 'LBCT', 'SPCT'], vendorsCount: 3 },
      performedBy: performer.displayName || performer.email,
      performedByUid: performer.uid,
      timestamp: new Date().toISOString(),
    })
  );

  await batch.commit();
  return count;
}
