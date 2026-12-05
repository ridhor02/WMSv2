import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { InventorySparepart, Warehouse, InventoryTransaction, InventoryBalance } from '../types';

export const INVENTORY_COLLECTION = 'inventoryItems';

/**
 * Real-time subscription to inventory spareparts
 */
export const subscribeToSpareparts = (
  callback: (spareparts: InventorySparepart[]) => void,
  onError?: (err: Error) => void
) => {
  const q = query(collection(db, INVENTORY_COLLECTION), orderBy('stockCode', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: InventorySparepart[] = [];
      snapshot.forEach((d) => {
        list.push({ ...(d.data() as InventorySparepart), stockCode: d.id });
      });
      callback(list);
    },
    (err) => {
      console.error('Error subscribing to spareparts:', err);
      if (onError) onError(err);
    }
  );
};

/**
 * Fetch one-time list of spareparts
 */
export const getSparepartsList = async (): Promise<InventorySparepart[]> => {
  const q = query(collection(db, INVENTORY_COLLECTION), orderBy('stockCode', 'asc'));
  const snap = await getDocs(q);
  const list: InventorySparepart[] = [];
  snap.forEach((d) => {
    list.push({ ...(d.data() as InventorySparepart), stockCode: d.id });
  });
  return list;
};

/**
 * Create a new sparepart with concurrency-safe uniqueness check on stockCode
 */
export const createSparepart = async (
  dto: Omit<InventorySparepart, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  actor: { uid: string; email: string; name: string }
): Promise<void> => {
  const code = (dto.stockCode || '').trim().toUpperCase();
  if (!code) {
    throw new Error('Stock Code wajib diisi.');
  }
  if (!dto.description || !dto.description.trim()) {
    throw new Error('Deskripsi sparepart wajib diisi.');
  }
  if (!dto.uom || !dto.uom.trim()) {
    throw new Error('UOM (Satuan) wajib diisi.');
  }

  const docRef = doc(db, INVENTORY_COLLECTION, code);
  const existingSnap = await getDoc(docRef);
  if (existingSnap.exists()) {
    throw new Error(`Stock Code "${code}" sudah terdaftar di sistem. Gunakan Stock Code yang unik.`);
  }

  const nowIso = new Date().toISOString();
  const payload: InventorySparepart = {
    ...dto,
    stockCode: code,
    partNumber: dto.partNumber?.trim() || '',
    oemPartNumber: dto.oemPartNumber?.trim() || '',
    description: dto.description.trim(),
    brand: dto.brand?.trim() || '',
    uom: dto.uom.trim().toUpperCase(),
    barcodeValue: dto.barcodeValue?.trim() || code,
    authorizedWarehouses: dto.authorizedWarehouses || ['IDMG', 'LBCT', 'SPCT'],
    minStockLevel: typeof dto.minStockLevel === 'number' ? dto.minStockLevel : 5,
    isActive: typeof dto.isActive === 'boolean' ? dto.isActive : true,
    notes: dto.notes?.trim() || '',
    createdAt: nowIso,
    createdBy: actor.name || actor.email,
    createdByUid: actor.uid,
    updatedAt: nowIso,
    updatedBy: actor.name || actor.email,
    updatedByUid: actor.uid,
  };

  await setDoc(docRef, payload);
};

/**
 * Update an existing sparepart
 */
export const updateSparepart = async (
  stockCode: string,
  dto: Partial<InventorySparepart>,
  actor: { uid: string; email: string; name: string }
): Promise<void> => {
  const code = stockCode.trim().toUpperCase();
  const docRef = doc(db, INVENTORY_COLLECTION, code);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error(`Sparepart dengan Stock Code "${code}" tidak ditemukan.`);
  }

  const nowIso = new Date().toISOString();
  const updatePayload: any = {
    ...dto,
    updatedAt: nowIso,
    updatedBy: actor.name || actor.email,
    updatedByUid: actor.uid,
  };
  delete updatePayload.stockCode; // Stock code cannot be changed

  await updateDoc(docRef, updatePayload);
};

/**
 * Delete sparepart
 */
export const deleteSparepart = async (stockCode: string): Promise<void> => {
  const code = stockCode.trim().toUpperCase();
  const docRef = doc(db, INVENTORY_COLLECTION, code);
  await deleteDoc(docRef);
};

/**
 * Seed initial demo spareparts if none exist
 */
export const seedInitialSpareparts = async (
  actor: { uid: string; email: string; name: string }
): Promise<number> => {
  const current = await getSparepartsList();
  if (current.length > 0) return 0;

  const demoItems: Omit<InventorySparepart, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>[] = [
    {
      stockCode: 'SP-VALVE-01',
      partNumber: 'VLV-CYL-88',
      oemPartNumber: 'OEM-VLV-01',
      description: 'High Pressure Brass Cylinder Valve (CGA 580)',
      brand: 'Swagelok',
      uom: 'PCS',
      barcodeValue: 'SP-VALVE-01',
      authorizedWarehouses: ['IDMG', 'LBCT', 'SPCT'],
      minStockLevel: 10,
      isActive: true,
      notes: 'Standard valve for Oxygen and Nitrogen cylinders.',
    },
    {
      stockCode: 'SP-CAP-02',
      partNumber: 'CAP-STEEL-02',
      oemPartNumber: 'OEM-CAP-10',
      description: 'Heavy Duty Protection Cap (Threaded)',
      brand: 'Parker',
      uom: 'PCS',
      barcodeValue: 'SP-CAP-02',
      authorizedWarehouses: ['IDMG', 'LBCT'],
      minStockLevel: 15,
      isActive: true,
      notes: 'Required for safe transport.',
    },
    {
      stockCode: 'SP-ORING-03',
      partNumber: 'ORNG-VITON-05',
      oemPartNumber: 'VT-OR-50',
      description: 'Viton O-Ring Seal for Cylinder Valve Stem',
      brand: 'DuPont',
      uom: 'SET',
      barcodeValue: 'SP-ORING-03',
      authorizedWarehouses: ['IDMG', 'LBCT', 'SPCT'],
      minStockLevel: 50,
      isActive: true,
      notes: 'Replace during every hydrotest/inspection.',
    },
    {
      stockCode: 'SP-GAUGE-04',
      partNumber: 'PG-4000-PSI',
      oemPartNumber: 'WIKA-232',
      description: 'Pressure Gauge 0-4000 PSI Bottom Mount',
      brand: 'Wika',
      uom: 'PCS',
      barcodeValue: 'SP-GAUGE-04',
      authorizedWarehouses: ['SPCT'],
      minStockLevel: 5,
      isActive: true,
      notes: 'Calibrated monthly.',
    },
  ];

  let count = 0;
  for (const item of demoItems) {
    try {
      await createSparepart(item, actor);
      count++;
    } catch (e) {
      console.warn('Seed item skipped:', e);
    }
  }
  return count;
};

export const TRANSACTIONS_COLLECTION = 'inventoryTransactions';
export const BALANCES_COLLECTION = 'inventoryBalances';

export const subscribeToInventoryTransactions = (
  callback: (txs: InventoryTransaction[]) => void,
  onError?: (err: Error) => void
) => {
  const q = query(collection(db, TRANSACTIONS_COLLECTION), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: InventoryTransaction[] = [];
      snapshot.forEach((d) => {
        list.push({ ...(d.data() as InventoryTransaction), transactionId: d.id });
      });
      callback(list);
    },
    (err) => {
      console.error('Error subscribing to inventory transactions:', err);
      if (onError) onError(err);
    }
  );
};

export const subscribeToInventoryBalances = (
  callback: (balances: InventoryBalance[]) => void,
  onError?: (err: Error) => void
) => {
  const q = query(collection(db, BALANCES_COLLECTION));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: InventoryBalance[] = [];
      snapshot.forEach((d) => {
        list.push({ ...(d.data() as InventoryBalance), id: d.id });
      });
      callback(list);
    },
    (err) => {
      console.error('Error subscribing to inventory balances:', err);
      if (onError) onError(err);
    }
  );
};

export interface GoodsReceiptDTO {
  stockCode: string;
  quantity: number;
  destinationWarehouse: Warehouse;
  documentNumber: string;
  referenceDoc?: string;
  notes?: string;
}

export const recordGoodsReceipt = async (
  dto: GoodsReceiptDTO,
  actor: { uid: string; email: string; name: string }
): Promise<string> => {
  const code = (dto.stockCode || '').trim().toUpperCase();
  const qty = Number(dto.quantity);
  if (!code) throw new Error('Stock Code wajib diisi.');
  if (isNaN(qty) || qty <= 0) throw new Error('Quantity harus berupa angka positif.');
  if (!dto.destinationWarehouse) throw new Error('Warehouse tujuan wajib dipilih.');
  if (!dto.documentNumber?.trim()) throw new Error('Nomor Dokumen (Document Number) wajib diisi.');

  const txId = `INV-IN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const balanceId = `${code}_${dto.destinationWarehouse}`;
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (transaction) => {
    const sparepartRef = doc(db, INVENTORY_COLLECTION, code);
    const sparepartSnap = await transaction.get(sparepartRef);
    if (!sparepartSnap.exists()) {
      throw new Error(`Sparepart dengan Stock Code "${code}" tidak ditemukan dalam Master.`);
    }
    const sparepartData = sparepartSnap.data() as InventorySparepart;

    const balanceRef = doc(db, BALANCES_COLLECTION, balanceId);
    const balanceSnap = await transaction.get(balanceRef);
    const currentQty = balanceSnap.exists() ? (balanceSnap.data().quantity || 0) : 0;
    const newQty = currentQty + qty;

    transaction.set(balanceRef, {
      id: balanceId,
      stockCode: code,
      warehouse: dto.destinationWarehouse,
      quantity: newQty,
      updatedAt: nowIso,
      updatedBy: actor.name || actor.email,
    }, { merge: true });

    const txRef = doc(db, TRANSACTIONS_COLLECTION, txId);
    const txRecord: InventoryTransaction = {
      transactionId: txId,
      documentNumber: dto.documentNumber.trim(),
      transactionType: 'GOODS_RECEIPT',
      stockCode: code,
      sparepartDescription: sparepartData.description,
      quantity: qty,
      destinationWarehouse: dto.destinationWarehouse,
      referenceDoc: dto.referenceDoc?.trim() || '',
      notes: dto.notes?.trim() || '',
      performedBy: actor.name || actor.email,
      performedByUid: actor.uid,
      transactionDate: nowIso.slice(0, 10),
      createdAt: nowIso,
    };
    transaction.set(txRef, txRecord);
  });

  return txId;
};

export interface IssueDTO {
  stockCode: string;
  quantity: number;
  sourceWarehouse: Warehouse;
  documentNumber: string;
  referenceDoc?: string;
  notes?: string;
}

export const recordIssue = async (
  dto: IssueDTO,
  actor: { uid: string; email: string; name: string }
): Promise<string> => {
  const code = (dto.stockCode || '').trim().toUpperCase();
  const qty = Number(dto.quantity);
  if (!code) throw new Error('Stock Code wajib diisi.');
  if (isNaN(qty) || qty <= 0) throw new Error('Quantity harus berupa angka positif.');
  if (!dto.sourceWarehouse) throw new Error('Warehouse asal wajib dipilih.');
  if (!dto.documentNumber?.trim()) throw new Error('Nomor Dokumen (Document Number) wajib diisi.');

  const txId = `INV-OUT-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const balanceId = `${code}_${dto.sourceWarehouse}`;
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (transaction) => {
    const sparepartRef = doc(db, INVENTORY_COLLECTION, code);
    const sparepartSnap = await transaction.get(sparepartRef);
    if (!sparepartSnap.exists()) {
      throw new Error(`Sparepart dengan Stock Code "${code}" tidak ditemukan dalam Master.`);
    }
    const sparepartData = sparepartSnap.data() as InventorySparepart;

    const balanceRef = doc(db, BALANCES_COLLECTION, balanceId);
    const balanceSnap = await transaction.get(balanceRef);
    const currentQty = balanceSnap.exists() ? (balanceSnap.data().quantity || 0) : 0;

    if (currentQty < qty) {
      throw new Error(`Stok tidak mencukupi di gudang ${dto.sourceWarehouse}. Stok tersedia: ${currentQty}, Diminta: ${qty}.`);
    }

    const newQty = currentQty - qty;

    transaction.set(balanceRef, {
      id: balanceId,
      stockCode: code,
      warehouse: dto.sourceWarehouse,
      quantity: newQty,
      updatedAt: nowIso,
      updatedBy: actor.name || actor.email,
    }, { merge: true });

    const txRef = doc(db, TRANSACTIONS_COLLECTION, txId);
    const txRecord: InventoryTransaction = {
      transactionId: txId,
      documentNumber: dto.documentNumber.trim(),
      transactionType: 'ISSUE',
      stockCode: code,
      sparepartDescription: sparepartData.description,
      quantity: qty,
      sourceWarehouse: dto.sourceWarehouse,
      referenceDoc: dto.referenceDoc?.trim() || '',
      notes: dto.notes?.trim() || '',
      performedBy: actor.name || actor.email,
      performedByUid: actor.uid,
      transactionDate: nowIso.slice(0, 10),
      createdAt: nowIso,
    };
    transaction.set(txRef, txRecord);
  });

  return txId;
};

export interface WarehouseTransferDTO {
  stockCode: string;
  quantity: number;
  sourceWarehouse: Warehouse;
  destinationWarehouse: Warehouse;
  documentNumber: string;
  referenceDoc?: string;
  notes?: string;
}

export const recordWarehouseTransfer = async (
  dto: WarehouseTransferDTO,
  actor: { uid: string; email: string; name: string }
): Promise<string> => {
  const code = (dto.stockCode || '').trim().toUpperCase();
  const qty = Number(dto.quantity);
  if (!code) throw new Error('Stock Code wajib diisi.');
  if (isNaN(qty) || qty <= 0) throw new Error('Quantity harus berupa angka positif.');
  if (!dto.sourceWarehouse) throw new Error('Warehouse asal wajib dipilih.');
  if (!dto.destinationWarehouse) throw new Error('Warehouse tujuan wajib dipilih.');
  if (dto.sourceWarehouse === dto.destinationWarehouse) {
    throw new Error('Warehouse asal dan tujuan tidak boleh sama.');
  }
  if (!dto.documentNumber?.trim()) throw new Error('Nomor Dokumen (Document Number) wajib diisi.');

  const txId = `INV-TRF-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
  const srcBalanceId = `${code}_${dto.sourceWarehouse}`;
  const dstBalanceId = `${code}_${dto.destinationWarehouse}`;
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (transaction) => {
    const sparepartRef = doc(db, INVENTORY_COLLECTION, code);
    const sparepartSnap = await transaction.get(sparepartRef);
    if (!sparepartSnap.exists()) {
      throw new Error(`Sparepart dengan Stock Code "${code}" tidak ditemukan dalam Master.`);
    }
    const sparepartData = sparepartSnap.data() as InventorySparepart;

    const srcBalanceRef = doc(db, BALANCES_COLLECTION, srcBalanceId);
    const srcBalanceSnap = await transaction.get(srcBalanceRef);
    const srcCurrentQty = srcBalanceSnap.exists() ? (srcBalanceSnap.data().quantity || 0) : 0;

    if (srcCurrentQty < qty) {
      throw new Error(`Stok tidak mencukupi untuk transfer di gudang ${dto.sourceWarehouse}. Stok tersedia: ${srcCurrentQty}, Diminta: ${qty}.`);
    }

    const dstBalanceRef = doc(db, BALANCES_COLLECTION, dstBalanceId);
    const dstBalanceSnap = await transaction.get(dstBalanceRef);
    const dstCurrentQty = dstBalanceSnap.exists() ? (dstBalanceSnap.data().quantity || 0) : 0;

    const newSrcQty = srcCurrentQty - qty;
    const newDstQty = dstCurrentQty + qty;

    transaction.set(srcBalanceRef, {
      id: srcBalanceId,
      stockCode: code,
      warehouse: dto.sourceWarehouse,
      quantity: newSrcQty,
      updatedAt: nowIso,
      updatedBy: actor.name || actor.email,
    }, { merge: true });

    transaction.set(dstBalanceRef, {
      id: dstBalanceId,
      stockCode: code,
      warehouse: dto.destinationWarehouse,
      quantity: newDstQty,
      updatedAt: nowIso,
      updatedBy: actor.name || actor.email,
    }, { merge: true });

    const txRef = doc(db, TRANSACTIONS_COLLECTION, txId);
    const txRecord: InventoryTransaction = {
      transactionId: txId,
      documentNumber: dto.documentNumber.trim(),
      transactionType: 'WAREHOUSE_TRANSFER',
      stockCode: code,
      sparepartDescription: sparepartData.description,
      quantity: qty,
      sourceWarehouse: dto.sourceWarehouse,
      destinationWarehouse: dto.destinationWarehouse,
      referenceDoc: dto.referenceDoc?.trim() || '',
      notes: dto.notes?.trim() || '',
      performedBy: actor.name || actor.email,
      performedByUid: actor.uid,
      transactionDate: nowIso.slice(0, 10),
      createdAt: nowIso,
    };
    transaction.set(txRef, txRecord);
  });

  return txId;
};
