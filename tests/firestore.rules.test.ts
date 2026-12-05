/**
 * Firebase Emulator Firestore Security Rules Test Suite — Phase II Starter Tier
 * Run with (requires Java JRE for Firebase Emulator):
 *   firebase emulators:exec --only firestore,auth "npx tsx --test tests/firestore.rules.test.ts"
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, before, after, beforeEach } from 'node:test';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  runTransaction,
} from 'firebase/firestore';

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
);
const PROJECT_ID = firebaseConfig.projectId || 'dynamic-anthem-18kj5';
const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');

let testEnv: RulesTestEnvironment;

describe('Firestore Security Rules — Phase II Starter Tier Hardening', () => {
  before(async () => {
    const rules = fs.readFileSync(RULES_PATH, 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host: process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1',
        port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8080),
      },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'admin_uid'), {
        uid: 'admin_uid',
        username: 'admin1',
        email: 'admin1@cylinder.internal',
        displayName: 'Admin User',
        role: 'ADMIN',
        assignedWarehouse: 'ALL',
        status: 'ACTIVE',
        isActive: true,
      });
      await setDoc(doc(db, 'users', 'sup_uid'), {
        uid: 'sup_uid',
        username: 'sup1',
        email: 'sup1@cylinder.internal',
        displayName: 'Supervisor IDMG',
        role: 'SUPERVISOR',
        assignedWarehouse: 'IDMG',
        status: 'ACTIVE',
        isActive: true,
      });
      await setDoc(doc(db, 'users', 'store_idmg_uid'), {
        uid: 'store_idmg_uid',
        username: 'store_idmg',
        email: 'store_idmg@cylinder.internal',
        displayName: 'Storeman IDMG',
        role: 'STOREMAN',
        assignedWarehouse: 'IDMG',
        status: 'ACTIVE',
        isActive: true,
      });
      await setDoc(doc(db, 'users', 'disabled_uid'), {
        uid: 'disabled_uid',
        username: 'disabled1',
        email: 'disabled@cylinder.internal',
        displayName: 'Disabled User',
        role: 'STOREMAN',
        assignedWarehouse: 'IDMG',
        status: 'SUSPENDED',
        isActive: false,
      });
      await setDoc(doc(db, 'cylinders', 'CYL-SAFE-01'), {
        cylinderId: 'CYL-SAFE-01',
        cylinderNumber: 'CYL-SAFE-01',
        gasType: 'OXYGEN',
        cylinderSize: '50L',
        currentWarehouse: 'IDMG',
        currentStatus: 'AVAILABLE',
        safetyHold: false,
        requiresSupervisorReview: false,
      });
      await setDoc(doc(db, 'cylinders', 'CYL-HOLD-01'), {
        cylinderId: 'CYL-HOLD-01',
        cylinderNumber: 'CYL-HOLD-01',
        gasType: 'ACETYLENE',
        cylinderSize: '40L',
        currentWarehouse: 'IDMG',
        currentStatus: 'INSPECTION',
        safetyHold: true,
        safetyHoldReason: 'High risk valve abnormality',
        requiresSupervisorReview: true,
        latestInspectionId: 'INSP-01',
      });
      await setDoc(doc(db, 'cylinders', 'CYL-REPAIR-01'), {
        cylinderId: 'CYL-REPAIR-01',
        cylinderNumber: 'CYL-REPAIR-01',
        gasType: 'ACETYLENE',
        cylinderSize: '40L',
        currentWarehouse: 'IDMG',
        currentStatus: 'DAMAGED',
        safetyHold: true,
        safetyHoldReason: 'Approved for repair dispatch',
        requiresSupervisorReview: true,
        latestInspectionId: 'INSP-REPAIR-01',
        supervisorDecision: 'SEND_TO_REPAIR_OR_VENDOR',
      });
      await setDoc(doc(db, 'cylinders', 'CYL-LBCT-01'), {
        cylinderId: 'CYL-LBCT-01',
        cylinderNumber: 'CYL-LBCT-01',
        gasType: 'NITROGEN',
        cylinderSize: '50L',
        currentWarehouse: 'LBCT',
        currentStatus: 'AVAILABLE',
        safetyHold: false,
      });
      await setDoc(doc(db, 'cylinder_inspections', 'INSP-01'), {
        inspectionId: 'INSP-01',
        cylinderId: 'CYL-HOLD-01',
        cylinderNumber: 'CYL-HOLD-01',
        warehouse: 'IDMG',
        inspectorId: 'store_idmg_uid',
        inspectionMethod: 'LIVE_CAMERA',
        photoStored: false,
        riskLevel: 'HIGH',
        confidenceScore: 88,
        reviewStatus: 'HOLD_ACTIVE',
        supervisorDecision: 'PENDING',
        physicalInspectionVerified: false,
      });
      await setDoc(doc(db, 'cylinder_inspections', 'INSP-REPAIR-01'), {
        inspectionId: 'INSP-REPAIR-01',
        cylinderId: 'CYL-REPAIR-01',
        cylinderNumber: 'CYL-REPAIR-01',
        warehouse: 'IDMG',
        inspectorId: 'store_idmg_uid',
        inspectionMethod: 'LIVE_CAMERA',
        photoStored: false,
        riskLevel: 'CRITICAL',
        confidenceScore: 95,
        reviewStatus: 'CONDEMNED_OR_REPAIR',
        supervisorDecision: 'SEND_TO_REPAIR_OR_VENDOR',
        supervisorDecisionById: 'sup_uid',
        supervisorNotes: 'Valve thread bent, send to vendor for overhaul',
        physicalInspectionVerified: true,
        safetyHoldTriggered: true,
      });
      await setDoc(doc(db, 'audit_logs', 'AUD-01'), {
        logId: 'AUD-01',
        action: 'SYSTEM_INIT',
        performedByUid: 'admin_uid',
        timestamp: '2026-01-01T00:00:00.000Z',
      });
      await setDoc(doc(db, 'app_settings', 'google_drive'), {
        accessToken: 'secret-oauth-token',
      });
      await setDoc(doc(db, 'test', 'connection'), { ok: true });
    });
  });

  it('1. Rejects all unauthenticated Firestore reads and writes', async () => {
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'users', 'admin_uid')));
    await assertFails(getDoc(doc(unauthDb, 'cylinders', 'CYL-SAFE-01')));
    await assertFails(getDocs(collection(unauthDb, 'transactions')));
    await assertFails(getDocs(collection(unauthDb, 'audit_logs')));
    await assertFails(getDoc(doc(unauthDb, 'app_settings', 'google_drive')));
    await assertFails(getDoc(doc(unauthDb, 'cylinder_inspections', 'INSP-01')));
    await assertFails(getDoc(doc(unauthDb, 'test', 'connection')));
    await assertFails(setDoc(doc(unauthDb, 'test', 'connection'), { ok: false }));
  });

  it('2. Blocks suspended/disabled accounts and protects app_settings & audit_logs', async () => {
    const disabledDb = testEnv.authenticatedContext('disabled_uid').firestore();
    await assertFails(getDoc(doc(disabledDb, 'cylinders', 'CYL-SAFE-01')));

    const storeDb = testEnv.authenticatedContext('store_idmg_uid').firestore();
    await assertFails(getDoc(doc(storeDb, 'app_settings', 'google_drive')));
    await assertFails(setDoc(doc(storeDb, 'app_settings', 'google_drive'), { accessToken: 'hacked' }));
    await assertFails(getDoc(doc(storeDb, 'audit_logs', 'AUD-01')));
  });

  it('3. Allows atomic Storeman Live Inspection submission but blocks forged/pre-approved/image payloads', async () => {
    const storeDb = testEnv.authenticatedContext('store_idmg_uid').firestore();

    // Valid atomic live inspection submission (cylinder -> INSPECTION, pending supervisor review)
    await assertSucceeds(
      runTransaction(storeDb, async (tx) => {
        tx.set(doc(storeDb, 'cylinder_inspections', 'INSP-NEW-01'), {
          inspectionId: 'INSP-NEW-01',
          cylinderId: 'CYL-SAFE-01',
          cylinderNumber: 'CYL-SAFE-01',
          warehouse: 'IDMG',
          inspectorId: 'store_idmg_uid',
          inspectionMethod: 'LIVE_CAMERA',
          photoStored: false,
          riskLevel: 'HIGH',
          confidenceScore: 84,
          reviewStatus: 'HOLD_ACTIVE',
          supervisorDecision: 'PENDING',
          physicalInspectionVerified: false,
        });
        tx.update(doc(storeDb, 'cylinders', 'CYL-SAFE-01'), {
          currentStatus: 'INSPECTION',
          status: 'INSPECTION',
          underlyingStatus: 'AVAILABLE',
          latestInspectionId: 'INSP-NEW-01',
          latestInspectionAt: '2026-06-01T00:00:00.000Z',
          latestRiskLevel: 'HIGH',
          requiresSupervisorReview: true,
          updatedAt: '2026-06-01T00:00:00.000Z',
          updatedBy: 'store_idmg@cylinder.internal',
        });
      })
    );

    // Storeman trying to forge pre-cleared inspection or store photoUrl MUST FAIL
    await assertFails(
      setDoc(doc(storeDb, 'cylinder_inspections', 'INSP-FAKE'), {
        inspectionId: 'INSP-FAKE',
        cylinderId: 'CYL-SAFE-01',
        cylinderNumber: 'CYL-SAFE-01',
        warehouse: 'IDMG',
        inspectorId: 'store_idmg_uid',
        inspectionMethod: 'LIVE_CAMERA',
        photoStored: false,
        photoUrl: 'data:image/png;base64,AAAA',
        riskLevel: 'LOW',
        confidenceScore: 99,
        reviewStatus: 'SUPERVISOR_CLEARED',
        supervisorDecision: 'CLEARED_FOR_SERVICE',
        physicalInspectionVerified: true,
      })
    );
  });

  it('4. Blocks Storeman from setting/clearing Safety HOLD or making supervisor decisions', async () => {
    const storeDb = testEnv.authenticatedContext('store_idmg_uid').firestore();

    // Storeman cannot clear Safety HOLD
    await assertFails(
      updateDoc(doc(storeDb, 'cylinders', 'CYL-HOLD-01'), {
        safetyHold: false,
        currentStatus: 'AVAILABLE',
      })
    );

    // Storeman cannot directly set Safety HOLD
    await assertFails(
      updateDoc(doc(storeDb, 'cylinders', 'CYL-SAFE-01'), {
        safetyHold: true,
      })
    );

    // Storeman cannot approve inspection
    await assertFails(
      updateDoc(doc(storeDb, 'cylinder_inspections', 'INSP-01'), {
        reviewStatus: 'SUPERVISOR_CLEARED',
        supervisorDecision: 'CLEARED_FOR_SERVICE',
        supervisorDecisionById: 'store_idmg_uid',
        supervisorNotes: 'Attempting unauthorized release',
        physicalInspectionVerified: true,
        safetyHoldTriggered: false,
      })
    );

    // Cross-warehouse edit denied
    await assertFails(
      updateDoc(doc(storeDb, 'cylinders', 'CYL-LBCT-01'), {
        notes: 'Unauthorized cross-warehouse edit',
      })
    );
  });

  it('5. Enforces Supervisor physical verification, mandatory notes, atomic sync, and finalized immutability', async () => {
    const supDb = testEnv.authenticatedContext('sup_uid').firestore();

    // Missing physicalInspectionVerified -> MUST FAIL
    await assertFails(
      runTransaction(supDb, async (tx) => {
        tx.update(doc(supDb, 'cylinder_inspections', 'INSP-01'), {
          reviewStatus: 'SUPERVISOR_CLEARED',
          supervisorDecision: 'CLEARED_FOR_SERVICE',
          supervisorDecisionById: 'sup_uid',
          supervisorNotes: 'Checked visually',
          physicalInspectionVerified: false,
          safetyHoldTriggered: false,
        });
        tx.update(doc(supDb, 'cylinders', 'CYL-HOLD-01'), {
          currentStatus: 'AVAILABLE',
          status: 'AVAILABLE',
          safetyHold: false,
          safetyHoldReason: null,
          safetyHoldTriggeredAt: null,
          requiresSupervisorReview: false,
          supervisorDecision: 'CLEARED_FOR_SERVICE',
          underlyingStatus: null,
          updatedAt: '2026-06-01T00:00:00.000Z',
          updatedBy: 'sup1@cylinder.internal',
        });
      })
    );

    // Valid atomic Supervisor decision -> MUST SUCCEED
    await assertSucceeds(
      runTransaction(supDb, async (tx) => {
        tx.update(doc(supDb, 'cylinder_inspections', 'INSP-01'), {
          inspectionMethod: 'LIVE_CAMERA',
          photoStored: false,
          reviewStatus: 'SUPERVISOR_CLEARED',
          supervisorDecision: 'CLEARED_FOR_SERVICE',
          supervisorDecisionBy: 'Supervisor IDMG',
          supervisorDecisionById: 'sup_uid',
          supervisorDecisionAt: '2026-06-01T01:00:00.000Z',
          supervisorNotes: 'Physical valve & body inspection passed soap test.',
          physicalInspectionVerified: true,
          safetyHoldTriggered: false,
          updatedAt: '2026-06-01T01:00:00.000Z',
        });
        tx.update(doc(supDb, 'cylinders', 'CYL-HOLD-01'), {
          currentStatus: 'AVAILABLE',
          status: 'AVAILABLE',
          safetyHold: false,
          safetyHoldReason: null,
          safetyHoldTriggeredAt: null,
          requiresSupervisorReview: false,
          supervisorDecision: 'CLEARED_FOR_SERVICE',
          underlyingStatus: null,
          updatedAt: '2026-06-01T01:00:00.000Z',
          updatedBy: 'sup1@cylinder.internal',
        });
      })
    );

    // Modifying finalized inspection MUST FAIL
    await assertFails(
      updateDoc(doc(supDb, 'cylinder_inspections', 'INSP-01'), {
        supervisorNotes: 'Tampering finalized record',
      })
    );
    await assertFails(deleteDoc(doc(supDb, 'cylinder_inspections', 'INSP-01')));
  });

  it('6. Blocks ISSUE/TRANSFER/RTV on HOLD cylinders and enforces HOLD preservation during authorized repair dispatch', async () => {
    const storeDb = testEnv.authenticatedContext('store_idmg_uid').firestore();
    const supDb = testEnv.authenticatedContext('sup_uid').firestore();

    // ISSUE on held cylinder MUST FAIL
    await assertFails(
      setDoc(doc(storeDb, 'transactions', 'TRX-BYPASS-01'), {
        transactionId: 'TRX-BYPASS-01',
        transactionType: 'ISSUE',
        cylinderId: 'CYL-HOLD-01',
        cylinderNumber: 'CYL-HOLD-01',
        performedByUid: 'store_idmg_uid',
      })
    );

    // Repair dispatch that attempts to clear safetyHold MUST FAIL
    await assertFails(
      runTransaction(supDb, async (tx) => {
        tx.update(doc(supDb, 'cylinders', 'CYL-REPAIR-01'), {
          currentStatus: 'RETURNED_TO_VENDOR',
          status: 'RETURNED_TO_VENDOR',
          safetyHold: false,
          requiresSupervisorReview: false,
          returnDocumentNumber: 'SJ-RPR-BAD',
          lastMovementDate: '2026-06-01T02:00:00.000Z',
          updatedAt: '2026-06-01T02:00:00.000Z',
          updatedBy: 'sup1@cylinder.internal',
        });
      })
    );

    // Authorized Supervisor repair dispatch preserving safetyHold=true MUST SUCCEED
    await assertSucceeds(
      runTransaction(supDb, async (tx) => {
        tx.update(doc(supDb, 'cylinders', 'CYL-REPAIR-01'), {
          currentStatus: 'RETURNED_TO_VENDOR',
          status: 'RETURNED_TO_VENDOR',
          returnToVendorId: 'VND-SAMATOR',
          returnToVendorDate: '2026-06-01T02:00:00.000Z',
          returnDocumentNumber: 'SJ-RPR-001',
          safetyHold: true,
          requiresSupervisorReview: true,
          lastMovementDate: '2026-06-01T02:00:00.000Z',
          updatedAt: '2026-06-01T02:00:00.000Z',
          updatedBy: 'sup1@cylinder.internal',
        });
        tx.set(doc(supDb, 'transactions', 'TRX-RPR-001'), {
          transactionId: 'TRX-RPR-001',
          transactionType: 'RETURN_TO_VENDOR',
          cylinderId: 'CYL-REPAIR-01',
          cylinderNumber: 'CYL-REPAIR-01',
          performedByUid: 'sup_uid',
        });
      })
    );
  });

  it('7. Enforces audit_logs immutability, prevents role escalation, and scopes isolated test diagnostics', async () => {
    const storeDb = testEnv.authenticatedContext('store_idmg_uid').firestore();
    const adminDb = testEnv.authenticatedContext('admin_uid').firestore();

    await assertFails(updateDoc(doc(storeDb, 'users', 'store_idmg_uid'), { role: 'ADMIN' }));
    await assertFails(
      setDoc(doc(storeDb, 'audit_logs', 'AUD-SPOOF'), {
        logId: 'AUD-SPOOF',
        action: 'FAKE',
        performedByUid: 'admin_uid',
        timestamp: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(updateDoc(doc(adminDb, 'audit_logs', 'AUD-01'), { action: 'TAMPERED' }));
    await assertFails(deleteDoc(doc(adminDb, 'audit_logs', 'AUD-01')));

    // Isolated diagnostic document write allowed for own uid, denied for another uid
    await assertSucceeds(setDoc(doc(storeDb, 'test', 'diag_store_idmg_uid'), { ok: true }));
    await assertFails(setDoc(doc(storeDb, 'test', 'diag_admin_uid'), { ok: true }));

    // Warehouse-scoped inspection query succeeds
    await assertSucceeds(
      getDocs(query(collection(storeDb, 'cylinder_inspections'), where('warehouse', '==', 'IDMG')))
    );
  });
});
