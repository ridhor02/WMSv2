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
import { buildAuditLogObject } from './auditService';
import { checkUserPermission, checkUserWarehouseAccess } from '../lib/permissions';
import { isCylinderBlockedBySafetyHold } from './inspectionService';
import {
  Cylinder,
  Transaction,
  CylinderHistory,
  Attachment,
  AuditLog,
  WarehouseModel,
  VendorModel,
  DepartmentModel,
  UserProfile,
  Warehouse,
  CylinderStatus,
  TransactionType,
  UserRole,
  ReturnCondition,
  TransferRecord,
  TransferStatus,
  VendorReturnDocument,
  VendorReturnStatus,
  VendorReturnItem,
} from '../types';

/**
 * Normalizes cylinder number to clean document ID
 */
export function normalizeCylinderId(cylinderNumber: string): string {
  return cylinderNumber.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
}

// ==========================================
// 1. WAREHOUSES SERVICE
// ==========================================
export async function getWarehouses(): Promise<WarehouseModel[]> {
  try {
    const snap = await withFirestoreRetry(() => getDocs(collection(db, 'warehouses')));
    const list: WarehouseModel[] = [];
    snap.forEach((d) => list.push(d.data() as WarehouseModel));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'warehouses');
  }
}

export async function initDefaultWarehouses(): Promise<void> {
  const defaults: WarehouseModel[] = [
    {
      warehouseCode: 'IDMG',
      name: 'IDMG Central Yard & Fabrication Warehouse',
      picName: 'Bambang Wijaya',
      phone: '+62811000111',
      address: 'Kawasan IDMG Site Sector A',
      isActive: true,
      createdAt: new Date().toISOString(),
    },
    {
      warehouseCode: 'LBCT',
      name: 'LBCT Coal Terminal Warehouse',
      picName: 'Suryadi Pratama',
      phone: '+62811000222',
      address: 'LBCT Terminal Jetty Sector 2',
      isActive: true,
      createdAt: new Date().toISOString(),
    },
    {
      warehouseCode: 'SPCT',
      name: 'SPCT Port & Maintenance Warehouse',
      picName: 'Agus Santoso',
      phone: '+62811000333',
      address: 'SPCT Heavy Plant Yard Bay 1',
      isActive: true,
      createdAt: new Date().toISOString(),
    },
  ];

  const batch = writeBatch(db);
  for (const wh of defaults) {
    batch.set(doc(db, 'warehouses', wh.warehouseCode), removeUndefinedFields(wh));
  }
  await batch.commit();
}

export async function updateWarehouse(
  warehouseCode: string,
  updates: Partial<WarehouseModel>,
  user: { email: string }
): Promise<void> {
  try {
    const docRef = doc(db, 'warehouses', warehouseCode);
    await withFirestoreRetry(() =>
      updateDoc(
        docRef,
        removeUndefinedFields({
          ...updates,
          updatedAt: new Date().toISOString(),
          updatedBy: user.email,
        })
      )
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `warehouses/${warehouseCode}`);
  }
}

// ==========================================
// 2. VENDORS SERVICE
// ==========================================
export async function getVendors(): Promise<VendorModel[]> {
  try {
    const snap = await getDocs(collection(db, 'vendors'));
    const list: VendorModel[] = [];
    snap.forEach((d) => list.push(d.data() as VendorModel));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'vendors');
  }
}

export async function initDefaultVendors(): Promise<void> {
  const defaults: any[] = [
    {
      vendorId: 'VND-SAMATOR',
      vendorCode: 'SAMATOR',
      vendorName: 'PT Samator Gas Industri Tbk',
      contactPerson: 'Hendro Siswanto',
      phone: '+628123456001',
      email: 'order@samator.co.id',
      address: 'Kawasan Industri Gas Utama No. 8',
      vendorType: 'GAS SUPPLIER',
      status: 'ACTIVE',
      isActive: true,
      createdAt: new Date().toISOString(),
    },
    {
      vendorId: 'VND-ANEKAGAS',
      vendorCode: 'ANEKAGAS',
      vendorName: 'PT Aneka Gas Industri',
      contactPerson: 'Budi Hartono',
      phone: '+628123456002',
      email: 'cs@anekagas.co.id',
      address: 'Jl. Pemuda Industri No. 44',
      vendorType: 'GAS SUPPLIER',
      status: 'ACTIVE',
      isActive: true,
      createdAt: new Date().toISOString(),
    },
    {
      vendorId: 'VND-LINDE',
      vendorCode: 'LINDE',
      vendorName: 'PT Linde Indonesia',
      contactPerson: 'David Kurniawan',
      phone: '+628123456003',
      email: 'supply@linde.co.id',
      address: 'East Java Processing Hub',
      vendorType: 'GAS SUPPLIER',
      status: 'ACTIVE',
      isActive: true,
      createdAt: new Date().toISOString(),
    },
  ];

  const batch = writeBatch(db);
  for (const vnd of defaults) {
    batch.set(doc(db, 'vendors', vnd.vendorId), removeUndefinedFields(vnd));
  }
  await batch.commit();
}

// ==========================================
// 2.1 DEPARTMENTS SERVICE
// ==========================================
export async function getDepartments(): Promise<DepartmentModel[]> {
  try {
    const snap = await getDocs(collection(db, 'departments'));
    const list: DepartmentModel[] = [];
    snap.forEach((d) => list.push(d.data() as DepartmentModel));
    list.sort((a, b) => a.departmentName.localeCompare(b.departmentName));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'departments');
  }
}

export async function initDefaultDepartments(): Promise<void> {
  const defaults: DepartmentModel[] = [
    { departmentId: 'DEPT-FAB', departmentCode: 'FAB', departmentName: 'Fabrication', headName: 'Ahmad Fauzi', phone: '+628112233441', email: 'fabrication@company.com', description: 'Steel structure fabrication & welding shop', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-WELD', departmentCode: 'WELD', departmentName: 'Welding & Piping', headName: 'Joko Widodo', phone: '+628112233442', email: 'welding@company.com', description: 'Pipe spool welding and fitting', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-MECH', departmentCode: 'MECH', departmentName: 'Mechanical', headName: 'Rian Hidayat', phone: '+628112233443', email: 'mechanical@company.com', description: 'Heavy machinery and equipment maintenance', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-ELEC', departmentCode: 'ELEC', departmentName: 'Electrical & Instrumentation', headName: 'Siti Rahma', phone: '+628112233444', email: 'electrical@company.com', description: 'Power distribution, instrumentation & panels', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-QC', departmentCode: 'QC', departmentName: 'QC / QA', headName: 'Dewi Lestari', phone: '+628112233445', email: 'qc@company.com', description: 'Quality control, NDT and inspection', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-MAINT', departmentCode: 'MAINT', departmentName: 'Facility Maintenance', headName: 'Budi Santoso', phone: '+628112233446', email: 'maintenance@company.com', description: 'Plant facilities and utilities maintenance', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-OPS', departmentCode: 'OPS', departmentName: 'Operations & Production', headName: 'Andi Pratama', phone: '+628112233447', email: 'operations@company.com', description: 'General operations and production output', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-CIVIL', departmentCode: 'CIVIL', departmentName: 'Civil Construction', headName: 'Hendra Gunawan', phone: '+628112233448', email: 'civil@company.com', description: 'Civil engineering and site structures', isActive: true, createdAt: new Date().toISOString() },
    { departmentId: 'DEPT-LOG', departmentCode: 'LOG', departmentName: 'Logistics & Warehouse', headName: 'Suryadi', phone: '+628112233449', email: 'logistics@company.com', description: 'Material handling and warehouse store', isActive: true, createdAt: new Date().toISOString() },
  ];

  const batch = writeBatch(db);
  for (const dept of defaults) {
    batch.set(doc(db, 'departments', dept.departmentId), removeUndefinedFields(dept));
  }
  await batch.commit();
}

export async function createDepartment(
  dto: Omit<DepartmentModel, 'departmentId' | 'createdAt'>,
  performer: { email: string; uid?: string }
): Promise<DepartmentModel> {
  const code = dto.departmentCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const id = `DEPT-${code}-${Date.now().toString().slice(-4)}`;
  const nowIso = new Date().toISOString();

  const newDept: DepartmentModel = removeUndefinedFields({
    departmentId: id,
    departmentCode: code,
    departmentName: dto.departmentName.trim(),
    headName: dto.headName?.trim() || '',
    phone: dto.phone?.trim() || '',
    email: dto.email?.trim() || '',
    description: dto.description?.trim() || '',
    isActive: dto.isActive ?? true,
    createdAt: nowIso,
    updatedBy: performer.email,
  });

  await setDoc(doc(db, 'departments', id), newDept);
  return newDept;
}

export async function updateDepartment(
  departmentId: string,
  updates: Partial<DepartmentModel>,
  performer: { email: string }
): Promise<void> {
  try {
    const docRef = doc(db, 'departments', departmentId);
    await updateDoc(
      docRef,
      removeUndefinedFields({
        ...updates,
        updatedAt: new Date().toISOString(),
        updatedBy: performer.email,
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `departments/${departmentId}`);
  }
}

export async function deleteDepartment(departmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'departments', departmentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `departments/${departmentId}`);
  }
}

// ==========================================
// 3. CYLINDERS SERVICE (MASTER DATA)
// ==========================================
export interface RegisterCylinderDTO {
  cylinderNumber: string;
  gasType: string;
  cylinderSize: string;
  currentWarehouse: Warehouse;
  vendorId?: string | null;
  locationDetail?: string;
  photoUrl?: string | null;
  notes?: string;
}

export async function getCylinderById(cylinderNumberOrId: string): Promise<Cylinder | null> {
  const rawInput = (cylinderNumberOrId || '').trim();
  if (!rawInput) return null;
  const docId = normalizeCylinderId(rawInput);
  const cleanUpper = rawInput.toUpperCase();

  const mapCylinderDoc = (snapId: string, data: Cylinder): Cylinder => ({
    ...data,
    id: snapId,
    cylinderId: snapId,
    status: data.currentStatus || data.status,
    currentStatus: data.currentStatus || data.status,
    capacity: data.cylinderSize || data.capacity,
    currentUser: data.currentPIC || data.currentUser || '',
    statusChangedAt: data.holdingStartDate || data.statusChangedAt,
  });

  try {
    // 1. Direct lookup by normalized ID (standard fast path)
    const snap = await getDoc(doc(db, 'cylinders', docId));
    if (snap.exists()) {
      return mapCylinderDoc(snap.id, snap.data() as Cylinder);
    }

    // 2. Direct lookup by raw ID (handles legacy mixed-case or auto-generated Firestore IDs)
    if (rawInput !== docId) {
      const rawSnap = await getDoc(doc(db, 'cylinders', rawInput));
      if (rawSnap.exists()) {
        return mapCylinderDoc(rawSnap.id, rawSnap.data() as Cylinder);
      }
    }

    // 3. Fallback query by cylinderNumber field
    const qNum = query(
      collection(db, 'cylinders'),
      where('cylinderNumber', '==', cleanUpper),
      limit(1)
    );
    const numSnap = await getDocs(qNum);
    if (!numSnap.empty) {
      const found = numSnap.docs[0];
      return mapCylinderDoc(found.id, found.data() as Cylinder);
    }

    // 4. Fallback query by cylinderId field
    const qCid = query(
      collection(db, 'cylinders'),
      where('cylinderId', '==', docId),
      limit(1)
    );
    const cidSnap = await getDocs(qCid);
    if (!cidSnap.empty) {
      const found = cidSnap.docs[0];
      return mapCylinderDoc(found.id, found.data() as Cylinder);
    }

    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `cylinders/${docId}`);
  }
}

export async function getCylinders(warehouse?: Warehouse | 'ALL'): Promise<Cylinder[]> {
  try {
    const colRef = collection(db, 'cylinders');
    const q = warehouse && warehouse !== 'ALL'
      ? query(colRef, where('currentWarehouse', '==', warehouse))
      : query(colRef);
    const snap = await getDocs(q);
    const list: Cylinder[] = [];
    snap.forEach((d) => {
      const data = d.data() as Cylinder;
      list.push({
        ...data,
        id: d.id,
        status: data.currentStatus,
        capacity: data.cylinderSize,
        currentUser: data.currentPIC || '',
        statusChangedAt: data.holdingStartDate,
      });
    });
    list.sort((a, b) => a.cylinderNumber.localeCompare(b.cylinderNumber));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'cylinders');
  }
}

export async function checkCylinderNumberExists(cylinderNumber: string): Promise<boolean> {
  const docId = normalizeCylinderId(cylinderNumber);
  const snap = await getDoc(doc(db, 'cylinders', docId));
  return snap.exists();
}

export async function registerNewCylinder(
  dto: RegisterCylinderDTO,
  user: { uid: string; email: string; displayName: string; role: UserRole; permissions?: any; assignedWarehouse?: any }
): Promise<Cylinder> {
  // 0. Granular Permission & Warehouse Authorization Check
  if (!checkUserPermission(user as any, 'CYLINDER_MASTER', 'create')) {
    throw new Error('Akses Ditolak (403): Sesi Anda tidak memiliki izin Create (Tambah Tabung Baru) dari Administrator.');
  }
  if (!checkUserWarehouseAccess(user as any, dto.currentWarehouse)) {
    throw new Error(`Akses Ditolak (403): Sesi Anda tidak memiliki akses ke warehouse ${dto.currentWarehouse}.`);
  }

  const cleanNumber = dto.cylinderNumber.trim().toUpperCase();
  const cylinderId = normalizeCylinderId(cleanNumber);

  // 1. Prevent duplicate cylinder number
  const exists = await checkCylinderNumberExists(cleanNumber);
  if (exists) {
    throw new Error(`Nomor tabung "${cleanNumber}" sudah terdaftar di sistem! Gunakan nomor unik lain.`);
  }

  const nowIso = new Date().toISOString();

  const newCylinder: Cylinder = {
    cylinderId,
    cylinderNumber: cleanNumber,
    gasType: dto.gasType.trim(),
    cylinderSize: dto.cylinderSize.trim(),
    vendorId: dto.vendorId || null,
    currentWarehouse: dto.currentWarehouse,
    currentStatus: 'AVAILABLE',
    status: 'AVAILABLE',
    holdingStartDate: nowIso,
    lastMovementDate: nowIso,
    photoUrl: dto.photoUrl || null,
    currentPIC: '',
    currentEquipment: '',
    locationDetail: dto.locationDetail?.trim() || 'Main Storage Rack',
    qrCodeData: JSON.stringify({ cyl: cleanNumber, gas: dto.gasType, size: dto.cylinderSize }),
    notes: dto.notes?.trim() || '',
    createdAt: nowIso,
    createdBy: user.email,
    updatedAt: nowIso,
    updatedBy: user.email,
  };

  const trxId = `TRX-REG-${cylinderId}-${Date.now().toString().slice(-4)}`;
  const initialTransaction: Transaction = {
    transactionId: trxId,
    transactionType: 'RECEIVE',
    cylinderId,
    cylinderNumber: cleanNumber,
    fromWarehouse: null,
    toWarehouse: dto.currentWarehouse,
    vendorId: dto.vendorId || null,
    PIC: '',
    equipment: '',
    purpose: 'Initial registration into inventory',
    documentNumber: 'INIT-REG',
    transactionDate: nowIso,
    timestamp: nowIso,
    previousStatus: 'AVAILABLE',
    newStatus: 'AVAILABLE',
    notes: `Pendaftaran tabung baru ke warehouse ${dto.currentWarehouse}`,
    photoUrl: dto.photoUrl,
    performedBy: user.displayName || user.email,
    performedByUid: auth.currentUser?.uid || user.uid,
    createdBy: user.email,
    createdAt: nowIso,
  };

  const histId = `HIST-${cylinderId}-${Date.now().toString().slice(-4)}`;
  const historySnapshot: CylinderHistory = {
    historyId: histId,
    cylinderId,
    cylinderNumber: cleanNumber,
    transactionId: trxId,
    transactionType: 'RECEIVE',
    previousState: {},
    newState: {
      status: 'AVAILABLE',
      warehouse: dto.currentWarehouse,
      location: newCylinder.locationDetail,
    },
    recordedAt: nowIso,
    recordedBy: user.email,
  };

  const auditLog = buildAuditLogObject({
    action: 'CYLINDER_REGISTERED',
    module: 'CYLINDER_MASTER',
    recordId: cylinderId,
    entityType: 'CYLINDER',
    entityId: cylinderId,
    user,
    details: {
      cylinderNumber: cleanNumber,
      gasType: dto.gasType,
      size: dto.cylinderSize,
      warehouse: dto.currentWarehouse,
    },
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'cylinders', cylinderId), removeUndefinedFields(newCylinder));
  batch.set(doc(db, 'transactions', trxId), removeUndefinedFields(initialTransaction));
  batch.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
  batch.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

  await batch.commit();

  return {
    ...newCylinder,
    id: cylinderId,
    status: 'AVAILABLE',
    capacity: dto.cylinderSize,
  };
}

export interface UpdateCylinderDTO {
  newCylinderNumber?: string;
  serialNumber?: string | null;
  snNumber?: string | null;
  gasType?: string;
  cylinderSize?: string;
  vendorId?: string | null;
  locationDetail?: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  notes?: string;
}

export async function updateCylinder(
  cylinderId: string,
  dto: UpdateCylinderDTO,
  user: { email: string; displayName?: string; uid: string; permissions?: any; role?: any }
): Promise<void> {
  if (!checkUserPermission(user as any, 'CYLINDER_MASTER', 'update')) {
    throw new Error('Akses Ditolak (403): Sesi Anda tidak memiliki izin Update (Edit Tabung) dari Administrator.');
  }

  const resolvedExisting = await getCylinderById(cylinderId);
  const docId = resolvedExisting?.id || normalizeCylinderId(cylinderId);
  const nowIso = new Date().toISOString();

  const oldData = resolvedExisting;

  let targetDocId = docId;
  const batch = writeBatch(db);

  if (dto.newCylinderNumber && dto.newCylinderNumber.trim() && dto.newCylinderNumber.trim().toUpperCase() !== (oldData?.cylinderNumber || cylinderId).toUpperCase()) {
    const cleanNewNumber = dto.newCylinderNumber.trim().toUpperCase();
    targetDocId = normalizeCylinderId(cleanNewNumber);

    const existingSnap = await getDoc(doc(db, 'cylinders', targetDocId));
    if (existingSnap.exists()) {
      throw new Error(`Nomor tabung baru "${cleanNewNumber}" sudah terdaftar di sistem!`);
    }

    if (oldData) {
      const updatedData: Cylinder = {
        ...oldData,
        ...dto,
        id: targetDocId,
        cylinderNumber: cleanNewNumber,
        cylinderId: targetDocId,
        updatedAt: nowIso,
        updatedBy: user.email,
      };
      if (dto.cylinderSize) updatedData.capacity = dto.cylinderSize;
      if (dto.locationDetail) {
        updatedData.locationDetail = dto.locationDetail;
        updatedData.currentLocationDetail = dto.locationDetail;
      }
      delete (updatedData as any).newCylinderNumber;

      batch.set(doc(db, 'cylinders', targetDocId), removeUndefinedFields(updatedData));
      batch.delete(doc(db, 'cylinders', docId));

      // Keep any transfer records referencing this cylinder in sync with the renamed ID/number
      try {
        const seenTrIds = new Set<string>();
        const byIdSnap = await getDocs(
          query(collection(db, 'transfers'), where('cylinderId', '==', docId))
        );
        byIdSnap.forEach((trDoc) => {
          seenTrIds.add(trDoc.id);
          batch.update(trDoc.ref, {
            cylinderId: targetDocId,
            cylinderNumber: cleanNewNumber,
            updatedAt: nowIso,
            updatedBy: user.email,
          });
        });

        const oldNum = (oldData.cylinderNumber || '').trim().toUpperCase();
        if (oldNum) {
          const byNumSnap = await getDocs(
            query(collection(db, 'transfers'), where('cylinderNumber', '==', oldNum))
          );
          byNumSnap.forEach((trDoc) => {
            if (seenTrIds.has(trDoc.id)) return;
            batch.update(trDoc.ref, {
              cylinderId: targetDocId,
              cylinderNumber: cleanNewNumber,
              updatedAt: nowIso,
              updatedBy: user.email,
            });
          });
        }
      } catch {
        // Non-fatal: continue committing cylinder rename
      }
    }
  } else {
    const updatePayload: Partial<Cylinder> = {
      ...dto,
      updatedAt: nowIso,
      updatedBy: user.email,
    };
    delete (updatePayload as any).newCylinderNumber;
    if (dto.cylinderSize) {
      updatePayload.capacity = dto.cylinderSize;
    }
    if (dto.locationDetail) {
      updatePayload.currentLocationDetail = dto.locationDetail;
    }
    batch.update(doc(db, 'cylinders', docId), removeUndefinedFields(updatePayload));
  }

  const auditLog = buildAuditLogObject({
    action: 'CYLINDER_UPDATED',
    module: 'CYLINDER_MASTER',
    recordId: targetDocId,
    entityType: 'CYLINDER',
    entityId: targetDocId,
    user,
    oldValue: oldData,
    newValue: dto,
    details: {
      previousValues: oldData ? {
        cylinderNumber: oldData.cylinderNumber ?? null,
        serialNumber: oldData.serialNumber ?? null,
        snNumber: oldData.snNumber ?? null,
        gasType: oldData.gasType ?? null,
        capacity: oldData.capacity ?? null,
        cylinderSize: oldData.cylinderSize ?? null,
        currentStatus: oldData.currentStatus ?? null,
        status: oldData.status ?? null,
        condition: oldData.condition ?? null,
        warehouse: (oldData as any).warehouse || (oldData as any).currentLocationDetail || null,
        vendorId: oldData.vendorId ?? null,
        locationDetail: oldData.locationDetail ?? null,
        hydrotestDate: (oldData as any).hydrotestDate ?? null,
        notes: oldData.notes ?? null,
      } : null,
      updatedValues: removeUndefinedFields(dto),
    },
  });

  batch.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));
  await batch.commit();
}

// ==========================================
// 3.5 TRANSACTION RECEIVE (VENDOR → WAREHOUSE)
// ==========================================
export interface ReceiveCylinderDTO {
  transactionDate: string; // ISO string or YYYY-MM-DD
  warehouse: Warehouse;
  vendorId: string;
  vendorName?: string;
  documentNumber: string;
  cylinderNumber: string;
  serialNumber?: string | null;
  gasType: string;
  cylinderSize: string;
  receiveStatus?: 'AVAILABLE' | 'EMPTY';
  locationDetail?: string;
  notes?: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse?: Warehouse | 'ALL';
  };
}

export interface ReceiveCylinderResult {
  cylinder: Cylinder;
  transaction: Transaction;
  cylinderHistory: CylinderHistory;
  auditLog: AuditLog;
}

export async function executeReceiveTransaction(dto: ReceiveCylinderDTO): Promise<ReceiveCylinderResult> {
  const cleanNumber = dto.cylinderNumber.trim().toUpperCase();
  if (!cleanNumber) {
    throw new Error('Nomor tabung (Cylinder Number) wajib diisi!');
  }
  if (!dto.vendorId?.trim()) {
    throw new Error('Vendor wajib dipilih!');
  }
  if (!dto.warehouse) {
    throw new Error('Warehouse tujuan wajib dipilih!');
  }
  if (!dto.documentNumber?.trim()) {
    throw new Error('Nomor dokumen / Surat Jalan / DO wajib diisi!');
  }
  if (!dto.gasType?.trim()) {
    throw new Error('Jenis gas wajib dipilih / diisi!');
  }
  if (!dto.cylinderSize?.trim()) {
    throw new Error('Ukuran tabung (Size) wajib dipilih / diisi!');
  }

  // 1. Role validation: Storeman only operates within assigned warehouse
  if (dto.user.role === 'STOREMAN') {
    if (
      dto.user.assignedWarehouse &&
      dto.user.assignedWarehouse !== 'ALL' &&
      dto.user.assignedWarehouse !== dto.warehouse
    ) {
      throw new Error(
        `Akses Ditolak: Anda ditugaskan pada warehouse ${dto.user.assignedWarehouse}. Tidak dapat memproses penerimaan untuk warehouse ${dto.warehouse}.`
      );
    }
  }

  // 2. Check if cylinder already exists and validate status
  const cylinderId = normalizeCylinderId(cleanNumber);
  const existingCyl = await getCylinderById(cleanNumber);
  
  if (existingCyl) {
    const curStatus = (existingCyl.currentStatus || existingCyl.status || '').toUpperCase();
    if (curStatus !== 'RETURNED_TO_VENDOR') {
      throw new Error(`Nomor tabung "${cleanNumber}" sudah terdaftar di sistem dan berstatus "${curStatus}". Transaksi RECEIVE hanya dapat dilakukan untuk tabung baru atau tabung yang sebelumnya berstatus "RETURNED_TO_VENDOR".`);
    }
  }

  const nowIso = new Date().toISOString();
  // Parse transactionDate
  let txDateIso = nowIso;
  if (dto.transactionDate) {
    const parsed = new Date(dto.transactionDate);
    if (!isNaN(parsed.getTime())) {
      txDateIso = parsed.toISOString();
    }
  }

  const locationDetail = dto.locationDetail?.trim() || 'Main Storage Rack';
  const targetStatus: CylinderStatus = dto.receiveStatus === 'EMPTY' ? 'EMPTY' : 'AVAILABLE';

  // 3. Cylinder entity (new or updated from RETURNED_TO_VENDOR)
  const cylinderData: Cylinder = {
    ...(existingCyl || {}),
    cylinderId,
    cylinderNumber: cleanNumber,
    serialNumber: dto.serialNumber?.trim() || existingCyl?.serialNumber || null,
    snNumber: dto.serialNumber?.trim() || existingCyl?.serialNumber || null,
    gasType: dto.gasType.trim(),
    cylinderSize: dto.cylinderSize.trim(),
    capacity: dto.cylinderSize.trim(),
    vendorId: dto.vendorId.trim(),
    currentWarehouse: dto.warehouse,
    currentStatus: targetStatus,
    status: targetStatus,
    holdingStartDate: txDateIso, // holdingStartDate = transaction date
    lastMovementDate: txDateIso, // lastMovementDate = transaction date
    statusChangedAt: txDateIso,
    photoUrl: dto.photoUrl || existingCyl?.photoUrl || null,
    photoMetadataId: dto.photoMetadataId || existingCyl?.photoMetadataId || null,
    photoStoragePath: dto.photoStoragePath || existingCyl?.photoStoragePath || null,
    currentPIC: '',
    currentEquipment: '',
    locationDetail,
    currentLocationDetail: locationDetail,
    returnToVendorId: null,
    returnToVendorDate: null,
    returnDocumentNumber: null,
    qrCodeData: JSON.stringify({
      cyl: cleanNumber,
      gas: dto.gasType.trim(),
      size: dto.cylinderSize.trim(),
      wh: dto.warehouse,
      vendor: dto.vendorId.trim(),
      receivedAt: txDateIso,
      status: targetStatus,
    }),
    notes: dto.notes?.trim() || existingCyl?.notes || '',
    createdAt: existingCyl?.createdAt || nowIso,
    createdBy: existingCyl?.createdBy || dto.user.email,
    updatedAt: nowIso,
    updatedBy: dto.user.email,
  };

  // 4. Transaction record (Immutable Ledger)
  const trxId = `TRX-REC-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const transactionRecord: Transaction = {
    transactionId: trxId,
    transactionType: 'RECEIVE',
    cylinderId,
    cylinderNumber: cleanNumber,
    serialNumber: dto.serialNumber?.trim() || existingCyl?.serialNumber || null,
    snNumber: dto.serialNumber?.trim() || existingCyl?.serialNumber || null,
    fromWarehouse: null,
    toWarehouse: dto.warehouse,
    vendorId: dto.vendorId.trim(),
    vendorName: dto.vendorName || dto.vendorId.trim(),
    PIC: '',
    equipment: '',
    purpose: existingCyl ? 'Vendor Return Receipt / Penerimaan Kembali Tabung dari Vendor' : 'Vendor Delivery / Penerimaan Tabung baru dari Vendor',
    documentNumber: dto.documentNumber.trim(),
    transactionDate: txDateIso,
    timestamp: nowIso,
    previousStatus: existingCyl ? 'RETURNED_TO_VENDOR' : 'VENDOR',
    newStatus: targetStatus,
    locationDetail,
    notes: dto.notes?.trim() || `Penerimaan tabung (${targetStatus}) dari Vendor ${dto.vendorName || dto.vendorId} (No. Dokumen: ${dto.documentNumber.trim()})`,
    photoUrl: dto.photoUrl || null,
    photoMetadataId: dto.photoMetadataId || null,
    photoStoragePath: dto.photoStoragePath || null,
    performedBy: dto.user.displayName || dto.user.email,
    performedByUid: auth.currentUser?.uid || dto.user.uid,
    createdBy: dto.user.email,
    createdAt: nowIso,
  };

  // 5. Cylinder History Snapshot (VENDOR → WAREHOUSE)
  const histId = `HIST-REC-${cylinderId}-${Date.now().toString().slice(-5)}`;
  const historySnapshot: CylinderHistory = {
    historyId: histId,
    cylinderId,
    cylinderNumber: cleanNumber,
    transactionId: trxId,
    transactionType: 'RECEIVE',
    previousState: {
      flow: 'VENDOR → WAREHOUSE',
      source: 'VENDOR',
      vendorId: dto.vendorId.trim(),
      vendorName: dto.vendorName || dto.vendorId.trim(),
      status: existingCyl ? 'RETURNED_TO_VENDOR' : 'VENDOR',
    },
    newState: {
      flow: 'VENDOR → WAREHOUSE',
      destination: 'WAREHOUSE',
      warehouse: dto.warehouse,
      status: targetStatus,
      location: locationDetail,
      holdingStartDate: txDateIso,
      lastMovementDate: txDateIso,
    },
    recordedAt: nowIso,
    recordedBy: dto.user.email,
  };

  // 6. Audit Log
  const auditLog = buildAuditLogObject({
    action: 'TRANSACTION_RECEIVE',
    module: 'TRANSACTIONS',
    recordId: trxId,
    entityType: 'TRANSACTION',
    entityId: trxId,
    user: dto.user,
    details: {
      flow: 'VENDOR → WAREHOUSE',
      cylinderNumber: cleanNumber,
      cylinderId,
      warehouse: dto.warehouse,
      vendorId: dto.vendorId.trim(),
      vendorName: dto.vendorName || dto.vendorId.trim(),
      documentNumber: dto.documentNumber.trim(),
      gasType: dto.gasType.trim(),
      cylinderSize: dto.cylinderSize.trim(),
      transactionDate: txDateIso,
      status: targetStatus,
      location: locationDetail,
    },
  });

  // 7. Atomic Batch Write
  const batch = writeBatch(db);
  batch.set(doc(db, 'cylinders', cylinderId), removeUndefinedFields(cylinderData));
  batch.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
  batch.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
  batch.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

  await batch.commit();

  return {
    cylinder: {
      ...cylinderData,
      id: cylinderId,
    },
    transaction: transactionRecord,
    cylinderHistory: historySnapshot,
    auditLog,
  };
}

export interface BulkReceiveCylinderDTO extends Omit<ReceiveCylinderDTO, 'cylinderNumber'> {
  cylinderNumbers: string[];
  serialNumbers?: (string | null)[];
  cylinderItems?: { cylinderNumber: string; serialNumber?: string | null }[];
}

export interface BulkReceiveResult {
  successCount: number;
  failedCount: number;
  results: ReceiveCylinderResult[];
  errors: { cylinderNumber: string; error: string }[];
}

export async function executeBulkReceiveTransaction(dto: BulkReceiveCylinderDTO): Promise<BulkReceiveResult> {
  const results: ReceiveCylinderResult[] = [];
  const errors: { cylinderNumber: string; error: string }[] = [];

  // Determine items list
  const items: { cylinderNumber: string; serialNumber?: string | null }[] = [];

  if (dto.cylinderItems && dto.cylinderItems.length > 0) {
    dto.cylinderItems.forEach((item) => {
      const cleanNum = (item.cylinderNumber || '').trim().toUpperCase();
      if (cleanNum) {
        items.push({
          cylinderNumber: cleanNum,
          serialNumber: item.serialNumber ? item.serialNumber.trim() : null,
        });
      }
    });
  } else {
    dto.cylinderNumbers.forEach((n, idx) => {
      const cleanNum = n.trim().toUpperCase();
      if (cleanNum) {
        const sn = dto.serialNumbers && dto.serialNumbers[idx] ? dto.serialNumbers[idx]?.trim() : null;
        items.push({
          cylinderNumber: cleanNum,
          serialNumber: sn || null,
        });
      }
    });
  }

  // Remove duplicates by cylinderNumber keeping first occurrence
  const seenNumbers = new Set<string>();
  const uniqueItems = items.filter((item) => {
    if (seenNumbers.has(item.cylinderNumber)) return false;
    seenNumbers.add(item.cylinderNumber);
    return true;
  });

  for (const item of uniqueItems) {
    try {
      const res = await executeReceiveTransaction({
        ...dto,
        cylinderNumber: item.cylinderNumber,
        serialNumber: item.serialNumber,
      });
      results.push(res);
    } catch (err: any) {
      errors.push({
        cylinderNumber: item.cylinderNumber,
        error: err.message || 'Gagal memproses penerimaan tabung',
      });
    }
  }

  return {
    successCount: results.length,
    failedCount: errors.length,
    results,
    errors,
  };
}

// ==========================================
// 3.6 TRANSACTION ISSUE (WAREHOUSE → IN USE)
// ==========================================
export interface IssueCylinderDTO {
  warehouse: Warehouse;
  cylinderNumber: string;
  PIC: string;
  equipment: string;
  department: string;
  purpose: string;
  documentNumber: string;
  transactionDate?: string;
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

export interface IssueCylinderResult {
  cylinder: Cylinder;
  transaction: Transaction;
  cylinderHistory: CylinderHistory;
  auditLog: AuditLog;
}

export async function executeIssueTransaction(dto: IssueCylinderDTO): Promise<IssueCylinderResult> {
  const cleanNumber = dto.cylinderNumber.trim().toUpperCase();
  if (!cleanNumber) {
    throw new Error('Nomor tabung (Cylinder Number) wajib diisi!');
  }
  if (!dto.warehouse) {
    throw new Error('Warehouse asal wajib dipilih!');
  }
  if (!dto.PIC?.trim()) {
    throw new Error('Nama penanggung jawab / PIC pemakai wajib diisi!');
  }
  if (!dto.equipment?.trim()) {
    throw new Error('Nama / Unit equipment wajib diisi!');
  }
  if (!dto.department?.trim()) {
    throw new Error('Departemen / Divisi pemakai wajib diisi!');
  }
  if (!dto.purpose?.trim()) {
    throw new Error('Tujuan pemakaian (Purpose) wajib diisi!');
  }
  if (!dto.documentNumber?.trim()) {
    throw new Error('Nomor dokumen / Work Order / Requisition wajib diisi!');
  }

  if (
    dto.user.role === 'STOREMAN' &&
    dto.user.assignedWarehouse &&
    dto.user.assignedWarehouse !== 'ALL' &&
    dto.user.assignedWarehouse !== dto.warehouse
  ) {
    throw new Error(
      `Akses Ditolak: Anda bertugas di warehouse ${dto.user.assignedWarehouse}. Tidak dapat melakukan ISSUE di warehouse ${dto.warehouse}.`
    );
  }

  const authUid = auth.currentUser?.uid || dto.user.uid;
  const cylinderId = normalizeCylinderId(cleanNumber);
  const nowIso = new Date().toISOString();
  let txDateIso = nowIso;
  if (dto.transactionDate) {
    const parsed = new Date(dto.transactionDate);
    if (!isNaN(parsed.getTime())) {
      txDateIso = parsed.toISOString();
    }
  }

  const trxId = `TRX-ISS-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-ISS-${cylinderId}-${Date.now().toString().slice(-5)}`;

  let resultPayload: IssueCylinderResult | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const cylRef = doc(db, 'cylinders', cylinderId);
      const cylSnap = await tx.get(cylRef);
      if (!cylSnap.exists()) {
        throw new Error(`Tabung dengan nomor "${cleanNumber}" tidak ditemukan dalam sistem!`);
      }

      const currentCyl = { ...(cylSnap.data() as Cylinder), id: cylSnap.id, cylinderId: cylSnap.id };

      const holdCheck = isCylinderBlockedBySafetyHold(currentCyl);
      if (holdCheck.blocked) {
        throw new Error(`TRANSAKSI ISSUE DIBLOKIR: ${holdCheck.reason}`);
      }

      if (currentCyl.currentWarehouse !== dto.warehouse) {
        throw new Error(
          `Validasi Gagal: Tabung ${currentCyl.cylinderNumber} berada di warehouse "${currentCyl.currentWarehouse}", bukan "${dto.warehouse}".`
        );
      }

      const prevStatus = currentCyl.currentStatus || currentCyl.status;
      if (prevStatus !== 'AVAILABLE') {
        throw new Error(
          `Validasi Gagal: Tabung ${currentCyl.cylinderNumber} saat ini berstatus "${prevStatus}". Hanya tabung berstatus "AVAILABLE" yang dapat di-ISSUE.`
        );
      }

      const transactionRecord: Transaction = {
        transactionId: trxId,
        transactionType: 'ISSUE',
        cylinderId,
        cylinderNumber: currentCyl.cylinderNumber,
        fromWarehouse: dto.warehouse,
        toWarehouse: dto.warehouse,
        vendorId: currentCyl.vendorId || null,
        PIC: dto.PIC.trim(),
        equipment: dto.equipment.trim(),
        department: dto.department.trim(),
        purpose: dto.purpose.trim(),
        documentNumber: dto.documentNumber.trim(),
        transactionDate: txDateIso,
        timestamp: nowIso,
        previousStatus: prevStatus,
        newStatus: 'IN_USE',
        locationDetail: `${dto.department.trim()} — ${dto.equipment.trim()}`,
        notes:
          dto.notes?.trim() ||
          `Pengeluaran tabung ke ${dto.PIC.trim()} (${dto.department.trim()} / ${dto.equipment.trim()})`,
        photoUrl: dto.photoUrl || null,
        photoMetadataId: dto.photoMetadataId || null,
        photoStoragePath: dto.photoStoragePath || null,
        performedBy: dto.user.displayName || dto.user.email,
        performedByUid: authUid,
        createdBy: dto.user.email,
        createdAt: nowIso,
      };

      const historySnapshot: CylinderHistory = {
        historyId: histId,
        cylinderId,
        cylinderNumber: currentCyl.cylinderNumber,
        transactionId: trxId,
        transactionType: 'ISSUE',
        previousState: {
          flow: 'WAREHOUSE → IN USE',
          warehouse: currentCyl.currentWarehouse,
          status: prevStatus,
          location: currentCyl.locationDetail || '',
        },
        newState: {
          flow: 'WAREHOUSE → IN USE',
          warehouse: dto.warehouse,
          status: 'IN_USE',
          PIC: dto.PIC.trim(),
          equipment: dto.equipment.trim(),
          department: dto.department.trim(),
          purpose: dto.purpose.trim(),
          documentNumber: dto.documentNumber.trim(),
        },
        recordedAt: nowIso,
        recordedBy: dto.user.email,
      };

      const auditLog = buildAuditLogObject({
        action: 'TRANSACTION_ISSUE',
        module: 'TRANSACTIONS',
        recordId: trxId,
        entityType: 'TRANSACTION',
        entityId: trxId,
        user: { ...dto.user, uid: authUid },
        details: {
          flow: 'WAREHOUSE → IN USE',
          cylinderNumber: currentCyl.cylinderNumber,
          cylinderId,
          warehouse: dto.warehouse,
          PIC: dto.PIC.trim(),
          equipment: dto.equipment.trim(),
          department: dto.department.trim(),
          purpose: dto.purpose.trim(),
          documentNumber: dto.documentNumber.trim(),
        },
      });

      const updatedCylinderData: Partial<Cylinder> = {
        currentStatus: 'IN_USE',
        status: 'IN_USE',
        currentPIC: dto.PIC.trim(),
        currentUser: dto.PIC.trim(),
        currentEquipment: dto.equipment.trim(),
        currentDepartment: dto.department.trim(),
        currentPurpose: dto.purpose.trim(),
        locationDetail: `${dto.department.trim()} — ${dto.equipment.trim()}`,
        currentLocationDetail: `${dto.department.trim()} — ${dto.equipment.trim()}`,
        lastMovementDate: txDateIso,
        statusChangedAt: txDateIso,
        photoUrl: dto.photoUrl || currentCyl.photoUrl || null,
        photoMetadataId: dto.photoMetadataId || currentCyl.photoMetadataId || null,
        photoStoragePath: dto.photoStoragePath || currentCyl.photoStoragePath || null,
        updatedAt: nowIso,
        updatedBy: dto.user.email,
      };

      tx.update(cylRef, removeUndefinedFields(updatedCylinderData));
      tx.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
      tx.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
      tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

      resultPayload = {
        cylinder: { ...currentCyl, ...updatedCylinderData },
        transaction: transactionRecord,
        cylinderHistory: historySnapshot,
        auditLog,
      };
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Validasi Gagal') || err.message.includes('DIBLOKIR') || err.message.includes('tidak ditemukan') || err.message.includes('Akses Ditolak'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `cylinders/${cylinderId}`);
  }

  if (!resultPayload) {
    throw new Error('Gagal memproses transaksi ISSUE tabung.');
  }
  return resultPayload;
}

export interface BulkIssueCylinderDTO extends Omit<IssueCylinderDTO, 'cylinderNumber'> {
  cylinderNumbers: string[];
}

export interface BulkIssueResult {
  successCount: number;
  failedCount: number;
  results: IssueCylinderResult[];
  errors: { cylinderNumber: string; error: string }[];
}

export async function executeBulkIssueTransaction(dto: BulkIssueCylinderDTO): Promise<BulkIssueResult> {
  const results: IssueCylinderResult[] = [];
  const errors: { cylinderNumber: string; error: string }[] = [];

  const uniqueNumbers = Array.from(new Set(dto.cylinderNumbers.map((n) => n.trim().toUpperCase()).filter(Boolean)));

  for (const cylNum of uniqueNumbers) {
    try {
      const res = await executeIssueTransaction({
        ...dto,
        cylinderNumber: cylNum,
      });
      results.push(res);
    } catch (err: any) {
      errors.push({
        cylinderNumber: cylNum,
        error: err.message || 'Gagal memproses issue tabung',
      });
    }
  }

  return {
    successCount: results.length,
    failedCount: errors.length,
    results,
    errors,
  };
}

// ==========================================
// 3.7 TRANSACTION RETURN (IN USE → WAREHOUSE)
// ==========================================
export interface ReturnCylinderDTO {
  cylinderNumber: string;
  destinationWarehouse: Warehouse;
  PIC: string;
  equipment: string;
  returnDate?: string;
  condition: ReturnCondition;
  newStatus?: CylinderStatus;
  issueTransactionId?: string;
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

export interface ReturnCylinderResult {
  cylinder: Cylinder;
  transaction: Transaction;
  cylinderHistory: CylinderHistory;
  auditLog: AuditLog;
  attachment?: Attachment;
}

export async function executeReturnTransaction(dto: ReturnCylinderDTO): Promise<ReturnCylinderResult> {
  const cleanNumber = dto.cylinderNumber.trim().toUpperCase();
  if (!cleanNumber) {
    throw new Error('Nomor tabung (Cylinder Number) wajib diisi!');
  }
  if (!dto.destinationWarehouse) {
    throw new Error('Warehouse tujuan pengembalian wajib dipilih!');
  }
  if (!dto.PIC?.trim()) {
    throw new Error('Nama penanggung jawab / PIC pengembali wajib diisi!');
  }
  if (!dto.equipment?.trim()) {
    throw new Error('Nama / Unit equipment asal wajib diisi!');
  }
  if (!dto.condition || !['EMPTY', 'GOOD', 'DAMAGED', 'NEED_INSPECTION'].includes(dto.condition)) {
    throw new Error('Kondisi tabung (EMPTY / GOOD / DAMAGED / NEED_INSPECTION) wajib dipilih!');
  }

  // 1. Role / Warehouse authorization check
  if (dto.user.role === 'STOREMAN') {
    if (
      dto.user.assignedWarehouse &&
      dto.user.assignedWarehouse !== 'ALL' &&
      dto.user.assignedWarehouse !== dto.destinationWarehouse
    ) {
      throw new Error(
        `Akses Ditolak: Anda bertugas di warehouse ${dto.user.assignedWarehouse}. Tidak diizinkan menerima pengembalian tabung (RETURN) di warehouse ${dto.destinationWarehouse}.`
      );
    }
  }

  // 2. Cylinder existence validation
  const cylinderId = normalizeCylinderId(cleanNumber);
  const currentCyl = await getCylinderById(cylinderId);
  if (!currentCyl) {
    throw new Error(`Tabung dengan nomor "${cleanNumber}" tidak ditemukan dalam sistem! Pastikan nomor tabung valid.`);
  }

  // 3. Cylinder status validation (must be IN_USE)
  if (currentCyl.currentStatus !== 'IN_USE') {
    if (currentCyl.currentStatus === 'AVAILABLE') {
      throw new Error(
        `Validasi Gagal: Tabung ${currentCyl.cylinderNumber} saat ini sudah berstatus "AVAILABLE" di warehouse ${currentCyl.currentWarehouse}. Tidak dapat melakukan RETURN untuk tabung yang tidak sedang digunakan.`
      );
    }
    if (currentCyl.currentStatus === 'TRANSFER') {
      throw new Error(
        `Validasi Gagal: Tabung ${currentCyl.cylinderNumber} sedang dalam status "TRANSFER" antar-warehouse. Selesaikan proses transfer terlebih dahulu.`
      );
    }
    if (currentCyl.currentStatus === 'DAMAGED') {
      throw new Error(
        `Validasi Gagal: Tabung ${currentCyl.cylinderNumber} saat ini berstatus "DAMAGED" di warehouse ${currentCyl.currentWarehouse}.`
      );
    }
    if (currentCyl.currentStatus === 'INSPECTION') {
      throw new Error(
        `Validasi Gagal: Tabung ${currentCyl.cylinderNumber} saat ini berstatus "INSPECTION" di warehouse ${currentCyl.currentWarehouse}.`
      );
    }
    throw new Error(
      `Validasi Gagal: Status tabung saat ini adalah "${currentCyl.currentStatus}". Hanya tabung dengan status "IN_USE" yang dapat diproses pengembaliannya (RETURN).`
    );
  }

  // 4. Determine new status based on condition
  let targetStatus: CylinderStatus;
  let conditionLabel: string;
  if (dto.condition === 'EMPTY') {
    targetStatus = 'EMPTY';
    conditionLabel = 'Kosong (Empty - Menunggu Refill / Retur Vendor)';
  } else if (dto.condition === 'DAMAGED') {
    targetStatus = 'DAMAGED';
    conditionLabel = 'Rusak (Damaged / Needs Repair)';
  } else if (dto.condition === 'NEED_INSPECTION') {
    targetStatus = 'INSPECTION';
    conditionLabel = 'Perlu Inspeksi (Need Inspection / Hydrotest)';
  } else if (dto.condition === 'GOOD') {
    // Verified available & ready for immediate use
    targetStatus = dto.newStatus || 'AVAILABLE';
    conditionLabel = 'Baik / Siap Pakai (Verified Available)';
  } else {
    targetStatus = 'EMPTY';
    conditionLabel = 'Kosong (Default Return)';
  }

  const nowIso = new Date().toISOString();
  let txDateIso = nowIso;
  if (dto.returnDate) {
    const parsed = new Date(dto.returnDate);
    if (!isNaN(parsed.getTime())) {
      txDateIso = parsed.toISOString();
    }
  }

  // 5. Build Transaction Record (Immutable Ledger)
  const trxId = `TRX-RET-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const transactionRecord: Transaction = {
    transactionId: trxId,
    transactionType: 'RETURN',
    cylinderId,
    cylinderNumber: currentCyl.cylinderNumber,
    fromWarehouse: currentCyl.currentWarehouse,
    toWarehouse: dto.destinationWarehouse,
    vendorId: currentCyl.vendorId || null,
    PIC: dto.PIC.trim(),
    equipment: dto.equipment.trim(),
    department: currentCyl.currentDepartment || undefined,
    purpose: currentCyl.currentPurpose || undefined,
    condition: dto.condition,
    issueTransactionId: dto.issueTransactionId || undefined,
    transactionDate: txDateIso,
    timestamp: nowIso,
    previousStatus: 'IN_USE',
    newStatus: targetStatus,
    locationDetail: `Warehouse ${dto.destinationWarehouse}`,
    notes:
      dto.notes?.trim() ||
      `Pengembalian tabung dari unit ${dto.equipment.trim()} (PIC: ${dto.PIC.trim()}) ke Warehouse ${dto.destinationWarehouse}. Kondisi: ${dto.condition} (${conditionLabel}) → Status baru: ${targetStatus}`,
    photoUrl: dto.photoUrl || null,
    photoMetadataId: dto.photoMetadataId || null,
    photoStoragePath: dto.photoStoragePath || null,
    performedBy: dto.user.displayName || dto.user.email,
    performedByUid: auth.currentUser?.uid || dto.user.uid,
    createdBy: dto.user.email,
    createdAt: nowIso,
  };

  // 6. Complete Cylinder History Snapshot (IN USE → WAREHOUSE)
  const histId = `HIST-RET-${cylinderId}-${Date.now().toString().slice(-5)}`;
  const historySnapshot: CylinderHistory = {
    historyId: histId,
    cylinderId,
    cylinderNumber: currentCyl.cylinderNumber,
    transactionId: trxId,
    transactionType: 'RETURN',
    issueTransactionId: dto.issueTransactionId || undefined,
    previousState: {
      flow: 'IN USE → WAREHOUSE',
      source: 'IN USE',
      warehouse: currentCyl.currentWarehouse,
      status: currentCyl.currentStatus,
      PIC: currentCyl.currentPIC || currentCyl.currentUser || dto.PIC.trim(),
      equipment: currentCyl.currentEquipment || dto.equipment.trim(),
      department: currentCyl.currentDepartment || null,
      purpose: currentCyl.currentPurpose || null,
      holdingStartDate: currentCyl.holdingStartDate,
    },
    newState: {
      flow: 'IN USE → WAREHOUSE',
      destination: `WAREHOUSE (${dto.destinationWarehouse})`,
      warehouse: dto.destinationWarehouse,
      status: targetStatus,
      condition: dto.condition,
      returnPIC: dto.PIC.trim(),
      returnEquipment: dto.equipment.trim(),
      returnDate: txDateIso,
      holdingStartDate: txDateIso,
      lastMovementDate: txDateIso,
      photoUrl: dto.photoUrl || null,
      notes: dto.notes?.trim() || '',
    },
    recordedAt: nowIso,
    recordedBy: dto.user.email,
  };

  // 7. Attachment Entity (Save return photo if provided)
  let attachmentDoc: Attachment | undefined = undefined;
  if (dto.photoUrl) {
    const attachId = `ATT-RET-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
    attachmentDoc = {
      attachmentId: attachId,
      entityType: 'TRANSACTION',
      entityId: trxId,
      fileName: `return_${cleanNumber}_${Date.now()}.jpg`,
      fileUrl: dto.photoUrl,
      fileType: 'image/jpeg',
      description: `Foto kondisi pengembalian tabung ${cleanNumber} (${dto.condition})`,
      uploadedBy: dto.user.email,
      uploadedAt: nowIso,
    };
  }

  // 8. Audit Log
  const auditLog = buildAuditLogObject({
    action: 'TRANSACTION_RETURN',
    module: 'TRANSACTIONS',
    recordId: trxId,
    entityType: 'TRANSACTION',
    entityId: trxId,
    user: dto.user,
    details: {
      flow: 'IN USE → WAREHOUSE',
      cylinderNumber: currentCyl.cylinderNumber,
      cylinderId,
      fromWarehouse: currentCyl.currentWarehouse,
      destinationWarehouse: dto.destinationWarehouse,
      condition: dto.condition,
      previousStatus: 'IN_USE',
      newStatus: targetStatus,
      PIC: dto.PIC.trim(),
      equipment: dto.equipment.trim(),
      returnDate: txDateIso,
      hasPhoto: !!dto.photoUrl,
    },
  });

  // 9. Cylinder Document Update
  const updatedCylinderData: Partial<Cylinder> = {
    currentStatus: targetStatus,
    status: targetStatus,
    currentWarehouse: dto.destinationWarehouse,
    condition: dto.condition,
    currentPIC: null,
    currentUser: null,
    currentEquipment: null,
    currentDepartment: null,
    currentPurpose: null,
    locationDetail: `Warehouse ${dto.destinationWarehouse}`,
    currentLocationDetail: `Warehouse ${dto.destinationWarehouse}`,
    holdingStartDate: txDateIso,
    lastMovementDate: txDateIso,
    photoUrl: dto.photoUrl || currentCyl.photoUrl || null,
    photoMetadataId: dto.photoMetadataId || currentCyl.photoMetadataId || null,
    photoStoragePath: dto.photoStoragePath || currentCyl.photoStoragePath || null,
    updatedAt: nowIso,
    updatedBy: dto.user.email,
  };

  // 10. Atomic Batch Write (Cylinder + Transaction + History + Audit Log + Attachment)
  const batch = writeBatch(db);
  batch.update(doc(db, 'cylinders', cylinderId), removeUndefinedFields(updatedCylinderData));
  batch.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
  batch.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
  batch.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));
  if (attachmentDoc) {
    batch.set(doc(db, 'attachments', attachmentDoc.attachmentId), removeUndefinedFields(attachmentDoc));
  }

  await batch.commit();

  return {
    cylinder: {
      ...currentCyl,
      ...updatedCylinderData,
    },
    transaction: transactionRecord,
    cylinderHistory: historySnapshot,
    auditLog,
    attachment: attachmentDoc,
  };
}

// ==========================================
// 3.5 INTER-WAREHOUSE TRANSFER ENGINE
// ==========================================
export interface CreateTransferDTO {
  cylinderNumber: string;
  sourceWarehouse: Warehouse;
  destinationWarehouse: Warehouse;
  documentNumber: string;
  transferDate?: string;
  sender: string;
  receiver?: string;
  driverName?: string;
  vehicleNumber?: string;
  notes?: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  status?: TransferStatus; // default: 'IN_TRANSIT'
  cylinderStatus?: CylinderStatus; // Explicit actual status: 'AVAILABLE' or 'EMPTY'
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse: Warehouse | 'ALL';
  };
}

export interface CreateTransferResult {
  cylinder: Cylinder;
  transfer: TransferRecord;
  transaction: Transaction;
  cylinderHistory: CylinderHistory;
  auditLog: AuditLog;
}

export interface ReceiveTransferDTO {
  transferId: string;
  receiver: string;
  receiveDate?: string;
  notes?: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse: Warehouse | 'ALL';
  };
}

export interface ReceiveTransferResult {
  cylinder: Cylinder;
  transfer: TransferRecord;
  transaction: Transaction;
  cylinderHistory: CylinderHistory;
  auditLog: AuditLog;
}

export interface CancelTransferDTO {
  transferId: string;
  cancelReason: string;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse: Warehouse | 'ALL';
  };
}

/**
 * Execute inter-warehouse transfer dispatch
 * Flow: SOURCE WAREHOUSE -> TRANSFER
 */
export async function executeCreateTransferTransaction(
  dto: CreateTransferDTO
): Promise<CreateTransferResult> {
  const cleanNumber = (dto.cylinderNumber || '').trim().toUpperCase();
  if (!cleanNumber) {
    throw new Error('Nomor tabung (Cylinder Number) wajib diisi!');
  }
  if (!dto.sourceWarehouse) {
    throw new Error('Gudang asal (Source Warehouse) wajib dipilih!');
  }
  if (!dto.destinationWarehouse) {
    throw new Error('Gudang tujuan (Destination Warehouse) wajib dipilih!');
  }
  if (dto.sourceWarehouse === dto.destinationWarehouse) {
    throw new Error(
      `Gudang tujuan (${dto.destinationWarehouse}) tidak boleh sama dengan gudang asal (${dto.sourceWarehouse})!`
    );
  }
  if (!dto.documentNumber?.trim()) {
    throw new Error('Nomor dokumen transfer / Surat Jalan wajib diisi!');
  }
  if (!dto.sender?.trim()) {
    throw new Error('Nama pengirim / Storeman pengirim wajib diisi!');
  }

  if (
    dto.user.role === 'STOREMAN' &&
    dto.user.assignedWarehouse !== 'ALL' &&
    dto.user.assignedWarehouse !== dto.sourceWarehouse
  ) {
    throw new Error(
      `Akses Ditolak: Anda ditugaskan di warehouse ${dto.user.assignedWarehouse}. Tidak dapat mengirim transfer dari ${dto.sourceWarehouse}.`
    );
  }

  const authUid = auth.currentUser?.uid || dto.user.uid;
  const cylinderId = normalizeCylinderId(cleanNumber);
  const nowIso = new Date().toISOString();
  let txDateIso = nowIso;
  if (dto.transferDate) {
    const parsed = new Date(dto.transferDate);
    if (!isNaN(parsed.getTime())) {
      txDateIso = parsed.toISOString();
    }
  }

  const transferId = `TRF-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const trxId = `TRX-TRF-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-TRF-${cylinderId}-${Date.now().toString().slice(-5)}`;

  let resultPayload: CreateTransferResult | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const cylRef = doc(db, 'cylinders', cylinderId);
      const cylSnap = await tx.get(cylRef);
      if (!cylSnap.exists()) {
        throw new Error(`Tabung "${cleanNumber}" tidak ditemukan di database.`);
      }

      const currentCyl = { ...(cylSnap.data() as Cylinder), id: cylSnap.id, cylinderId: cylSnap.id };

      const holdCheck = isCylinderBlockedBySafetyHold(currentCyl);
      if (holdCheck.blocked) {
        throw new Error(`TRANSAKSI TRANSFER DIBLOKIR: ${holdCheck.reason}`);
      }

      if (currentCyl.currentWarehouse !== dto.sourceWarehouse) {
        throw new Error(
          `Tabung ${currentCyl.cylinderNumber} berada di warehouse ${currentCyl.currentWarehouse}, bukan ${dto.sourceWarehouse}.`
        );
      }

      const prevStatus = currentCyl.currentStatus || currentCyl.status;
      if (prevStatus !== 'AVAILABLE' && prevStatus !== 'EMPTY') {
        throw new Error(
          `Tabung ${currentCyl.cylinderNumber} berstatus "${prevStatus}". Hanya tabung AVAILABLE atau EMPTY yang dapat ditransfer.`
        );
      }

      const preservedStatus: CylinderStatus =
        dto.cylinderStatus === 'EMPTY' || dto.cylinderStatus === 'AVAILABLE'
          ? dto.cylinderStatus
          : prevStatus;
      const transferStatus: TransferStatus = dto.status || 'IN_TRANSIT';

      const transferDoc: TransferRecord = {
        transferId,
        documentNumber: dto.documentNumber.trim(),
        cylinderId,
        cylinderNumber: currentCyl.cylinderNumber,
        gasType: currentCyl.gasType,
        cylinderSize: currentCyl.cylinderSize || currentCyl.capacity || '',
        sourceWarehouse: dto.sourceWarehouse,
        destinationWarehouse: dto.destinationWarehouse,
        status: transferStatus,
        transferDate: txDateIso,
        sender: dto.sender.trim(),
        receiver: dto.receiver?.trim() || '',
        driverName: dto.driverName?.trim() || '',
        vehicleNumber: dto.vehicleNumber?.trim() || '',
        notes: dto.notes?.trim() || '',
        photoUrl: dto.photoUrl || null,
        photoMetadataId: dto.photoMetadataId || null,
        photoStoragePath: dto.photoStoragePath || null,
        createdAt: nowIso,
        createdBy: dto.user.email,
        updatedAt: nowIso,
        updatedBy: dto.user.email,
      };

      const transactionRecord: Transaction = {
        transactionId: trxId,
        transactionType: 'TRANSFER',
        cylinderId,
        cylinderNumber: currentCyl.cylinderNumber,
        fromWarehouse: dto.sourceWarehouse,
        toWarehouse: dto.destinationWarehouse,
        sourceWarehouse: dto.sourceWarehouse,
        destinationWarehouse: dto.destinationWarehouse,
        vendorId: currentCyl.vendorId || null,
        documentNumber: dto.documentNumber.trim(),
        referenceDocNumber: dto.documentNumber.trim(),
        transactionDate: txDateIso,
        timestamp: nowIso,
        previousStatus: prevStatus,
        newStatus: 'TRANSFER',
        locationDetail: `In Transit ${dto.sourceWarehouse} → ${dto.destinationWarehouse} (${dto.documentNumber.trim()})`,
        notes:
          dto.notes?.trim() ||
          `Transfer antar-warehouse dari ${dto.sourceWarehouse} ke ${dto.destinationWarehouse} (SJ: ${dto.documentNumber.trim()})`,
        photoUrl: dto.photoUrl || null,
        photoMetadataId: dto.photoMetadataId || null,
        photoStoragePath: dto.photoStoragePath || null,
        performedBy: dto.user.displayName || dto.user.email,
        performedByUid: authUid,
        createdBy: dto.user.email,
        createdAt: nowIso,
      };

      const historySnapshot: CylinderHistory = {
        historyId: histId,
        cylinderId,
        cylinderNumber: currentCyl.cylinderNumber,
        transactionId: trxId,
        transactionType: 'TRANSFER',
        previousState: {
          warehouse: dto.sourceWarehouse,
          status: prevStatus,
        },
        newState: {
          warehouse: dto.sourceWarehouse,
          destinationWarehouse: dto.destinationWarehouse,
          status: 'TRANSFER',
          transferId,
          documentNumber: dto.documentNumber.trim(),
        },
        recordedAt: nowIso,
        recordedBy: dto.user.email,
      };

      const auditLog = buildAuditLogObject({
        action: 'TRANSACTION_TRANSFER',
        module: 'TRANSACTIONS',
        recordId: transferId,
        entityType: 'TRANSFER',
        entityId: transferId,
        user: { ...dto.user, uid: authUid },
        details: {
          cylinderNumber: currentCyl.cylinderNumber,
          sourceWarehouse: dto.sourceWarehouse,
          destinationWarehouse: dto.destinationWarehouse,
          documentNumber: dto.documentNumber.trim(),
          underlyingStatus: preservedStatus,
        },
      });

      const updatedCylinderData: Partial<Cylinder> = {
        currentStatus: 'TRANSFER',
        status: 'TRANSFER',
        underlyingStatus: preservedStatus,
        locationDetail: `In Transit → ${dto.destinationWarehouse} (${dto.documentNumber.trim()})`,
        currentLocationDetail: `In Transit → ${dto.destinationWarehouse} (${dto.documentNumber.trim()})`,
        lastMovementDate: txDateIso,
        statusChangedAt: txDateIso,
        updatedAt: nowIso,
        updatedBy: dto.user.email,
      };

      tx.update(cylRef, removeUndefinedFields(updatedCylinderData));
      tx.set(doc(db, 'transfers', transferId), removeUndefinedFields(transferDoc));
      tx.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
      tx.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
      tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

      resultPayload = {
        cylinder: { ...currentCyl, ...updatedCylinderData },
        transfer: transferDoc,
        transaction: transactionRecord,
        cylinderHistory: historySnapshot,
        auditLog,
      };
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('DIBLOKIR') || err.message.includes('tidak ditemukan') || err.message.includes('Hanya tabung') || err.message.includes('berada di warehouse') || err.message.includes('Akses Ditolak'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `transfers/${transferId}`);
  }

  if (!resultPayload) {
    throw new Error('Gagal membuat transaksi transfer tabung.');
  }
  return resultPayload;
}

export interface BulkCreateTransferDTO extends Omit<CreateTransferDTO, 'cylinderNumber' | 'cylinderStatus'> {
  cylinderNumbers: string[];
  cylinderStatuses?: Record<string, CylinderStatus>;
}

export interface BulkCreateTransferResult {
  successCount: number;
  failedCount: number;
  results: CreateTransferResult[];
  errors: { cylinderNumber: string; error: string }[];
}

export async function executeBulkCreateTransferTransaction(
  dto: BulkCreateTransferDTO
): Promise<BulkCreateTransferResult> {
  const results: CreateTransferResult[] = [];
  const errors: { cylinderNumber: string; error: string }[] = [];

  const uniqueNumbers = Array.from(new Set(dto.cylinderNumbers.map((n) => n.trim().toUpperCase()).filter(Boolean)));

  for (const cylNum of uniqueNumbers) {
    try {
      const res = await executeCreateTransferTransaction({
        ...dto,
        cylinderNumber: cylNum,
        cylinderStatus: dto.cylinderStatuses?.[cylNum],
      });
      results.push(res);
    } catch (err: any) {
      errors.push({
        cylinderNumber: cylNum,
        error: err.message || 'Gagal membuat transfer tabung',
      });
    }
  }

  return {
    successCount: results.length,
    failedCount: errors.length,
    results,
    errors,
  };
}

/**
 * Resolves the actual existing cylinder document for a transfer record.
 * Handles cases where the cylinder number was renamed while IN TRANSFER by matching
 * via Serial Number (from historical transactions) or active TRANSFER location/documentNumber.
 * NEVER creates a duplicate ghost cylinder.
 */
async function resolveCylinderForTransfer(
  transfer: TransferRecord
): Promise<{ docId: string; cylinder: Cylinder }> {
  // 1. Direct lookup by cylinderId or cylinderNumber
  let found: Cylinder | null = null;
  if (transfer.cylinderId) {
    found = await getCylinderById(transfer.cylinderId);
  }
  if (!found && transfer.cylinderNumber && transfer.cylinderNumber !== transfer.cylinderId) {
    found = await getCylinderById(transfer.cylinderNumber);
  }
  if (found) {
    const resolvedDocId = found.id || found.cylinderId || normalizeCylinderId(found.cylinderNumber);
    return { docId: resolvedDocId, cylinder: found };
  }

  // 2. Fallback: Cylinder may have been renamed while IN TRANSFER.
  //    Try matching via its Serial Number from historical transactions.
  const cleanNumber = (transfer.cylinderNumber || transfer.cylinderId || '').trim().toUpperCase();
  let knownSerial: string | null = null;
  try {
    const qTx = query(
      collection(db, 'transactions'),
      where('cylinderNumber', '==', cleanNumber)
    );
    const txSnap = await getDocs(qTx);
    txSnap.forEach((d) => {
      const tx = d.data() as Transaction;
      const sn = (tx.serialNumber || tx.snNumber || '').trim();
      if (sn && !knownSerial) knownSerial = sn;
    });
  } catch {
    // Non-fatal
  }

  if (knownSerial) {
    try {
      const candidates: Cylinder[] = [];
      const seenIds = new Set<string>();

      const snSnap1 = await getDocs(
        query(collection(db, 'cylinders'), where('serialNumber', '==', knownSerial), limit(5))
      );
      snSnap1.forEach((d) => {
        if (!seenIds.has(d.id)) {
          seenIds.add(d.id);
          const data = d.data() as Cylinder;
          candidates.push({ ...data, id: d.id, cylinderId: d.id });
        }
      });

      const snSnap2 = await getDocs(
        query(collection(db, 'cylinders'), where('snNumber', '==', knownSerial), limit(5))
      );
      snSnap2.forEach((d) => {
        if (!seenIds.has(d.id)) {
          seenIds.add(d.id);
          const data = d.data() as Cylinder;
          candidates.push({ ...data, id: d.id, cylinderId: d.id });
        }
      });

      const bestMatch =
        candidates.find((c) => (c.currentStatus || c.status) === 'TRANSFER') ||
        candidates[0];
      if (bestMatch) {
        const resolvedDocId = bestMatch.id || bestMatch.cylinderId || normalizeCylinderId(bestMatch.cylinderNumber);
        return { docId: resolvedDocId, cylinder: bestMatch };
      }
    } catch {
      // Non-fatal
    }
  }

  // 3. Fallback: Match an IN TRANSFER cylinder whose locationDetail references this transfer's documentNumber
  if (transfer.documentNumber?.trim()) {
    try {
      const docNo = transfer.documentNumber.trim().toUpperCase();
      const trfCylSnap = await getDocs(
        query(collection(db, 'cylinders'), where('currentStatus', '==', 'TRANSFER'))
      );
      const docMatches: Cylinder[] = [];
      trfCylSnap.forEach((d) => {
        const data = d.data() as Cylinder;
        const loc = `${data.locationDetail || ''} ${data.currentLocationDetail || ''}`.toUpperCase();
        const sameWh = !transfer.sourceWarehouse || data.currentWarehouse === transfer.sourceWarehouse;
        const sameGas = !transfer.gasType || data.gasType === transfer.gasType;
        if (loc.includes(docNo) && sameWh && sameGas) {
          docMatches.push({ ...data, id: d.id, cylinderId: d.id });
        }
      });
      if (docMatches.length === 1) {
        const match = docMatches[0];
        const resolvedDocId = match.id || match.cylinderId || normalizeCylinderId(match.cylinderNumber);
        return { docId: resolvedDocId, cylinder: match };
      }
    } catch {
      // Non-fatal
    }
  }

  throw new Error(
    `Tabung "${cleanNumber || transfer.cylinderId}" tidak ditemukan di master tabung (kemungkinan nomor tabung sudah diubah atau dihapus). Harap periksa daftar tabung terlebih dahulu agar tidak terjadi duplikat data.`
  );
}

/**
 * Execute receipt of transfer at destination warehouse
 * Flow: TRANSFER -> DESTINATION WAREHOUSE (AVAILABLE / EMPTY)
 */
export async function executeReceiveTransferTransaction(
  dto: ReceiveTransferDTO
): Promise<ReceiveTransferResult> {
  if (!dto.transferId?.trim()) {
    throw new Error('Transfer ID wajib diisi!');
  }
  if (!dto.receiver?.trim()) {
    throw new Error('Nama penerima di gudang tujuan wajib diisi!');
  }

  const transferId = dto.transferId.trim();
  const initialTransfer = await getTransferById(transferId);
  if (!initialTransfer) {
    throw new Error(`Data transfer "${transferId}" tidak ditemukan.`);
  }

  if (
    dto.user.role === 'STOREMAN' &&
    dto.user.assignedWarehouse !== 'ALL' &&
    dto.user.assignedWarehouse !== initialTransfer.destinationWarehouse
  ) {
    throw new Error(
      `Akses Ditolak: Hanya petugas warehouse tujuan (${initialTransfer.destinationWarehouse}) atau Supervisor/Admin yang dapat menerima transfer ini.`
    );
  }

  const resolved = await resolveCylinderForTransfer(initialTransfer);
  const authUid = auth.currentUser?.uid || dto.user.uid;
  const nowIso = new Date().toISOString();
  let receiveDateIso = nowIso;
  if (dto.receiveDate) {
    const parsed = new Date(dto.receiveDate);
    if (!isNaN(parsed.getTime())) {
      receiveDateIso = parsed.toISOString();
    }
  }

  const trxId = `TRX-RTRF-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-RTRF-${resolved.docId}-${Date.now().toString().slice(-5)}`;
  let resultPayload: ReceiveTransferResult | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const trfRef = doc(db, 'transfers', transferId);
      const cylRef = doc(db, 'cylinders', resolved.docId);

      const trfSnap = await tx.get(trfRef);
      const cylSnap = await tx.get(cylRef);

      if (!trfSnap.exists()) {
        throw new Error(`Dokumen transfer "${transferId}" tidak ditemukan.`);
      }
      if (!cylSnap.exists()) {
        throw new Error(`Master tabung "${resolved.docId}" tidak ditemukan.`);
      }

      const freshTrf = trfSnap.data() as TransferRecord;
      if (freshTrf.status !== 'PENDING' && freshTrf.status !== 'IN_TRANSIT') {
        throw new Error(`Transfer "${transferId}" berstatus "${freshTrf.status}" dan tidak dapat diterima ulang.`);
      }

      const freshCyl = { ...(cylSnap.data() as Cylinder), id: cylSnap.id, cylinderId: cylSnap.id };
      const holdCheck = isCylinderBlockedBySafetyHold(freshCyl);
      if (holdCheck.blocked) {
        throw new Error(`PENERIMAAN TRANSFER DIBLOKIR: ${holdCheck.reason}`);
      }

      const restoredStatus: CylinderStatus =
        freshCyl.underlyingStatus === 'EMPTY' ? 'EMPTY' : 'AVAILABLE';

      const updatedTransfer: Partial<TransferRecord> = {
        status: 'RECEIVED',
        receiver: dto.receiver.trim(),
        receivedBy: dto.user.displayName || dto.user.email,
        receivedAt: receiveDateIso,
        notes: dto.notes?.trim() || freshTrf.notes || '',
        updatedAt: nowIso,
        updatedBy: dto.user.email,
      };

      const updatedCylinderData: Partial<Cylinder> = {
        currentWarehouse: freshTrf.destinationWarehouse,
        currentStatus: restoredStatus,
        status: restoredStatus,
        underlyingStatus: null,
        locationDetail: `Warehouse ${freshTrf.destinationWarehouse}`,
        currentLocationDetail: `Warehouse ${freshTrf.destinationWarehouse}`,
        holdingStartDate: receiveDateIso,
        lastMovementDate: receiveDateIso,
        statusChangedAt: receiveDateIso,
        photoUrl: dto.photoUrl || freshCyl.photoUrl || null,
        photoMetadataId: dto.photoMetadataId || freshCyl.photoMetadataId || null,
        photoStoragePath: dto.photoStoragePath || freshCyl.photoStoragePath || null,
        updatedAt: nowIso,
        updatedBy: dto.user.email,
      };

      const transactionRecord: Transaction = {
        transactionId: trxId,
        transactionType: 'RECEIVE_TRANSFER',
        cylinderId: resolved.docId,
        cylinderNumber: freshCyl.cylinderNumber,
        fromWarehouse: freshTrf.sourceWarehouse,
        toWarehouse: freshTrf.destinationWarehouse,
        sourceWarehouse: freshTrf.sourceWarehouse,
        destinationWarehouse: freshTrf.destinationWarehouse,
        vendorId: freshCyl.vendorId || null,
        documentNumber: freshTrf.documentNumber,
        referenceDocNumber: freshTrf.documentNumber,
        transactionDate: receiveDateIso,
        timestamp: nowIso,
        previousStatus: 'TRANSFER',
        newStatus: restoredStatus,
        locationDetail: `Warehouse ${freshTrf.destinationWarehouse}`,
        notes:
          dto.notes?.trim() ||
          `Penerimaan transfer dari ${freshTrf.sourceWarehouse} ke ${freshTrf.destinationWarehouse} oleh ${dto.receiver.trim()}`,
        photoUrl: dto.photoUrl || null,
        photoMetadataId: dto.photoMetadataId || null,
        photoStoragePath: dto.photoStoragePath || null,
        performedBy: dto.user.displayName || dto.user.email,
        performedByUid: authUid,
        createdBy: dto.user.email,
        createdAt: nowIso,
      };

      const historySnapshot: CylinderHistory = {
        historyId: histId,
        cylinderId: resolved.docId,
        cylinderNumber: freshCyl.cylinderNumber,
        transactionId: trxId,
        transactionType: 'RECEIVE_TRANSFER',
        previousState: {
          warehouse: freshTrf.sourceWarehouse,
          status: 'TRANSFER',
        },
        newState: {
          warehouse: freshTrf.destinationWarehouse,
          status: restoredStatus,
          receiver: dto.receiver.trim(),
          transferId,
        },
        recordedAt: nowIso,
        recordedBy: dto.user.email,
      };

      const auditLog = buildAuditLogObject({
        action: 'TRANSACTION_RECEIVE_TRANSFER',
        module: 'TRANSACTIONS',
        recordId: transferId,
        entityType: 'TRANSFER',
        entityId: transferId,
        user: { ...dto.user, uid: authUid },
        details: {
          cylinderNumber: freshCyl.cylinderNumber,
          fromWarehouse: freshTrf.sourceWarehouse,
          toWarehouse: freshTrf.destinationWarehouse,
          receiver: dto.receiver.trim(),
          restoredStatus,
        },
      });

      tx.update(trfRef, removeUndefinedFields(updatedTransfer));
      tx.update(cylRef, removeUndefinedFields(updatedCylinderData));
      tx.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
      tx.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
      tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

      resultPayload = {
        cylinder: { ...freshCyl, ...updatedCylinderData },
        transfer: { ...freshTrf, ...updatedTransfer },
        transaction: transactionRecord,
        cylinderHistory: historySnapshot,
        auditLog,
      };
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('DIBLOKIR') || err.message.includes('tidak ditemukan') || err.message.includes('tidak dapat diterima') || err.message.includes('Akses Ditolak'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `transfers/${transferId}`);
  }

  if (!resultPayload) {
    throw new Error('Gagal menerima transfer tabung.');
  }
  return resultPayload;
}

/**
 * Cancel an in-transit / pending transfer via atomic Firestore Client SDK transaction
 */
export async function executeCancelTransferTransaction(
  dto: CancelTransferDTO
): Promise<{ transfer: TransferRecord; cylinder: Cylinder; transaction: Transaction; auditLog: AuditLog }> {
  if (!dto.transferId?.trim()) {
    throw new Error('Transfer ID wajib diisi!');
  }
  if (!dto.cancelReason?.trim()) {
    throw new Error('Alasan pembatalan transfer wajib diisi!');
  }

  const transferId = dto.transferId.trim();
  const initialTransfer = await getTransferById(transferId);
  if (!initialTransfer) {
    throw new Error(`Dokumen transfer "${transferId}" tidak ditemukan.`);
  }

  if (
    dto.user.role === 'STOREMAN' &&
    dto.user.assignedWarehouse !== 'ALL' &&
    dto.user.assignedWarehouse !== initialTransfer.sourceWarehouse &&
    dto.user.assignedWarehouse !== initialTransfer.destinationWarehouse
  ) {
    throw new Error(
      `Akses Ditolak: Anda tidak memiliki otorisasi gudang untuk membatalkan transfer ${initialTransfer.sourceWarehouse} → ${initialTransfer.destinationWarehouse}.`
    );
  }

  const resolved = await resolveCylinderForTransfer(initialTransfer);
  const authUid = auth.currentUser?.uid || dto.user.uid;
  const nowIso = new Date().toISOString();
  const trxId = `TRX-CNCL-TRF-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-CNCL-TRF-${resolved.docId}-${Date.now().toString().slice(-5)}`;

  let resultPayload: { transfer: TransferRecord; cylinder: Cylinder; transaction: Transaction; auditLog: AuditLog } | null = null;

  try {
    await runTransaction(db, async (tx) => {
      const trfRef = doc(db, 'transfers', transferId);
      const cylRef = doc(db, 'cylinders', resolved.docId);
      const trfSnap = await tx.get(trfRef);
      const cylSnap = await tx.get(cylRef);

      if (!trfSnap.exists()) {
        throw new Error(`Dokumen transfer "${transferId}" tidak ditemukan.`);
      }
      if (!cylSnap.exists()) {
        throw new Error(`Master tabung "${resolved.docId}" tidak ditemukan.`);
      }

      const freshTrf = trfSnap.data() as TransferRecord;
      if (freshTrf.status !== 'PENDING' && freshTrf.status !== 'IN_TRANSIT') {
        throw new Error(`Transfer "${transferId}" berstatus "${freshTrf.status}" dan tidak dapat dibatalkan.`);
      }

      const freshCyl = { ...(cylSnap.data() as Cylinder), id: cylSnap.id, cylinderId: cylSnap.id };
      const holdCheck = isCylinderBlockedBySafetyHold(freshCyl);
      if (holdCheck.blocked) {
        throw new Error(`PEMBATALAN TRANSFER DIBLOKIR: ${holdCheck.reason}`);
      }

      const restoredStatus: CylinderStatus =
        freshCyl.underlyingStatus === 'EMPTY' ? 'EMPTY' : 'AVAILABLE';

      const updatedTransfer: Partial<TransferRecord> = {
        status: 'CANCELLED',
        cancelReason: dto.cancelReason.trim(),
        cancelledAt: nowIso,
        cancelledBy: dto.user.displayName || dto.user.email,
        updatedAt: nowIso,
        updatedBy: dto.user.email,
      };

      const updatedCylinderData: Partial<Cylinder> = {
        currentWarehouse: freshTrf.sourceWarehouse,
        currentStatus: restoredStatus,
        status: restoredStatus,
        underlyingStatus: null,
        locationDetail: `Warehouse ${freshTrf.sourceWarehouse}`,
        currentLocationDetail: `Warehouse ${freshTrf.sourceWarehouse}`,
        lastMovementDate: nowIso,
        statusChangedAt: nowIso,
        updatedAt: nowIso,
        updatedBy: dto.user.email,
      };

      const transactionRecord: Transaction = {
        transactionId: trxId,
        transactionType: 'ADJUSTMENT',
        cylinderId: resolved.docId,
        cylinderNumber: freshCyl.cylinderNumber,
        fromWarehouse: freshTrf.sourceWarehouse,
        toWarehouse: freshTrf.sourceWarehouse,
        documentNumber: `CNCL-TRF-${freshTrf.documentNumber}`,
        transactionDate: nowIso,
        timestamp: nowIso,
        previousStatus: 'TRANSFER',
        newStatus: restoredStatus,
        isCancellation: true,
        cancelledActivity: 'TRANSFER',
        cancelReason: dto.cancelReason.trim(),
        notes: `Pembatalan transfer ${freshTrf.sourceWarehouse} → ${freshTrf.destinationWarehouse}: ${dto.cancelReason.trim()}`,
        performedBy: dto.user.displayName || dto.user.email,
        performedByUid: authUid,
        createdBy: dto.user.email,
        createdAt: nowIso,
      };

      const historySnapshot: CylinderHistory = {
        historyId: histId,
        cylinderId: resolved.docId,
        cylinderNumber: freshCyl.cylinderNumber,
        transactionId: trxId,
        transactionType: 'ADJUSTMENT',
        previousState: {
          warehouse: freshTrf.sourceWarehouse,
          status: 'TRANSFER',
        },
        newState: {
          warehouse: freshTrf.sourceWarehouse,
          status: restoredStatus,
          cancelledTransferId: transferId,
          cancelReason: dto.cancelReason.trim(),
        },
        recordedAt: nowIso,
        recordedBy: dto.user.email,
      };

      const auditLog = buildAuditLogObject({
        action: 'TRANSFER_CANCELLED',
        module: 'TRANSACTIONS',
        recordId: transferId,
        entityType: 'TRANSFER',
        entityId: transferId,
        user: { ...dto.user, uid: authUid },
        details: {
          cylinderNumber: freshCyl.cylinderNumber,
          sourceWarehouse: freshTrf.sourceWarehouse,
          destinationWarehouse: freshTrf.destinationWarehouse,
          restoredStatus,
          cancelReason: dto.cancelReason.trim(),
        },
      });

      tx.update(trfRef, removeUndefinedFields(updatedTransfer));
      tx.update(cylRef, removeUndefinedFields(updatedCylinderData));
      tx.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
      tx.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
      tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

      resultPayload = {
        transfer: { ...freshTrf, ...updatedTransfer },
        cylinder: { ...freshCyl, ...updatedCylinderData },
        transaction: transactionRecord,
        auditLog,
      };
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('DIBLOKIR') || err.message.includes('tidak ditemukan') || err.message.includes('tidak dapat dibatalkan') || err.message.includes('Akses Ditolak'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `transfers/${transferId}`);
  }

  if (!resultPayload) {
    throw new Error('Gagal membatalkan transfer tabung.');
  }
  return resultPayload;
}

/**
 * Merge a duplicate cylinder record (e.g. caused when a cylinder was renamed while IN TRANSFER
 * and the old PN was later received) into the official cylinder record, transferring any
 * completed warehouse/status state, re-linking transfer docs, and deleting the duplicate doc.
 */
export async function mergeDuplicateTransferCylinder(params: {
  keepCylinderId: string;
  duplicateCylinderId: string;
  stateSource?: 'AUTO' | 'KEEP' | 'DUPLICATE';
  reason?: string;
  user: { uid: string; email: string; displayName: string; role: UserRole };
}): Promise<{ keptCylinder: Cylinder; deletedDuplicateId: string }> {
  const keepCyl = await getCylinderById(params.keepCylinderId);
  const dupCyl = await getCylinderById(params.duplicateCylinderId);

  if (!keepCyl) {
    throw new Error(`Tabung utama "${params.keepCylinderId}" tidak ditemukan.`);
  }
  if (!dupCyl) {
    throw new Error(`Tabung duplikat "${params.duplicateCylinderId}" tidak ditemukan.`);
  }

  const keepDocId = keepCyl.id || keepCyl.cylinderId || normalizeCylinderId(keepCyl.cylinderNumber);
  const dupDocId = dupCyl.id || dupCyl.cylinderId || normalizeCylinderId(dupCyl.cylinderNumber);

  if (keepDocId === dupDocId) {
    throw new Error('Tabung utama dan duplikat tidak boleh sama.');
  }

  const nowIso = new Date().toISOString();
  const keepStatus = keepCyl.currentStatus || keepCyl.status;
  const dupStatus = dupCyl.currentStatus || dupCyl.status;

  // Determine whether to adopt warehouse & status from duplicate cylinder or retain primary cylinder state
  const stateSource = params.stateSource || 'AUTO';
  const shouldAdoptDupState =
    stateSource === 'DUPLICATE' ||
    (stateSource === 'AUTO' && keepStatus === 'TRANSFER' && dupStatus !== 'TRANSFER');

  const finalStatus: CylinderStatus = shouldAdoptDupState ? dupStatus : keepStatus;
  const finalWarehouse: Warehouse =
    (shouldAdoptDupState ? dupCyl.currentWarehouse : keepCyl.currentWarehouse) ||
    keepCyl.currentWarehouse ||
    dupCyl.currentWarehouse ||
    'IDMG';
  const finalCondition: ReturnCondition =
    shouldAdoptDupState
      ? (dupCyl.condition || (finalStatus === 'EMPTY' ? 'EMPTY' : 'GOOD'))
      : (keepCyl.condition || (finalStatus === 'EMPTY' ? 'EMPTY' : 'GOOD'));
  const finalLocation = shouldAdoptDupState
    ? (dupCyl.locationDetail || `Warehouse ${finalWarehouse}`)
    : (keepCyl.locationDetail || `Warehouse ${finalWarehouse}`);

  const updatedKeepData: Partial<Cylinder> = {
    currentWarehouse: finalWarehouse,
    currentStatus: finalStatus,
    status: finalStatus,
    condition: finalCondition,
    locationDetail: finalLocation,
    currentLocationDetail: finalLocation,
    vendorId: keepCyl.vendorId || dupCyl.vendorId || null,
    vendorName: keepCyl.vendorName || dupCyl.vendorName,
    serialNumber: keepCyl.serialNumber || dupCyl.serialNumber || null,
    snNumber: keepCyl.snNumber || dupCyl.snNumber || null,
    photoUrl: keepCyl.photoUrl || dupCyl.photoUrl || null,
    photoMetadataId: keepCyl.photoMetadataId || dupCyl.photoMetadataId || null,
    photoStoragePath: keepCyl.photoStoragePath || dupCyl.photoStoragePath || null,
    holdingStartDate: shouldAdoptDupState
      ? (dupCyl.holdingStartDate || nowIso)
      : (keepCyl.holdingStartDate || nowIso),
    statusChangedAt: shouldAdoptDupState
      ? (dupCyl.statusChangedAt || nowIso)
      : (keepCyl.statusChangedAt || nowIso),
    lastMovementDate: nowIso,
    updatedAt: nowIso,
    updatedBy: params.user.email,
  };

  const trxId = `TRX-MRG-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const snDisplay = keepCyl.serialNumber || keepCyl.snNumber || dupCyl.serialNumber || dupCyl.snNumber || '-';
  const reasonSuffix = params.reason?.trim() ? ` | Catatan: ${params.reason.trim()}` : '';

  const transactionRecord: Transaction = removeUndefinedFields({
    transactionId: trxId,
    transactionType: 'ADJUSTMENT',
    cylinderId: keepDocId,
    cylinderNumber: keepCyl.cylinderNumber,
    serialNumber: keepCyl.serialNumber || dupCyl.serialNumber || undefined,
    vendorId: keepCyl.vendorId || dupCyl.vendorId || undefined,
    vendorName: keepCyl.vendorName || dupCyl.vendorName || undefined,
    fromWarehouse: keepCyl.currentWarehouse,
    toWarehouse: finalWarehouse,
    sourceWarehouse: keepCyl.currentWarehouse,
    destinationWarehouse: finalWarehouse,
    documentNumber: `MRG-${dupCyl.cylinderNumber}`,
    referenceDocNumber: dupCyl.documentNumber || undefined,
    transactionDate: nowIso,
    timestamp: nowIso,
    createdAt: nowIso,
    previousStatus: keepStatus,
    newStatus: finalStatus,
    condition: finalCondition,
    locationDetail: finalLocation,
    notes: `MERGER TABUNG DUPLIKAT (SN: ${snDisplay}): Duplikat ${dupCyl.cylinderNumber} digabungkan & dihapus, status akhir ${finalStatus} di Warehouse ${finalWarehouse} pada PN resmi ${keepCyl.cylinderNumber}.${reasonSuffix}`,
    performedBy: params.user.displayName || params.user.email,
    performedByUid: params.user.uid,
    createdBy: params.user.email,
  });

  const historySnapshot: CylinderHistory = removeUndefinedFields({
    historyId: histId,
    cylinderId: keepDocId,
    cylinderNumber: keepCyl.cylinderNumber,
    transactionId: trxId,
    transactionType: 'ADJUSTMENT',
    previousState: {
      status: keepStatus,
      warehouse: keepCyl.currentWarehouse,
      location: keepCyl.locationDetail,
    },
    newState: {
      status: finalStatus,
      warehouse: finalWarehouse,
      location: finalLocation,
      mergedFromDuplicate: dupCyl.cylinderNumber,
      mergeReason: params.reason?.trim() || undefined,
    },
    recordedAt: nowIso,
    recordedBy: params.user.email,
  });

  const auditLog = buildAuditLogObject({
    action: 'CYLINDER_DUPLICATE_MERGED',
    module: 'CYLINDER_MASTER',
    recordId: keepDocId,
    entityType: 'CYLINDER',
    entityId: keepDocId,
    user: params.user,
    details: {
      keptCylinderNumber: keepCyl.cylinderNumber,
      deletedDuplicateNumber: dupCyl.cylinderNumber,
      serialNumber: snDisplay,
      stateSource,
      reason: params.reason?.trim() || null,
      previousStatus: keepStatus,
      finalStatus,
      finalWarehouse,
    },
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'cylinders', keepDocId), removeUndefinedFields(updatedKeepData));
  batch.delete(doc(db, 'cylinders', dupDocId));
  batch.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
  batch.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
  batch.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

  // Re-link any transfers referencing the deleted duplicate PN to the official PN
  try {
    const seenTrIds = new Set<string>();
    const byIdSnap = await getDocs(
      query(collection(db, 'transfers'), where('cylinderId', '==', dupDocId))
    );
    byIdSnap.forEach((trDoc) => {
      seenTrIds.add(trDoc.id);
      batch.update(trDoc.ref, {
        cylinderId: keepDocId,
        cylinderNumber: keepCyl.cylinderNumber,
        updatedAt: nowIso,
        updatedBy: params.user.email,
      });
    });

    const dupNum = (dupCyl.cylinderNumber || '').trim().toUpperCase();
    if (dupNum) {
      const byNumSnap = await getDocs(
        query(collection(db, 'transfers'), where('cylinderNumber', '==', dupNum))
      );
      byNumSnap.forEach((trDoc) => {
        if (seenTrIds.has(trDoc.id)) return;
        batch.update(trDoc.ref, {
          cylinderId: keepDocId,
          cylinderNumber: keepCyl.cylinderNumber,
          updatedAt: nowIso,
          updatedBy: params.user.email,
        });
      });
    }
  } catch {
    // Non-fatal
  }

  await batch.commit();

  return {
    keptCylinder: {
      ...keepCyl,
      ...updatedKeepData,
    },
    deletedDuplicateId: dupDocId,
  };
}

/**
 * Get list of transfers with optional filters
 */
export async function getTransfersList(filter?: {
  status?: TransferStatus;
  sourceWarehouse?: Warehouse;
  destinationWarehouse?: Warehouse;
  maxCount?: number;
}): Promise<TransferRecord[]> {
  try {
    const q = query(collection(db, 'transfers'), limit(filter?.maxCount || 100));
    const snap = await getDocs(q);
    let list: TransferRecord[] = [];
    snap.forEach((d) => list.push(d.data() as TransferRecord));

    if (filter?.status) {
      list = list.filter((t) => t.status === filter.status);
    }
    if (filter?.sourceWarehouse) {
      list = list.filter((t) => t.sourceWarehouse === filter.sourceWarehouse);
    }
    if (filter?.destinationWarehouse) {
      list = list.filter((t) => t.destinationWarehouse === filter.destinationWarehouse);
    }

    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'transfers');
  }
}

/**
 * Get transfer record by ID
 */
export async function getTransferById(transferId: string): Promise<TransferRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'transfers', transferId));
    if (!snap.exists()) return null;
    return snap.data() as TransferRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'transfers');
  }
}

// ==========================================
// 4. TRANSACTIONS & MOVEMENT ENGINE
// ==========================================
export interface ExecuteTransactionDTO {
  cylinderNumber: string;
  transactionType: TransactionType;
  fromWarehouse?: Warehouse | null;
  toWarehouse?: Warehouse | null;
  vendorId?: string | null;
  PIC?: string;
  equipment?: string;
  purpose?: string;
  documentNumber?: string;
  locationDetail?: string;
  notes?: string;
  photoUrl?: string | null;
  newStatus?: CylinderStatus;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse: Warehouse | 'ALL';
  };
}

export async function executeDatabaseTransaction(dto: ExecuteTransactionDTO): Promise<Transaction> {
  const cylinderId = normalizeCylinderId(dto.cylinderNumber);
  const currentCyl = await getCylinderById(cylinderId);

  if (!currentCyl) {
    throw new Error(`Tabung dengan nomor "${dto.cylinderNumber}" tidak ditemukan dalam database!`);
  }

  // 0. Granular Permission Mapping & Check
  let menuKeyForTrx = 'CYLINDER_MASTER';
  if (dto.transactionType === 'ISSUE') menuKeyForTrx = 'ISSUE_MODAL';
  else if (dto.transactionType === 'RETURN') menuKeyForTrx = 'RETURN_MODAL';
  else if (dto.transactionType === 'RECEIVE' || dto.transactionType === 'RECEIVE_TRANSFER') menuKeyForTrx = 'RECEIVE_MODAL';
  else if (dto.transactionType === 'TRANSFER') menuKeyForTrx = 'TRANSFER_MODAL';
  else if (dto.transactionType === 'RETURN_TO_VENDOR') menuKeyForTrx = 'RETURN_VENDOR_MODAL';

  if (!checkUserPermission(dto.user as any, menuKeyForTrx, 'create')) {
    throw new Error(`Akses Ditolak (403): Sesi Anda tidak memiliki izin Create untuk transaksi ${dto.transactionType}. Hubungi Administrator.`);
  }

  // 1. Role & Warehouse Access Validation
  if (!checkUserWarehouseAccess(dto.user as any, currentCyl.currentWarehouse) && dto.transactionType !== 'RECEIVE_TRANSFER') {
    throw new Error(`Akses Ditolak (403): Anda tidak berwenang memproses transaksi di warehouse ${currentCyl.currentWarehouse}.`);
  }

  // 1b. Safety HOLD enforcement for prohibited transactions
  if (['ISSUE', 'TRANSFER', 'RECEIVE_TRANSFER', 'RETURN_TO_VENDOR'].includes(dto.transactionType)) {
    const holdCheck = isCylinderBlockedBySafetyHold(currentCyl);
    if (holdCheck.blocked) {
      throw new Error(`TRANSAKSI ${dto.transactionType} DIBLOKIR: ${holdCheck.reason}`);
    }
  }

  const prevStatus = currentCyl.currentStatus;
  let targetStatus: CylinderStatus;
  let targetWarehouse = currentCyl.currentWarehouse;
  let targetPIC = currentCyl.currentPIC || '';
  let targetEquipment = currentCyl.currentEquipment || '';
  let targetLocation = dto.locationDetail?.trim() || currentCyl.locationDetail || '';

  // 2. State Transition Guards
  switch (dto.transactionType) {
    case 'ISSUE':
      if (prevStatus !== 'AVAILABLE') {
        throw new Error(`Tabung ${currentCyl.cylinderNumber} berstatus "${prevStatus}". Hanya tabung berstatus "AVAILABLE" yang dapat di-ISSUE.`);
      }
      if (!dto.PIC?.trim()) {
        throw new Error('Nama pemakai / PIC wajib diisi untuk transaksi ISSUE.');
      }
      if (!dto.equipment?.trim()) {
        throw new Error('Unit equipment wajib diisi untuk melacak pemakaian tabung.');
      }
      targetStatus = 'IN_USE';
      targetPIC = dto.PIC.trim();
      targetEquipment = dto.equipment.trim();
      break;

    case 'RETURN':
      if (prevStatus !== 'IN_USE' && prevStatus !== 'DAMAGED') {
        throw new Error(`Tabung ${currentCyl.cylinderNumber} berstatus "${prevStatus}". Hanya tabung "IN_USE" yang dapat di-RETURN.`);
      }
      targetStatus = dto.newStatus || 'AVAILABLE';
      targetPIC = '';
      targetEquipment = '';
      break;

    case 'TRANSFER':
      if (prevStatus !== 'AVAILABLE' && prevStatus !== 'EMPTY') {
        throw new Error(`Tabung ${currentCyl.cylinderNumber} berstatus "${prevStatus}". Hanya tabung "AVAILABLE" atau "EMPTY" yang dapat ditransfer antar-warehouse.`);
      }
      if (!dto.toWarehouse) {
        throw new Error('Warehouse tujuan (toWarehouse) wajib dipilih.');
      }
      if (dto.toWarehouse === currentCyl.currentWarehouse) {
        throw new Error(`Warehouse tujuan tidak boleh sama dengan warehouse asal (${currentCyl.currentWarehouse}).`);
      }
      targetStatus = 'TRANSFER';
      break;

    case 'RECEIVE_TRANSFER':
      if (prevStatus !== 'TRANSFER') {
        throw new Error(`Tabung ${currentCyl.cylinderNumber} berstatus "${prevStatus}". Hanya tabung "TRANSFER" yang dapat di-RECEIVE TRANSFER.`);
      }
      if (!dto.toWarehouse) {
        throw new Error('Warehouse penerima wajib ditentukan.');
      }
      targetStatus = currentCyl.underlyingStatus === 'EMPTY' ? 'EMPTY' : 'AVAILABLE';
      targetWarehouse = dto.toWarehouse;
      break;

    case 'RECEIVE':
      targetStatus = dto.newStatus || 'AVAILABLE';
      if (dto.toWarehouse) targetWarehouse = dto.toWarehouse;
      targetPIC = '';
      targetEquipment = '';
      break;

    case 'ADJUSTMENT':
      if (dto.user.role === 'STOREMAN') {
        throw new Error('Akses Ditolak: Transaksi ADJUSTMENT hanya dapat dilakukan oleh SUPERVISOR atau ADMIN.');
      }
      if (!dto.notes?.trim()) {
        throw new Error('Alasan adjustment wajib dicantumkan pada catatan.');
      }
      targetStatus = dto.newStatus || prevStatus;
      if (dto.toWarehouse) targetWarehouse = dto.toWarehouse;
      if (targetStatus === 'AVAILABLE') {
        targetPIC = '';
        targetEquipment = '';
      }
      break;

    default:
      throw new Error(`Tipe transaksi "${dto.transactionType}" tidak valid.`);
  }

  const nowIso = new Date().toISOString();
  const trxId = `TRX-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;

  const transactionRecord: Transaction = {
    transactionId: trxId,
    transactionType: dto.transactionType,
    cylinderId,
    cylinderNumber: currentCyl.cylinderNumber,
    fromWarehouse: dto.fromWarehouse || currentCyl.currentWarehouse,
    toWarehouse: dto.toWarehouse || targetWarehouse,
    vendorId: dto.vendorId || currentCyl.vendorId,
    PIC: dto.PIC?.trim() || targetPIC,
    equipment: dto.equipment?.trim() || targetEquipment,
    purpose: dto.purpose?.trim(),
    documentNumber: dto.documentNumber?.trim(),
    transactionDate: nowIso,
    timestamp: nowIso,
    previousStatus: prevStatus,
    newStatus: targetStatus,
    notes: dto.notes?.trim(),
    photoUrl: dto.photoUrl,
    performedBy: dto.user.displayName || dto.user.email,
    performedByUid: auth.currentUser?.uid || dto.user.uid,
    createdBy: dto.user.email,
    createdAt: nowIso,
  };

  const histId = `HIST-${cylinderId}-${Date.now().toString().slice(-5)}`;
  const historySnapshot: CylinderHistory = {
    historyId: histId,
    cylinderId,
    cylinderNumber: currentCyl.cylinderNumber,
    transactionId: trxId,
    transactionType: dto.transactionType,
    previousState: {
      status: prevStatus,
      warehouse: currentCyl.currentWarehouse,
      PIC: currentCyl.currentPIC,
      equipment: currentCyl.currentEquipment,
      location: currentCyl.locationDetail,
    },
    newState: {
      status: targetStatus,
      warehouse: targetWarehouse,
      PIC: targetPIC,
      equipment: targetEquipment,
      location: targetLocation,
    },
    recordedAt: nowIso,
    recordedBy: dto.user.email,
  };

  const auditLog = buildAuditLogObject({
    action: `TRANSACTION_${dto.transactionType}`,
    module: 'TRANSACTIONS',
    recordId: trxId,
    entityType: 'TRANSACTION',
    entityId: trxId,
    user: dto.user,
    details: {
      cylinderNumber: currentCyl.cylinderNumber,
      fromStatus: prevStatus,
      toStatus: targetStatus,
      fromWarehouse: currentCyl.currentWarehouse,
      toWarehouse: targetWarehouse,
      PIC: targetPIC,
      equipment: targetEquipment,
    },
  });

  const updatedCylinderData: Partial<Cylinder> = {
    currentStatus: targetStatus,
    currentWarehouse: targetWarehouse,
    currentPIC: targetPIC,
    currentEquipment: targetEquipment,
    locationDetail: targetLocation,
    ...(dto.transactionType === 'TRANSFER' ? { underlyingStatus: prevStatus } : {}),
    ...(dto.transactionType === 'RECEIVE_TRANSFER' ? { underlyingStatus: null } : {}),
    holdingStartDate: nowIso, // Reset aging start date
    lastMovementDate: nowIso,
    updatedAt: nowIso,
    updatedBy: dto.user.email,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
  batch.update(doc(db, 'cylinders', cylinderId), removeUndefinedFields(updatedCylinderData));
  batch.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
  batch.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));

  await batch.commit();

  return transactionRecord;
}

// ==========================================
// 5. ATTACHMENTS & HISTORY RETRIEVAL
// ==========================================
export async function getCylinderHistoryList(cylinderIdOrNumber: string): Promise<CylinderHistory[]> {
  const clean = normalizeCylinderId(cylinderIdOrNumber);
  try {
    const q = query(
      collection(db, 'cylinder_history'),
      where('cylinderId', '==', clean)
    );
    const snap = await getDocs(q);
    const list: CylinderHistory[] = [];
    snap.forEach((d) => list.push(d.data() as CylinderHistory));
    list.sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'cylinder_history');
  }
}

export async function addAttachmentMetadata(
  attachment: Omit<Attachment, 'attachmentId' | 'uploadedAt'>
): Promise<Attachment> {
  const attId = `ATT-${Date.now().toString().slice(-6)}`;
  const nowIso = new Date().toISOString();
  const record: Attachment = {
    ...attachment,
    attachmentId: attId,
    uploadedAt: nowIso,
  };

  await setDoc(doc(db, 'attachments', attId), record);
  return record;
}

export async function getAttachmentsForEntity(
  entityType: 'CYLINDER' | 'TRANSACTION',
  entityId: string
): Promise<Attachment[]> {
  try {
    const q = query(
      collection(db, 'attachments'),
      where('entityType', '==', entityType),
      where('entityId', '==', entityId)
    );
    const snap = await getDocs(q);
    const list: Attachment[] = [];
    snap.forEach((d) => list.push(d.data() as Attachment));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'attachments');
  }
}

export async function getAuditLogsList(maxCount: number = 50): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'audit_logs'), limit(maxCount));
    const snap = await getDocs(q);
    const list: AuditLog[] = [];
    snap.forEach((d) => list.push(d.data() as AuditLog));
    list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'audit_logs');
  }
}

export async function getLatestReceiveRecordForCylinder(cylinderNumberOrId: string): Promise<Transaction | null> {
  try {
    const cleanNum = (cylinderNumberOrId || '').trim().toUpperCase();
    if (!cleanNum) return null;
    const q = query(
      collection(db, 'transactions'),
      where('cylinderNumber', '==', cleanNum),
      where('transactionType', '==', 'RECEIVE')
    );
    const snap = await getDocs(q);
    const list: Transaction[] = [];
    snap.forEach((d) => list.push(d.data() as Transaction));
    if (list.length === 0) {
      const docId = normalizeCylinderId(cleanNum);
      const q2 = query(
        collection(db, 'transactions'),
        where('cylinderId', '==', docId),
        where('transactionType', '==', 'RECEIVE')
      );
      const snap2 = await getDocs(q2);
      snap2.forEach((d) => list.push(d.data() as Transaction));
    }
    list.sort((a, b) => new Date(b.timestamp || b.createdAt || 0).getTime() - new Date(a.timestamp || a.createdAt || 0).getTime());
    return list.length > 0 ? list[0] : null;
  } catch (err) {
    console.error('Error fetching latest receive record for cylinder:', err);
    return null;
  }
}

// ==========================================
// 6. VENDOR RETURNS WORKFLOW SERVICE
// ==========================================
export async function getVendorReturnsList(): Promise<VendorReturnDocument[]> {
  try {
    const snap = await getDocs(collection(db, 'vendor_returns'));
    const list: VendorReturnDocument[] = [];
    snap.forEach((d) => list.push(d.data() as VendorReturnDocument));
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'vendor_returns');
  }
}

// Helper to remove undefined fields for Firestore
function removeUndefinedFields(obj: any): any {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(removeUndefinedFields);
  }
  const result: any = {};
  for (const key of Object.keys(obj)) {
    const value = obj[key];
    if (value !== undefined) {
      result[key] = removeUndefinedFields(value);
    }
  }
  return result;
}

export async function saveVendorReturnDocument(docData: VendorReturnDocument): Promise<void> {
  try {
    const cleaned = removeUndefinedFields(docData);
    await setDoc(doc(db, 'vendor_returns', cleaned.id), cleaned);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `vendor_returns/${docData.id}`);
  }
}

export async function updateVendorReturnsDocumentStatus(
  docId: string,
  newStatus: VendorReturnStatus,
  meta: any,
  cylindersList?: VendorReturnItem[],
  performer?: any,
  repairAuthorized?: boolean
): Promise<void> {
  const authUid = auth.currentUser?.uid || performer?.uid || 'system';
  const actorEmail = performer?.email || auth.currentUser?.email || 'user@system';
  const actorName = performer?.displayName || actorEmail;
  const actorRole: UserRole = performer?.role || 'STOREMAN';
  const nowIso = new Date().toISOString();

  if (
    ['APPROVED', 'REJECTED'].includes(newStatus) &&
    performer?.role &&
    performer.role !== 'SUPERVISOR' &&
    performer.role !== 'ADMIN'
  ) {
    throw new Error('Akses Ditolak: Hanya Supervisor atau Admin yang berwenang menyetujui atau menolak Retur Vendor.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const docRef = doc(db, 'vendor_returns', docId);
      const docSnap = await tx.get(docRef);
      if (!docSnap.exists()) {
        throw new Error(`Dokumen Vendor Return "${docId}" tidak ditemukan.`);
      }

      const currentDoc = docSnap.data() as VendorReturnDocument;
      const itemsToProcess =
        newStatus === 'RECEIVED_BY_VENDOR'
          ? (cylindersList && cylindersList.length > 0 ? cylindersList : currentDoc.cylinders || [])
          : [];

      // Read all referenced cylinders first (Firestore transaction requires all reads before writes)
      const cylRecords: Array<{
        item: VendorReturnItem;
        cylId: string;
        cylRef: ReturnType<typeof doc>;
        cylData: Cylinder;
        isAuthorizedRepairHold: boolean;
      }> = [];

      for (const item of itemsToProcess) {
        const cylId = normalizeCylinderId(item.cylinderNumber);
        const cylRef = doc(db, 'cylinders', cylId);
        const cylSnap = await tx.get(cylRef);
        if (!cylSnap.exists()) {
          throw new Error(`Tabung "${item.cylinderNumber}" tidak ditemukan di master tabung.`);
        }
        const cylData = cylSnap.data() as Cylinder;
        const holdCheck = isCylinderBlockedBySafetyHold(cylData);
        let isAuthorizedRepairHold = false;

        if (holdCheck.blocked) {
          if (!repairAuthorized || !cylData.latestInspectionId) {
            throw new Error(`RETUR VENDOR DIBLOKIR (${cylData.cylinderNumber}): ${holdCheck.reason}`);
          }
          const inspSnap = await tx.get(doc(db, 'cylinder_inspections', cylData.latestInspectionId));
          if (!inspSnap.exists()) {
            throw new Error(`Inspeksi untuk tabung ${cylData.cylinderNumber} tidak ditemukan.`);
          }
          const insp = inspSnap.data() as any;
          if (
            insp.reviewStatus !== 'CONDEMNED_OR_REPAIR' ||
            insp.supervisorDecision !== 'SEND_TO_REPAIR_OR_VENDOR'
          ) {
            throw new Error(
              `RETUR VENDOR DIBLOKIR (${cylData.cylinderNumber}): Tabung dalam Safety HOLD hanya boleh dikirim untuk repair setelah keputusan Supervisor SEND_TO_REPAIR_OR_VENDOR.`
            );
          }
          isAuthorizedRepairHold = true;
        }

        cylRecords.push({ item, cylId, cylRef, cylData, isAuthorizedRepairHold });
      }

      // Update vendor return document
      tx.update(
        docRef,
        removeUndefinedFields({
          ...(meta || {}),
          status: newStatus,
          updatedAt: nowIso,
          updatedBy: actorEmail,
        })
      );

      // Finalize cylinders upon RECEIVED_BY_VENDOR
      for (const rec of cylRecords) {
        const trxId = `TRX-RTV-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
        const histId = `HIST-RTV-${rec.cylId}-${Date.now().toString().slice(-5)}`;

        const cylUpdates: Partial<Cylinder> = {
          currentStatus: 'RETURNED_TO_VENDOR',
          status: 'RETURNED_TO_VENDOR',
          returnToVendorId: currentDoc.vendorId || rec.cylData.vendorId || null,
          returnToVendorDate: nowIso,
          returnDocumentNumber: currentDoc.documentNumber,
          lastMovementDate: nowIso,
          updatedAt: nowIso,
          updatedBy: actorEmail,
          ...(rec.isAuthorizedRepairHold
            ? { safetyHold: true, requiresSupervisorReview: true }
            : {}),
        };

        const trxDoc: Transaction = {
          transactionId: trxId,
          transactionType: 'RETURN_TO_VENDOR',
          cylinderId: rec.cylId,
          cylinderNumber: rec.cylData.cylinderNumber,
          fromWarehouse: rec.cylData.currentWarehouse,
          toWarehouse: null,
          vendorId: currentDoc.vendorId || rec.cylData.vendorId || null,
          vendorName: currentDoc.vendorName,
          documentNumber: currentDoc.documentNumber,
          transactionDate: nowIso,
          timestamp: nowIso,
          previousStatus: rec.cylData.currentStatus,
          newStatus: 'RETURNED_TO_VENDOR',
          notes: `Vendor Return ${currentDoc.documentNumber} diterima oleh ${meta?.vendorReceiverName || 'Vendor'}`,
          performedBy: actorName,
          performedByUid: authUid,
          createdBy: actorEmail,
          createdAt: nowIso,
        };

        const histDoc: CylinderHistory = {
          historyId: histId,
          cylinderId: rec.cylId,
          cylinderNumber: rec.cylData.cylinderNumber,
          transactionId: trxId,
          transactionType: 'RETURN_TO_VENDOR',
          previousState: {
            warehouse: rec.cylData.currentWarehouse,
            status: rec.cylData.currentStatus,
            safetyHold: Boolean(rec.cylData.safetyHold),
          },
          newState: {
            status: 'RETURNED_TO_VENDOR',
            vendorId: currentDoc.vendorId,
            documentNumber: currentDoc.documentNumber,
            safetyHoldPreserved: rec.isAuthorizedRepairHold,
          },
          recordedAt: nowIso,
          recordedBy: actorEmail,
        };

        tx.update(rec.cylRef, removeUndefinedFields(cylUpdates));
        tx.set(doc(db, 'transactions', trxId), removeUndefinedFields(trxDoc));
        tx.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(histDoc));
      }

      const auditLog = buildAuditLogObject({
        action: `VENDOR_RETURN_${newStatus}`,
        module: 'VENDOR_RETURN',
        recordId: docId,
        entityType: 'VENDOR_RETURN',
        entityId: docId,
        user: { uid: authUid, email: actorEmail, displayName: actorName, role: actorRole },
        details: {
          documentNumber: currentDoc.documentNumber,
          previousStatus: currentDoc.status,
          newStatus,
          cylinderCount: cylRecords.length,
        },
      });
      tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('DIBLOKIR') || err.message.includes('Akses Ditolak') || err.message.includes('tidak ditemukan'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `vendor_returns/${docId}`);
  }
}

/**
 * Cancels a receive transaction for a cylinder via atomic Firestore Client SDK transaction
 */
export async function cancelReceiveCylinder(
  cylinderId: string,
  reason: string,
  performer: { uid: string; email: string; displayName: string; role: UserRole }
): Promise<void> {
  if (!reason?.trim()) {
    throw new Error('Alasan pembatalan penerimaan wajib diisi.');
  }
  const authUid = auth.currentUser?.uid || performer?.uid || 'system';
  const cleanId = normalizeCylinderId(cylinderId);
  const nowIso = new Date().toISOString();
  const trxId = `TRX-CNCL-REC-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-CNCL-REC-${cleanId}-${Date.now().toString().slice(-5)}`;

  try {
    await runTransaction(db, async (tx) => {
      const cylRef = doc(db, 'cylinders', cleanId);
      const cylSnap = await tx.get(cylRef);
      if (!cylSnap.exists()) {
        throw new Error(`Tabung "${cylinderId}" tidak ditemukan.`);
      }

      const freshCyl = cylSnap.data() as Cylinder;
      const holdCheck = isCylinderBlockedBySafetyHold(freshCyl);
      if (holdCheck.blocked) {
        throw new Error(`PEMBATALAN PENERIMAAN DIBLOKIR: ${holdCheck.reason}`);
      }

      const prevStatus = freshCyl.currentStatus || freshCyl.status;
      if (prevStatus !== 'AVAILABLE' && prevStatus !== 'EMPTY') {
        throw new Error(
          `Pembatalan penerimaan hanya diizinkan untuk tabung berstatus AVAILABLE atau EMPTY (saat ini: ${prevStatus}).`
        );
      }

      tx.update(
        cylRef,
        removeUndefinedFields({
          currentStatus: 'RETIRED',
          status: 'RETIRED',
          notes: `[CANCEL RECEIVE] ${reason.trim()}`,
          lastMovementDate: nowIso,
          updatedAt: nowIso,
          updatedBy: performer.email,
        })
      );

      const trxDoc: Transaction = {
        transactionId: trxId,
        transactionType: 'ADJUSTMENT',
        cylinderId: cleanId,
        cylinderNumber: freshCyl.cylinderNumber,
        fromWarehouse: freshCyl.currentWarehouse,
        toWarehouse: freshCyl.currentWarehouse,
        vendorId: freshCyl.vendorId || null,
        documentNumber: `CNCL-REC-${cleanId}`,
        transactionDate: nowIso,
        timestamp: nowIso,
        previousStatus: prevStatus,
        newStatus: 'CANCELLED',
        isCancellation: true,
        cancelledActivity: 'RECEIVE',
        cancelReason: reason.trim(),
        notes: `Pembatalan penerimaan (Cancel Receive): ${reason.trim()}`,
        performedBy: performer.displayName || performer.email,
        performedByUid: authUid,
        createdBy: performer.email,
        createdAt: nowIso,
      };

      const histDoc: CylinderHistory = {
        historyId: histId,
        cylinderId: cleanId,
        cylinderNumber: freshCyl.cylinderNumber,
        transactionId: trxId,
        transactionType: 'ADJUSTMENT',
        previousState: {
          warehouse: freshCyl.currentWarehouse,
          status: prevStatus,
        },
        newState: {
          warehouse: freshCyl.currentWarehouse,
          status: 'RETIRED',
          cancelledActivity: 'RECEIVE',
          cancelReason: reason.trim(),
        },
        recordedAt: nowIso,
        recordedBy: performer.email,
      };

      const auditLog = buildAuditLogObject({
        action: 'RECEIVE_CANCELLED',
        module: 'TRANSACTIONS',
        recordId: cleanId,
        entityType: 'CYLINDER',
        entityId: cleanId,
        user: { ...performer, uid: authUid },
        details: {
          cylinderNumber: freshCyl.cylinderNumber,
          previousStatus: prevStatus,
          reason: reason.trim(),
        },
      });

      tx.set(doc(db, 'transactions', trxId), removeUndefinedFields(trxDoc));
      tx.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(histDoc));
      tx.set(doc(db, 'audit_logs', auditLog.logId), removeUndefinedFields(auditLog));
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('DIBLOKIR') || err.message.includes('tidak ditemukan') || err.message.includes('hanya diizinkan'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `cylinders/${cleanId}`);
  }
}

// ==========================================
// 12. CYLINDER SIZES MASTER SERVICE
// ==========================================
export interface CylinderSizeModel {
  sizeId: string;
  sizeName: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
}

export async function getCylinderSizesMaster(): Promise<CylinderSizeModel[]> {
  try {
    const snap = await getDocs(collection(db, 'cylinder_sizes'));
    const list: CylinderSizeModel[] = [];
    snap.forEach((d) => list.push(d.data() as CylinderSizeModel));
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'cylinder_sizes');
  }
}

export async function initDefaultCylinderSizesMaster(): Promise<void> {
  const defaults: CylinderSizeModel[] = [
    { sizeId: 'SIZE-6M3', sizeName: '6 m³ (40L)', description: 'Standard industrial 40L cylinder', isActive: true, createdAt: new Date().toISOString() },
    { sizeId: 'SIZE-7M3', sizeName: '7 m³ (50L)', description: 'Large industrial 50L cylinder', isActive: true, createdAt: new Date().toISOString() },
    { sizeId: 'SIZE-10M3', sizeName: '10 m³', description: 'Extra large capacity cylinder', isActive: true, createdAt: new Date().toISOString() },
    { sizeId: 'SIZE-40L', sizeName: '40 L', description: 'Standard 40L volume', isActive: true, createdAt: new Date().toISOString() },
    { sizeId: 'SIZE-50L', sizeName: '50 L', description: 'Standard 50L volume', isActive: true, createdAt: new Date().toISOString() },
    { sizeId: 'SIZE-25KG', sizeName: '25 kg', description: '25 kg LPG / Gas cylinder', isActive: true, createdAt: new Date().toISOString() },
    { sizeId: 'SIZE-50KG', sizeName: '50 kg', description: '50 kg industrial gas cylinder', isActive: true, createdAt: new Date().toISOString() },
  ];

  const batch = writeBatch(db);
  for (const s of defaults) {
    batch.set(doc(db, 'cylinder_sizes', s.sizeId), removeUndefinedFields(s));
  }
  await batch.commit();
}

export async function createCylinderSizeMaster(
  sizeName: string,
  performer: { email: string; uid?: string }
): Promise<CylinderSizeModel> {
  const clean = sizeName.trim();
  const sizeId = `SIZE-${clean.replace(/[^A-Z0-9]/gi, '_').toUpperCase()}-${Date.now().toString().slice(-4)}`;
  const nowIso = new Date().toISOString();

  const newSize: CylinderSizeModel = removeUndefinedFields({
    sizeId,
    sizeName: clean,
    description: 'Custom cylinder size',
    isActive: true,
    createdAt: nowIso,
    updatedBy: performer.email,
  });

  await setDoc(doc(db, 'cylinder_sizes', sizeId), newSize);
  return newSize;
}

export async function updateCylinderSizeMaster(
  sizeId: string,
  updates: Partial<CylinderSizeModel>,
  performer: { email: string }
): Promise<void> {
  try {
    const docRef = doc(db, 'cylinder_sizes', sizeId);
    await updateDoc(
      docRef,
      removeUndefinedFields({
        ...updates,
        updatedAt: new Date().toISOString(),
        updatedBy: performer.email,
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cylinder_sizes/${sizeId}`);
  }
}

export async function deleteCylinderSizeMaster(sizeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cylinder_sizes', sizeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cylinder_sizes/${sizeId}`);
  }
}

/**
 * Updates a cylinder's actual status (AVAILABLE or EMPTY) for a transfer document
 */
export async function updateTransferCylinderStatusInDb(
  documentNumber: string,
  cylinderNumber: string,
  newStatus: 'AVAILABLE' | 'EMPTY'
): Promise<void> {
  try {
    // 1. Update transfers records with this document and cylinder
    const cleanNum = cylinderNumber.trim().toUpperCase();
    const qTr = query(
      collection(db, 'transfers'),
      where('documentNumber', '==', documentNumber.trim())
    );
    const snap = await getDocs(qTr);
    for (const d of snap.docs) {
      const data = d.data() as TransferRecord;
      if (data.cylinderNumber.trim().toUpperCase() === cleanNum) {
        await updateDoc(doc(db, 'transfers', d.id), {
          previousStatus: newStatus,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    // 2. Also update cylinder entity if exists
    const cylId = normalizeCylinderId(cleanNum);
    const cylSnap = await getDoc(doc(db, 'cylinders', cylId));
    if (cylSnap.exists()) {
      const cylData = cylSnap.data() as Cylinder;
      const updates: Partial<Cylinder> = {
        updatedAt: new Date().toISOString(),
      };
      if (cylData.currentStatus === 'TRANSFER') {
        updates.underlyingStatus = newStatus;
      } else {
        updates.currentStatus = newStatus;
        updates.status = newStatus;
        updates.condition = newStatus === 'EMPTY' ? 'EMPTY' : 'GOOD';
      }
      await updateDoc(doc(db, 'cylinders', cylId), updates);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `transfers/${documentNumber}/${cylinderNumber}`);
  }
}

export interface AdjustCylinderStatusDTO {
  newStatus: CylinderStatus;
  newCondition?: string;
  notes: string;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
  };
}

export async function executeStatusAdjustment(
  cylinderId: string,
  dto: AdjustCylinderStatusDTO
): Promise<void> {
  if (dto.user.role !== 'ADMIN') {
    throw new Error('Akses Ditolak (403): Fitur Penyesuaian Status Tabung (Adjustment) hanya dapat dilakukan oleh Administrator.');
  }

  const docId = normalizeCylinderId(cylinderId);
  const cylSnap = await getDoc(doc(db, 'cylinders', docId));
  if (!cylSnap.exists()) {
    throw new Error(`Tabung dengan ID "${cylinderId}" tidak ditemukan.`);
  }

  const currentCyl = cylSnap.data() as Cylinder;
  const oldStatus = currentCyl.currentStatus || currentCyl.status || 'AVAILABLE';
  const nowIso = new Date().toISOString();

  const trxId = `TRX-ADJ-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const histId = `HIST-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const auditId = `AUD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;

  const updatedData: Partial<Cylinder> = {
    currentStatus: dto.newStatus,
    status: dto.newStatus,
    condition: (dto.newCondition?.trim() || currentCyl.condition || 'GOOD') as any,
    underlyingStatus: null,
    updatedAt: nowIso,
    updatedBy: dto.user.email,
  };

  const transactionRecord: Transaction = {
    transactionId: trxId,
    transactionType: 'ADJUSTMENT',
    cylinderId: docId,
    cylinderNumber: currentCyl.cylinderNumber,
    fromWarehouse: currentCyl.currentWarehouse || 'SPCT',
    toWarehouse: currentCyl.currentWarehouse || 'SPCT',
    documentNumber: `ADJ-${Date.now().toString().slice(-8)}`,
    transactionDate: nowIso,
    previousStatus: oldStatus,
    newStatus: dto.newStatus,
    notes: dto.notes.trim() || `Penyesuaian status manual oleh Administrator (${oldStatus} → ${dto.newStatus})`,
    performedBy: dto.user.displayName || dto.user.email,
    performedByUid: dto.user.uid,
    createdBy: dto.user.email,
    createdAt: nowIso,
    timestamp: nowIso,
  };

  const historySnapshot: CylinderHistory = {
    historyId: histId,
    cylinderId: docId,
    cylinderNumber: currentCyl.cylinderNumber,
    transactionId: trxId,
    transactionType: 'ADJUSTMENT',
    previousState: {
      status: oldStatus,
      warehouse: currentCyl.currentWarehouse || 'SPCT',
      location: currentCyl.locationDetail || currentCyl.currentLocationDetail,
    },
    newState: {
      status: dto.newStatus,
      warehouse: currentCyl.currentWarehouse || 'SPCT',
      location: currentCyl.locationDetail || currentCyl.currentLocationDetail,
    },
    recordedAt: nowIso,
    recordedBy: dto.user.email,
  };

  const auditLog = buildAuditLogObject({
    logId: auditId,
    action: 'STATUS_ADJUSTMENT',
    module: 'CYLINDER_MASTER',
    recordId: docId,
    entityType: 'CYLINDER',
    entityId: docId,
    user: dto.user,
    oldValue: { currentStatus: oldStatus, condition: currentCyl.condition },
    newValue: { currentStatus: dto.newStatus, condition: updatedData.condition },
    details: {
      cylinderNumber: currentCyl.cylinderNumber,
      previousStatus: oldStatus,
      newStatus: dto.newStatus,
      notes: dto.notes,
    },
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'cylinders', docId), removeUndefinedFields(updatedData));
  batch.set(doc(db, 'transactions', trxId), removeUndefinedFields(transactionRecord));
  batch.set(doc(db, 'cylinder_history', histId), removeUndefinedFields(historySnapshot));
  batch.set(doc(db, 'audit_logs', auditId), removeUndefinedFields(auditLog));

  await batch.commit();
}



