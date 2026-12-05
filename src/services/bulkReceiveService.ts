import { doc, writeBatch, collection, getDocs, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  Cylinder,
  Transaction,
  CylinderHistory,
  AuditLog,
  Warehouse,
  VendorModel,
  UserRole,
  ReturnCondition,
} from '../types';
import {
  normalizeCylinderId,
  getCylinderByNumber,
  removeUndefinedRecursively,
  validateAndCleanAuditLog,
} from './cylinderService';
import { getVendors } from './cylinderDbService';
import { buildAuditLogObject } from './auditService';
import * as XLSX from 'xlsx';
import {
  RECEIVE_EXCEL_HEADERS,
  ValidatedReceiveRow,
  ExcelValidationError,
} from '../utils/excelReceiveTemplate';

export interface BulkValidationContext {
  currentUser: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse?: Warehouse | 'ALL';
  };
  cachedVendors?: VendorModel[];
  checkExistingCylinder?: (cylinderNumber: string) => Promise<Cylinder | null>;
}

export interface BulkValidationResult {
  fileName: string;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  validRows: ValidatedReceiveRow[];
  invalidRows: ValidatedReceiveRow[];
  allRows: ValidatedReceiveRow[];
  documentNumbers: string[];
  summaryByWarehouse: Record<string, number>;
  summaryByGasType: Record<string, number>;
}

export interface BulkImportExecutionResult {
  totalProcessed: number;
  successCount: number;
  failedCount: number;
  documentNumbers: string[];
  successfulItems: ValidatedReceiveRow[];
  failedItems: { row: ValidatedReceiveRow; reason: string }[];
}

const VALID_WAREHOUSES: Warehouse[] = ['IDMG', 'LBCT', 'SPCT'];
const VALID_CONDITIONS = ['GOOD', 'DAMAGED', 'NEED_INSPECTION', 'NEEDS_INSPECTION', 'MAINTENANCE', 'EMPTY'];

export function normalizeReturnCondition(cond?: string): ReturnCondition {
  const up = (cond || '').trim().toUpperCase();
  if (up === 'DAMAGED') return 'DAMAGED';
  if (up === 'EMPTY') return 'EMPTY';
  if (up === 'NEED_INSPECTION' || up === 'NEEDS_INSPECTION' || up === 'MAINTENANCE') return 'NEED_INSPECTION';
  return 'GOOD';
}

/**
 * Parses raw Excel cell value into standard YYYY-MM-DD date string
 */
export function parseExcelDate(val: any): string | null {
  if (!val) return null;

  // If already Date object
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }

  // If Excel serial number (e.g. 46305)
  if (typeof val === 'number') {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const dateMs = excelEpoch.getTime() + val * 86400000;
    const d = new Date(dateMs);
    if (!isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;

    // Matches YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const d = new Date(trimmed);
      return !isNaN(d.getTime()) ? trimmed : null;
    }

    // Matches DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmyMatch) {
      const day = dmyMatch[1].padStart(2, '0');
      const month = dmyMatch[2].padStart(2, '0');
      const year = dmyMatch[3];
      const iso = `${year}-${month}-${day}`;
      const d = new Date(iso);
      return !isNaN(d.getTime()) ? iso : null;
    }

    // Generic parse attempt
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }

  return null;
}

/**
 * Validates an uploaded Excel file for Receive from Vendor
 */
export async function validateReceiveExcelFile(
  file: File,
  context: BulkValidationContext
): Promise<BulkValidationResult> {
  const arrayBuffer = await file.arrayBuffer();
  let workbook: XLSX.WorkBook;

  try {
    workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  } catch (err: any) {
    throw new Error(`File Excel tidak valid atau rusak: ${err.message || 'Gagal membaca format xlsx'}`);
  }

  // 1. Locate sheet
  let sheetName = 'Receive Data';
  if (!workbook.SheetNames.includes(sheetName)) {
    // If exact name not found, check case-insensitive or fallback to first sheet that isn't 'Petunjuk'
    const found = workbook.SheetNames.find(
      (s) => s.toLowerCase() === 'receive data' || s.toLowerCase() === 'receivedata'
    );
    if (found) {
      sheetName = found;
    } else {
      const candidate = workbook.SheetNames.find((s) => s.toLowerCase() !== 'petunjuk');
      if (candidate) {
        sheetName = candidate;
      } else {
        throw new Error(
          `Sheet "Receive Data" tidak ditemukan dalam file Excel. Pastikan menggunakan template resmi.`
        );
      }
    }
  }

  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error(`Sheet "${sheetName}" kosong atau tidak dapat diakses.`);
  }

  // 2. Parse sheet to JSON rows with header inspection
  const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, {
    raw: false,
    defval: '',
  });

  if (rawRows.length === 0) {
    throw new Error(`Sheet "${sheetName}" tidak memiliki data penerimaan.`);
  }

  // 3. Inspect headers from the first row in sheet
  const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:P1');
  const detectedHeaders: string[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cellAddress = XLSX.utils.encode_cell({ r: 0, c });
    const cell = sheet[cellAddress];
    if (cell && cell.v) {
      detectedHeaders.push(String(cell.v).trim());
    }
  }

  // Verify mandatory headers exist
  const mandatoryHeaders = [
    'Receive Date',
    'Warehouse ID',
    'Vendor Code',
    'Cylinder Number',
    'Gas Type',
    'Cylinder Capacity',
    'Unit',
    'Condition',
    'Document Number / Surat Jalan*',
  ];

  const normalizeHeaderName = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

  const missingHeaders = mandatoryHeaders.filter((mh) => {
    const normMh = normalizeHeaderName(mh);
    return !detectedHeaders.some((dh) => {
      const normDh = normalizeHeaderName(dh);
      return (
        normDh === normMh ||
        (normMh.includes('documentnumber') && (normDh.includes('documentnumber') || normDh.includes('suratjalan') || normDh.includes('receivedocument')))
      );
    });
  });

  if (missingHeaders.length > 0) {
    throw new Error(
      `Format header sheet "${sheetName}" tidak sesuai template resmi. Kolom wajib berikut tidak ditemukan: ${missingHeaders.join(
        ', '
      )}`
    );
  }

  // 4. Fetch Master Vendors for code validation
  let vendors = context.cachedVendors;
  if (!vendors || vendors.length === 0) {
    vendors = await getVendors();
  }

  // Helper map for vendor lookup by vendorId or vendorCode (case-insensitive)
  const vendorMap = new Map<string, VendorModel>();
  vendors.forEach((v) => {
    if (v.vendorId) vendorMap.set(v.vendorId.toUpperCase(), v);
    if (v.vendorCode) vendorMap.set(v.vendorCode.toUpperCase(), v);
  });

  // 5. Pre-collect all cylinder numbers from file to query Firestore in batch
  const cleanCylinderNumbersInFile: string[] = [];
  rawRows.forEach((r) => {
    const rawNum = r['Cylinder Number'] || r['cylinder_number'] || r['CylinderNo'];
    if (rawNum && String(rawNum).trim()) {
      cleanCylinderNumbersInFile.push(String(rawNum).trim().toUpperCase());
    }
  });

  // Query existing cylinders in Firestore for status verification
  const existingCylinderMap = new Map<string, Cylinder>();
  const uniqueNumbersToQuery = Array.from(new Set(cleanCylinderNumbersInFile));

  // Perform parallel queries in chunks of 30 to avoid overwhelming connections
  const queryChunkSize = 30;
  for (let i = 0; i < uniqueNumbersToQuery.length; i += queryChunkSize) {
    const chunk = uniqueNumbersToQuery.slice(i, i + queryChunkSize);
    await Promise.all(
      chunk.map(async (num) => {
        try {
          const found = context.checkExistingCylinder
            ? await context.checkExistingCylinder(num)
            : await getCylinderByNumber(num);
          if (found) {
            existingCylinderMap.set(num, found);
          }
        } catch (e) {
          console.warn(`Could not check cylinder ${num} during bulk validate:`, e);
        }
      })
    );
  }

  // 6. Track internal file duplicates
  const seenCylindersInFile = new Map<string, number>(); // cleanNumber -> firstRowNumber

  const validatedRows: ValidatedReceiveRow[] = [];
  const uniqueDocumentNumbers = new Set<string>();
  const summaryByWarehouse: Record<string, number> = {};
  const summaryByGasType: Record<string, number> = {};

  // Row index in Excel: header is Row 1, data starts at Row 2
  rawRows.forEach((raw, idx) => {
    const excelRowNumber = idx + 2;

    // Check if row is completely empty
    const values = Object.values(raw).map((v) => String(v).trim());
    const isBlank = values.every((v) => v === '');
    if (isBlank) {
      return; // Skip completely empty row per Requirement C
    }

    const errors: ExcelValidationError[] = [];

    // Extract raw fields safely with case-insensitive / variations
    const getVal = (key: string, aliases: string[] = []): string => {
      const allKeys = [key, ...aliases];
      for (const k of allKeys) {
        const normK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
        const matchKey = Object.keys(raw).find(
          (rk) => rk.toLowerCase().replace(/[^a-z0-9]/g, '') === normK
        );
        if (matchKey && raw[matchKey] !== undefined && raw[matchKey] !== null) {
          const str = String(raw[matchKey]).trim();
          if (str) return str;
        }
      }
      return '';
    };

    const rawReceiveDate = getVal('Receive Date', ['Tanggal Terima', 'Date', 'ReceiveDate']);
    const rawWarehouseId = getVal('Warehouse ID', ['Warehouse', 'Gudang', 'WarehouseId']).toUpperCase();
    const rawVendorCode = getVal('Vendor Code', ['Vendor', 'Kode Vendor', 'VendorId']).toUpperCase();
    const rawDocNo = getVal('Document Number / Surat Jalan*', [
      'Document Number',
      'Surat Jalan',
      'Receive Document No',
      'No Surat Jalan',
      'Delivery Note No',
      'No Dokumen',
    ]);
    const rawDeliveryNoteNo = rawDocNo;
    const rawCylNumber = getVal('Cylinder Number', ['No Tabung', 'Nomor Tabung', 'CylinderNo']).toUpperCase();
    const rawGasType = getVal('Gas Type', ['Gas', 'Jenis Gas']);
    const rawCapacity = getVal('Cylinder Capacity', ['Capacity', 'Kapasitas']);
    const rawUnit = getVal('Unit', ['Satuan']) || 'm³';
    const rawCondition = (getVal('Condition', ['Kondisi']) || 'GOOD').toUpperCase();
    const rawInitialStatus = 'AVAILABLE';
    const rawLocation = getVal('Location', ['Lokasi', 'Lokasi Simpan', 'Rak']) || 'Main Storage Rack';
    const rawSerialNumber = getVal('Serial Number', ['Serial No', 'No Seri']);
    const rawBrand = getVal('Brand', ['Merk', 'Merek']);
    const rawRemarks = getVal('Catatan Penerimaan (Notes)', ['Catatan Penerimaan', 'Notes', 'Remarks', 'Catatan']);
    const rawReceivedBy = context.currentUser.displayName || context.currentUser.email || 'Storeman';

    // ------------------------------------
    // Field Validations
    // ------------------------------------

    // 1. Receive Date
    const parsedDate = parseExcelDate(rawReceiveDate);
    if (!rawReceiveDate) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Receive Date',
        message: 'Tanggal penerimaan (Receive Date) wajib diisi.',
      });
    } else if (!parsedDate) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Receive Date',
        message: `Format tanggal "${rawReceiveDate}" tidak valid. Gunakan format YYYY-MM-DD (contoh: 2026-10-10).`,
      });
    }

    // 2. Warehouse ID
    if (!rawWarehouseId) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Warehouse ID',
        message: 'Warehouse ID wajib diisi.',
      });
    } else if (!VALID_WAREHOUSES.includes(rawWarehouseId as Warehouse)) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Warehouse ID',
        message: `Warehouse ID "${rawWarehouseId}" tidak terdaftar. Pilihan valid: ${VALID_WAREHOUSES.join(
          ', '
        )}.`,
      });
    } else {
      // Role validation: Storeman warehouse access boundary
      if (context.currentUser.role === 'STOREMAN') {
        if (
          context.currentUser.assignedWarehouse &&
          context.currentUser.assignedWarehouse !== 'ALL' &&
          context.currentUser.assignedWarehouse !== rawWarehouseId
        ) {
          errors.push({
            rowNumber: excelRowNumber,
            field: 'Warehouse ID',
            message: `Akses Ditolak: Anda bertugas di gudang ${context.currentUser.assignedWarehouse}. Tidak dapat menerima tabung untuk gudang ${rawWarehouseId}.`,
          });
        }
      }
    }

    // 3. Vendor Code
    let resolvedVendorId = rawVendorCode;
    let resolvedVendorName = rawVendorCode;

    if (!rawVendorCode) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Vendor Code',
        message: 'Vendor Code wajib diisi.',
      });
    } else {
      const matchedVendor = vendorMap.get(rawVendorCode);
      if (!matchedVendor) {
        errors.push({
          rowNumber: excelRowNumber,
          field: 'Vendor Code',
          message: `Vendor Code "${rawVendorCode}" tidak ditemukan di Master Vendor sistem. Periksa sheet Referensi.`,
        });
      } else {
        resolvedVendorId = matchedVendor.vendorId;
        resolvedVendorName = matchedVendor.vendorName;
      }
    }

    // 4. Document Number / Surat Jalan*
    if (!rawDocNo) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Document Number / Surat Jalan*',
        message: 'Nomor Dokumen / Surat Jalan (Document Number / Surat Jalan*) wajib diisi.',
      });
    } else {
      uniqueDocumentNumbers.add(rawDocNo);
    }

    // 5. Cylinder Number
    if (!rawCylNumber) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Cylinder Number',
        message: 'Nomor tabung (Cylinder Number) wajib diisi.',
      });
    } else {
      // A. Check duplicate within the same Excel file
      if (seenCylindersInFile.has(rawCylNumber)) {
        const prevRow = seenCylindersInFile.get(rawCylNumber);
        errors.push({
          rowNumber: excelRowNumber,
          field: 'Cylinder Number',
          cylinderNumber: rawCylNumber,
          message: `Nomor tabung duplikat dalam file Excel (sama dengan baris ${prevRow}).`,
        });
      } else {
        seenCylindersInFile.set(rawCylNumber, excelRowNumber);
      }

      // B. Check against database existence & status
      const existingInDb = existingCylinderMap.get(rawCylNumber);
      if (existingInDb) {
        const curStatus = (existingInDb.currentStatus || existingInDb.status || '').toUpperCase();
        if (curStatus !== 'RETURNED_TO_VENDOR') {
          errors.push({
            rowNumber: excelRowNumber,
            field: 'Cylinder Number',
            cylinderNumber: rawCylNumber,
            message: `Nomor tabung "${rawCylNumber}" sudah terdaftar di sistem dengan status "${curStatus}". Transaksi RECEIVE hanya diizinkan untuk tabung baru atau tabung yang berstatus "RETURNED_TO_VENDOR".`,
          });
        }
      }
    }

    // 6. Gas Type
    if (!rawGasType) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Gas Type',
        message: 'Jenis gas (Gas Type) wajib diisi.',
      });
    }

    // 7. Cylinder Capacity
    const capNum = parseFloat(rawCapacity);
    if (!rawCapacity) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Cylinder Capacity',
        message: 'Kapasitas tabung (Cylinder Capacity) wajib diisi.',
      });
    } else if (isNaN(capNum) || capNum <= 0) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Cylinder Capacity',
        message: `Kapasitas "${rawCapacity}" tidak valid. Harus berupa angka positif (contoh: 6 atau 40).`,
      });
    }

    // 8. Condition
    let conditionVal: ReturnCondition = 'GOOD';
    if (rawCondition && !VALID_CONDITIONS.includes(rawCondition)) {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Condition',
        message: `Kondisi "${rawCondition}" tidak valid. Pilihan: ${VALID_CONDITIONS.join(', ')}.`,
      });
    } else if (rawCondition) {
      conditionVal = normalizeReturnCondition(rawCondition);
    }

    // 9. Initial Status
    if (rawInitialStatus && rawInitialStatus !== 'AVAILABLE') {
      errors.push({
        rowNumber: excelRowNumber,
        field: 'Initial Status',
        message: `Status awal "${rawInitialStatus}" tidak valid. Transaksi penerimaan vendor harus berstatus "AVAILABLE".`,
      });
    }

    const isValid = errors.length === 0;

    const rowObj: ValidatedReceiveRow = {
      rowNumber: excelRowNumber,
      isValid,
      errors,
      data: {
        receiveDate: parsedDate || new Date().toISOString().slice(0, 10),
        warehouse: (rawWarehouseId as Warehouse) || 'IDMG',
        vendorId: resolvedVendorId,
        vendorName: resolvedVendorName,
        documentNumber: rawDocNo,
        deliveryNoteNumber: rawDeliveryNoteNo || undefined,
        cylinderNumber: rawCylNumber,
        gasType: rawGasType,
        capacity: rawCapacity,
        unit: rawUnit,
        cylinderSize: `${rawCapacity} ${rawUnit}`.trim(),
        condition: conditionVal,
        initialStatus: 'AVAILABLE',
        location: rawLocation,
        serialNumber: rawSerialNumber || undefined,
        brand: rawBrand || undefined,
        remarks: rawRemarks || undefined,
        receivedBy: rawReceivedBy || undefined,
      },
      rawRow: raw,
    };

    validatedRows.push(rowObj);

    if (isValid) {
      summaryByWarehouse[rowObj.data.warehouse] = (summaryByWarehouse[rowObj.data.warehouse] || 0) + 1;
      summaryByGasType[rowObj.data.gasType] = (summaryByGasType[rowObj.data.gasType] || 0) + 1;
    }
  });

  const validRows = validatedRows.filter((r) => r.isValid);
  const invalidRows = validatedRows.filter((r) => !r.isValid);

  return {
    fileName: file.name,
    totalRows: validatedRows.length,
    validCount: validRows.length,
    invalidCount: invalidRows.length,
    validRows,
    invalidRows,
    allRows: validatedRows,
    documentNumbers: Array.from(uniqueDocumentNumbers),
    summaryByWarehouse,
    summaryByGasType,
  };
}

/**
 * Executes Bulk Receive from Vendor transaction into Firestore in safe atomic chunks
 */
export async function executeBulkReceiveTransaction(
  validRows: ValidatedReceiveRow[],
  performer: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    assignedWarehouse?: Warehouse | 'ALL';
  },
  onProgress?: (processed: number, total: number) => void
): Promise<BulkImportExecutionResult> {
  if (validRows.length === 0) {
    throw new Error('Tidak ada baris data valid yang dapat diimpor.');
  }

  const successfulItems: ValidatedReceiveRow[] = [];
  const failedItems: { row: ValidatedReceiveRow; reason: string }[] = [];
  const recordedDocNumbers = new Set<string>();

  // Firestore allows up to 500 writes per batch.
  // Each cylinder receive requires 4 document writes:
  // 1. cylinders/{cylinderId}
  // 2. transactions/{trxId}
  // 3. cylinder_history/{histId}
  // 4. audit_logs/{auditId}
  // Safe chunk size: 50 items = 200 writes per batch
  const CHUNK_SIZE = 50;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < validRows.length; i += CHUNK_SIZE) {
    const chunk = validRows.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    // Prepare operations for this atomic batch
    const chunkOps: {
      row: ValidatedReceiveRow;
      cylinderId: string;
      cylinderData: Cylinder;
      trxId: string;
      trxRecord: Transaction;
      histId: string;
      histSnapshot: CylinderHistory;
      auditId: string;
      auditLog: AuditLog;
    }[] = [];

    for (const item of chunk) {
      const data = item.data;
      const cleanNumber = data.cylinderNumber;
      const cylinderId = normalizeCylinderId(cleanNumber);

      let txDateIso = nowIso;
      if (data.receiveDate) {
        const parsed = new Date(data.receiveDate);
        if (!isNaN(parsed.getTime())) {
          txDateIso = parsed.toISOString();
        }
      }

      const trxId = `TRX-REC-BLK-${Date.now().toString().slice(-6)}-${Math.floor(
        Math.random() * 900 + 100
      )}`;
      const histId = `HIST-REC-BLK-${cylinderId}-${Date.now().toString().slice(-4)}`;
      const auditId = `AUD-REC-BLK-${Date.now().toString().slice(-6)}-${Math.floor(
        Math.random() * 900 + 100
      )}`;

      const locationDetail = data.location || 'Main Storage Rack';

      // 1. Master Cylinder Entity
      const cylinderData: Cylinder = {
        cylinderId,
        cylinderNumber: cleanNumber,
        gasType: data.gasType,
        cylinderSize: data.cylinderSize,
        capacity: data.capacity,
        vendorId: data.vendorId,
        currentWarehouse: data.warehouse,
        currentStatus: 'AVAILABLE',
        status: 'AVAILABLE',
        holdingStartDate: txDateIso,
        lastMovementDate: txDateIso,
        statusChangedAt: txDateIso,
        photoUrl: null,
        photoMetadataId: null,
        photoStoragePath: null,
        currentPIC: '',
        currentEquipment: '',
        locationDetail,
        currentLocationDetail: locationDetail,
        returnToVendorId: null,
        returnToVendorDate: null,
        returnDocumentNumber: null,
        condition: data.condition,
        qrCodeData: JSON.stringify({
          cyl: cleanNumber,
          gas: data.gasType,
          size: data.cylinderSize,
          wh: data.warehouse,
          vendor: data.vendorId,
          receivedAt: txDateIso,
          bulkImport: true,
        }),
        notes: data.remarks
          ? `${data.remarks} (Import Excel: ${data.documentNumber})`
          : `Import Excel Massal (Dokumen: ${data.documentNumber})`,
        createdAt: txDateIso,
        createdBy: performer.email,
        updatedAt: nowIso,
        updatedBy: performer.email,
      };

      // 2. Transaction Record
      const transactionRecord: Transaction = {
        transactionId: trxId,
        transactionNumber: trxId,
        transactionType: 'RECEIVE',
        cylinderId,
        cylinderNumber: cleanNumber,
        fromWarehouse: null,
        toWarehouse: data.warehouse,
        vendorId: data.vendorId,
        vendorName: data.vendorName || data.vendorId,
        PIC: performer.displayName || performer.email,
        equipment: '',
        purpose: 'Bulk Excel Receive / Penerimaan Tabung Massal dari Vendor',
        documentNumber: data.documentNumber,
        deliveryNoteNumber: data.deliveryNoteNumber || null,
        referenceDocNumber: data.deliveryNoteNumber || data.documentNumber,
        condition: data.condition,
        transactionDate: txDateIso,
        timestamp: nowIso,
        previousStatus: 'VENDOR',
        newStatus: 'AVAILABLE',
        locationDetail,
        notes: data.remarks
          ? `${data.remarks} (No. Dokumen: ${data.documentNumber}${
              data.deliveryNoteNumber ? ` | SJ: ${data.deliveryNoteNumber}` : ''
            })`
          : `Penerimaan massal via Excel dari Vendor ${data.vendorName || data.vendorId} (No. Dokumen: ${
              data.documentNumber
            })`,
        photoUrl: null,
        photoMetadataId: null,
        photoStoragePath: null,
        performedBy: performer.displayName || performer.email,
        performedByUid: performer.uid,
        createdBy: performer.email,
        createdAt: nowIso,
        quantity: 1,
      };

      // 3. Cylinder History Snapshot
      const historySnapshot: CylinderHistory = {
        historyId: histId,
        cylinderId,
        cylinderNumber: cleanNumber,
        transactionId: trxId,
        transactionType: 'RECEIVE',
        previousState: {
          flow: 'VENDOR → WAREHOUSE',
          source: 'VENDOR',
          vendorId: data.vendorId,
          vendorName: data.vendorName || data.vendorId,
          status: 'VENDOR',
        },
        newState: {
          flow: 'VENDOR → WAREHOUSE',
          destination: 'WAREHOUSE',
          warehouse: data.warehouse,
          status: 'AVAILABLE',
          location: locationDetail,
          holdingStartDate: txDateIso,
          lastMovementDate: txDateIso,
          condition: data.condition,
          documentNumber: data.documentNumber,
        },
        recordedAt: nowIso,
        recordedBy: performer.email,
      };

      // 4. Audit Log
      const auditLog = buildAuditLogObject({
        action: 'TRANSACTION_RECEIVE_BULK_EXCEL',
        module: 'TRANSACTIONS',
        recordId: trxId,
        entityType: 'TRANSACTION',
        entityId: trxId,
        user: performer,
        details: {
          flow: 'VENDOR → WAREHOUSE',
          cylinderNumber: cleanNumber,
          cylinderId,
          warehouse: data.warehouse,
          vendorId: data.vendorId,
          vendorName: data.vendorName || data.vendorId,
          documentNumber: data.documentNumber,
          deliveryNoteNumber: data.deliveryNoteNumber || null,
          gasType: data.gasType,
          cylinderSize: data.cylinderSize,
          transactionDate: txDateIso,
          status: 'AVAILABLE',
          condition: data.condition,
          location: locationDetail,
          importedVia: 'EXCEL_BULK_UPLOAD',
          rowNumber: item.rowNumber,
        },
      });

      chunkOps.push({
        row: item,
        cylinderId,
        cylinderData,
        trxId,
        trxRecord: transactionRecord,
        histId,
        histSnapshot: historySnapshot,
        auditId,
        auditLog,
      });

      // Register writes to batch with recursive undefined removal
      batch.set(doc(db, 'cylinders', cylinderId), removeUndefinedRecursively(cylinderData));
      batch.set(doc(db, 'transactions', trxId), removeUndefinedRecursively(transactionRecord));
      batch.set(doc(db, 'cylinder_history', histId), removeUndefinedRecursively(historySnapshot));
      batch.set(doc(db, 'audit_logs', auditId), validateAndCleanAuditLog(auditLog));
    }

    try {
      await batch.commit();

      // On batch success, mark all rows in chunk as successful
      chunkOps.forEach((op) => {
        successfulItems.push(op.row);
        recordedDocNumbers.add(op.row.data.documentNumber);
      });
    } catch (batchErr: any) {
      console.error('Error committing bulk receive batch:', batchErr);
      // If batch fails, record failure for these items
      chunkOps.forEach((op) => {
        failedItems.push({
          row: op.row,
          reason: batchErr.message || 'Gagal menyimpan transaksi batch ke database.',
        });
      });
    }

    if (onProgress) {
      onProgress(Math.min(i + CHUNK_SIZE, validRows.length), validRows.length);
    }
  }

  return {
    totalProcessed: validRows.length,
    successCount: successfulItems.length,
    failedCount: failedItems.length,
    documentNumbers: Array.from(recordedDocNumbers),
    successfulItems,
    failedItems,
  };
}
