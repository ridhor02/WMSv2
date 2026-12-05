import React, { useState, useEffect } from 'react';
import { InventorySidebar, InventoryTab } from './InventorySidebar';
import { InventoryDashboard } from './InventoryDashboard';
import { MasterSparepartPage } from './MasterSparepartPage';
import { StockOnHandPage } from './StockOnHandPage';
import { StockCardPage } from './StockCardPage';
import { InventoryReportsPage } from './InventoryReportsPage';
import { StockInPage } from './StockInPage';
import { StockOutPage } from './StockOutPage';
import { TransferWarehousePage } from './TransferWarehousePage';
import { InventoryTransactionsPage } from './InventoryTransactionsPage';
import { QRCodePage } from './QRCodePage';
import { AddSparepartModal } from './AddSparepartModal';
import { EditSparepartModal } from './EditSparepartModal';
import { SparepartDetailModal } from './SparepartDetailModal';
import { InventorySparepart, InventoryBalance, InventoryTransaction } from '../../types';
import {
  subscribeToSpareparts,
  subscribeToInventoryBalances,
  subscribeToInventoryTransactions,
} from '../../services/inventoryService';
import { Menu, Bell, Search, Barcode, ArrowLeft, LogOut, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface InventoryAppProps {
  onReturnToHub: () => void;
}

export const InventoryApp: React.FC<InventoryAppProps> = ({ onReturnToHub }) => {
  const { userProfile, currentRole, logout, hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState<InventoryTab>('INVENTORY_DASHBOARD');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [spareparts, setSpareparts] = useState<InventorySparepart[]>([]);
  const [balances, setBalances] = useState<InventoryBalance[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editSparepartTarget, setEditSparepartTarget] = useState<InventorySparepart | null>(null);
  const [detailSparepartTarget, setDetailSparepartTarget] = useState<InventorySparepart | null>(null);

  // Toast notification state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  useEffect(() => {
    setLoading(true);
    const unsubSpareparts = subscribeToSpareparts(
      (list) => {
        setSpareparts(list);
        setLoading(false);
      },
      (err) => console.error('Error in spareparts sub:', err)
    );

    const unsubBalances = subscribeToInventoryBalances(
      (list) => setBalances(list),
      (err) => console.error('Error in balances sub:', err)
    );

    const unsubTransactions = subscribeToInventoryTransactions(
      (list) => setTransactions(list),
      (err) => console.error('Error in transactions sub:', err)
    );

    return () => {
      unsubSpareparts();
      unsubBalances();
      unsubTransactions();
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex font-sans">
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

      {/* Sidebar */}
      <InventorySidebar
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onReturnToHub={onReturnToHub}
      />

      {/* Main Wrapper */}
      <div
        className={`flex-1 flex flex-col transition-all duration-300 ${
          isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-64'
        }`}
      >
        {/* Top Header */}
        <header className="min-h-[4rem] py-2.5 bg-white border-b border-[#E2E8F0] sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              onClick={onReturnToHub}
              className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs transition flex items-center gap-1.5 border border-amber-200"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{hasPermission('MODULE_SELECTION', 'view') ? 'Hub' : 'Cylinder'}</span>
            </button>
            <div>
              <h2 className="text-xs sm:text-sm font-extrabold text-[#0F172A] tracking-tight">
                Kartu Stock & Barcode Module
              </h2>
              <p className="text-[10px] text-slate-500">Inventory & Sparepart Management Suite</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <span className="font-bold text-slate-800">{userProfile?.displayName || userProfile?.email}</span>
              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">{currentRole}</span>
            </div>
            <button
              onClick={() => logout('Logout from Inventory Module')}
              className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition"
              title="Keluar Sesi"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 space-y-3">
              <div className="w-10 h-10 border-4 border-amber-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-bold text-slate-700">Memuat data inventory...</p>
            </div>
          ) : activeTab === 'INVENTORY_DASHBOARD' ? (
            <InventoryDashboard
              spareparts={spareparts}
              onOpenAddModal={() => setIsAddModalOpen(true)}
              onNavigateMaster={() => setActiveTab('MASTER_SPAREPART')}
            />
          ) : activeTab === 'MASTER_SPAREPART' ? (
            <MasterSparepartPage
              spareparts={spareparts}
              onOpenAddModal={() => setIsAddModalOpen(true)}
              onOpenEditModal={(item) => setEditSparepartTarget(item)}
              onOpenDetailModal={(item) => setDetailSparepartTarget(item)}
              onRefresh={() => {}}
              showToast={showToast}
            />
          ) : activeTab === 'STOCK_ON_HAND' ? (
            <StockOnHandPage
              spareparts={spareparts}
              balances={balances}
              showToast={showToast}
            />
          ) : activeTab === 'STOCK_CARD' ? (
            <StockCardPage
              spareparts={spareparts}
              balances={balances}
              transactions={transactions}
              showToast={showToast}
            />
          ) : activeTab === 'INVENTORY_REPORTS' ? (
            <InventoryReportsPage
              transactions={transactions}
              spareparts={spareparts}
              showToast={showToast}
            />
          ) : activeTab === 'STOCK_IN' ? (
            <StockInPage
              spareparts={spareparts}
              balances={balances}
              transactions={transactions}
              showToast={showToast}
            />
          ) : activeTab === 'STOCK_OUT' ? (
            <StockOutPage
              spareparts={spareparts}
              balances={balances}
              transactions={transactions}
              showToast={showToast}
            />
          ) : activeTab === 'WAREHOUSE_TRANSFER' ? (
            <TransferWarehousePage
              spareparts={spareparts}
              balances={balances}
              transactions={transactions}
              showToast={showToast}
            />
          ) : activeTab === 'TRANSACTION_HISTORY' ? (
            <InventoryTransactionsPage
              transactions={transactions}
            />
          ) : activeTab === 'QR_CODE_PRINT' ? (
            <QRCodePage
              spareparts={spareparts}
              showToast={showToast}
            />
          ) : (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-4 max-w-lg mx-auto mt-12">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <Barcode className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Fitur Segera Hadir (Stage 4)</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Kartu Stock Digital dan Pencetakan Label Barcode Code-128 ukuran 70x50 mm sedang disiapkan untuk rilis tahap berikutnya.
              </p>
              <button
                onClick={() => setActiveTab('INVENTORY_DASHBOARD')}
                className="px-5 py-2.5 rounded-xl bg-amber-600 text-white font-bold text-xs shadow-md"
              >
                Kembali ke Dashboard
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      <AddSparepartModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={() => {}}
        showToast={showToast}
      />

      <EditSparepartModal
        isOpen={!!editSparepartTarget}
        onClose={() => setEditSparepartTarget(null)}
        onSuccess={() => {}}
        sparepart={editSparepartTarget}
        showToast={showToast}
      />

      <SparepartDetailModal
        isOpen={!!detailSparepartTarget}
        onClose={() => setDetailSparepartTarget(null)}
        sparepart={detailSparepartTarget}
        onEdit={(item) => {
          setDetailSparepartTarget(null);
          setEditSparepartTarget(item);
        }}
      />
    </div>
  );
};
