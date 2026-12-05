export type Warehouse = 'IDMG' | 'LBCT' | 'SPCT';

export type UserRole = 'ADMIN' | 'STOREMAN' | 'SUPERVISOR';

export type CylinderStatus =
  | 'AVAILABLE'
  | 'IN_USE'
  | 'EMPTY'
  | 'TRANSFER'
  | 'VENDOR'
  | 'RETURNED'
  | 'RETURNED_TO_VENDOR'
  | 'DAMAGED'
  | 'LOST'
  | 'RETIRED'
  | 'INSPECTION'
  | 'SCRAP'
  | 'MAINTENANCE';

export type ReturnCondition = 'EMPTY' | 'GOOD' | 'DAMAGED' | 'NEED_INSPECTION';

export type TransactionType =
  | 'RECEIVE'
  | 'ISSUE'
  | 'RETURN'
  | 'RETURN_TO_VENDOR'
  | 'TRANSFER'
  | 'RECEIVE_TRANSFER'
  | 'ADJUSTMENT';

export type AgingCategory = 'NORMAL' | 'MONITOR' | 'WARNING' | 'OVERDUE';

export type TransferStatus = 'PENDING' | 'IN_TRANSIT' | 'RECEIVED' | 'COMPLETED' | 'CANCELLED';

export type UserAccountStatus = 'PENDING_EMAIL_VERIFICATION' | 'PENDING_APPROVAL' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'update'
  | 'delete'
  | 'export'
  | 'approve'
  | 'cancel'
  | 'manage';

export interface MenuDefinition {
  id: string;
  label: string;
  category: 'OVERVIEW' | 'INVENTORY' | 'TRANSACTIONS' | 'MANAGEMENT' | 'REPORTS' | 'SYSTEM';
  availableActions: PermissionAction[];
}

export type UserPermissions = Record<string, PermissionAction[]>;

/**
 * 1. User Entity
 */
export interface UserProfile {
  uid: string;
  username?: string;
  email: string;
  displayName: string;
  employeeNumber?: string;
  role: UserRole;
  assignedWarehouse: Warehouse | 'ALL';
  status: UserAccountStatus;
  emailVerified: boolean;
  isActive?: boolean;
  allowModuleSelection?: boolean; // Hak Akses Pilihan Modul (Warehouse Hub Landing). Jika false/tidak aktif, setelah login langsung masuk Cylinder Management tanpa pilihan modul.
  permissions?: UserPermissions;
  requirePasswordChange?: boolean;
  passwordHash?: string;
  passwordSalt?: string;
  createdAt: string;
  createdBy?: string;
  createdByUid?: string;
  updatedAt?: string;
  updatedBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  lastLoginAt?: string | null;
  rejectedReason?: string;
  activeDeviceType?: 'WEB' | 'ANDROID' | null;
  activeSessionId?: string | null;
  lastSessionActiveAt?: string | null;
}

/**
 * 2. Warehouse Entity
 */
export interface WarehouseModel {
  warehouseCode: Warehouse;
  name: string;
  picName: string;
  phone?: string;
  address?: string;
  isActive: boolean;
  createdAt: string;
}

export type VendorType = 'GAS SUPPLIER' | 'CYLINDER SUPPLIER' | 'REFILL SERVICE' | 'OTHER';
export type VendorStatus = 'ACTIVE' | 'INACTIVE';

/**
 * 3. Vendor Entity
 */
export interface VendorModel {
  vendorId: string;
  vendorCode?: string;
  vendorName: string;
  vendorType?: VendorType;
  contactPerson: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  status?: VendorStatus;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

/**
 * 3.1. Department Entity
 */
export interface DepartmentModel {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  headName?: string;
  phone?: string;
  email?: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
}

/**
 * 4. Cylinder Entity (Master Data)
 */
export interface Cylinder {
  id?: string;
  cylinderId: string;
  cylinderNumber: string;
  gasType: string;
  cylinderSize: string;
  vendorId?: string | null;
  currentWarehouse: Warehouse | null;
  currentStatus: CylinderStatus;
  holdingStartDate: string;
  lastMovementDate: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  currentPIC?: string | null;
  currentEquipment?: string | null;
  currentDepartment?: string | null;
  currentPurpose?: string | null;
  condition?: ReturnCondition;
  locationDetail?: string;
  currentLocationDetail?: string;
  qrCodeData?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;

  // Serial Number / SN Tabung
  serialNumber?: string | null;
  snNumber?: string | null;
  barcode?: string | null;
  documentNumber?: string | null;

  // Compatibility aliases & Return to Vendor fields
  status: CylinderStatus;
  capacity?: string;
  currentUser?: string | null;
  statusChangedAt?: string;
  vendorName?: string | null;
  returnToVendorId?: string | null;
  returnToVendorDate?: string | null;
  returnDocumentNumber?: string | null;
  PIC?: string | null;
  equipment?: string | null;
  currentHolder?: string | null;
  assignedUser?: string | null;
  underlyingStatus?: CylinderStatus | null;

  // Real-Time AI Safety Inspection & Safety HOLD metadata (No photo storage)
  safetyHold?: boolean;
  safetyHoldReason?: string | null;
  safetyHoldTriggeredAt?: string | null;
  latestInspectionId?: string | null;
  latestInspectionAt?: string | null;
  latestRiskLevel?: InspectionRiskLevel | null;
  requiresSupervisorReview?: boolean;
}

/**
 * 5. Transaction Entity (Immutable Ledger)
 */
export interface Transaction {
  id?: string;
  transactionId: string;
  transactionType: TransactionType;
  cylinderId: string;
  cylinderNumber: string;
  serialNumber?: string | null;
  snNumber?: string | null;
  fromWarehouse?: Warehouse | null;
  toWarehouse?: Warehouse | null;
  vendorId?: string | null;
  destinationVendorId?: string | null;
  returnDocumentNumber?: string | null;
  deliveryNoteNumber?: string | null;
  PIC?: string;
  equipment?: string;
  department?: string;
  purpose?: string;
  documentNumber?: string;
  condition?: ReturnCondition;
  transactionDate: string;
  previousStatus?: CylinderStatus;
  newStatus: CylinderStatus | 'CANCELLED';
  notes?: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  createdBy: string;
  createdAt: string;

  // Batch / Reconciliation quantity support
  quantity?: number;

  // Compatibility aliases
  transactionNumber?: string;
  sourceWarehouse?: Warehouse | null;
  destinationWarehouse?: Warehouse | null;
  usedBy?: string;
  locationDetail?: string;
  vendorName?: string;
  referenceDocNumber?: string;
  performedBy?: string;
  performedByUid?: string;
  timestamp: string;
  issueTransactionId?: string;

  // Cancellation tracking metadata (backward-compatible optional fields)
  isCancellation?: boolean;
  cancelledActivity?: 'TRANSFER' | 'RECEIVE' | 'RETURN_TO_VENDOR' | 'ISSUE' | 'RETURN' | 'OTHER';
  cancelReason?: string;
}

/**
 * 6. Cylinder History Entity
 */
export interface CylinderHistory {
  historyId: string;
  cylinderId: string;
  cylinderNumber: string;
  transactionId: string;
  transactionType: string;
  issueTransactionId?: string;
  previousState: Record<string, any>;
  newState: Record<string, any>;
  recordedAt: string;
  recordedBy: string;
}

/**
 * 7. Attachment Entity
 */
export interface Attachment {
  attachmentId: string;
  entityType: 'CYLINDER' | 'TRANSACTION';
  entityId: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSize?: number;
  description?: string;
  uploadedBy: string;
  uploadedAt: string;
}

/**
 * 8. Audit Log Entity
 */
export interface AuditLog {
  id?: string;
  logId: string;
  action: string;
  entityType?: string;
  entityId?: string;
  details?: Record<string, any>;
  performedBy?: string;
  performedByUid?: string;
  timestamp: string;
  userId?: string;
  userName?: string;
  role?: string;
  module?: string;
  recordId?: string;
  oldValue?: any;
  newValue?: any;
  deviceInfo?: string;
}

/**
 * 9. Transfer Entity (Inter-Warehouse Movement)
 */
export interface TransferRecord {
  id?: string;
  transferId: string;
  cylinderId: string;
  cylinderNumber: string;
  gasType?: string;
  cylinderSize?: string;
  sourceWarehouse: Warehouse;
  destinationWarehouse: Warehouse;
  transferDate: string;
  documentNumber: string;
  sender: string;
  receiver?: string;
  driverName?: string;
  vehicleNumber?: string;
  status: TransferStatus;
  notes?: string;
  receivedAt?: string;
  receivedBy?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
  photoUrl?: string | null;
  photoMetadataId?: string | null;
  photoStoragePath?: string | null;
  receivePhotoUrl?: string | null;
  receivePhotoMetadataId?: string | null;
  receivePhotoStoragePath?: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  previousStatus?: CylinderStatus;
}

/**
 * 10. Photo Metadata Entity (Firebase Storage + Firestore Reference)
 * Metadata stored in Firestore, binary image stored in Firebase Storage.
 */
export type PhotoType = 'CYLINDER_MASTER' | 'RECEIVE' | 'ISSUE' | 'RETURN' | 'TRANSFER' | 'RECONCILIATION' | 'DAMAGED';

export interface CylinderPhotoMetadata {
  id?: string;
  photoId: string;
  fileName: string;
  originalFileName: string;
  storagePath?: string;
  downloadUrl: string;
  driveFileId?: string;
  driveViewUrl?: string;
  folderCategory?: string;
  cylinderId: string;
  cylinderNumber: string;
  transactionId?: string | null;
  uploadedBy: string;
  uploadedByUid?: string;
  uploadedAt: string;
  photoType: PhotoType;
  fileSizeBytes: number;
  contentType: string;
  notes?: string;
}

/**
 * Aging calculation helper based on holdingStartDate as primary basis:
 * Formula: AGING DAYS = TODAY - holdingStartDate
 * Categories:
 * 0–30 = NORMAL
 * 31–60 = MONITOR
 * 61–90 = WARNING
 * >90 = OVERDUE
 * Alerts:
 * Will reach 90 days within 7 days (days >= 83 && days <= 90, remaining: 90 - days)
 */
export function calculateAging(startDate: string | Date | undefined): {
  days: number;
  category: AgingCategory;
  label: string;
  badgeClass: string;
  borderClass: string;
  willReach90Soon: boolean;
  remainingDaysTo90: number;
  isOverdue: boolean;
} {
  if (!startDate) {
    return {
      days: 0,
      category: 'NORMAL',
      label: '0 hari (NORMAL)',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
      borderClass: 'border-emerald-500',
      willReach90Soon: false,
      remainingDaysTo90: 90,
      isOverdue: false,
    };
  }

  const dateObj = typeof startDate === 'string' ? new Date(startDate) : startDate;
  const now = new Date();
  const diffTime = Math.max(0, now.getTime() - dateObj.getTime());
  const days = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  const willReach90Soon = days >= 83 && days <= 90;
  const remainingDaysTo90 = Math.max(0, 90 - days);
  const isOverdue = days > 90;

  if (days <= 30) {
    return {
      days,
      category: 'NORMAL',
      label: `${days} hari (NORMAL)`,
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
      borderClass: 'border-emerald-500',
      willReach90Soon,
      remainingDaysTo90,
      isOverdue,
    };
  } else if (days <= 60) {
    return {
      days,
      category: 'MONITOR',
      label: `${days} hari (MONITOR)`,
      badgeClass: 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-700',
      borderClass: 'border-blue-500',
      willReach90Soon,
      remainingDaysTo90,
      isOverdue,
    };
  } else if (days <= 90) {
    return {
      days,
      category: 'WARNING',
      label: `${days} hari (WARNING)`,
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
      borderClass: 'border-amber-500',
      willReach90Soon,
      remainingDaysTo90,
      isOverdue,
    };
  } else {
    return {
      days,
      category: 'OVERDUE',
      label: `${days} hari (>90 HARI OVERDUE)`,
      badgeClass: 'bg-red-950 text-red-200 border-red-600 font-bold',
      borderClass: 'border-red-500',
      willReach90Soon: false,
      remainingDaysTo90: 0,
      isOverdue: true,
    };
  }
}

/**
 * Returns calculated aging using holdingStartDate as the primary standard
 */
export function getCylinderAging(cylinder: {
  holdingStartDate?: string;
  statusChangedAt?: string;
  createdAt?: string;
}) {
  const baseDate = cylinder.holdingStartDate || cylinder.statusChangedAt || cylinder.createdAt;
  return calculateAging(baseDate);
}

/**
 * 7. Vendor Reconciliation Summary & Analytics Model
 */
export interface VendorReconciliationSummary {
  vendorId: string;
  vendorName: string;
  totalReceived: number;
  totalReturned: number;
  outstandingCylinders: number;
  breakdown: {
    warehouses: {
      IDMG: number;
      LBCT: number;
      SPCT: number;
    };
    statuses: {
      inUse: number;
      transfer: number;
      damaged: number;
      available: number;
      empty?: number;
      other: number;
    };
    overdueAbove90: number;
    warning61to90: number;
    monitor31to60: number;
    normal0to30: number;
    willReach90Soon: number;
  };
}

/**
 * 8. Notification System Types & Entities
 */
export type NotificationType =
  | 'AGING_OVER_90'
  | 'AGING_APPROACHING_90'
  | 'TRANSFER_PENDING'
  | 'CYLINDER_DAMAGED'
  | 'DATA_ANOMALY'
  | 'PENDING_APPROVAL'
  | 'SAFETY_HOLD'
  | 'INSPECTION_REVIEW_REQUIRED';

export type NotificationSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export type NotificationStatus = 'UNREAD' | 'READ';

export interface NotificationItem {
  id?: string;
  notificationId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  cylinderId?: string;
  cylinderNumber?: string;
  transferId?: string;
  message: string;
  createdAt: string;
  readAt?: string | null;
  recipient?: string; // role or userId or 'ALL'
  status: NotificationStatus;
  module?: string;
}

export type VendorReturnStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'DISPATCHED'
  | 'RECEIVED_BY_VENDOR'
  | 'CANCELLED';

export interface VendorReturnItem {
  cylinderNumber: string;
  gasType: string;
  size: string;
  vendorId?: string | null;
  vendorName?: string | null;
  currentWarehouse: Warehouse;
  previousStatus: CylinderStatus;
  condition: ReturnCondition;
  returnTransactionRef?: string;
  issueTransactionRef?: string;
  notes?: string;
}

export interface VendorReturnDocument {
  id: string;
  documentNumber: string;
  plannedReturnDate: string;
  vendorId: string;
  vendorName: string;
  sourceWarehouse: Warehouse;
  purpose: string;
  deliveryNoteNumber?: string;
  status: VendorReturnStatus;
  notes?: string;
  cylinders: VendorReturnItem[];
  
  // Audit & Workflow timestamps & users
  createdBy: string;
  createdByName: string;
  createdAt: string;

  submittedAt?: string | null;
  submittedBy?: string | null;
  submittedByName?: string | null;

  approvedAt?: string | null;
  approvedBy?: string | null;
  approvedByName?: string | null;
  approvalNotes?: string | null;

  rejectedAt?: string | null;
  rejectedBy?: string | null;
  rejectedByName?: string | null;
  rejectionReason?: string | null;

  dispatchedAt?: string | null;
  dispatchedBy?: string | null;
  dispatchedByName?: string | null;
  deliveryOfficer?: string | null;

  receivedAt?: string | null;
  receivedByVendor?: string | null;
  vendorReceiverName?: string | null;
  vendorReceiverTitle?: string | null;
  vendorReceiptRef?: string | null;

  photoUrl?: string | null;
}

/**
 * Helper to robustly check if a status string represents RETURNED_TO_VENDOR
 * regardless of spacing, casing, or hyphens/underscores (e.g., 'RETURNED_TO_VENDOR', 'RETURNED TO VENDOR').
 */
export const isReturnedToVendorStatus = (statusStr?: string): boolean => {
  if (!statusStr) return false;
  const clean = statusStr.trim().toUpperCase().replace(/[\s-_]/g, '');
  return clean === 'RETURNEDTOVENDOR';
};

export const isCylinderReturnedToVendor = (c: Cylinder): boolean => {
  return (
    isReturnedToVendorStatus(c.status) ||
    isReturnedToVendorStatus(c.currentStatus)
  );
};

export const isValidForStockOnHand = (c: Cylinder): boolean => {
  if (isCylinderReturnedToVendor(c)) return false;
  const st = (c.status || c.currentStatus || '').trim().toUpperCase();
  if (st === 'CANCELLED' || st === 'DELETED' || st === 'LOST' || st === 'RETIRED') return false;
  if (!c.currentWarehouse) return false;
  const wh = c.currentWarehouse.trim().toUpperCase();
  return wh === 'IDMG' || wh === 'LBCT' || wh === 'SPCT';
};

export interface CylinderSizeModel {
  sizeId: string;
  sizeName: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
}

/**
 * 12. Inventory Module (Sparepart Master & Stock)
 */
export interface InventorySparepart {
  stockCode: string;
  partNumber?: string;
  oemPartNumber?: string;
  description: string;
  brand?: string;
  uom: string;
  barcodeValue?: string;
  authorizedWarehouses?: Warehouse[];
  minStockLevel?: number;
  isActive: boolean;
  notes?: string;
  createdAt: string;
  createdBy?: string;
  createdByUid?: string;
  updatedAt?: string;
  updatedBy?: string;
  updatedByUid?: string;
}

export type InventoryTransactionType = 'GOODS_RECEIPT' | 'ISSUE' | 'WAREHOUSE_TRANSFER';

export interface InventoryTransaction {
  transactionId: string;
  documentNumber: string;
  transactionType: InventoryTransactionType;
  stockCode: string;
  sparepartDescription?: string;
  quantity: number;
  sourceWarehouse?: Warehouse | null;
  destinationWarehouse?: Warehouse | null;
  referenceDoc?: string;
  notes?: string;
  performedBy: string;
  performedByUid: string;
  transactionDate: string;
  createdAt: string;
  idempotencyKey?: string;
}

export interface InventoryBalance {
  id: string; // `${stockCode}_${warehouse}`
  stockCode: string;
  warehouse: Warehouse;
  quantity: number;
  updatedAt: string;
  updatedBy: string;
}

export type InventoryUnitStatus = 'IN_STOCK' | 'ISSUED' | 'TRANSIT' | 'RETIRED';

export interface InventoryUnit {
  unitId: string;
  stockCode: string;
  warehouse: Warehouse;
  partNumber?: string;
  mnemonic?: string;
  description: string;
  receivedAt: string;
  purchaseOrderNumber: string;
  binLocation: string;
  receiptTransactionId: string;
  unitStatus: InventoryUnitStatus;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
}

/**
 * 13. Real-Time AI Cylinder Safety Inspection (No Permanent Photo Storage)
 */
export type InspectionAreaKey =
  | 'FRONT_BODY'
  | 'LEFT_BODY'
  | 'RIGHT_BODY'
  | 'REAR_BODY'
  | 'VALVE'
  | 'SHOULDER_AND_MARKINGS';

export type InspectionCategoryKey =
  | 'CORROSION'
  | 'PHYSICAL_DAMAGE'
  | 'VALVE'
  | 'IDENTIFICATION'
  | 'GENERAL_CONDITION';

export type InspectionFindingStatus = 'DETECTED' | 'NOT_DETECTED' | 'NOT_ASSESSABLE';

export type InspectionRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type InspectionRecommendation =
  | 'REQUIRES_SUPERVISOR_REVIEW'
  | 'SUPERVISOR_HOLD_REQUIRED'
  | 'REPOSITION_OR_IMPROVE_LIGHTING'
  | 'PHYSICAL_INSPECTION_REQUIRED';

export type InspectionReviewStatus =
  | 'SUBMITTED'
  | 'PENDING_SUPERVISOR_REVIEW'
  | 'HOLD_ACTIVE'
  | 'SUPERVISOR_CLEARED'
  | 'CONDEMNED_OR_REPAIR';

export type SupervisorDecision =
  | 'PENDING'
  | 'CLEARED_FOR_SERVICE'
  | 'KEEP_ON_HOLD'
  | 'SEND_TO_REPAIR_OR_VENDOR'
  | 'QUARANTINE_DAMAGED';

export interface InspectionCategoryFinding {
  category: InspectionCategoryKey;
  label: string;
  status: InspectionFindingStatus;
  severity: InspectionRiskLevel;
  confidence: number; // 0..100
  summary: string;
  details: string[];
  areasObserved: InspectionAreaKey[];
}

export interface InspectionAreaCoverage {
  area: InspectionAreaKey;
  label: string;
  assessed: boolean;
  qualityOk: boolean;
  lightingOrAngleNote?: string;
  lastUpdatedAt?: string;
}

export interface LiveInspectionUsage {
  framesSent: number;
  framesSkippedDuplicate: number;
  promptTokens: number;
  responseTokens: number;
  totalTokens: number;
  sessionDurationSec: number;
  estimatedCostUsd: number;
}

export interface InspectionAuditTrailEntry {
  timestamp: string;
  action: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  notes?: string;
}

export interface CylinderInspection {
  id?: string;
  inspectionId: string;
  cylinderId: string;
  cylinderNumber: string;
  gasType?: string;
  cylinderSize?: string;
  warehouse?: Warehouse | null;
  inspectorId: string;
  inspectorName: string;
  inspectorEmail?: string;
  inspectorRole: UserRole;
  inspectionTimestamp: string;
  inspectionMethod: 'LIVE_CAMERA';
  photoStored: false;
  findings: Record<InspectionCategoryKey, InspectionCategoryFinding>;
  areaCoverage: Record<InspectionAreaKey, InspectionAreaCoverage>;
  completionPercentage: number;
  riskLevel: InspectionRiskLevel;
  confidenceScore: number;
  aiRecommendation: InspectionRecommendation;
  aiSummary: string;
  cameraGuidance?: string | null;
  reviewStatus: InspectionReviewStatus;
  safetyHoldTriggered: boolean;
  safetyHoldReason?: string | null;
  supervisorDecision?: SupervisorDecision;
  supervisorDecisionBy?: string | null;
  supervisorDecisionById?: string | null;
  supervisorDecisionAt?: string | null;
  supervisorNotes?: string | null;
  physicalInspectionVerified?: boolean;
  usageMetrics?: LiveInspectionUsage;
  auditTrail: InspectionAuditTrailEntry[];
  createdAt: string;
  updatedAt: string;
}




