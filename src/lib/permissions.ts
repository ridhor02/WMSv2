import {
  MenuDefinition,
  PermissionAction,
  UserPermissions,
  UserProfile,
  UserRole,
  Warehouse,
} from '../types';

/**
 * Actual Menu Definitions in Cylinder Inventory & Tracking System
 */
export const APP_MENU_DEFINITIONS: MenuDefinition[] = [
  {
    id: 'MODULE_SELECTION',
    label: 'Pilihan Modul (Warehouse Hub Landing)',
    category: 'OVERVIEW',
    availableActions: ['view'],
  },
  {
    id: 'DASHBOARD',
    label: 'Management Dashboard',
    category: 'OVERVIEW',
    availableActions: ['view', 'export'],
  },
  {
    id: 'CYLINDER_MASTER',
    label: 'Cylinder Master (Master Tabung)',
    category: 'INVENTORY',
    availableActions: ['view', 'create', 'update', 'delete', 'export'],
  },
  {
    id: 'STOCK_ON_HAND',
    label: 'Stock On Hand (SOH Matrix)',
    category: 'INVENTORY',
    availableActions: ['view', 'export'],
  },
  {
    id: 'AGING',
    label: 'Aging Monitoring (Monitoring 90 Hari & 5-Konsep)',
    category: 'INVENTORY',
    availableActions: ['view', 'export'],
  },
  {
    id: 'LIVE_INSPECTION',
    label: 'Live AI Safety Inspection (Kamera Real-Time)',
    category: 'INVENTORY',
    availableActions: ['view', 'create', 'approve', 'export'],
  },
  {
    id: 'RECEIVE_MODAL',
    label: 'Transaksi Masuk (Receive from Vendor)',
    category: 'TRANSACTIONS',
    availableActions: ['view', 'create', 'cancel'],
  },
  {
    id: 'ISSUE_MODAL',
    label: 'Transaksi Keluar (Transaction Issue)',
    category: 'TRANSACTIONS',
    availableActions: ['view', 'create', 'cancel'],
  },
  {
    id: 'RETURN_MODAL',
    label: 'Transaksi Pengembalian (Transaction Return)',
    category: 'TRANSACTIONS',
    availableActions: ['view', 'create', 'cancel'],
  },
  {
    id: 'TRANSFER_MODAL',
    label: 'Transfer Antarwarehouse (Transfer Warehouse)',
    category: 'TRANSACTIONS',
    availableActions: ['view', 'create', 'update', 'approve', 'cancel'],
  },
  {
    id: 'RETURN_VENDOR_MODAL',
    label: 'Pengembalian ke Vendor (Return to Vendor)',
    category: 'TRANSACTIONS',
    availableActions: ['view', 'create', 'approve', 'cancel', 'export'],
  },
  {
    id: 'MASTER_VENDOR',
    label: 'Master Vendor',
    category: 'MANAGEMENT',
    availableActions: ['view', 'create', 'update', 'delete'],
  },
  {
    id: 'MASTER_WAREHOUSE',
    label: 'Master Warehouse',
    category: 'MANAGEMENT',
    availableActions: ['view', 'create', 'update', 'delete'],
  },
  {
    id: 'MASTER_DEPARTMENT',
    label: 'Master Departemen / Divisi',
    category: 'MANAGEMENT',
    availableActions: ['view', 'create', 'update', 'delete'],
  },
  {
    id: 'MASTER_CYLINDER_SIZE',
    label: 'Master Ukuran Tabung',
    category: 'MANAGEMENT',
    availableActions: ['view', 'create', 'update', 'delete'],
  },
  {
    id: 'RECONCILIATION',
    label: 'Rekonsiliasi Vendor (Vendor Reconciliation)',
    category: 'MANAGEMENT',
    availableActions: ['view', 'export', 'approve'],
  },
  {
    id: 'VENDOR_RETURN_APPROVAL',
    label: 'Vendor Return & Approval Workflow',
    category: 'MANAGEMENT',
    availableActions: ['view', 'approve', 'cancel'],
  },
  {
    id: 'MSDS_MANAGEMENT',
    label: 'Dokumen MSDS (Material Safety Data Sheet)',
    category: 'MANAGEMENT',
    availableActions: ['view', 'create', 'delete'],
  },
  {
    id: 'TRANSACTION_REPORTS',
    label: 'Transaction Reports (Laporan Transaksi Excel/PDF)',
    category: 'REPORTS',
    availableActions: ['view', 'export'],
  },
  {
    id: 'VENDOR_RETURN_REPORTS',
    label: 'Vendor Return Reports (Laporan Pengembalian Vendor)',
    category: 'REPORTS',
    availableActions: ['view', 'export'],
  },
  {
    id: 'REPORTS',
    label: 'Reports & Analytics (Laporan Operasional & Analitik)',
    category: 'REPORTS',
    availableActions: ['view', 'export'],
  },
  {
    id: 'NOTIFICATIONS',
    label: 'Notifikasi & Alert System',
    category: 'SYSTEM',
    availableActions: ['view'],
  },
  {
    id: 'AUDIT',
    label: 'Audit Trail',
    category: 'SYSTEM',
    availableActions: ['view', 'export'],
  },
  {
    id: 'USER_MANAGEMENT',
    label: 'Management User (Manajemen Pengguna & Akses)',
    category: 'SYSTEM',
    availableActions: ['view', 'create', 'update', 'delete', 'manage'],
  },
  {
    id: 'DATABASE_MAINTENANCE',
    label: 'Maintenance Database (Reset Data Operasional)',
    category: 'SYSTEM',
    availableActions: ['view', 'manage'],
  },
  {
    id: 'SETTINGS',
    label: 'Settings & Profile (Pengaturan Sistem)',
    category: 'SYSTEM',
    availableActions: ['view', 'update', 'manage'],
  },
];

/**
 * Returns default permissions based on role
 */
export function getDefaultPermissionsForRole(role: UserRole): UserPermissions {
  if (role === 'ADMIN') {
    const allPerms: UserPermissions = {};
    APP_MENU_DEFINITIONS.forEach((menu) => {
      allPerms[menu.id] = [...menu.availableActions];
    });
    return allPerms;
  }

  if (role === 'SUPERVISOR') {
    return {
      MODULE_SELECTION: ['view'],
      DASHBOARD: ['view', 'export'],
      CYLINDER_MASTER: ['view', 'create', 'update', 'export'],
      STOCK_ON_HAND: ['view', 'export'],
      AGING: ['view', 'export'],
      LIVE_INSPECTION: ['view', 'create', 'approve', 'export'],
      RECEIVE_MODAL: ['view'],
      ISSUE_MODAL: ['view'],
      RETURN_MODAL: ['view'],
      TRANSFER_MODAL: ['view', 'approve', 'cancel'],
      RETURN_VENDOR_MODAL: ['view', 'export'],
      MASTER_VENDOR: ['view'],
      MASTER_WAREHOUSE: ['view'],
      MASTER_DEPARTMENT: ['view'],
      MASTER_CYLINDER_SIZE: ['view'],
      RECONCILIATION: ['view', 'export', 'approve'],
      VENDOR_RETURN_APPROVAL: ['view', 'approve', 'cancel'],
      MSDS_MANAGEMENT: ['view'],
      TRANSACTION_REPORTS: ['view', 'export'],
      VENDOR_RETURN_REPORTS: ['view', 'export'],
      REPORTS: ['view', 'export'],
      NOTIFICATIONS: ['view'],
      AUDIT: ['view', 'export'],
      SETTINGS: ['view', 'update'],
    };
  }

  // Default STOREMAN permissions
  // Catatan: MODULE_SELECTION TIDAK disertakan secara default untuk STOREMAN
  // sehingga setelah login langsung masuk Cylinder Management tanpa pilihan modul,
  // kecuali jika Administrator secara khusus mengaktifkan izin MODULE_SELECTION.
  return {
    DASHBOARD: ['view'],
    CYLINDER_MASTER: ['view', 'create', 'update'],
    STOCK_ON_HAND: ['view', 'export'],
    AGING: ['view'],
    LIVE_INSPECTION: ['view', 'create'],
    RECEIVE_MODAL: ['view', 'create'],
    ISSUE_MODAL: ['view', 'create'],
    RETURN_MODAL: ['view', 'create'],
    TRANSFER_MODAL: ['view', 'create', 'update'],
    RETURN_VENDOR_MODAL: ['view', 'create'],
    MSDS_MANAGEMENT: ['view'],
    NOTIFICATIONS: ['view'],
    SETTINGS: ['view', 'update'],
  };
}

/**
 * Normalizes any menu key alias to standard internal menu ID
 */
export function normalizeMenuId(menuKey: string): string {
  if (!menuKey) return '';
  const clean = menuKey.trim().toUpperCase().replace(/[-\s]/g, '_');
  if (clean === 'MODULE_SELECTION' || clean === 'PILIHAN_MODUL' || clean === 'WAREHOUSE_HUB' || clean === 'HUB') {
    return 'MODULE_SELECTION';
  }
  if (clean === 'CYLINDER_MASTER' || clean === 'CYLINDERMASTER' || clean === 'MASTER_TABUNG') {
    return 'CYLINDER_MASTER';
  }
  if (clean === 'STOCK_ON_HAND' || clean === 'STOCKONHAND') {
    return 'STOCK_ON_HAND';
  }
  if (clean === 'AGING' || clean === 'AGING_MONITOR' || clean === 'MONITORING_90_HARI') {
    return 'AGING';
  }
  if (clean === 'LIVE_INSPECTION' || clean === 'AI_INSPECTION' || clean === 'SAFETY_INSPECTION') {
    return 'LIVE_INSPECTION';
  }
  if (clean === 'RECEIVE_MODAL' || clean === 'RECEIVE' || clean === 'TRANSAKSI_MASUK') {
    return 'RECEIVE_MODAL';
  }
  if (clean === 'ISSUE_MODAL' || clean === 'ISSUE' || clean === 'TRANSAKSI_KELUAR') {
    return 'ISSUE_MODAL';
  }
  if (clean === 'RETURN_MODAL' || clean === 'RETURN' || clean === 'TRANSAKSI_PENGEMBALIAN') {
    return 'RETURN_MODAL';
  }
  if (clean === 'TRANSFER_MODAL' || clean === 'TRANSFER' || clean === 'TRANSFER_ANTARWAREHOUSE') {
    return 'TRANSFER_MODAL';
  }
  if (clean === 'RETURN_VENDOR_MODAL' || clean === 'RETURN_TO_VENDOR' || clean === 'PENGEMBALIAN_KE_VENDOR') {
    return 'RETURN_VENDOR_MODAL';
  }
  if (clean === 'MASTER_VENDOR' || clean === 'VENDOR_MASTER') {
    return 'MASTER_VENDOR';
  }
  if (clean === 'MASTER_WAREHOUSE' || clean === 'WAREHOUSE_MASTER') {
    return 'MASTER_WAREHOUSE';
  }
  if (clean === 'MASTER_DEPARTMENT' || clean === 'DEPARTMENT_MASTER') {
    return 'MASTER_DEPARTMENT';
  }
  if (clean === 'MASTER_CYLINDER_SIZE' || clean === 'CYLINDER_SIZE_MASTER') {
    return 'MASTER_CYLINDER_SIZE';
  }
  if (clean === 'RECONCILIATION' || clean === 'REKONSILIASI_VENDOR') {
    return 'RECONCILIATION';
  }
  if (clean === 'VENDOR_RETURN_APPROVAL' || clean === 'APPROVAL_VENDOR_RETURN') {
    return 'VENDOR_RETURN_APPROVAL';
  }
  if (clean === 'MSDS_MANAGEMENT' || clean === 'MSDS' || clean === 'DOKUMEN_MSDS' || clean === 'MSDS_DOCUMENTS' || clean === 'MSDSMANAGEMENT') {
    return 'MSDS_MANAGEMENT';
  }
  if (clean === 'TRANSACTION_REPORTS' || clean === 'TRANSACTIONREPORTS' || clean === 'LAPORAN_TRANSAKSI') {
    return 'TRANSACTION_REPORTS';
  }
  if (clean === 'VENDOR_RETURN_REPORTS' || clean === 'LAPORAN_PENGEMBALIAN_VENDOR') {
    return 'VENDOR_RETURN_REPORTS';
  }
  if (clean === 'REPORTS' || clean === 'REPORTS_ANALYTICS' || clean === 'REPORTSANDANALYTICS' || clean === 'LAPORAN') {
    return 'REPORTS';
  }
  if (clean === 'NOTIFICATIONS' || clean === 'NOTIFIKASI') {
    return 'NOTIFICATIONS';
  }
  if (clean === 'AUDIT' || clean === 'AUDIT_TRAIL') {
    return 'AUDIT';
  }
  if (clean === 'USER_MANAGEMENT' || clean === 'MANAJEMEN_PENGGUNA') {
    return 'USER_MANAGEMENT';
  }
  if (clean === 'SETTINGS' || clean === 'PENGATURAN_SISTEM') {
    return 'SETTINGS';
  }
  return clean;
}

/**
 * Checks whether user has permission for a specific menu and action.
 */
export function checkUserPermission(
  profile: UserProfile | null,
  menuIdInput: string,
  action: PermissionAction = 'view'
): boolean {
  if (!profile) return false;
  
  // Account status check
  if (profile.status === 'SUSPENDED' || profile.status === 'REJECTED' || profile.isActive === false) {
    return false;
  }

  const normId = normalizeMenuId(menuIdInput);

  // Explicit allowModuleSelection flag overrides if configured on profile
  if (normId === 'MODULE_SELECTION' && profile.allowModuleSelection !== undefined) {
    return Boolean(profile.allowModuleSelection);
  }

  // Admin role gets full access unless custom permissions are explicitly defined
  if (profile.role === 'ADMIN' && (!profile.permissions || Object.keys(profile.permissions).length === 0)) {
    return true;
  }

  // Custom permissions check if configured
  if (profile.permissions) {
    const userActions = profile.permissions[normId] ?? profile.permissions[menuIdInput];
    if (userActions !== undefined) {
      return userActions.includes(action);
    }
  }

  // Fallback to role defaults
  const roleDefaults = getDefaultPermissionsForRole(profile.role);
  const defaultActions = roleDefaults[normId] ?? roleDefaults[menuIdInput] ?? [];
  return defaultActions.includes(action);
}

/**
 * Checks whether user has permission to access the Module Selection (Warehouse Hub Landing).
 * If false/disabled, after login the user directly enters Cylinder Management without module selection.
 */
export function canUserAccessModuleSelection(profile: UserProfile | null): boolean {
  if (!profile) return false;
  return checkUserPermission(profile, 'MODULE_SELECTION', 'view');
}

/**
 * Checks whether user has access to a specific warehouse scope.
 */
export function checkUserWarehouseAccess(
  profile: UserProfile | null,
  targetWarehouse?: Warehouse | 'ALL' | null
): boolean {
  if (!profile) return false;
  if (profile.status === 'SUSPENDED' || profile.status === 'REJECTED' || profile.isActive === false) {
    return false;
  }

  if (profile.assignedWarehouse === 'ALL') {
    return true;
  }

  if (!targetWarehouse || targetWarehouse === 'ALL') {
    return true;
  }

  return profile.assignedWarehouse === targetWarehouse;
}
