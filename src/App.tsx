/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Cylinder, CylinderInspection, Transaction, TransactionType, NotificationItem, TransferRecord, VendorModel, WarehouseModel, DepartmentModel, CylinderSizeModel, isCylinderReturnedToVendor, isValidForStockOnHand } from './types';
import { subscribeToCylinders, subscribeToVendors, subscribeToTransactions, seedInitialDemoData, getDepartments, initDefaultDepartments, getCylinderSizesMaster, initDefaultCylinderSizesMaster } from './services/cylinderService';
import { getTransfersList, getVendors, getWarehouses, initDefaultWarehouses, initDefaultVendors } from './services/cylinderDbService';
import { generateSystemNotifications } from './services/notificationService';
import { subscribeToCylinderInspections } from './services/inspectionService';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { AiAnalystModal } from './components/AiAnalystModal';
import { testConnection } from './lib/firebase';
import { LoginPage } from './pages/LoginPage';
import { Sidebar, SidebarTab } from './components/Sidebar';
import { Header } from './components/Header';
import { ReportsPage } from './components/ReportsPage';
import { MasterVendorPage } from './components/MasterVendorPage';
import { MasterWarehousePage } from './components/MasterWarehousePage';
import { MasterDepartmentPage } from './components/MasterDepartmentPage';
import { MasterCylinderSizePage } from './components/MasterCylinderSizePage';
import { StockOverview } from './components/StockOverview';
import { CylinderList } from './components/CylinderList';
import { setCachedVendors } from './utils/vendorUtils';
import { CylinderDetailModal } from './components/CylinderDetailModal';
import { TransactionModal } from './components/TransactionModal';
import { QRCodeModal } from './components/QRCodeModal';
import { QRCodeScannerModal } from './components/QRCodeScannerModal';
import { AuditTrailModal } from './components/AuditTrailModal';
import { UserProfileModal } from './components/UserProfileModal';
import { DatabaseTestModal } from './components/DatabaseTestModal';
import { EditCylinderModal } from './components/EditCylinderModal';
import { AdjustStatusModal } from './components/AdjustStatusModal';
import { PhotoPreviewModal } from './components/PhotoPreviewModal';
import { ReceiveTransactionModal } from './components/ReceiveTransactionModal';
import { ReceiveExcelImportModal } from './components/ReceiveExcelImportModal';
import { IssueTransactionModal } from './components/IssueTransactionModal';
import { ReturnTransactionModal } from './components/ReturnTransactionModal';
import { ReturnToVendorModal } from './components/ReturnToVendorModal';
import { TransferTransactionModal } from './components/TransferTransactionModal';
import { CylinderHistoryModal } from './components/CylinderHistoryModal';
import { StockOnHandMatrix } from './components/StockOnHandMatrix';
import { StockOnHandModal } from './components/StockOnHandModal';
import { AgingMonitoringPage } from './components/AgingMonitoringPage';
import { VendorReconciliationPage } from './components/VendorReconciliationPage';
import { ManagementDashboard } from './components/ManagementDashboard';
import { UnauthorizedPage } from './components/UnauthorizedPage';
import { AuditTrailPage } from './components/AuditTrailPage';
import { UserManagementPage } from './components/UserManagementPage';
import { DatabaseMaintenancePage } from './components/DatabaseMaintenancePage';
import { MandatoryPasswordChangeModal } from './components/MandatoryPasswordChangeModal';
import { VendorReturnApprovalPage } from './components/VendorReturnApprovalPage';
import { VendorReturnReportsPage } from './components/VendorReturnReportsPage';
import { TransactionReportsPage, TxReportCategory } from './components/TransactionReportsPage';
import { StoremanMobileView } from './components/mobile/StoremanMobileView';
import { WarehouseHubLanding } from './components/WarehouseHubLanding';
import { InventoryComingSoon } from './components/InventoryComingSoon';
import { InventoryApp } from './components/inventory/InventoryApp';
import { MsdsManagementPage } from './components/MsdsManagementPage';
import { LiveCylinderInspectionPage } from './components/LiveCylinderInspectionPage';
import { useInactivityManager } from './hooks/useInactivityManager';
import { InactivityWarningModal } from './components/InactivityWarningModal';
import {
  CheckCircle2,
  AlertCircle,
  HardHat,
  Shield,
  ClipboardCheck,
  Building2,
  PlayCircle,
  RotateCcw,
  ArrowRightLeft,
  Sparkles,
  PackagePlus,
  Truck,
  History,
  Boxes,
  Clock,
  Scale,
  TrendingUp,
  QrCode,
} from 'lucide-react';

function Dashboard() {
  const {
    isAuthenticated,
    isLoading: isAuthLoading,
    currentRole,
    assignedWarehouse,
    selectedWarehouse,
    switchWarehouse,
    userProfile,
    hasPermission,
    canAccessWarehouse,
    logout,
  } = useAuth();

  const closeAllModals = () => {
    setIsAddModalOpen(false);
    setIsReceiveModalOpen(false);
    setIsIssueModalOpen(false);
    setIsReturnModalOpen(false);
    setIsReturnToVendorModalOpen(false);
    setIsTransferModalOpen(false);
    setIsHistoryModalOpen(false);
    setIsStockOnHandModalOpen(false);
    setIsQrScannerOpen(false);
    setIsAuditModalOpen(false);
    setIsProfileModalOpen(false);
    setIsDbTestModalOpen(false);
    setIsAiAnalystOpen(false);
    setIsNotificationCenterOpen(false);
    setDetailCylinder(null);
    setTrxCylinder(null);
    setQrCylinder(null);
    setEditCylinder(null);
    setPreviewPhoto(null);
  };

  const handleInactivityLogout = React.useCallback(async (reasonMsg: string) => {
    closeAllModals();
    await logout(reasonMsg);
  }, [logout]);

  const {
    isWarningOpen,
    remainingSeconds,
    resetActivityTimer,
    triggerAutoLogout,
  } = useInactivityManager(isAuthenticated, handleInactivityLogout);

  const [activeModule, setActiveModule] = useState<'HUB' | 'CYLINDER' | 'INVENTORY' | 'INVENTORY_COMING_SOON'>('HUB');
  const [cylinders, setCylinders] = useState<Cylinder[]>([]);

  const activeWarehouseScope = assignedWarehouse !== 'ALL' ? assignedWarehouse : selectedWarehouse;

  // Filter cylinders for the active warehouse scope if restricted or selected
  const displayCylinders = React.useMemo(() => {
    if (activeWarehouseScope === 'ALL') return cylinders;
    return cylinders.filter((c) => {
      const wh = c.currentWarehouse || (c as any).sourceWarehouse || (c as any).fromWarehouse || (c as any).assignedWarehouse;
      return wh === activeWarehouseScope;
    });
  }, [cylinders, activeWarehouseScope]);
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [vendors, setVendors] = useState<VendorModel[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseModel[]>([]);
  const [departments, setDepartments] = useState<DepartmentModel[]>([]);
  const [cylinderSizes, setCylinderSizes] = useState<CylinderSizeModel[]>([]);
  const [inspections, setInspections] = useState<CylinderInspection[]>([]);
  const [inspectionTargetCylinder, setInspectionTargetCylinder] = useState<Cylinder | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [globalSearchQuery, setGlobalSearchQuery] = useState<string>('');
  const [isAiAnalystOpen, setIsAiAnalystOpen] = useState<boolean>(false);
  const [agingFilter, setAgingFilter] = useState<string | null>(null);
  const [masterStatusFilter, setMasterStatusFilter] = useState<string>('ALL');
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState<boolean>(false);
  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('cylinder_read_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!isAuthenticated) return;
    const canManageMasterData = currentRole === 'ADMIN' || currentRole === 'SUPERVISOR';
    const unsubVendors = subscribeToVendors(async (list) => {
      if (!list || list.length === 0) {
        if (canManageMasterData) {
          try {
            await initDefaultVendors();
          } catch (e) {
            console.warn('Could not init default vendors:', e);
          }
        }
      } else {
        setVendors(list);
        setCachedVendors(list);
      }
    });
    const unsubTx = subscribeToTransactions((list) => setTransactions(list));
    const unsubInspections = subscribeToCylinderInspections(
      (list) => setInspections(list || []),
      assignedWarehouse
    );
    getTransfersList().then((list) => setTransfers(list || [])).catch(() => {});
    getWarehouses().then(async (list) => {
      if (!list || list.length === 0) {
        if (canManageMasterData) {
          try {
            await initDefaultWarehouses();
            const defs = await getWarehouses();
            setWarehouses(defs || []);
          } catch (e) {
            console.warn('Could not init default warehouses:', e);
          }
        }
      } else {
        setWarehouses(list);
      }
    }).catch(() => {});
    getCylinderSizesMaster().then(async (list) => {
      if (!list || list.length === 0) {
        if (canManageMasterData) {
          await initDefaultCylinderSizesMaster();
          const defs = await getCylinderSizesMaster();
          setCylinderSizes(defs || []);
        }
      } else {
        setCylinderSizes(list);
      }
    }).catch(() => {});

    getDepartments().then(async (list) => {
      if (!list || list.length === 0) {
        if (canManageMasterData) {
          await initDefaultDepartments();
          const defs = await getDepartments();
          setDepartments(defs || []);
        }
      } else {
        setDepartments(list);
      }
    }).catch(() => {});

    return () => {
      unsubVendors();
      unsubTx();
      unsubInspections();
    };
  }, [isAuthenticated, assignedWarehouse, currentRole]);

  const rawNotifications = generateSystemNotifications(cylinders, transfers, inspections);
  const pendingInspectionCount = inspections.filter(
    (ins) => ins.reviewStatus === 'HOLD_ACTIVE' || ins.reviewStatus === 'PENDING_SUPERVISOR_REVIEW'
  ).length;
  const notifications: NotificationItem[] = rawNotifications.map((n) => ({
    ...n,
    status: readNotificationIds.includes(n.notificationId) ? 'READ' : 'UNREAD',
    readAt: readNotificationIds.includes(n.notificationId) ? new Date().toISOString() : null,
  }));

  const unreadNotificationCount = notifications.filter((n) => n.status === 'UNREAD').length;

  const handleMarkAsRead = (notificationId: string) => {
    if (readNotificationIds.includes(notificationId)) return;
    const updated = [...readNotificationIds, notificationId];
    setReadNotificationIds(updated);
    try {
      localStorage.setItem('cylinder_read_notifications', JSON.stringify(updated));
    } catch {}
  };

  const handleMarkAllAsRead = () => {
    const allIds = notifications.map((n) => n.notificationId);
    setReadNotificationIds(allIds);
    try {
      localStorage.setItem('cylinder_read_notifications', JSON.stringify(allIds));
    } catch {}
  };

  // Active view tab for navigation
  const [activeTab, setActiveTab] = useState<SidebarTab>('DASHBOARD');
  const [isMobileViewMode, setIsMobileViewMode] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [agingInitialFilter, setAgingInitialFilter] = useState<'ALL' | 'NORMAL' | 'MONITOR' | 'WARNING' | 'OVERDUE' | 'REACH_SOON' | undefined>(undefined);
  const [reconciliationInitialVendor, setReconciliationInitialVendor] = useState<string | undefined>(undefined);
  const [txReportCategory, setTxReportCategory] = useState<TxReportCategory>('ALL');

  // Modals
  const [detailCylinder, setDetailCylinder] = useState<Cylinder | null>(null);
  const [trxCylinder, setTrxCylinder] = useState<Cylinder | null>(null);
  const [defaultTrxType, setDefaultTrxType] = useState<TransactionType | undefined>(undefined);
  const [qrCylinder, setQrCylinder] = useState<Cylinder | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState<boolean>(false);
  const [isReceiveExcelImportOpen, setIsReceiveExcelImportOpen] = useState<boolean>(false);
  const [isIssueModalOpen, setIsIssueModalOpen] = useState<boolean>(false);
  const [issueCylinderTarget, setIssueCylinderTarget] = useState<Cylinder | null>(null);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState<boolean>(false);
  const [returnCylinderTarget, setReturnCylinderTarget] = useState<Cylinder | null>(null);
  const [isReturnToVendorModalOpen, setIsReturnToVendorModalOpen] = useState<boolean>(false);
  const [returnToVendorTargetCylinder, setReturnToVendorTargetCylinder] = useState<Cylinder | null>(null);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState<boolean>(false);
  const [transferCylinderTarget, setTransferCylinderTarget] = useState<Cylinder | null>(null);
  const [transferInitialTab, setTransferInitialTab] = useState<'DISPATCH' | 'LIST' | 'RECEIVE'>('DISPATCH');
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState<boolean>(false);
  const [historyTargetCylinder, setHistoryTargetCylinder] = useState<Cylinder | null>(null);
  const [historyTargetNumber, setHistoryTargetNumber] = useState<string | null>(null);
  const [isStockOnHandModalOpen, setIsStockOnHandModalOpen] = useState<boolean>(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState<boolean>(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState<boolean>(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [isDbTestModalOpen, setIsDbTestModalOpen] = useState<boolean>(false);
  const [editCylinder, setEditCylinder] = useState<Cylinder | null>(null);
  const [adjustStatusCylinder, setAdjustStatusCylinder] = useState<Cylinder | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

  // Seeding
  const [isSeeding, setIsSeeding] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Test Firestore connection once user is authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    testConnection();
  }, [isAuthenticated]);

  // Refresh state
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      const [vList, trList, whList, depList, sizeList] = await Promise.all([
        getVendors().catch(() => []),
        getTransfersList().catch(() => []),
        getWarehouses().catch(() => []),
        getDepartments().catch(() => []),
        getCylinderSizesMaster().catch(() => []),
      ]);

      if (vList && vList.length > 0) {
        setVendors(vList);
        setCachedVendors(vList);
      }
      if (trList) setTransfers(trList);
      if (whList) setWarehouses(whList);
      if (depList) setDepartments(depList);
      if (sizeList) setCylinderSizes(sizeList);

      const unsub = subscribeToCylinders((data) => {
        setCylinders(data);
        unsub();
      }, 'ALL');

      showToast('Database berhasil diperbarui dan disinkronkan!');
    } catch (err: any) {
      console.error('Manual refresh error:', err);
      showToast('Gagal menyinkronkan database: ' + (err?.message || 'Error'), 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  // MODULE_SELECTION permission check
  const canAccessModuleSelection = hasPermission('MODULE_SELECTION', 'view');

  // Real-time Firestore sync (Multi-warehouse fleet tracking: IDMG, LBCT, SPCT)
  useEffect(() => {
    if (!isAuthenticated) return;

    // Direct user to Hub if allowed, or directly to Cylinder Management if Module Selection is disabled
    setActiveModule(canAccessModuleSelection ? 'HUB' : 'CYLINDER');
    setActiveTab('DASHBOARD');
    setIsMobileViewMode(false);

    setLoading(true);
    // Subscribe to all cylinders to maintain real-time Multi-Warehouse Stock On Hand matrix (IDMG, LBCT, SPCT)
    const unsubscribe = subscribeToCylinders((data) => {
      setCylinders(data);
      setLoading(false);
    }, 'ALL');

    return () => unsubscribe();
  }, [isAuthenticated, canAccessModuleSelection]);

  // If user is currently on HUB but Module Selection permission is disabled/revoked, immediately direct to CYLINDER
  useEffect(() => {
    if (isAuthenticated && !canAccessModuleSelection && activeModule === 'HUB') {
      setActiveModule('CYLINDER');
    }
  }, [isAuthenticated, canAccessModuleSelection, activeModule]);

  // PROTECTED ROUTE: If not authenticated, render Login Page
  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-[#2563EB] border-t-transparent rounded-full animate-spin mb-4" />
        <span className="text-sm font-semibold text-[#0F172A]">
          Memuat Sesi Pengguna & Otorisasi RBAC...
        </span>
        <span className="text-xs text-[#64748B] mt-1 font-mono">
          Firebase Authentication & Firestore Secure Handshake
        </span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  // Seed demo data
  const handleSeedData = async () => {
    setIsSeeding(true);
    try {
      const count = await seedInitialDemoData({
        uid: userProfile?.uid || 'init-system',
        email: userProfile?.email || 'admin@cylinder.inventory',
        displayName: userProfile?.displayName || 'Administrator',
      });
      showToast(`Berhasil memuat ${count} data tabung contoh untuk IDMG, LBCT, dan SPCT!`);
    } catch (err: any) {
      console.error('Failed to seed:', err);
      showToast(err.message || 'Gagal memuat data contoh', 'error');
    } finally {
      setIsSeeding(false);
    }
  };

  if (activeModule === 'HUB') {
    if (!canAccessModuleSelection) {
      setActiveModule('CYLINDER');
      return null;
    }
    return (
      <WarehouseHubLanding
        userProfile={userProfile}
        currentRole={currentRole}
        assignedWarehouse={assignedWarehouse}
        onSelectModule={(mod) => setActiveModule(mod)}
        onLogout={async () => {
          await logout('Manual logout from Warehouse Hub');
        }}
      />
    );
  }

  if (activeModule === 'INVENTORY_COMING_SOON') {
    return (
      <InventoryComingSoon
        onReturnToHub={() => setActiveModule(canAccessModuleSelection ? 'HUB' : 'CYLINDER')}
      />
    );
  }

  if (activeModule === 'INVENTORY') {
    return (
      <InventoryApp
        onReturnToHub={() => setActiveModule(canAccessModuleSelection ? 'HUB' : 'CYLINDER')}
      />
    );
  }

  if (isMobileViewMode) {
    return (
      <StoremanMobileView
        cylinders={cylinders}
        transactions={transactions}
        transfers={transfers}
        vendors={vendors}
        warehouses={warehouses}
        onRefreshData={() => {}}
        onSwitchToDesktop={() => setIsMobileViewMode(false)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col font-sans">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 animate-fade-in">
          <div
            className={`px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-semibold text-white border ${
              toast.type === 'success'
                ? 'bg-emerald-600 border-emerald-500'
                : 'bg-red-600 border-red-500'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Left Sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'NOTIFICATIONS') {
            setIsNotificationCenterOpen(true);
          } else if (tab === 'SETTINGS') {
            setIsProfileModalOpen(true);
          } else if (tab === 'DB_TEST') {
            setIsDbTestModalOpen(true);
          } else {
            if (tab === 'DASHBOARD' || hasPermission(tab, 'view')) {
              setActiveTab(tab);
            } else {
              setActiveTab('UNAUTHORIZED');
            }
          }
        }}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        currentRole={currentRole}
        assignedWarehouse={assignedWarehouse}
        selectedWarehouse={activeWarehouseScope}
        onSelectWarehouse={(wh) => {
          switchWarehouse(wh);
        }}
        onOpenReceiveModal={() => setIsReceiveModalOpen(true)}
        onOpenReceiveExcelImport={() => setIsReceiveExcelImportOpen(true)}
        onOpenIssueModal={() => {
          setIssueCylinderTarget(null);
          setIsIssueModalOpen(true);
        }}
        onOpenReturnModal={() => {
          setReturnCylinderTarget(null);
          setIsReturnModalOpen(true);
        }}
        onOpenReturnVendorModal={() => {
          setReturnToVendorTargetCylinder(null);
          setIsReturnToVendorModalOpen(true);
        }}
        onOpenTransferModal={(mode) => {
          setTransferCylinderTarget(null);
          setTransferInitialTab(mode || 'DISPATCH');
          setIsTransferModalOpen(true);
        }}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        unreadNotificationCount={unreadNotificationCount}
        pendingInspectionCount={pendingInspectionCount}
        onNavigateTxReport={(cat) => {
          setTxReportCategory(cat || 'ALL');
          setActiveTab('TRANSACTION_REPORTS');
        }}
      />

      {/* Main Wrapper with Sidebar Offset */}
      <div
        className={`flex-1 flex flex-col transition-all duration-300 ${
          isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-64'
        }`}
      >
        {/* Top Header */}
        <Header
          onToggleSidebar={() => setIsMobileSidebarOpen(true)}
          onOpenNotificationCenter={() => setIsNotificationCenterOpen(true)}
          onOpenAiAnalyst={() => setIsAiAnalystOpen(true)}
          onOpenProfile={() => setIsProfileModalOpen(true)}
          unreadNotificationCount={unreadNotificationCount}
          cylinders={cylinders}
          transfers={transfers}
          transactions={transactions}
          onViewDetails={(cyl) => setDetailCylinder(cyl)}
          onSwitchToMobileView={() => setIsMobileViewMode(true)}
          onRefreshData={handleManualRefresh}
          isRefreshing={isRefreshing}
          globalSearchQuery={globalSearchQuery}
          setGlobalSearchQuery={setGlobalSearchQuery}
          onReturnToHub={canAccessModuleSelection ? () => setActiveModule('HUB') : undefined}
        />

        {/* Main Body */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {activeTab !== 'DASHBOARD' && !hasPermission(activeTab, 'view') ? (
            <UnauthorizedPage
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              requiredRole="Izin Akses Khusus (Granular Permission)"
              attemptedAction={`Modul ${activeTab.replace(/_/g, ' ')}`}
            />
          ) : activeTab === 'LIVE_INSPECTION' ? (
            <LiveCylinderInspectionPage
              cylinders={displayCylinders}
              inspections={inspections}
              selectedWarehouse={activeWarehouseScope}
              initialCylinder={inspectionTargetCylinder}
              onClearInitialCylinder={() => setInspectionTargetCylinder(null)}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onViewCylinderDetail={(cyl) => setDetailCylinder(cyl)}
              showToast={showToast}
            />
          ) : activeTab === 'MASTER_VENDOR' ? (
            <MasterVendorPage
              vendors={vendors}
              cylinders={cylinders}
              transactions={transactions}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onRefresh={() => {
                getVendors().then((list) => setVendors(list || [])).catch(() => {});
              }}
              onViewCylinderDetail={(cyl) => setDetailCylinder(cyl)}
            />
          ) : activeTab === 'MASTER_WAREHOUSE' ? (
            <MasterWarehousePage
              warehouses={warehouses}
              cylinders={cylinders}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onRefresh={() => {
                getWarehouses().then((list) => setWarehouses(list || [])).catch(() => {});
              }}
            />
          ) : activeTab === 'MASTER_DEPARTMENT' ? (
            <MasterDepartmentPage
              departments={departments}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onRefresh={() => {
                getDepartments().then((list) => setDepartments(list || [])).catch(() => {});
              }}
            />
          ) : activeTab === 'MASTER_CYLINDER_SIZE' ? (
            <MasterCylinderSizePage
              cylinderSizes={cylinderSizes}
              cylinders={cylinders}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onRefresh={() => {
                getCylinderSizesMaster().then((list) => setCylinderSizes(list || [])).catch(() => {});
              }}
            />
          ) : activeTab === 'AUDIT' ? (
            <AuditTrailPage onBackToDashboard={() => setActiveTab('DASHBOARD')} />
          ) : activeTab === 'USER_MANAGEMENT' ? (
            <UserManagementPage />
          ) : activeTab === 'DATABASE_MAINTENANCE' ? (
            <DatabaseMaintenancePage
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onNavigateTab={(tab) => setActiveTab(tab as SidebarTab)}
              onRefreshData={() => {
                getTransfersList().then((list) => setTransfers(list || [])).catch(() => {});
                getVendors().then((list) => setVendors(list || [])).catch(() => {});
              }}
            />
          ) : activeTab === 'UNAUTHORIZED' ? (
            <UnauthorizedPage
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              requiredRole="SUPERVISOR atau ADMIN"
              attemptedAction="Modul Audit Trail Forensik"
            />
          ) : activeTab === 'AGING' ? (
            <AgingMonitoringPage
              cylinders={cylinders}
              transactions={transactions}
              transfers={transfers}
              initialCategoryFilter={agingInitialFilter}
              onViewDetails={(cyl) => setDetailCylinder(cyl)}
              onOpenHistory={(cyl) => {
                setHistoryTargetCylinder(cyl);
                setHistoryTargetNumber(cyl.cylinderNumber);
                setIsHistoryModalOpen(true);
              }}
              onOpenReturn={(cyl) => {
                setReturnCylinderTarget(cyl);
                setIsReturnModalOpen(true);
              }}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
            />
          ) : activeTab === 'RECONCILIATION' ? (
            <VendorReconciliationPage
              cylinders={cylinders}
              initialVendorId={reconciliationInitialVendor}
              warehouses={warehouses}
              onViewDetails={(cyl) => setDetailCylinder(cyl)}
              onOpenHistory={(cyl) => {
                setHistoryTargetCylinder(cyl);
                setHistoryTargetNumber(cyl.cylinderNumber);
                setIsHistoryModalOpen(true);
              }}
              onViewQrCode={(cyl) => setQrCylinder(cyl)}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
            />
          ) : activeTab === 'VENDOR_RETURN_APPROVAL' ? (
            <VendorReturnApprovalPage
              cylinders={cylinders}
              vendors={vendors}
              warehouses={warehouses}
            />
          ) : activeTab === 'TRANSACTION_REPORTS' ? (
            <TransactionReportsPage
              transactions={transactions}
              transfers={transfers}
              cylinders={cylinders}
              vendors={vendors}
              warehouses={warehouses}
              initialCategory={txReportCategory}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onViewCylinderDetail={(cyl) => setDetailCylinder(cyl)}
            />
          ) : activeTab === 'VENDOR_RETURN_REPORTS' ? (
            <VendorReturnReportsPage
              cylinders={cylinders}
              vendors={vendors}
              warehouses={warehouses}
            />
          ) : activeTab === 'MSDS_MANAGEMENT' ? (
            <MsdsManagementPage showToast={showToast} />
          ) : activeTab === 'REPORTS' ? (
            <ReportsPage
              cylinders={cylinders}
              transfers={transfers}
              vendors={vendors}
              transactions={transactions}
              warehouses={['IDMG', 'LBCT', 'SPCT']}
              warehousesModel={warehouses}
              selectedWarehouse={selectedWarehouse}
              userProfile={userProfile}
            />
          ) : activeTab === 'DASHBOARD' ? (
            <ManagementDashboard
              cylinders={cylinders}
              warehouses={warehouses}
              onViewDetails={(cyl) => setDetailCylinder(cyl)}
              onOpenHistory={(cyl, cylNum) => {
                setHistoryTargetCylinder(cyl || null);
                setHistoryTargetNumber(cylNum || cyl?.cylinderNumber || null);
                setIsHistoryModalOpen(true);
              }}
              onOpenAgingPage={() => {
                setAgingInitialFilter(undefined);
                setActiveTab('AGING');
              }}
              onOpenReconciliation={(vendorId) => {
                setReconciliationInitialVendor(vendorId);
                setActiveTab('RECONCILIATION');
              }}
              onOpenTransferModal={(cyl, mode) => {
                setTransferCylinderTarget(cyl || null);
                setTransferInitialTab(mode || 'DISPATCH');
                setIsTransferModalOpen(true);
              }}
              onOpenStockOnHandModal={() => setIsStockOnHandModalOpen(true)}
              userRole={currentRole}
              selectedWarehouse={activeWarehouseScope}
            />
          ) : activeTab === 'CYLINDER_MASTER' ? (
            <div className="space-y-6 animate-fadeIn">
              {/* CYLINDER MASTER HEADER */}
              <div className="bg-white border border-[#CBD5E1] rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
                    CYLINDER MASTER REGISTER
                  </h1>
                  <p className="text-xs text-[#64748B] mt-1">
                    Database induk seluruh tabung gas terdaftar (mencakup AVAILABLE, EMPTY, IN_USE, IN_TRANSIT, DAMAGED, RETURNED_TO_VENDOR, dll).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1.5 bg-blue-50 text-[#2563EB] border border-blue-200 rounded-xl text-xs font-bold font-mono">
                    Total Master: {displayCylinders.length} Tabung {activeWarehouseScope !== 'ALL' ? `(${activeWarehouseScope})` : ''}
                  </span>
                </div>
              </div>

              {/* CYLINDER MASTER SUMMARY METRICS */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                <div
                  onClick={() => setMasterStatusFilter('ALL')}
                  className={`p-4 rounded-2xl shadow-xs space-y-1 cursor-pointer transition border ${
                    masterStatusFilter === 'ALL'
                      ? 'bg-blue-50/80 border-[#2563EB] ring-2 ring-blue-500/20'
                      : 'bg-white border-[#CBD5E1] hover:border-blue-300'
                  }`}
                >
                  <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider">Total Terdaftar</span>
                  <div className="text-xl font-black text-[#0F172A]">{displayCylinders.length}</div>
                </div>

                <div
                  onClick={() => setMasterStatusFilter(masterStatusFilter === 'AVAILABLE' ? 'ALL' : 'AVAILABLE')}
                  className={`p-4 rounded-2xl shadow-xs space-y-1 cursor-pointer transition border ${
                    masterStatusFilter === 'AVAILABLE'
                      ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'bg-white border-[#CBD5E1] hover:border-emerald-300'
                  }`}
                >
                  <span className="text-[10px] text-emerald-700 uppercase font-bold tracking-wider">Available</span>
                  <div className="text-xl font-black text-emerald-600">{displayCylinders.filter(c => (c.currentStatus || c.status) === 'AVAILABLE').length}</div>
                </div>

                <div
                  onClick={() => setMasterStatusFilter(masterStatusFilter === 'EMPTY' ? 'ALL' : 'EMPTY')}
                  className={`p-4 rounded-2xl shadow-xs space-y-1 cursor-pointer transition border ${
                    masterStatusFilter === 'EMPTY'
                      ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-500/20'
                      : 'bg-white border-[#CBD5E1] hover:border-orange-300'
                  }`}
                >
                  <span className="text-[10px] text-orange-700 uppercase font-bold tracking-wider">Empty (Kosong)</span>
                  <div className="text-xl font-black text-orange-600">{displayCylinders.filter(c => (c.currentStatus || c.status || '').trim().toUpperCase() === 'EMPTY').length}</div>
                </div>

                <div
                  onClick={() => setMasterStatusFilter(masterStatusFilter === 'IN_USE' ? 'ALL' : 'IN_USE')}
                  className={`p-4 rounded-2xl shadow-xs space-y-1 cursor-pointer transition border ${
                    masterStatusFilter === 'IN_USE'
                      ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20'
                      : 'bg-white border-[#CBD5E1] hover:border-amber-300'
                  }`}
                >
                  <span className="text-[10px] text-amber-700 uppercase font-bold tracking-wider">In Use</span>
                  <div className="text-xl font-black text-amber-600">{displayCylinders.filter(c => (c.currentStatus || c.status) === 'IN_USE').length}</div>
                </div>

                <div
                  onClick={() => setMasterStatusFilter(masterStatusFilter === 'TRANSFER' ? 'ALL' : 'TRANSFER')}
                  className={`p-4 rounded-2xl shadow-xs space-y-1 cursor-pointer transition border ${
                    masterStatusFilter === 'TRANSFER'
                      ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/20'
                      : 'bg-white border-[#CBD5E1] hover:border-indigo-300'
                  }`}
                >
                  <span className="text-[10px] text-indigo-700 uppercase font-bold tracking-wider">In Transit</span>
                  <div className="text-xl font-black text-indigo-600">{displayCylinders.filter(c => (c.currentStatus || c.status) === 'TRANSFER').length}</div>
                </div>

                <div
                  onClick={() => setMasterStatusFilter(masterStatusFilter === 'DAMAGED' ? 'ALL' : 'DAMAGED')}
                  className={`p-4 rounded-2xl shadow-xs space-y-1 cursor-pointer transition border ${
                    masterStatusFilter === 'DAMAGED'
                      ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500/20'
                      : 'bg-white border-[#CBD5E1] hover:border-rose-300'
                  }`}
                >
                  <span className="text-[10px] text-rose-700 uppercase font-bold tracking-wider">Damaged</span>
                  <div className="text-xl font-black text-rose-600">{displayCylinders.filter(c => (c.currentStatus || c.status) === 'DAMAGED').length}</div>
                </div>

                <div
                  onClick={() => setMasterStatusFilter(masterStatusFilter === 'RETURNED_TO_VENDOR' ? 'ALL' : 'RETURNED_TO_VENDOR')}
                  className={`p-4 rounded-2xl shadow-xs space-y-1 cursor-pointer transition border ${
                    masterStatusFilter === 'RETURNED_TO_VENDOR'
                      ? 'bg-purple-50 border-purple-500 ring-2 ring-purple-500/20'
                      : 'bg-white border-[#CBD5E1] hover:border-purple-300'
                  }`}
                >
                  <span className="text-[10px] text-purple-700 uppercase font-bold tracking-wider">Returned to Vendor</span>
                  <div className="text-xl font-black text-purple-600">{displayCylinders.filter(c => isCylinderReturnedToVendor(c) || (c.currentStatus || c.status) === 'VENDOR').length}</div>
                </div>
              </div>

              {loading ? (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-12 text-center text-xs text-[#64748B] shadow-xs">
                  <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  <span>Memuat database induk tabung...</span>
                </div>
              ) : (
                <CylinderList
                  cylinders={displayCylinders}
                  selectedWarehouse={activeWarehouseScope}
                  agingFilter={agingFilter}
                  mode="MASTER"
                  initialStatusFilter={masterStatusFilter}
                  transfers={transfers}
                  transactions={transactions}
                  onViewDetails={(cyl) => setDetailCylinder(cyl)}
                  onOpenTransaction={(cyl, defaultType) => {
                    setTrxCylinder(cyl);
                    setDefaultTrxType(defaultType);
                  }}
                  onViewQrCode={(cyl) => setQrCylinder(cyl)}
                  onEditCylinder={(cyl) => setEditCylinder(cyl)}
                  onPreviewPhoto={(url, title) => setPreviewPhoto({ url, title })}
                  onOpenReceiveModal={() => setIsReceiveModalOpen(true)}
                  onOpenIssueModal={(cyl) => {
                    setIssueCylinderTarget(cyl || null);
                    setIsIssueModalOpen(true);
                  }}
                  onOpenReturnModal={(cyl) => {
                    setReturnCylinderTarget(cyl || null);
                    setIsReturnModalOpen(true);
                  }}
                  onOpenReturnVendorModal={(cyl) => {
                    setReturnToVendorTargetCylinder(cyl || null);
                    setIsReturnToVendorModalOpen(true);
                  }}
                  onOpenTransferModal={(cyl, mode) => {
                    setTransferCylinderTarget(cyl || null);
                    setTransferInitialTab(mode || 'DISPATCH');
                    setIsTransferModalOpen(true);
                  }}
                  onOpenHistoryModal={(cyl) => {
                    setHistoryTargetCylinder(cyl || null);
                    setHistoryTargetNumber(cyl?.cylinderNumber || null);
                    setIsHistoryModalOpen(true);
                  }}
                  onOpenAddModal={() => setIsAddModalOpen(true)}
                  onSeedData={handleSeedData}
                  isSeeding={isSeeding}
                  vendors={vendors}
                />
              )}
            </div>
          ) : activeTab === 'STOCK_ON_HAND' ? (
            <div className="space-y-6 animate-fadeIn">
              {/* STOCK ON HAND HEADER */}
              <div className="bg-white border border-[#CBD5E1] rounded-2xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
                    STOCK ON HAND (SOH)
                  </h1>
                  <p className="text-xs text-[#64748B] mt-1">
                    Persediaan fisik tabung per warehouse (hanya tabung fisik aktif yang berada di gudang, mengecualikan in-use, in-transit, dan returned to vendor).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold font-mono">
                    Total SOH Fisik: {cylinders.filter(c => isValidForStockOnHand(c)).length} Tabung (Multi-Warehouse)
                  </span>
                </div>
              </div>

              <StockOverview
                cylinders={cylinders}
                onSelectAgingFilter={(cat) => setAgingFilter(cat)}
                activeAgingFilter={agingFilter}
                onOpenAgingPage={() => setActiveTab('AGING')}
                onOpenReconciliation={() => setActiveTab('RECONCILIATION')}
              />

              <StockOnHandMatrix
                cylinders={cylinders}
                selectedWarehouse={activeWarehouseScope}
                warehouses={warehouses}
              />

              {loading ? (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-12 text-center text-xs text-[#64748B] shadow-xs">
                  <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  <span>Memuat persediaan fisik SOH...</span>
                </div>
              ) : (
                <CylinderList
                  cylinders={displayCylinders}
                  selectedWarehouse={activeWarehouseScope}
                  agingFilter={agingFilter}
                  mode="STOCK_ON_HAND"
                  transfers={transfers}
                  transactions={transactions}
                  onViewDetails={(cyl) => setDetailCylinder(cyl)}
                  onOpenTransaction={(cyl, defaultType) => {
                    setTrxCylinder(cyl);
                    setDefaultTrxType(defaultType);
                  }}
                  onViewQrCode={(cyl) => setQrCylinder(cyl)}
                  onEditCylinder={(cyl) => setEditCylinder(cyl)}
                  onPreviewPhoto={(url, title) => setPreviewPhoto({ url, title })}
                  onOpenReceiveModal={() => setIsReceiveModalOpen(true)}
                  onOpenIssueModal={(cyl) => {
                    setIssueCylinderTarget(cyl || null);
                    setIsIssueModalOpen(true);
                  }}
                  onOpenReturnModal={(cyl) => {
                    setReturnCylinderTarget(cyl || null);
                    setIsReturnModalOpen(true);
                  }}
                  onOpenReturnVendorModal={(cyl) => {
                    setReturnToVendorTargetCylinder(cyl || null);
                    setIsReturnToVendorModalOpen(true);
                  }}
                  onOpenTransferModal={(cyl, mode) => {
                    setTransferCylinderTarget(cyl || null);
                    setTransferInitialTab(mode || 'DISPATCH');
                    setIsTransferModalOpen(true);
                  }}
                  onOpenHistoryModal={(cyl) => {
                    setHistoryTargetCylinder(cyl || null);
                    setHistoryTargetNumber(cyl?.cylinderNumber || null);
                    setIsHistoryModalOpen(true);
                  }}
                  onOpenAddModal={() => setIsAddModalOpen(true)}
                  onSeedData={handleSeedData}
                  isSeeding={isSeeding}
                  vendors={vendors}
                />
              )}
            </div>
          ) : (
            <>
              {/* Fallback / Default view */}
              <StockOverview
                cylinders={cylinders}
                onSelectAgingFilter={(cat) => setAgingFilter(cat)}
                activeAgingFilter={agingFilter}
                onOpenAgingPage={() => setActiveTab('AGING')}
                onOpenReconciliation={() => setActiveTab('RECONCILIATION')}
              />

              <StockOnHandMatrix
                cylinders={cylinders}
                selectedWarehouse={activeWarehouseScope}
                warehouses={warehouses}
              />

              {loading ? (
                <div className="bg-white border border-[#E2E8F0] rounded-2xl p-12 text-center text-xs text-[#64748B] shadow-xs">
                  <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  <span>Memuat data inventaris tabung real-time...</span>
                </div>
              ) : (
                <CylinderList
                  cylinders={displayCylinders}
                  selectedWarehouse={activeWarehouseScope}
                  agingFilter={agingFilter}
                  mode="STOCK_ON_HAND"
                  transfers={transfers}
                  transactions={transactions}
                  onViewDetails={(cyl) => setDetailCylinder(cyl)}
                  onOpenTransaction={(cyl, defaultType) => {
                    setTrxCylinder(cyl);
                    setDefaultTrxType(defaultType);
                  }}
                  onViewQrCode={(cyl) => setQrCylinder(cyl)}
                  onEditCylinder={(cyl) => setEditCylinder(cyl)}
                  onPreviewPhoto={(url, title) => setPreviewPhoto({ url, title })}
                  onOpenReceiveModal={() => setIsReceiveModalOpen(true)}
                  onOpenIssueModal={(cyl) => {
                    setIssueCylinderTarget(cyl || null);
                    setIsIssueModalOpen(true);
                  }}
                  onOpenReturnModal={(cyl) => {
                    setReturnCylinderTarget(cyl || null);
                    setIsReturnModalOpen(true);
                  }}
                  onOpenReturnVendorModal={(cyl) => {
                    setReturnToVendorTargetCylinder(cyl || null);
                    setIsReturnToVendorModalOpen(true);
                  }}
                  onOpenTransferModal={(cyl, mode) => {
                    setTransferCylinderTarget(cyl || null);
                    setTransferInitialTab(mode || 'DISPATCH');
                    setIsTransferModalOpen(true);
                  }}
                  onOpenHistoryModal={(cyl) => {
                    setHistoryTargetCylinder(cyl || null);
                    setHistoryTargetNumber(cyl?.cylinderNumber || null);
                    setIsHistoryModalOpen(true);
                  }}
                  onOpenAddModal={() => setIsAddModalOpen(true)}
                  onSeedData={handleSeedData}
                  isSeeding={isSeeding}
                  vendors={vendors}
                />
              )}
            </>
          )}
      </main>

      {/* Floating Action Button (FAB) for Smartphone Camera QR Scanner */}
      <button
        type="button"
        onClick={() => setIsQrScannerOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2 px-4 py-3 bg-[#2563EB] hover:bg-blue-700 text-white rounded-full shadow-xl shadow-blue-500/25 border border-blue-400/40 hover:scale-105 active:scale-95 transition group"
        title="Pindai QR Code Tabung dengan Kamera Smartphone"
      >
        <div className="relative">
          <QrCode className="w-5 h-5 group-hover:rotate-6 transition duration-200" />
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping" />
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full" />
        </div>
        <span className="text-xs font-bold tracking-wide pr-1">Scan QR</span>
      </button>

      {/* Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white py-4 text-center text-xs text-[#64748B] pb-20 sm:pb-4">
        Cylinder Inventory & Tracking System • Multi-Warehouse IDMG • LBCT • SPCT • Role-Based Access Control (RBAC)
      </footer>
      </div>

      {/* MODALS */}
      {/* 1. Detail & Movement History Modal */}
      <CylinderDetailModal
        cylinder={detailCylinder}
        onClose={() => setDetailCylinder(null)}
        onOpenTransaction={(cyl, type) => {
          setTrxCylinder(cyl);
          setDefaultTrxType(type);
        }}
        onOpenIssueModal={(cyl) => {
          setDetailCylinder(null);
          setIssueCylinderTarget(cyl);
          setIsIssueModalOpen(true);
        }}
        onOpenReturnModal={(cyl) => {
          setDetailCylinder(null);
          setReturnCylinderTarget(cyl);
          setIsReturnModalOpen(true);
        }}
        onOpenTransferModal={(cyl, mode) => {
          setDetailCylinder(null);
          setTransferCylinderTarget(cyl);
          setTransferInitialTab(mode || 'DISPATCH');
          setIsTransferModalOpen(true);
        }}
        onOpenQrCode={(cyl) => setQrCylinder(cyl)}
        onOpenEdit={(cyl) => setEditCylinder(cyl)}
        onOpenAdjustStatus={(cyl) => {
          setDetailCylinder(null);
          setAdjustStatusCylinder(cyl);
        }}
        onPreviewPhoto={(url, title) => setPreviewPhoto({ url, title })}
        onOpenHistoryModal={(cyl) => {
          setDetailCylinder(null);
          setHistoryTargetCylinder(cyl);
          setHistoryTargetNumber(cyl.cylinderNumber);
          setIsHistoryModalOpen(true);
        }}
        onOpenLiveInspection={(cyl) => {
          setDetailCylinder(null);
          setInspectionTargetCylinder(cyl);
          setActiveTab('LIVE_INSPECTION');
        }}
        vendors={vendors}
      />

      <AdjustStatusModal
        cylinder={adjustStatusCylinder}
        isOpen={!!adjustStatusCylinder}
        onClose={() => setAdjustStatusCylinder(null)}
        onSuccess={() => {
          setAdjustStatusCylinder(null);
          handleManualRefresh();
          showToast('Status tabung berhasil disesuaikan secara administratif.');
        }}
      />

      {/* 2. Transaction Modal */}
      <TransactionModal
        cylinder={trxCylinder}
        defaultType={defaultTrxType}
        onClose={() => {
          setTrxCylinder(null);
          setDefaultTrxType(undefined);
        }}
        onSuccess={() => {
          showToast(`Transaksi untuk tabung ${trxCylinder?.cylinderNumber} berhasil disimpan!`);
        }}
      />



      {/* 3.5. Receive Cylinder from Vendor Modal (Vendor -> Warehouse -> Cylinder) */}
      <ReceiveTransactionModal
        isOpen={isReceiveModalOpen}
        cylinderSizes={cylinderSizes}
        onClose={() => setIsReceiveModalOpen(false)}
        onOpenExcelImport={() => {
          setIsReceiveModalOpen(false);
          setIsReceiveExcelImportOpen(true);
        }}
        onSuccess={() => {
          showToast('Transaksi RECEIVE dari vendor berhasil diproses!');
        }}
        onViewQrCode={(cyl) => setQrCylinder(cyl)}
      />

      {/* 3.5.b. Bulk Excel Import Receive Modal */}
      <ReceiveExcelImportModal
        isOpen={isReceiveExcelImportOpen}
        onClose={() => setIsReceiveExcelImportOpen(false)}
        onSuccess={() => {
          showToast('Transaksi bulk import RECEIVE berhasil diproses dan disimpan ke inventaris!');
        }}
        vendors={vendors}
      />

      {/* 3.6. Issue Cylinder Modal (Warehouse -> In Use) */}
      <IssueTransactionModal
        isOpen={isIssueModalOpen}
        initialCylinder={issueCylinderTarget}
        departments={departments}
        onClose={() => {
          setIsIssueModalOpen(false);
          setIssueCylinderTarget(null);
        }}
        onSuccess={() => {
          showToast('Transaksi ISSUE (pengeluaran tabung) berhasil diproses!');
        }}
        onViewDetails={(cyl) => setDetailCylinder(cyl)}
        onViewQrCode={(cyl) => setQrCylinder(cyl)}
        onViewHistory={(cyl) => setDetailCylinder(cyl)}
      />

      {/* 3.7. Return Cylinder Modal (In Use -> Warehouse) */}
      <ReturnTransactionModal
        isOpen={isReturnModalOpen}
        initialCylinder={returnCylinderTarget}
        onClose={() => {
          setIsReturnModalOpen(false);
          setReturnCylinderTarget(null);
        }}
        onSuccess={() => {
          showToast('Transaksi RETURN (pengembalian tabung ke gudang) berhasil diproses!');
        }}
        onViewDetails={(cyl) => setDetailCylinder(cyl)}
        onViewQrCode={(cyl) => setQrCylinder(cyl)}
        onViewHistory={(cyl) => setDetailCylinder(cyl)}
      />

      {/* 3.8. Return to Vendor Modal (Warehouse IDMG/LBCT/SPCT -> Vendor) */}
      <ReturnToVendorModal
        isOpen={isReturnToVendorModalOpen}
        targetCylinder={returnToVendorTargetCylinder}
        vendors={vendors}
        cylinders={cylinders}
        warehouses={warehouses}
        transactions={transactions}
        onClose={() => {
          setIsReturnToVendorModalOpen(false);
          setReturnToVendorTargetCylinder(null);
        }}
        onSuccess={() => {
          showToast('Transaksi RETURN TO VENDOR (pengeluaran tabung ke vendor) berhasil diproses!');
        }}
      />

      {/* 3.9. Inter-Warehouse Transfer Modal (IDMG ⇄ LBCT ⇄ SPCT) */}
      <TransferTransactionModal
        isOpen={isTransferModalOpen}
        initialCylinder={transferCylinderTarget}
        initialTab={transferInitialTab}
        onClose={() => {
          setIsTransferModalOpen(false);
          setTransferCylinderTarget(null);
        }}
        onSuccess={() => {
          showToast('Transaksi transfer antar-warehouse berhasil diperbarui!');
        }}
        onViewCylinderDetails={(cyl) => setDetailCylinder(cyl)}
      />

      {/* 3.9. Dedicated Cylinder History & Movement Ledger Modal */}
      <CylinderHistoryModal
        isOpen={isHistoryModalOpen}
        initialCylinder={historyTargetCylinder}
        initialCylinderNumber={historyTargetNumber}
        cylindersList={cylinders}
        onClose={() => {
          setIsHistoryModalOpen(false);
          setHistoryTargetCylinder(null);
          setHistoryTargetNumber(null);
        }}
        onPreviewPhoto={(url, title) => setPreviewPhoto({ url, title })}
        onOpenIssueModal={(cyl) => {
          setIsHistoryModalOpen(false);
          setIssueCylinderTarget(cyl);
          setIsIssueModalOpen(true);
        }}
        onOpenReturnModal={(cyl) => {
          setIsHistoryModalOpen(false);
          setReturnCylinderTarget(cyl);
          setIsReturnModalOpen(true);
        }}
        onOpenTransferModal={(cyl, mode) => {
          setIsHistoryModalOpen(false);
          setTransferCylinderTarget(cyl);
          setTransferInitialTab(mode || 'DISPATCH');
          setIsTransferModalOpen(true);
        }}
      />

      {/* 4. Edit Cylinder Modal */}
      <EditCylinderModal
        cylinder={editCylinder}
        isOpen={!!editCylinder}
        cylinderSizes={cylinderSizes}
        onClose={() => setEditCylinder(null)}
        onSuccess={(updatedNum) => {
          showToast(`Data tabung ${updatedNum} berhasil diperbarui!`);
          setEditCylinder(null);
        }}
      />

      {/* 5. Photo Preview Modal */}
      <PhotoPreviewModal
        photoUrl={previewPhoto?.url || null}
        title={previewPhoto?.title || 'Preview Foto Tabung'}
        subtitle={previewPhoto?.subtitle}
        onClose={() => setPreviewPhoto(null)}
      />

      {/* 6. QR Code Label Modal */}
      <QRCodeModal
        cylinder={qrCylinder}
        onClose={() => setQrCylinder(null)}
      />

      {/* 7. QR Code Hardware / Fast Scanner Modal */}
      <QRCodeScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        availableCylinders={cylinders}
        onSelectCylinder={(cyl) => setDetailCylinder(cyl)}
      />

      {/* 8. Immutable Audit Trail Modal (Supervisor & Admin) */}
      <AuditTrailModal
        isOpen={isAuditModalOpen}
        onClose={() => setIsAuditModalOpen(false)}
      />

      {/* 9. User Profile & Session Modal */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />

      {/* 10. Database Test Suite Modal */}
      <DatabaseTestModal
        isOpen={isDbTestModalOpen}
        onClose={() => setIsDbTestModalOpen(false)}
      />

      {/* 11. Fullscreen Stock On Hand Matrix & Export Modal */}
      <StockOnHandModal
        isOpen={isStockOnHandModalOpen}
        onClose={() => setIsStockOnHandModalOpen(false)}
        cylinders={cylinders}
        selectedWarehouse={activeWarehouseScope}
        warehouses={warehouses}
      />

      {/* 12. Notification Center Modal */}
      <NotificationCenterModal
        isOpen={isNotificationCenterOpen}
        onClose={() => setIsNotificationCenterOpen(false)}
        notifications={notifications}
        onMarkAsRead={handleMarkAsRead}
        onMarkAllAsRead={handleMarkAllAsRead}
        onSelectCylinder={(cylId) => {
          const found = cylinders.find((c) => c.id === cylId);
          if (found) {
            setDetailCylinder(found);
          } else {
            showToast(`Tabung ID ${cylId} tidak ditemukan dalam list aktif`, 'error');
          }
        }}
      />

      {/* 13. AI Cylinder Analyst Modal (Gemini) */}
      <AiAnalystModal
        isOpen={isAiAnalystOpen}
        onClose={() => setIsAiAnalystOpen(false)}
        cylinders={cylinders}
        transfers={transfers}
        vendors={vendors}
        warehouses={warehouses}
        userProfile={userProfile}
      />

      {/* 14. Mandatory Password Change Modal */}
      <MandatoryPasswordChangeModal />

      {/* 15. Automatic Inactivity Logout Warning Modal (4 min warning, 5 min timeout) */}
      <InactivityWarningModal
        isOpen={isWarningOpen}
        remainingSeconds={remainingSeconds}
        onStayLoggedIn={resetActivityTimer}
        onLogoutNow={() => triggerAutoLogout('Sesi diakhiri secara manual dari peringatan inaktivitas.')}
      />
    </div>
  );
}

export default function App() {
  useEffect(() => {
    // Strict Session Management: ensure localStorage auth state is cleared on hard refresh or tab close / new session
    const handleUnload = () => {
      localStorage.removeItem('cylinder_user_profile');
      localStorage.removeItem('cylinder_user_role');
      localStorage.removeItem('cylinder_user_warehouse');
      localStorage.removeItem('cylinder_session_active');
      sessionStorage.clear();
    };

    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, []);

  return (
    <AuthProvider>
      <Dashboard />
    </AuthProvider>
  );
}
