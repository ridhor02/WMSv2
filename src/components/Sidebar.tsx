import React from 'react';
import {
  TrendingUp,
  PackagePlus,
  PlayCircle,
  RotateCcw,
  Truck,
  ArrowRightLeft,
  Boxes,
  Layers,
  History,
  Clock,
  Scale,
  FileText,
  Bell,
  Shield,
  ShieldCheck,
  Users,
  Settings,
  Database,
  ChevronLeft,
  ChevronRight,
  LogOut,
  MapPin,
  Sparkles,
  Building2,
  FileSpreadsheet,
  Video,
} from 'lucide-react';
import { UserRole, Warehouse } from '../types';
import { useAuth } from '../context/AuthContext';

export type SidebarTab =
  | 'DASHBOARD'
  | 'CYLINDER_MASTER'
  | 'STOCK_ON_HAND'
  | 'AGING'
  | 'MASTER_VENDOR'
  | 'MASTER_WAREHOUSE'
  | 'MASTER_DEPARTMENT'
  | 'MASTER_CYLINDER_SIZE'
  | 'RECONCILIATION'
  | 'VENDOR_RETURN_APPROVAL'
  | 'TRANSACTION_REPORTS'
  | 'VENDOR_RETURN_REPORTS'
  | 'REPORTS'
  | 'NOTIFICATIONS'
  | 'AUDIT'
  | 'USER_MANAGEMENT'
  | 'SETTINGS'
  | 'DATABASE_MAINTENANCE'
  | 'DB_TEST'
  | 'MSDS_MANAGEMENT'
  | 'LIVE_INSPECTION'
  | 'UNAUTHORIZED';

interface MenuItem {
  id: SidebarTab | string;
  label: string;
  icon: any;
  roles: string[];
  badge?: number;
  action?: () => void;
  reportCategory?: string;
}

interface MenuGroup {
  title: string;
  items: MenuItem[];
}

interface SidebarProps {
  activeTab: SidebarTab;
  onSelectTab: (tab: SidebarTab) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  currentRole: UserRole;
  assignedWarehouse: Warehouse | 'ALL';
  selectedWarehouse: Warehouse | 'ALL';
  onSelectWarehouse: (wh: Warehouse | 'ALL') => void;
  onOpenReceiveModal: () => void;
  onOpenReceiveExcelImport?: () => void;
  onOpenIssueModal: () => void;
  onOpenReturnModal: () => void;
  onOpenReturnVendorModal?: () => void;
  onOpenTransferModal: (mode?: 'DISPATCH' | 'LIST' | 'RECEIVE') => void;
  onOpenAddModal: () => void;
  unreadNotificationCount: number;
  pendingInspectionCount?: number;
  onNavigateTxReport?: (category?: any) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  currentRole,
  assignedWarehouse,
  selectedWarehouse,
  onSelectWarehouse,
  onOpenReceiveModal,
  onOpenReceiveExcelImport,
  onOpenIssueModal,
  onOpenReturnModal,
  onOpenReturnVendorModal,
  onOpenTransferModal,
  onOpenAddModal,
  unreadNotificationCount,
  pendingInspectionCount = 0,
  onNavigateTxReport,
}) => {
  const { hasPermission } = useAuth();
  const warehouses: (Warehouse | 'ALL')[] = ['ALL', 'IDMG', 'LBCT', 'SPCT'];

  const menuGroups: MenuGroup[] = [
    {
      title: 'OVERVIEW',
      items: [
        {
          id: 'DASHBOARD',
          label: 'Management Dashboard',
          icon: TrendingUp,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
      ],
    },
    {
      title: 'INVENTORY',
      items: [
        {
          id: 'CYLINDER_MASTER',
          label: 'Cylinder Master',
          icon: Boxes,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'STOCK_ON_HAND',
          label: 'Stock On Hand',
          icon: Layers,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'AGING',
          label: 'Aging Monitoring',
          icon: Clock,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'LIVE_INSPECTION',
          label: 'Live AI Inspection',
          icon: Video,
          badge: pendingInspectionCount,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
      ],
    },
    {
      title: 'TRANSACTIONS',
      items: [
        {
          id: 'RECEIVE_MODAL',
          label: 'Receive from Vendor',
          icon: PackagePlus,
          roles: ['ADMIN', 'STOREMAN'],
          action: onOpenReceiveModal,
          reportCategory: 'RECEIVE',
        },
        {
          id: 'ISSUE_MODAL',
          label: 'Transaction Issue',
          icon: PlayCircle,
          roles: ['ADMIN', 'STOREMAN'],
          action: onOpenIssueModal,
          reportCategory: 'ISSUE',
        },
        {
          id: 'RETURN_MODAL',
          label: 'Transaction Return',
          icon: RotateCcw,
          roles: ['ADMIN', 'STOREMAN'],
          action: onOpenReturnModal,
          reportCategory: 'RETURN',
        },
        {
          id: 'TRANSFER_MODAL',
          label: 'Transfer Warehouse',
          icon: ArrowRightLeft,
          roles: ['ADMIN', 'STOREMAN', 'SUPERVISOR'],
          action: () => onOpenTransferModal('DISPATCH'),
          reportCategory: 'TRANSFER',
        },
        {
          id: 'RETURN_VENDOR_MODAL',
          label: 'Return to Vendor',
          icon: Truck,
          roles: ['ADMIN', 'STOREMAN'],
          action: onOpenReturnVendorModal,
          reportCategory: 'RETURN_TO_VENDOR',
        },
      ],
    },
    {
      title: 'MANAGEMENT',
      items: [
        {
          id: 'MASTER_VENDOR',
          label: 'Master Vendor',
          icon: Building2,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'MASTER_WAREHOUSE',
          label: 'Master Warehouse',
          icon: MapPin,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'MASTER_DEPARTMENT',
          label: 'Master Departemen / Divisi',
          icon: Users,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'MASTER_CYLINDER_SIZE',
          label: 'Master Ukuran Tabung',
          icon: Scale,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'RECONCILIATION',
          label: 'Vendor Reconciliation',
          icon: Scale,
          roles: ['ADMIN', 'SUPERVISOR'],
        },
        {
          id: 'VENDOR_RETURN_APPROVAL',
          label: 'Vendor Return & Approval',
          icon: ShieldCheck,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'MSDS_MANAGEMENT',
          label: 'Dokumen MSDS (Google Drive)',
          icon: FileText,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
      ],
    },
    {
      title: 'REPORTS & ANALYTICS',
      items: [
        {
          id: 'TRANSACTION_REPORTS',
          label: 'Transaction Reports (Excel/PDF)',
          icon: FileSpreadsheet,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'VENDOR_RETURN_REPORTS',
          label: 'Vendor Return Reports',
          icon: FileText,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'REPORTS',
          label: 'Reports & Analytics',
          icon: FileText,
          roles: ['ADMIN', 'SUPERVISOR'],
        },
      ],
    },
    {
      title: 'SYSTEM',
      items: [
        {
          id: 'NOTIFICATIONS',
          label: 'Notifications',
          icon: Bell,
          badge: unreadNotificationCount,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'AUDIT',
          label: 'Audit Trail',
          icon: Shield,
          roles: ['ADMIN', 'SUPERVISOR'],
        },
        {
          id: 'USER_MANAGEMENT',
          label: 'Manajemen Pengguna',
          icon: Users,
          roles: ['ADMIN'],
        },
        {
          id: 'DATABASE_MAINTENANCE',
          label: 'Maintenance Database (Reset Data)',
          icon: Database,
          roles: ['ADMIN'],
        },
        {
          id: 'SETTINGS',
          label: 'Settings & Profile',
          icon: Settings,
          roles: ['ADMIN', 'SUPERVISOR', 'STOREMAN'],
        },
        {
          id: 'DB_TEST',
          label: 'Database Test',
          icon: Database,
          roles: ['ADMIN'],
        },
      ],
    },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E2E8F0] text-[#334155] shadow-xs">
      {/* Brand & Collapse Header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-[#E2E8F0] shrink-0 bg-white">
        {!isCollapsed && (
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shadow-md shadow-blue-600/20 shrink-0 text-white">
              <Boxes className="w-5 h-5 text-white" />
            </div>
            <div className="truncate">
              <h1 className="font-extrabold text-sm tracking-wide text-[#0F172A] truncate">
                CYLINDERNET
              </h1>
              <p className="text-[10px] text-[#64748B] font-mono tracking-wider">
                LOGISTICS v3.2
              </p>
            </div>
          </div>
        )}
        {isCollapsed && (
          <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shadow-md mx-auto text-white">
            <Boxes className="w-5 h-5 text-white" />
          </div>
        )}
        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#64748B] hover:text-[#0F172A] transition hidden lg:flex items-center justify-center"
          title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Warehouse Selector in Sidebar */}
      {!isCollapsed && (
        <div className="p-3 border-b border-[#E2E8F0] bg-slate-50/70">
          <div className="text-[10px] font-semibold text-[#64748B] mb-1.5 uppercase tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1">
              <MapPin className="w-3 h-3 text-[#2563EB]" /> Warehouse Scope
            </span>
            {assignedWarehouse !== 'ALL' && (
              <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-extrabold">
                {assignedWarehouse} Only
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {warehouses.map((wh) => {
              const isLocked = assignedWarehouse !== 'ALL' && wh !== assignedWarehouse;
              return (
                <button
                  key={wh}
                  disabled={isLocked}
                  onClick={() => !isLocked && onSelectWarehouse(wh)}
                  title={isLocked ? `Akses Anda dikunci hanya untuk gudang ${assignedWarehouse}` : `Scope ${wh}`}
                  className={`py-1 text-[11px] font-bold rounded transition text-center ${
                    selectedWarehouse === wh
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : isLocked
                      ? 'bg-slate-100 text-slate-300 border border-slate-200 cursor-not-allowed opacity-50'
                      : 'bg-white text-[#64748B] border border-[#E2E8F0] hover:bg-slate-100 hover:text-[#0F172A]'
                  }`}
                >
                  {wh}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6 custom-scrollbar bg-white">
        {menuGroups.map((group, idx) => {
          const visibleItems = group.items.filter((item) => hasPermission(item.id, 'view'));
          if (visibleItems.length === 0) return null;

          return (
            <div key={idx} className="space-y-1">
              {!isCollapsed && (
                <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1">
                  {group.title}
                </div>
              )}
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const isModalAction = !!item.action;
                const isActive = !isModalAction && activeTab === item.id;

                return (
                  <div key={item.id} className="relative group/row flex items-center">
                    <button
                      onClick={() => {
                        if (item.action) {
                          item.action();
                        } else {
                          onSelectTab(item.id as SidebarTab);
                        }
                        if (isMobileOpen) onCloseMobile();
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition group relative ${
                        isActive
                          ? 'bg-[#EFF6FF] text-[#2563EB] font-bold shadow-xs'
                          : 'text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                      }`}
                      title={isCollapsed ? item.label : undefined}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#2563EB]' : 'text-[#64748B] group-hover:text-[#2563EB]'}`} />
                      {!isCollapsed && <span className="truncate text-left flex-1">{item.label}</span>}
                      {!isCollapsed && item.badge !== undefined && item.badge > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold shadow-xs">
                          {item.badge}
                        </span>
                      ) : null}
                      {isCollapsed && item.badge !== undefined && item.badge > 0 && (
                        <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-white" />
                      )}
                    </button>

                    {!isCollapsed && item.reportCategory && onNavigateTxReport && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateTxReport(item.reportCategory);
                          if (isMobileOpen) onCloseMobile();
                        }}
                        className="opacity-0 group-hover/row:opacity-100 transition p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 absolute right-2"
                        title={`Buka Laporan ${item.label} (Excel & PDF)`}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>


    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block fixed inset-y-0 left-0 z-40 transition-all duration-300 ${
          isCollapsed ? 'w-[72px]' : 'w-[250px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="lg:hidden fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        />
      )}

      {/* Mobile / Tablet Drawer Sidebar */}
      <aside
        className={`lg:hidden fixed inset-y-0 left-0 z-50 w-[250px] bg-white transition-transform duration-300 transform ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </aside>
    </>
  );
};
