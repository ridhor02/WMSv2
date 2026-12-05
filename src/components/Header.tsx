import React, { useState, useMemo } from 'react';
import {
  Menu,
  Bell,
  Sparkles,
  Search,
  User as UserIcon,
  Shield,
  HardHat,
  ClipboardCheck,
  LogOut,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole, Warehouse, Cylinder, TransferRecord, Transaction } from '../types';

interface HeaderProps {
  onToggleSidebar: () => void;
  onOpenNotificationCenter: () => void;
  onOpenAiAnalyst: () => void;
  onOpenProfile: () => void;
  unreadNotificationCount: number;
  cylinders: Cylinder[];
  transfers?: TransferRecord[];
  transactions?: Transaction[];
  onViewDetails: (cylinder: Cylinder) => void;
  onSwitchToMobileView?: () => void;
  onRefreshData?: () => void;
  isRefreshing?: boolean;
  globalSearchQuery: string;
  setGlobalSearchQuery: (query: string) => void;
  onReturnToHub?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleSidebar,
  onOpenNotificationCenter,
  onOpenAiAnalyst,
  onOpenProfile,
  unreadNotificationCount,
  cylinders,
  transfers = [],
  transactions = [],
  onViewDetails,
  onSwitchToMobileView,
  onRefreshData,
  isRefreshing = false,
  globalSearchQuery,
  setGlobalSearchQuery,
  onReturnToHub,
}) => {
  const { userProfile, currentRole, assignedWarehouse, logout } = useAuth();
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);

  // Filter cylinders for global search (including document numbers across transactions & transfers)
  const searchResults = useMemo(() => {
    if (!globalSearchQuery.trim()) return [];
    const q = globalSearchQuery.toLowerCase().trim();

    const matchedCylinderNumbers = new Set<string>();

    transactions.forEach((t) => {
      if (
        (t.documentNumber || '').toLowerCase().includes(q) ||
        (t.deliveryNoteNumber || '').toLowerCase().includes(q) ||
        (t.referenceDocNumber || '').toLowerCase().includes(q) ||
        (t.returnDocumentNumber || '').toLowerCase().includes(q)
      ) {
        if (t.cylinderNumber) matchedCylinderNumbers.add(t.cylinderNumber.toUpperCase());
      }
    });

    transfers.forEach((tr: any) => {
      if ((tr.documentNumber || '').toLowerCase().includes(q)) {
        if (tr.cylinderNumber) matchedCylinderNumbers.add(tr.cylinderNumber.toUpperCase());
        if (Array.isArray(tr.cylinderNumbers)) {
          tr.cylinderNumbers.forEach((cn: string) => matchedCylinderNumbers.add(cn.toUpperCase()));
        }
      }
    });

    return cylinders
      .filter((c) => {
        const cNum = (c.cylinderNumber || c.id || '').toUpperCase();
        return (
          matchedCylinderNumbers.has(cNum) ||
          (c.id || '').toLowerCase().includes(q) ||
          (c.cylinderNumber || '').toLowerCase().includes(q) ||
          (c.serialNumber || c.snNumber || '').toLowerCase().includes(q) ||
          (c.barcode || c.qrCodeData || '').toLowerCase().includes(q) ||
          (c.returnDocumentNumber || '').toLowerCase().includes(q) ||
          (c.documentNumber || '').toLowerCase().includes(q) ||
          (c.gasType || '').toLowerCase().includes(q) ||
          (c.currentWarehouse || '').toLowerCase().includes(q) ||
          (c.currentUser || c.currentPIC || '').toLowerCase().includes(q) ||
          (c.currentEquipment || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 10);
  }, [cylinders, transfers, transactions, globalSearchQuery]);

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

  const getRoleIcon = (role: UserRole) => {
    switch (role) {
      case 'ADMIN':
        return <Shield className="w-3.5 h-3.5 text-rose-600" />;
      case 'SUPERVISOR':
        return <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" />;
      case 'STOREMAN':
        return <HardHat className="w-3.5 h-3.5 text-blue-600" />;
    }
  };

  return (
    <>
      <header className="min-h-[4rem] py-2.5 bg-white border-b border-[#E2E8F0] sticky top-0 z-30 px-3 sm:px-6 flex items-center justify-between gap-3 shadow-xs">
        {/* Left: Sidebar Toggle & App Brand / Title */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            onClick={onToggleSidebar}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#334155] transition shrink-0"
            title="Toggle Sidebar Menu"
          >
            <Menu className="w-5 h-5 text-[#0F172A]" />
          </button>
          {onReturnToHub && (
            <button
              onClick={onReturnToHub}
              className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs transition flex items-center gap-1.5 shrink-0 border border-blue-200"
              title="Kembali ke Warehouse Hub"
            >
              <span>&larr; Hub</span>
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-extrabold text-[#0F172A] tracking-tight truncate">
              Cylinder Inventory & Tracking System
            </h2>
            <p className="text-[10px] sm:text-[11px] text-[#64748B] truncate">
              Real-time multi-warehouse fleet tracking & compliance
            </p>
          </div>
        </div>

        {/* Center: Global Search Cylinder Number */}
        <div className="relative hidden md:block w-72 lg:w-96">
          <div className="relative flex items-center">
            <Search className="absolute left-3 w-4 h-4 text-[#94A3B8] pointer-events-none" />
            <input
              type="text"
              value={globalSearchQuery}
              onChange={(e) => setGlobalSearchQuery(e.target.value)}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
              placeholder="Search Cylinder ID, Gas, Location..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-white border border-[#CBD5E1] text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-[#2563EB] transition shadow-xs"
            />
          </div>

          {/* Search Results Dropdown */}
          {isSearchFocused && globalSearchQuery.trim().length > 0 && (
            <div className="absolute top-full mt-1.5 left-0 right-0 bg-white border border-[#E2E8F0] rounded-xl shadow-xl max-h-80 overflow-y-auto z-50">
              {searchResults.length === 0 ? (
                <div className="p-3 text-xs text-[#64748B] text-center">
                  No cylinders found matching "{globalSearchQuery}"
                </div>
              ) : (
                searchResults.map((c) => (
                  <div
                    key={c.id}
                    onMouseDown={() => {
                      onViewDetails(c);
                      setGlobalSearchQuery('');
                    }}
                    className="p-2.5 hover:bg-slate-50 cursor-pointer border-b border-slate-100 last:border-0 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#2563EB] font-mono">{c.id}</div>
                      <div className="text-[11px] text-[#64748B]">
                        {c.gasType} • {c.currentWarehouse} ({c.status})
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200 font-semibold">
                      View
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right: AI Analyst, Notifications, User Profile */}
        <div className="flex items-center gap-2.5">
          {/* Mobile Search Toggle Button */}
          <button
            onClick={() => setIsMobileSearchOpen(!isMobileSearchOpen)}
            className="md:hidden p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#334155] transition"
            title="Search Cylinders"
          >
            <Search className="w-5 h-5" />
          </button>

          {/* Manual Refresh Database Button */}
          {onRefreshData && (
            <button
              onClick={onRefreshData}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition shadow-xs disabled:opacity-50"
              title="Refresh Database / Sinkronkan Data Manual"
            >
              <RotateCcw className={`w-3.5 h-3.5 text-emerald-600 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isRefreshing ? 'Refreshing...' : 'Refresh DB'}</span>
            </button>
          )}

          {/* AI Cylinder Analyst Button */}
          <button
            onClick={onOpenAiAnalyst}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#7C3AED] border border-purple-200 text-xs font-bold transition shadow-xs"
            title="AI Cylinder Analyst (Gemini)"
          >
            <Sparkles className="w-4 h-4 text-[#7C3AED] animate-pulse" />
            <span className="hidden sm:inline">AI Analyst</span>
          </button>

          {/* Storeman Mobile View Button */}
          {onSwitchToMobileView && (
            <button
              onClick={onSwitchToMobileView}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#2563EB] border border-blue-200 text-xs font-bold transition shadow-xs"
              title="Switch to Storeman Mobile App View"
            >
              <HardHat className="w-4 h-4 text-[#2563EB]" />
              <span className="hidden sm:inline">Mobile Storeman</span>
            </button>
          )}

          {/* Notifications Bell */}
          <button
            onClick={onOpenNotificationCenter}
            className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#334155] transition"
            title="Notification Center"
          >
            <Bell className="w-5 h-5 text-[#64748B]" />
            {unreadNotificationCount > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white animate-bounce">
                {unreadNotificationCount}
              </span>
            )}
          </button>

          {/* User Profile & Role Indicator */}
          <div
            onClick={onOpenProfile}
            className="flex items-center gap-2 pl-2 border-l border-[#E2E8F0] cursor-pointer hover:opacity-90 transition"
            title="User Profile & Settings"
          >
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#2563EB] font-bold text-xs shadow-xs">
              {userProfile?.displayName ? userProfile.displayName.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="hidden xl:block text-left">
              <div className="text-xs font-bold text-[#0F172A] truncate max-w-[120px]">
                {userProfile?.displayName || 'User'}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-[#64748B] font-mono">
                {currentRole} • {assignedWarehouse}
              </div>
            </div>
          </div>

          {/* Logout */}
          <button
            onClick={() => logout()}
            className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Search Modal Overlay */}
      {isMobileSearchOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs p-4 flex flex-col">
          <div className="bg-white rounded-2xl p-4 shadow-2xl border border-[#E2E8F0] space-y-3">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-extrabold text-[#0F172A]">Search Cylinders</h3>
              <button
                onClick={() => setIsMobileSearchOpen(false)}
                className="text-xs px-3 py-1.5 rounded-lg bg-slate-100 text-[#334155] font-bold"
              >
                Close
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-3.5 w-4 h-4 text-[#94A3B8]" />
              <input
                type="text"
                autoFocus
                value={globalSearchQuery}
                onChange={(e) => setGlobalSearchQuery(e.target.value)}
                placeholder="Search ID, Gas, Warehouse..."
                className="w-full pl-9 pr-4 py-3 rounded-xl bg-white border border-[#CBD5E1] text-sm text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2 pt-2">
              {globalSearchQuery.trim().length > 0 && searchResults.length === 0 ? (
                <div className="text-center py-6 text-xs text-[#64748B]">No cylinders found matching "{globalSearchQuery}"</div>
              ) : (
                searchResults.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => {
                      onViewDetails(c);
                      setGlobalSearchQuery('');
                      setIsMobileSearchOpen(false);
                    }}
                    className="p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl flex items-center justify-between active:bg-slate-100 cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-[#2563EB] font-mono text-sm">{c.id}</div>
                      <div className="text-xs text-[#64748B] mt-0.5">
                        {c.gasType} • {c.currentWarehouse} ({c.status})
                      </div>
                    </div>
                    <span className="text-xs px-3 py-1 rounded-lg bg-blue-50 text-[#2563EB] border border-blue-200 font-bold">
                      View
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
