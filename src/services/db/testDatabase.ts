import {
  doc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  collection,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { app, auth, db, DEFAULT_DATABASE_ID, withFirestoreRetry } from '../../lib/firebase';
import firebaseConfig from '../../../firebase-applet-config.json';
import {
  initDefaultWarehouses,
  initDefaultVendors,
  getWarehouses,
  getVendors,
  registerNewCylinder,
  getCylinderById,
  executeDatabaseTransaction,
  getCylinderHistoryList,
  addAttachmentMetadata,
  getAttachmentsForEntity,
  getAuditLogsList,
  executeReceiveTransaction,
  executeIssueTransaction,
  executeReturnTransaction,
} from '../cylinderDbService';
import { UserRole, Warehouse } from '../../types';

export interface DiagnosticItem {
  stageKey: 'CONFIG' | 'INIT' | 'AUTH' | 'REACHABILITY' | 'READ' | 'WRITE';
  title: string;
  passed: boolean;
  message: string;
  durationMs: number;
}

export interface DatabaseDiagnosticSummary {
  configAvailable: boolean;
  firebaseInitialized: boolean;
  authVerified: boolean;
  databaseReachable: boolean;
  readSuccess: boolean;
  writeSuccessOrSkipped: boolean;
  diagnostics: DiagnosticItem[];
  integrationSuite: DatabaseTestSuiteSummary;
}

export interface TestResultItem {
  testName: string;
  passed: boolean;
  message: string;
  durationMs: number;
  details?: any;
}

export interface DatabaseTestSuiteSummary {
  totalTests: number;
  passedTests: number;
  failedTests: number;
  results: TestResultItem[];
  executedAt: string;
}

/**
 * Runs 6-stage Connectivity & System Diagnostics
 */
export async function runDatabaseDiagnosticSuite(): Promise<DatabaseDiagnosticSummary> {
  const diagnostics: DiagnosticItem[] = [];

  // 1. CONFIG CHECK
  const t1 = Date.now();
  const cfg = firebaseConfig as any;
  const cfgOk = Boolean(cfg.projectId && cfg.apiKey && (cfg.firestoreDatabaseId || DEFAULT_DATABASE_ID));
  diagnostics.push({
    stageKey: 'CONFIG',
    title: '1. Konfigurasi Tersedia (Firebase & Firestore Config)',
    passed: cfgOk,
    message: cfgOk
      ? `Konfigurasi valid. ProjectID: ${cfg.projectId}, Firestore DB: ${cfg.firestoreDatabaseId || DEFAULT_DATABASE_ID}`
      : 'Error: Konfigurasi Firebase tidak lengkap.',
    durationMs: Date.now() - t1,
  });

  // 2. INITIALIZATION CHECK
  const t2 = Date.now();
  const initOk = Boolean(app && app.name && db);
  diagnostics.push({
    stageKey: 'INIT',
    title: '2. Firebase Berhasil Diinisialisasi (SDK Instance)',
    passed: initOk,
    message: initOk
      ? `Instance Firebase App [${app.name}] & Firestore SDK terinisialisasi secara aktif.`
      : 'Error: Gagal menginisialisasi Firebase SDK.',
    durationMs: Date.now() - t2,
  });

  // 3. AUTH CHECK
  const t3 = Date.now();
  const currentUser = auth.currentUser;
  const savedProfileStr = sessionStorage.getItem('cylinder_user_profile');
  const authOk = Boolean(currentUser || savedProfileStr);
  diagnostics.push({
    stageKey: 'AUTH',
    title: '3. Status Autentikasi Pengguna & Sesi Aktif',
    passed: authOk,
    message: authOk
      ? `Terautentikasi. User: ${currentUser?.email || (savedProfileStr ? JSON.parse(savedProfileStr).email : 'Sesi Lokal')}`
      : 'Pengguna berjalan dalam mode preview/guest (Autentikasi belum terikat).',
    durationMs: Date.now() - t3,
  });

  // 4. REACHABILITY CHECK
  const t4 = Date.now();
  let reachable = false;
  let reachMsg = '';
  try {
    await getDocFromServer(doc(db, 'warehouses', 'IDMG'));
    reachable = true;
    reachMsg = `Database Firestore '${cfg.firestoreDatabaseId || DEFAULT_DATABASE_ID}' terhubung & responsif.`;
  } catch (err: any) {
    if (err.message?.includes('not-found') || err.message?.includes('Missing or insufficient permissions')) {
      reachable = true;
      reachMsg = `Network terhubung ke Firestore instance (${cfg.firestoreDatabaseId || DEFAULT_DATABASE_ID}).`;
    } else {
      reachMsg = `Gagal menjangkau database: ${err.message || String(err)}`;
    }
  }
  diagnostics.push({
    stageKey: 'REACHABILITY',
    title: '4. Database Dapat Dijangkau (Network Reachability)',
    passed: reachable,
    message: reachMsg,
    durationMs: Date.now() - t4,
  });

  // 5. READ TEST
  const t5 = Date.now();
  let readOk = false;
  let readMsg = '';
  try {
    const snap = await getDocs(collection(db, 'warehouses'));
    readOk = true;
    readMsg = `Pengujian BACA berhasil. Membaca ${snap.size} dokumen dari koleksi 'warehouses'.`;
  } catch (err: any) {
    readMsg = `Pengujian BACA ditolak/gagal: ${err.message || String(err)}`;
  }
  diagnostics.push({
    stageKey: 'READ',
    title: '5. Pengujian Baca Data (Read Query Test)',
    passed: readOk,
    message: readMsg,
    durationMs: Date.now() - t5,
  });

  // 6. WRITE + READ-BACK TEST (Isolated Controlled Diagnostic Document)
  const t6 = Date.now();
  let writeOk = false;
  let writeMsg = '';
  try {
    if (!currentUser) {
      throw new Error('Pengguna belum terautentikasi di Firebase Auth.');
    }
    const diagDocId = `diag_${currentUser.uid}`;
    const testDocRef = doc(db, 'test', diagDocId);
    const marker = new Date().toISOString();
    await setDoc(testDocRef, {
      lastTestAt: marker,
      testedBy: currentUser.email || currentUser.uid,
      testedByUid: currentUser.uid,
    });
    const readBack = await getDocFromServer(testDocRef);
    if (!readBack.exists() || readBack.data()?.lastTestAt !== marker) {
      throw new Error('Verifikasi baca ulang (read-back) tidak cocok setelah penulisan.');
    }
    writeOk = true;
    writeMsg = `Pengujian TULIS & BACA ULANG berhasil pada dokumen terisolasi test/${diagDocId}.`;
  } catch (err: any) {
    writeOk = false;
    writeMsg = `Pengujian TULIS tidak dapat dilakukan/ditolak: ${err.message || String(err)}`;
  }
  diagnostics.push({
    stageKey: 'WRITE',
    title: '6. Pengujian Tulis & Baca Ulang Data (Write Test - Safe / Isolated)',
    passed: writeOk,
    message: writeMsg,
    durationMs: Date.now() - t6,
  });

  // Execute 11-step integration suite
  const integrationSuite = await runDatabaseTestSuite();

  return {
    configAvailable: cfgOk,
    firebaseInitialized: initOk,
    authVerified: authOk,
    databaseReachable: reachable,
    readSuccess: readOk,
    writeSuccessOrSkipped: writeOk,
    diagnostics,
    integrationSuite,
  };
}

/**
 * Runs comprehensive automated database validation tests
 */
export async function runDatabaseTestSuite(): Promise<DatabaseTestSuiteSummary> {
  const results: TestResultItem[] = [];
  const startTime = Date.now();

  const testUserAdmin = {
    uid: 'admin_test_uid',
    email: 'admin.qa@cylinder.system',
    displayName: 'Administrator QA',
    role: 'ADMIN' as UserRole,
    assignedWarehouse: 'ALL' as Warehouse | 'ALL',
  };

  const testUserStoremanIDMG = {
    uid: 'storeman_idmg_uid',
    email: 'storeman.idmg@cylinder.system',
    displayName: 'Storeman IDMG QA',
    role: 'STOREMAN' as UserRole,
    assignedWarehouse: 'IDMG' as Warehouse | 'ALL',
  };

  const testUserStoremanLBCT = {
    uid: 'storeman_lbct_uid',
    email: 'storeman.lbct@cylinder.system',
    displayName: 'Storeman LBCT QA',
    role: 'STOREMAN' as UserRole,
    assignedWarehouse: 'LBCT' as Warehouse | 'ALL',
  };

  const testUserSupervisor = {
    uid: 'supervisor_test_uid',
    email: 'supervisor@cylinder.system',
    displayName: 'Supervisor QA',
    role: 'SUPERVISOR' as UserRole,
    assignedWarehouse: 'ALL' as Warehouse | 'ALL',
  };

  // Helper
  const runTest = async (name: string, fn: () => Promise<void>) => {
    const t0 = Date.now();
    try {
      await fn();
      results.push({
        testName: name,
        passed: true,
        message: 'PASS: Operasi basis data berhasil sesuai spesifikasi.',
        durationMs: Date.now() - t0,
      });
    } catch (err: any) {
      results.push({
        testName: name,
        passed: false,
        message: `FAIL: ${err.message || String(err)}`,
        durationMs: Date.now() - t0,
        details: err,
      });
    }
  };

  // 1. WAREHOUSES
  await runTest('1. Master Warehouses Initialization (IDMG, LBCT, SPCT)', async () => {
    await initDefaultWarehouses();
    const warehouses = await getWarehouses();
    if (warehouses.length < 3) {
      throw new Error(`Diharapkan minimal 3 warehouse, ditemukan: ${warehouses.length}`);
    }
    const codes = warehouses.map((w) => w.warehouseCode);
    if (!codes.includes('IDMG') || !codes.includes('LBCT') || !codes.includes('SPCT')) {
      throw new Error(`Warehouse IDMG, LBCT, atau SPCT tidak lengkap: ${codes.join(', ')}`);
    }
  });

  // 2. VENDORS
  await runTest('2. Master Vendors Initialization', async () => {
    await initDefaultVendors();
    const vendors = await getVendors();
    if (vendors.length < 3) {
      throw new Error(`Diharapkan minimal 3 vendor, ditemukan: ${vendors.length}`);
    }
  });

  // Unique cylinder number for this test run
  const testCylNumber = `TEST-CYL-${Date.now().toString().slice(-4)}`;

  // 3. REGISTER CYLINDER
  await runTest('3. Register New Cylinder (Atomic Batch: Cylinder, Transaction, History, Audit)', async () => {
    const created = await registerNewCylinder(
      {
        cylinderNumber: testCylNumber,
        gasType: 'Oxygen (O2)',
        cylinderSize: '6 m³ (40L)',
        currentWarehouse: 'IDMG',
        vendorId: 'VND-SAMATOR',
        locationDetail: 'Rack Bay A-01',
        notes: 'Tabung tes otomatis',
      },
      testUserAdmin
    );

    if (created.cylinderNumber !== testCylNumber) {
      throw new Error('Nomor tabung yang dibuat tidak sesuai');
    }
    if (created.currentStatus !== 'AVAILABLE') {
      throw new Error(`Status awal harus AVAILABLE, ditemukan: ${created.currentStatus}`);
    }
    if (!created.holdingStartDate || !created.lastMovementDate) {
      throw new Error('holdingStartDate atau lastMovementDate kosong');
    }
  });

  // 4. DUPLICATE PREVENTION
  await runTest('4. Duplicate Cylinder Number Prevention Check', async () => {
    let duplicateCaught = false;
    try {
      await registerNewCylinder(
        {
          cylinderNumber: testCylNumber,
          gasType: 'Oxygen (O2)',
          cylinderSize: '6 m³ (40L)',
          currentWarehouse: 'IDMG',
        },
        testUserAdmin
      );
    } catch (err: any) {
      if (err.message.includes('sudah terdaftar')) {
        duplicateCaught = true;
      }
    }
    if (!duplicateCaught) {
      throw new Error('Sistem gagal memblokir duplikasi nomor tabung!');
    }
  });

  // 5. TRANSACTION ISSUE
  await runTest('5. Transaction ISSUE (Keluar ke PIC & Equipment)', async () => {
    let cyl = await getCylinderById(testCylNumber);
    if (!cyl || cyl.currentStatus !== 'AVAILABLE') {
      await registerNewCylinder(
        {
          cylinderNumber: testCylNumber,
          gasType: 'Oxygen (O2)',
          cylinderSize: '6 m³ (40L)',
          currentWarehouse: 'IDMG',
        },
        testUserAdmin
      );
    }

    const trx = await executeDatabaseTransaction({
      cylinderNumber: testCylNumber,
      transactionType: 'ISSUE',
      PIC: 'Joko Susilo (Welding Dept)',
      equipment: 'Welding Rig Miller-400',
      purpose: 'Fabrikasi Struktur Boiler',
      documentNumber: 'WO-TEST-001',
      locationDetail: 'Workshop Fabrication Bay 1',
      user: testUserStoremanIDMG,
    });

    if (trx.newStatus !== 'IN_USE') {
      throw new Error(`Status baru harus IN_USE, ditemukan: ${trx.newStatus}`);
    }

    const updatedCyl = await getCylinderById(testCylNumber);
    if (!updatedCyl || updatedCyl.currentStatus !== 'IN_USE' || updatedCyl.currentPIC !== 'Joko Susilo (Welding Dept)') {
      throw new Error('Data tabung di collection cylinders tidak sinkron setelah ISSUE');
    }
  });

  // 6. INVALID STATE GUARD (ISSUE on IN_USE)
  await runTest('6. Invalid State Guard (Tolak ISSUE pada tabung IN_USE)', async () => {
    let cyl = await getCylinderById(testCylNumber);
    if (!cyl || cyl.currentStatus !== 'IN_USE') {
      await executeDatabaseTransaction({
        cylinderNumber: testCylNumber,
        transactionType: 'ISSUE',
        PIC: 'Joko Susilo',
        equipment: 'Welding Rig',
        purpose: 'Fabrikasi',
        user: testUserStoremanIDMG,
      });
    }

    let guardCaught = false;
    try {
      await executeDatabaseTransaction({
        cylinderNumber: testCylNumber,
        transactionType: 'ISSUE',
        PIC: 'Orang Lain',
        equipment: 'Unit Lain',
        user: testUserStoremanIDMG,
      });
    } catch (err: any) {
      if (err.message.includes('Hanya tabung berstatus "AVAILABLE"')) {
        guardCaught = true;
      }
    }
    if (!guardCaught) {
      throw new Error('Sistem mengizinkan transaksi ilegal ISSUE pada tabung yang sedang dipakai!');
    }
  });

  // 7. TRANSACTION RETURN
  await runTest('7. Transaction RETURN (Kembali ke Gudang)', async () => {
    let cyl = await getCylinderById(testCylNumber);
    if (!cyl || cyl.currentStatus !== 'IN_USE') {
      await executeDatabaseTransaction({
        cylinderNumber: testCylNumber,
        transactionType: 'ISSUE',
        PIC: 'Joko Susilo',
        equipment: 'Welding Rig',
        purpose: 'Fabrikasi',
        user: testUserStoremanIDMG,
      });
    }

    const trx = await executeDatabaseTransaction({
      cylinderNumber: testCylNumber,
      transactionType: 'RETURN',
      documentNumber: 'RET-TEST-001',
      locationDetail: 'Rack Bay A-02',
      notes: 'Pengembalian tabung selesai pekerjaan',
      user: testUserStoremanIDMG,
    });

    if (trx.newStatus !== 'AVAILABLE') {
      throw new Error(`Status harus AVAILABLE, ditemukan: ${trx.newStatus}`);
    }

    const updatedCyl = await getCylinderById(testCylNumber);
    if (updatedCyl?.currentStatus !== 'AVAILABLE' || updatedCyl?.currentPIC !== '') {
      throw new Error('PIC tidak ter-reset atau status bukan AVAILABLE');
    }
  });

  // 8. TRANSACTION TRANSFER
  await runTest('8. Transaction TRANSFER (Antar-Warehouse IDMG ke LBCT)', async () => {
    let cyl = await getCylinderById(testCylNumber);
    if (!cyl || cyl.currentStatus !== 'AVAILABLE') {
      if (cyl?.currentStatus === 'IN_USE') {
        await executeDatabaseTransaction({
          cylinderNumber: testCylNumber,
          transactionType: 'RETURN',
          user: testUserStoremanIDMG,
        });
      }
    }

    const trx = await executeDatabaseTransaction({
      cylinderNumber: testCylNumber,
      transactionType: 'TRANSFER',
      fromWarehouse: 'IDMG',
      toWarehouse: 'LBCT',
      documentNumber: 'SJ-TRANSFER-9901',
      locationDetail: 'Truk Ekspedisi B-9999-XYZ',
      user: testUserStoremanIDMG,
    });

    if (trx.newStatus !== 'TRANSFER') {
      throw new Error(`Status harus TRANSFER, ditemukan: ${trx.newStatus}`);
    }

    const updatedCyl = await getCylinderById(testCylNumber);
    if (updatedCyl?.currentStatus !== 'TRANSFER') {
      throw new Error('Status tabung bukan TRANSFER');
    }
  });

  // 9. TRANSACTION RECEIVE_TRANSFER
  await runTest('9. Transaction RECEIVE_TRANSFER (Penerimaan di Warehouse LBCT)', async () => {
    let cyl = await getCylinderById(testCylNumber);
    if (!cyl || cyl.currentStatus !== 'TRANSFER') {
      if (cyl?.currentStatus === 'IN_USE') {
        await executeDatabaseTransaction({
          cylinderNumber: testCylNumber,
          transactionType: 'RETURN',
          user: testUserStoremanIDMG,
        });
      }
      await executeDatabaseTransaction({
        cylinderNumber: testCylNumber,
        transactionType: 'TRANSFER',
        fromWarehouse: 'IDMG',
        toWarehouse: 'LBCT',
        documentNumber: 'SJ-TRANSFER-9901',
        user: testUserStoremanIDMG,
      });
    }

    const trx = await executeDatabaseTransaction({
      cylinderNumber: testCylNumber,
      transactionType: 'RECEIVE_TRANSFER',
      toWarehouse: 'LBCT',
      documentNumber: 'GR-LBCT-001',
      locationDetail: 'Warehouse LBCT Zone B',
      user: testUserSupervisor,
    });

    if (trx.newStatus !== 'AVAILABLE') {
      throw new Error(`Status harus AVAILABLE, ditemukan: ${trx.newStatus}`);
    }

    const updatedCyl = await getCylinderById(testCylNumber);
    if (updatedCyl?.currentWarehouse !== 'LBCT' || updatedCyl?.currentStatus !== 'AVAILABLE') {
      throw new Error(`Warehouse tabung harus berpindah ke LBCT, ditemukan: ${updatedCyl?.currentWarehouse}`);
    }
  });

  // 10. ROLE PERMISSION CHECK (Storeman cannot do ADJUSTMENT)
  await runTest('10. Role Permission Check (Storeman dilarang melakukan ADJUSTMENT)', async () => {
    let accessDenied = false;
    try {
      await executeDatabaseTransaction({
        cylinderNumber: testCylNumber,
        transactionType: 'ADJUSTMENT',
        newStatus: 'DAMAGED',
        notes: 'Mencoba adjustment ilegal sebagai storeman',
        user: testUserStoremanIDMG,
      });
    } catch (err: any) {
      if (err.message.includes('Akses Ditolak') || err.message.includes('SUPERVISOR')) {
        accessDenied = true;
      }
    }
    if (!accessDenied) {
      throw new Error('Storeman berhasil melakukan ADJUSTMENT tanpa izin supervisor/admin!');
    }
  });

  // 11. ATTACHMENTS & HISTORY VERIFICATION
  await runTest('11. Attachment Metadata & Time-Series History Verification', async () => {
    // Add attachment
    await addAttachmentMetadata({
      entityType: 'CYLINDER',
      entityId: testCylNumber,
      fileName: 'valve_qc_photo.jpg',
      fileUrl: 'https://storage.googleapis.com/test-bucket/valve_qc_photo.jpg',
      fileType: 'image/jpeg',
      fileSize: 102400,
      description: 'Foto inspeksi valve tabung QA',
      uploadedBy: testUserAdmin.email,
    });

    const attachments = await getAttachmentsForEntity('CYLINDER', testCylNumber);
    if (attachments.length === 0) {
      throw new Error('Gagal mengambil data attachment dari collection attachments');
    }

    const history = await getCylinderHistoryList(testCylNumber);
    if (history.length < 4) {
      throw new Error(`Diharapkan minimal 4 history pergerakan, ditemukan: ${history.length}`);
    }

    const auditLogs = await getAuditLogsList(10);
    if (auditLogs.length === 0) {
      throw new Error('Gagal mengambil data dari collection audit_logs');
    }
  });

  // 12. TRANSACTION RECEIVE (Flow: Vendor → Warehouse → Cylinder)
  const testReceiveCylNumber = `TEST-REC-${Date.now().toString().slice(-4)}`;
  const testTxDate = new Date().toISOString();

  await runTest('12. TRANSACTION RECEIVE (Vendor → Warehouse → Cylinder: AVAILABLE & Holding Date)', async () => {
    const res = await executeReceiveTransaction({
      transactionDate: testTxDate,
      warehouse: 'IDMG',
      vendorId: 'VND-SAMATOR',
      vendorName: 'PT Samator Gas Industri Tbk',
      documentNumber: 'DO/SMT/TEST-001',
      cylinderNumber: testReceiveCylNumber,
      gasType: 'Oxygen (O2)',
      cylinderSize: '6 m³ (40L)',
      locationDetail: 'Bay QA-Receiving',
      notes: 'Penerimaan uji coba batch vendor',
      user: testUserStoremanIDMG,
    });

    if (!res.cylinder || res.cylinder.currentStatus !== 'AVAILABLE') {
      throw new Error(`Status tabung harus "AVAILABLE", didapat: ${res.cylinder?.currentStatus}`);
    }
    if (res.cylinder.currentWarehouse !== 'IDMG') {
      throw new Error(`Warehouse harus "IDMG", didapat: ${res.cylinder?.currentWarehouse}`);
    }
    if (!res.cylinder.holdingStartDate) {
      throw new Error('holdingStartDate tidak boleh kosong pada transaksi RECEIVE');
    }
    if (!res.transaction || res.transaction.transactionType !== 'RECEIVE') {
      throw new Error('Record transaksi RECEIVE tidak tersimpan');
    }
    if (res.cylinderHistory?.previousState?.flow !== 'VENDOR → WAREHOUSE') {
      throw new Error('Flow history harus "VENDOR → WAREHOUSE"');
    }
    if (!res.auditLog || res.auditLog.action !== 'TRANSACTION_RECEIVE') {
      throw new Error('Audit log TRANSACTION_RECEIVE tidak tercatat');
    }
  });

  // 13. RECEIVE DUPLICATE PREVENTION
  await runTest('13. Pencegahan Duplikasi Tabung pada Transaksi RECEIVE', async () => {
    try {
      await executeReceiveTransaction({
        transactionDate: testTxDate,
        warehouse: 'IDMG',
        vendorId: 'VND-SAMATOR',
        vendorName: 'PT Samator Gas Industri Tbk',
        documentNumber: 'DO/SMT/DUP-TEST',
        cylinderNumber: testReceiveCylNumber, // Same number
        gasType: 'Oxygen (O2)',
        cylinderSize: '6 m³ (40L)',
        user: testUserStoremanIDMG,
      });
      throw new Error('DUPLICATE FAILURE: Sistem mengizinkan pembuatan tabung duplikat pada RECEIVE!');
    } catch (err: any) {
      if (err.message && err.message.includes('DUPLICATE FAILURE')) {
        throw err;
      }
      // Rejection is the expected behavior!
    }
  });

  // 14. TRANSACTION ISSUE (Flow: Warehouse → In Use)
  await runTest('14. TRANSACTION ISSUE (Warehouse → In Use: Simpan PIC, Equipment, Department, Purpose)', async () => {
    const issueRes = await executeIssueTransaction({
      warehouse: 'IDMG',
      cylinderNumber: testReceiveCylNumber,
      PIC: 'Ahmad Faisal (Welder Lead)',
      equipment: 'Welding Machine #04',
      department: 'Fabrikasi & Pengelasan',
      purpose: 'Pekerjaan Fabrikasi Spool #10',
      documentNumber: 'WO-2026-ISS-001',
      transactionDate: new Date().toISOString(),
      user: testUserStoremanIDMG,
      notes: 'Uji coba pengeluaran tabung ke area fabrikasi',
    });

    if (!issueRes.cylinder || issueRes.cylinder.currentStatus !== 'IN_USE') {
      throw new Error(`Status tabung harus berubah menjadi "IN_USE", didapat: ${issueRes.cylinder?.currentStatus}`);
    }
    if (issueRes.cylinder.currentPIC !== 'Ahmad Faisal (Welder Lead)') {
      throw new Error(`PIC tidak sesuai: ${issueRes.cylinder.currentPIC}`);
    }
    if (issueRes.cylinder.currentEquipment !== 'Welding Machine #04') {
      throw new Error(`Equipment tidak sesuai: ${issueRes.cylinder.currentEquipment}`);
    }
    if (issueRes.cylinder.currentDepartment !== 'Fabrikasi & Pengelasan') {
      throw new Error(`Department tidak sesuai: ${issueRes.cylinder.currentDepartment}`);
    }
    if (issueRes.cylinder.currentPurpose !== 'Pekerjaan Fabrikasi Spool #10') {
      throw new Error(`Purpose tidak sesuai: ${issueRes.cylinder.currentPurpose}`);
    }
    if (!issueRes.transaction || issueRes.transaction.transactionType !== 'ISSUE') {
      throw new Error('Record transaksi ISSUE tidak tersimpan dengan tipe ISSUE');
    }
    if (issueRes.cylinderHistory?.newState?.flow !== 'WAREHOUSE → IN USE') {
      throw new Error('Flow history harus "WAREHOUSE → IN USE"');
    }
    if (!issueRes.auditLog || issueRes.auditLog.action !== 'TRANSACTION_ISSUE') {
      throw new Error('Audit log TRANSACTION_ISSUE tidak tercatat');
    }
  });

  // 15. TRANSACTION ISSUE VALIDATION GUARDS (IN_USE Guard, Wrong Warehouse, Non-existent Cylinder)
  await runTest('15. Validasi Guard TRANSACTION ISSUE (Tidak boleh issue tabung IN_USE & Validasi Warehouse)', async () => {
    // 15a. Coba issue tabung yang statusnya sudah IN_USE (harus ditolak)
    try {
      await executeIssueTransaction({
        warehouse: 'IDMG',
        cylinderNumber: testReceiveCylNumber, // already IN_USE from Test 14
        PIC: 'Joko',
        equipment: 'Torch A',
        department: 'Maintenance',
        purpose: 'Repair',
        documentNumber: 'WO-002',
        user: testUserStoremanIDMG,
      });
      throw new Error('GUARD FAILURE: Sistem mengizinkan ISSUE tabung yang sedang berstatus IN_USE!');
    } catch (err: any) {
      if (err.message && err.message.includes('GUARD FAILURE')) {
        throw err;
      }
      // Rejection is correct!
    }

    // 15b. Coba issue dengan warehouse yang salah
    try {
      await executeIssueTransaction({
        warehouse: 'LBCT', // Tabung sebenarnya ada di IDMG
        cylinderNumber: testReceiveCylNumber,
        PIC: 'Joko',
        equipment: 'Torch A',
        department: 'Maintenance',
        purpose: 'Repair',
        documentNumber: 'WO-003',
        user: testUserAdmin,
      });
      throw new Error('GUARD FAILURE: Sistem mengizinkan ISSUE dengan warehouse yang tidak sesuai!');
    } catch (err: any) {
      if (err.message && err.message.includes('GUARD FAILURE')) {
        throw err;
      }
      // Rejection is correct!
    }

    // 15c. Coba issue tabung tidak valid / tidak ada di database
    try {
      await executeIssueTransaction({
        warehouse: 'IDMG',
        cylinderNumber: 'CYL-NON-EXISTENT-99999',
        PIC: 'Joko',
        equipment: 'Torch A',
        department: 'Maintenance',
        purpose: 'Repair',
        documentNumber: 'WO-004',
        user: testUserStoremanIDMG,
      });
      throw new Error('GUARD FAILURE: Sistem mengizinkan ISSUE untuk tabung yang tidak terdaftar!');
    } catch (err: any) {
      if (err.message && err.message.includes('GUARD FAILURE')) {
        throw err;
      }
      // Rejection is correct!
    }
  });

  // 16. TRANSACTION RETURN (GOOD Condition → Status AVAILABLE, IN USE → WAREHOUSE)
  await runTest('16. Eksekusi Transaksi RETURN Kondisi GOOD (IN USE → WAREHOUSE, Status → AVAILABLE)', async () => {
    let cyl = await getCylinderById(testReceiveCylNumber);
    if (!cyl || cyl.currentStatus !== 'IN_USE') {
      await executeIssueTransaction({
        warehouse: 'IDMG',
        cylinderNumber: testReceiveCylNumber,
        PIC: 'Ahmad Faisal (Welder Lead)',
        equipment: 'Welding Machine #04',
        department: 'Fabrikasi & Pengelasan',
        purpose: 'Pekerjaan Fabrikasi Spool #10',
        documentNumber: 'WO-2026-ISS-001',
        user: testUserStoremanIDMG,
      });
    }

    const returnRes = await executeReturnTransaction({
      cylinderNumber: testReceiveCylNumber, // currently IN_USE from Test 14/preperation
      destinationWarehouse: 'IDMG',
      PIC: 'Ahmad Faisal (Welder Lead)',
      equipment: 'Welding Machine #04',
      returnDate: new Date().toISOString(),
      condition: 'GOOD',
      photoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWP+/HgAEfQH8c5/nkwAAAABJRU5ErkJggg==',
      notes: 'Pekerjaan spool selesai, tabung dikembalikan dalam kondisi baik & normal.',
      user: testUserStoremanIDMG,
    });

    if (returnRes.cylinder.currentStatus !== 'AVAILABLE') {
      throw new Error(`Status tabung harus AVAILABLE untuk kondisi GOOD, ditemukan: ${returnRes.cylinder.currentStatus}`);
    }
    if (returnRes.cylinder.currentWarehouse !== 'IDMG') {
      throw new Error(`Warehouse tabung harus IDMG, ditemukan: ${returnRes.cylinder.currentWarehouse}`);
    }
    if (returnRes.cylinder.currentPIC !== null && returnRes.cylinder.currentPIC !== undefined && returnRes.cylinder.currentPIC !== '') {
      throw new Error(`currentPIC harus dibersihkan setelah return, ditemukan: ${returnRes.cylinder.currentPIC}`);
    }
    if (returnRes.cylinder.currentEquipment !== null && returnRes.cylinder.currentEquipment !== undefined && returnRes.cylinder.currentEquipment !== '') {
      throw new Error(`currentEquipment harus dibersihkan setelah return, ditemukan: ${returnRes.cylinder.currentEquipment}`);
    }
    if (!returnRes.transaction || returnRes.transaction.transactionType !== 'RETURN') {
      throw new Error('Record transaksi RETURN tidak tersimpan dengan tipe RETURN');
    }
    if (returnRes.transaction.newStatus !== 'AVAILABLE') {
      throw new Error(`Status baru pada transaksi harus AVAILABLE, ditemukan: ${returnRes.transaction.newStatus}`);
    }
    if (returnRes.transaction.condition !== 'GOOD') {
      throw new Error(`Kondisi pada transaksi harus GOOD, ditemukan: ${returnRes.transaction.condition}`);
    }
    if (!returnRes.transaction.photoUrl) {
      throw new Error('Foto pengembalian tidak tersimpan pada transaksi RETURN');
    }
    if (returnRes.cylinderHistory?.newState?.flow !== 'IN USE → WAREHOUSE') {
      throw new Error('Flow history harus "IN USE → WAREHOUSE"');
    }
    if (!returnRes.auditLog || returnRes.auditLog.action !== 'TRANSACTION_RETURN') {
      throw new Error('Audit log TRANSACTION_RETURN tidak tercatat');
    }
  });

  // 17. TRANSACTION RETURN (DAMAGED Condition → Status DAMAGED)
  await runTest('17. Eksekusi Transaksi RETURN Kondisi DAMAGED (Status → DAMAGED)', async () => {
    let cyl = await getCylinderById(testReceiveCylNumber);
    if (!cyl || cyl.currentStatus !== 'IN_USE') {
      await executeIssueTransaction({
        warehouse: 'IDMG',
        cylinderNumber: testReceiveCylNumber,
        PIC: 'Budi Santoso',
        equipment: 'Cutting Torch #02',
        department: 'Maintenance & Fasilitas',
        purpose: 'Cutting besi kanal',
        documentNumber: 'WO-DMG-001',
        user: testUserStoremanIDMG,
      });
    }

    // Return dengan kondisi DAMAGED
    const returnDamagedRes = await executeReturnTransaction({
      cylinderNumber: testReceiveCylNumber,
      destinationWarehouse: 'IDMG',
      PIC: 'Budi Santoso',
      equipment: 'Cutting Torch #02',
      condition: 'DAMAGED',
      photoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWP+/HgAEfQH8c5/nkwAAAABJRU5ErkJggg==',
      notes: 'Kerusakan pada handwheel valve, tabung bocor halus.',
      user: testUserStoremanIDMG,
    });

    if (returnDamagedRes.cylinder.currentStatus !== 'DAMAGED') {
      throw new Error(`Status tabung harus DAMAGED, ditemukan: ${returnDamagedRes.cylinder.currentStatus}`);
    }
    if (returnDamagedRes.transaction.newStatus !== 'DAMAGED') {
      throw new Error(`Status transaksi harus DAMAGED, ditemukan: ${returnDamagedRes.transaction.newStatus}`);
    }
    if (returnDamagedRes.cylinderHistory?.newState?.condition !== 'DAMAGED') {
      throw new Error(`Kondisi pada riwayat harus DAMAGED, ditemukan: ${returnDamagedRes.cylinderHistory?.newState?.condition}`);
    }
  });

  // 18. TRANSACTION RETURN (NEED_INSPECTION Condition → Status INSPECTION)
  await runTest('18. Eksekusi Transaksi RETURN Kondisi NEED_INSPECTION (Status → INSPECTION)', async () => {
    // Siapkan tabung test khusus untuk inspeksi
    const testInspNum = `CYL-INSP-${Date.now().toString().slice(-4)}`;
    await executeReceiveTransaction({
      transactionDate: testTxDate,
      warehouse: 'LBCT',
      vendorId: 'SAMATOR-01',
      vendorName: 'PT Samator Gas Industri',
      documentNumber: 'DO-INSP-01',
      cylinderNumber: testInspNum,
      gasType: 'NITROGEN',
      cylinderSize: '50L',
      user: testUserStoremanLBCT,
    });

    await executeIssueTransaction({
      warehouse: 'LBCT',
      cylinderNumber: testInspNum,
      PIC: 'Hendra Gunawan',
      equipment: 'Pipeline Purging Skid',
      department: 'Piping & Mekanikal',
      purpose: 'Purging pipa gas',
      documentNumber: 'WO-INSP-01',
      user: testUserStoremanLBCT,
    });

    // Return dengan kondisi NEED_INSPECTION
    const returnInspRes = await executeReturnTransaction({
      cylinderNumber: testInspNum,
      destinationWarehouse: 'LBCT',
      PIC: 'Hendra Gunawan',
      equipment: 'Pipeline Purging Skid',
      condition: 'NEED_INSPECTION',
      photoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWP+/HgAEfQH8c5/nkwAAAABJRU5ErkJggg==',
      notes: 'Masa uji hidrostatik berakhir bulan ini, butuh evaluasi QC teknis sebelum dipakai lagi.',
      user: testUserStoremanLBCT,
    });

    if (returnInspRes.cylinder.currentStatus !== 'INSPECTION') {
      throw new Error(`Status tabung harus INSPECTION, ditemukan: ${returnInspRes.cylinder.currentStatus}`);
    }
    if (returnInspRes.transaction.newStatus !== 'INSPECTION') {
      throw new Error(`Status baru pada transaksi harus INSPECTION, ditemukan: ${returnInspRes.transaction.newStatus}`);
    }
    if (returnInspRes.transaction.condition !== 'NEED_INSPECTION') {
      throw new Error(`Kondisi pada transaksi harus NEED_INSPECTION, ditemukan: ${returnInspRes.transaction.condition}`);
    }
  });

  // 19. TRANSACTION RETURN VALIDATION GUARDS (Cannot return AVAILABLE or non-existent cylinder)
  await runTest('19. Validasi Guard TRANSACTION RETURN (Pencegahan Return Tabung Non-IN_USE)', async () => {
    // 19a. Coba return tabung yang statusnya bukan IN_USE (misal tabung baru diterima yang AVAILABLE)
    const testAvailNum = `CYL-AV-${Date.now().toString().slice(-4)}`;
    await executeReceiveTransaction({
      transactionDate: testTxDate,
      warehouse: 'SPCT',
      vendorId: 'AIR-LIQUIDE-02',
      documentNumber: 'DO-AV-01',
      cylinderNumber: testAvailNum,
      gasType: 'ARGON',
      cylinderSize: '40L',
      user: testUserAdmin,
    });

    try {
      await executeReturnTransaction({
        cylinderNumber: testAvailNum, // status is AVAILABLE, not IN_USE
        destinationWarehouse: 'SPCT',
        PIC: 'Rudi',
        equipment: 'Unit 1',
        condition: 'GOOD',
        user: testUserAdmin,
      });
      throw new Error('GUARD FAILURE: Sistem mengizinkan RETURN untuk tabung yang statusnya AVAILABLE!');
    } catch (err: any) {
      if (err.message && err.message.includes('GUARD FAILURE')) {
        throw err;
      }
      // Rejection is expected and verified!
    }

    // 19b. Coba return tabung yang tidak terdaftar
    try {
      await executeReturnTransaction({
        cylinderNumber: 'CYL-GHOST-UNKNOWN',
        destinationWarehouse: 'SPCT',
        PIC: 'Rudi',
        equipment: 'Unit 1',
        condition: 'GOOD',
        user: testUserAdmin,
      });
      throw new Error('GUARD FAILURE: Sistem mengizinkan RETURN untuk tabung yang tidak terdaftar!');
    } catch (err: any) {
      if (err.message && err.message.includes('GUARD FAILURE')) {
        throw err;
      }
      // Rejection is expected!
    }
  });

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;

  return {
    totalTests: results.length,
    passedTests: passedCount,
    failedTests: failedCount,
    results,
    executedAt: new Date().toISOString(),
  };
}
