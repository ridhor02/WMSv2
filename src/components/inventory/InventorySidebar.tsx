import React from 'react';
import {
  Boxes,
  Barcode,
  LayoutDashboard,
  FileText,
  ArrowLeft,
  Shield,
  HardHat,
  ClipboardCheck,
  Settings,
  Printer,
  Wrench,
  PackagePlus,
  PackageMinus,
  ArrowRightLeft,
  History,
  Package,
  BarChart3,
  QrCode,
} from 'lucide-react';
import { UserRole, Warehouse } from '../../types';
import { useAuth } from '../../context/AuthContext';

export type InventoryTab =
  | 'INVENTORY_DASHBOARD'
  | 'MASTER_SPAREPART'
  | 'STOCK_ON_HAND'
  | 'STOCK_CARD'
  | 'INVENTORY_REPORTS'
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'WAREHOUSE_TRANSFER'
  | 'TRANSACTION_HISTORY'
  | 'QR_CODE_PRINT';

interface InventorySidebarProps {
  activeTab: InventoryTab;
  onSelectTab: (tab: InventoryTab) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onReturnToHub: () => void;
}

export const InventorySidebar: React.FC<InventorySidebarProps> = ({
  activeTab,
  onSelectTab,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
  onReturnToHub,
}) => {
  const { userProfile, currentRole, assignedWarehouse, hasPermission } = useAuth();
  const canSelectModule = hasPermission('MODULE_SELECTION', 'view');

  const menuItems: { id: InventoryTab; label: string; icon: any; badge?: string }[] = [
    {
      id: 'INVENTORY_DASHBOARD',
      label: 'Inventory Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'MASTER_SPAREPART',
      label: 'Master Sparepart',
      icon: Boxes,
    },
    {
      id: 'STOCK_ON_HAND',
      label: 'Stock On Hand',
      icon: Package,
    },
    {
      id: 'STOCK_CARD',
      label: 'Kartu Stock Digital',
      icon: FileText,
    },
    {
      id: 'INVENTORY_REPORTS',
      label: 'Laporan Pergerakan',
      icon: BarChart3 || FileText,
    },
    {
      id: 'STOCK_IN',
      label: 'Stock In (Penerimaan)',
      icon: PackagePlus,
    },
    {
      id: 'STOCK_OUT',
      label: 'Stock Out (Pengeluaran)',
      icon: PackageMinus,
    },
    {
      id: 'WAREHOUSE_TRANSFER',
      label: 'Transfer Antar Gudang',
      icon: ArrowRightLeft,
    },
    {
      id: 'TRANSACTION_HISTORY',
      label: 'Histori Transaksi',
      icon: History,
    },
    {
      id: 'QR_CODE_PRINT',
      label: 'Cetak QR Code 70x50mm',
      icon: QrCode,
    },
  ];

  const getRoleBadgeStyle = (role: UserRole) => {
    switch (role) {
      case 'ADMIN':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'SUPERVISOR':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'STOREMAN':
        return 'bg-blue-50 text-blue-700 border-blue-200';
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden backdrop-blur-xs"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 bg-[#0F172A] text-white flex flex-col transition-all duration-300 ${
          isCollapsed ? 'w-20' : 'w-64'
        } ${isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Top Brand / Return to Hub */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          {!isCollapsed ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-900 flex items-center justify-center font-black shadow-md">
                <Barcode className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xs font-black uppercase tracking-wider text-amber-400 truncate">
                  Kartu Stock & Barcode
                </h1>
                <p className="text-[10px] text-slate-400 truncate">Inventory Suite</p>
              </div>
            </div>
          ) : (
            <div className="mx-auto w-9 h-9 rounded-xl bg-amber-500 text-slate-900 flex items-center justify-center font-black">
              <Barcode className="w-5 h-5" />
            </div>
          )}
        </div>

        {/* Back to Hub Button */}
        <div className="p-3 border-b border-slate-800">
          <button
            onClick={onReturnToHub}
            className={`w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs transition flex items-center gap-2 ${
              isCollapsed ? 'justify-center' : ''
            }`}
            title={canSelectModule ? 'Kembali ke Warehouse Hub' : 'Kembali ke Cylinder Management'}
          >
            <ArrowLeft className="w-4 h-4 text-amber-400 shrink-0" />
            {!isCollapsed && (
              <span className="truncate">
                {canSelectModule ? 'Kembali ke Hub' : 'Cylinder System'}
              </span>
            )}
          </button>
        </div>

        {/* Navigation Menu */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
          {!isCollapsed && (
            <p className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-slate-500 mb-2">
              Menu Inventory
            </p>
          )}
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id as InventoryTab);
                  if (isMobileOpen) onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition group relative ${
                  isActive
                    ? 'bg-amber-500 text-slate-900 shadow-md shadow-amber-500/20'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                } ${isCollapsed ? 'justify-center' : ''}`}
                title={isCollapsed ? item.label : undefined}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-slate-900' : 'text-amber-400'}`} />
                {!isCollapsed && (
                  <span className="flex-1 text-left truncate">{item.label}</span>
                )}
                {!isCollapsed && item.badge && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono uppercase ${isActive ? 'bg-slate-900 text-amber-300' : 'bg-slate-800 text-amber-400'}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* User Info Footer */}
        {!isCollapsed && userProfile && (
          <div className="p-3 border-t border-slate-800 bg-slate-900/50">
            <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-slate-800/60">
              <span className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 font-bold text-xs flex items-center justify-center shrink-0">
                {userProfile.displayName ? userProfile.displayName.charAt(0).toUpperCase() : 'U'}
              </span>
              <div className="min-w-0 flex-1 text-left">
                <p className="text-xs font-bold text-slate-200 truncate">
                  {userProfile.displayName || userProfile.email}
                </p>
                <div className="flex items-center gap-1 mt-0.5">
                  <span className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold border ${getRoleBadgeStyle(currentRole)}`}>
                    {currentRole}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Collapse Toggle */}
        <div className="p-3 border-t border-slate-800 flex items-center justify-between">
          {!isCollapsed && (
            <span className="text-[10px] text-slate-500 font-mono">v1.2.0 Hub</span>
          )}
          <button
            onClick={onToggleCollapse}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition mx-auto lg:mx-0"
            title="Toggle Sidebar"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </aside>
    </>
  );
};
