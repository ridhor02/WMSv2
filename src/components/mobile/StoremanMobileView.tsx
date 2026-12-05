import React, { useState } from 'react';
import { Cylinder, Transaction, Warehouse, VendorModel, WarehouseModel, TransferRecord } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { 
  PackagePlus, 
  ArrowUpRight, 
  RotateCcw, 
  ArrowRightLeft, 
  Truck, 
  Boxes, 
  History, 
  Search, 
  QrCode, 
  Shield, 
  RefreshCw,
  LayoutDashboard
} from 'lucide-react';
import { ManagementDashboard } from '../ManagementDashboard';

import { ReceiveTransactionModal } from '../ReceiveTransactionModal';
import { IssueTransactionModal } from '../IssueTransactionModal';
import { ReturnTransactionModal } from '../ReturnTransactionModal';
import { TransferTransactionModal } from '../TransferTransactionModal';
import { ReturnToVendorModal } from '../ReturnToVendorModal';
import { CylinderHistoryModal } from '../CylinderHistoryModal';
import { CylinderDetailModal } from '../CylinderDetailModal';
import { QRCodeScannerModal } from '../QRCodeScannerModal';
import { getVendorName } from '../../utils/vendorUtils';

interface StoremanMobileViewProps {
  cylinders: Cylinder[];
  transactions: Transaction[];
  transfers: TransferRecord[];
  vendors: VendorModel[];
  warehouses: WarehouseModel[];
  onRefreshData: () => void;
  onSwitchToDesktop?: () => void;
}

type MobileTab = 'DASHBOARD' | 'STOCK' | 'SCAN' | 'TRANSACTIONS' | 'HISTORY';

export const StoremanMobileView: React.FC<StoremanMobileViewProps> = ({
  cylinders,
  transactions,
  transfers,
  vendors,
  warehouses,
  onRefreshData,
  onSwitchToDesktop,
}) => {
  const { userProfile, hasPermission } = useAuth();
  const [activeMobileTab, setActiveMobileTab] = useState<MobileTab>('DASHBOARD');

  // Modal triggers for the 7 menus
  const [isReceiveOpen, setIsReceiveOpen] = useState(false);
  const [isIssueOpen, setIsIssueOpen] = useState(false);
  const [isReturnOpen, setIsReturnOpen] = useState(false);
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [isRtvOpen, setIsRtvOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Stock & Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState<string>('ALL');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('ALL');

  // Detail / History inspection
  const [detailCylinder, setDetailCylinder] = useState<Cylinder | null>(null);
  const [historyTargetNumber, setHistoryTargetNumber] = useState<string | null>(null);

  // Filtered cylinders for Stock tab
  const filteredCylinders = cylinders.filter(c => {
    const loc = c.locationDetail || c.currentLocationDetail || '';
    const wh = c.currentWarehouse || '';
    const matchesSearch = c.cylinderNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          c.gasType.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          loc.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesWarehouse = selectedWarehouseFilter === 'ALL' || wh === selectedWarehouseFilter;
    const matchesStatus = selectedStatusFilter === 'ALL' || c.status === selectedStatusFilter;
    return matchesSearch && matchesWarehouse && matchesStatus;
  });

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex flex-col text-[#0F172A] pb-20">
      {/* Mobile Header */}
      <header className="bg-[#1E293B] text-white px-4 py-3 sticky top-0 z-30 shadow-md flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#2563EB] flex items-center justify-center font-bold text-white shadow-lg">
            CS
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight">Cylinder Storeman Mobile</h1>
            <p className="text-[11px] text-slate-300 flex items-center gap-1">
              <Shield className="w-3 h-3 text-[#38BDF8]" />
              {userProfile?.displayName || 'Storeman'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsScannerOpen(true)}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl transition-all border border-slate-700 shadow-sm"
            title="Scan QR / Barcode"
          >
            <QrCode className="w-4 h-4 text-[#38BDF8]" />
          </button>
          {onSwitchToDesktop && (
            <button
              onClick={onSwitchToDesktop}
              className="text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-700"
            >
              Web Mode
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 p-4 max-w-lg mx-auto w-full">
        {activeMobileTab === 'DASHBOARD' && hasPermission('DASHBOARD', 'view') && (
          <ManagementDashboard
            cylinders={cylinders}
            onViewDetails={setDetailCylinder}
            onOpenHistory={(_, num) => setHistoryTargetNumber(num || null)}
            onOpenAgingPage={() => setActiveMobileTab('HISTORY')}
            onOpenReconciliation={() => {}}
            onOpenTransferModal={(_, mode) => {
              setActiveMobileTab('TRANSACTIONS');
            }}
            onOpenStockOnHandModal={() => setActiveMobileTab('STOCK')}
            userRole={userProfile?.role}
            selectedWarehouse={userProfile?.assignedWarehouse || 'ALL'}
            warehouses={warehouses}
          />
        )}

        {activeMobileTab === 'STOCK' && hasPermission('STOCK_ON_HAND', 'view') && (
          <div className="space-y-4">
            {/* Search & Filter Bar */}
            <div className="bg-white p-3 rounded-2xl shadow-xs border border-slate-200 space-y-2.5">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari nomor tabung, gas, lokasi..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                />
              </div>
            </div>

            {/* Cylinder List Card View */}
            {filteredCylinders.map((cyl) => (
              <div 
                key={cyl.cylinderId || cyl.cylinderNumber}
                onClick={() => setDetailCylinder(cyl)}
                className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs hover:border-[#2563EB] transition-all cursor-pointer flex items-center justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs text-[#0F172A] bg-slate-100 px-2 py-0.5 rounded-md">
                      {cyl.cylinderNumber}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      cyl.status === 'AVAILABLE' ? 'bg-emerald-100 text-emerald-800' :
                      cyl.status === 'IN_USE' ? 'bg-blue-100 text-[#2563EB]' :
                      cyl.status === 'EMPTY' ? 'bg-amber-100 text-amber-800' :
                      'bg-purple-100 text-purple-800'
                    }`}>
                      {cyl.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {cyl.gasType} • <span className="font-semibold text-slate-800">{cyl.cylinderSize || cyl.capacity || 'Std'}</span>
                  </p>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); setHistoryTargetNumber(cyl.cylinderNumber); }}
                  className="p-2 bg-slate-50 hover:bg-slate-100 rounded-xl text-slate-600"
                >
                  <History className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeMobileTab === 'TRANSACTIONS' && (
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => setIsReceiveOpen(true)} className="p-4 bg-white rounded-2xl border border-slate-200 text-center font-bold text-xs flex flex-col items-center gap-2">
              <PackagePlus className="w-6 h-6 text-emerald-600"/> Receive
            </button>
            <button onClick={() => setIsIssueOpen(true)} className="p-4 bg-white rounded-2xl border border-slate-200 text-center font-bold text-xs flex flex-col items-center gap-2">
              <ArrowUpRight className="w-6 h-6 text-blue-600"/> Issue
            </button>
            <button onClick={() => setIsReturnOpen(true)} className="p-4 bg-white rounded-2xl border border-slate-200 text-center font-bold text-xs flex flex-col items-center gap-2">
              <RotateCcw className="w-6 h-6 text-amber-600"/> Return
            </button>
            <button onClick={() => setIsTransferOpen(true)} className="p-4 bg-white rounded-2xl border border-slate-200 text-center font-bold text-xs flex flex-col items-center gap-2">
              <ArrowRightLeft className="w-6 h-6 text-indigo-600"/> Transfer
            </button>
            <button onClick={() => setIsRtvOpen(true)} className="p-4 bg-white rounded-2xl border border-slate-200 text-center font-bold text-xs flex flex-col items-center gap-2">
              <Truck className="w-6 h-6 text-rose-600"/> RTV
            </button>
          </div>
        )}

        {activeMobileTab === 'HISTORY' && (
          <div className="space-y-3">
            {transactions.slice(0, 30).map((tx) => (
              <div key={tx.transactionId || tx.timestamp} className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                <div className="text-xs font-bold text-[#2563EB]">{tx.transactionType}</div>
                <div className="text-xs text-slate-800 font-mono">{tx.cylinderNumber}</div>
              </div>
            ))}
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-2 py-2 z-30 shadow-lg flex items-center justify-around">
        {hasPermission('DASHBOARD', 'view') && (
          <button
            onClick={() => setActiveMobileTab('DASHBOARD')}
            className={`flex flex-col items-center p-1.5 rounded-xl transition-all ${activeMobileTab === 'DASHBOARD' ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-800'}`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[9px] font-semibold mt-0.5">Dashboard</span>
          </button>
        )}
        
        {hasPermission('STOCK_ON_HAND', 'view') && (
          <button
            onClick={() => setActiveMobileTab('STOCK')}
            className={`flex flex-col items-center p-1.5 rounded-xl transition-all ${activeMobileTab === 'STOCK' ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-800'}`}
          >
            <Boxes className="w-5 h-5" />
            <span className="text-[9px] font-semibold mt-0.5">Stock</span>
          </button>
        )}

        <button
          onClick={() => setIsScannerOpen(true)}
          className="flex flex-col items-center p-1.5 rounded-xl text-slate-500 hover:text-slate-800 transition-all"
        >
          <QrCode className="w-5 h-5" />
          <span className="text-[9px] font-semibold mt-0.5">Scan</span>
        </button>

        <button
          onClick={() => setActiveMobileTab('TRANSACTIONS')}
          className={`flex flex-col items-center p-1.5 rounded-xl transition-all ${activeMobileTab === 'TRANSACTIONS' ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-800'}`}
        >
          <PackagePlus className="w-5 h-5" />
          <span className="text-[9px] font-semibold mt-0.5">Transaksi</span>
        </button>

        {hasPermission('TRANSACTION_REPORTS', 'view') && (
          <button
            onClick={() => setActiveMobileTab('HISTORY')}
            className={`flex flex-col items-center p-1.5 rounded-xl transition-all ${activeMobileTab === 'HISTORY' ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-800'}`}
          >
            <History className="w-5 h-5" />
            <span className="text-[9px] font-semibold mt-0.5">History</span>
          </button>
        )}
      </nav>

      {/* Modals */}
      <ReceiveTransactionModal
        isOpen={isReceiveOpen}
        onClose={() => setIsReceiveOpen(false)}
        onSuccess={onRefreshData}
      />

      <IssueTransactionModal
        isOpen={isIssueOpen}
        onClose={() => setIsIssueOpen(false)}
        onSuccess={onRefreshData}
      />

      <ReturnTransactionModal
        isOpen={isReturnOpen}
        onClose={() => setIsReturnOpen(false)}
        onSuccess={onRefreshData}
      />

      <TransferTransactionModal
        isOpen={isTransferOpen}
        onClose={() => setIsTransferOpen(false)}
        onSuccess={onRefreshData}
      />

      <ReturnToVendorModal
        isOpen={isRtvOpen}
        onClose={() => setIsRtvOpen(false)}
        onSuccess={onRefreshData}
        targetCylinder={null}
        vendors={vendors}
        cylinders={cylinders}
        warehouses={warehouses}
      />

      <QRCodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onSelectCylinder={(cyl) => {
          setSearchQuery(cyl.cylinderNumber);
          setIsScannerOpen(false);
          setActiveMobileTab('STOCK');
        }}
        availableCylinders={cylinders}
      />

      {detailCylinder && (
        <CylinderDetailModal
          cylinder={detailCylinder}
          onClose={() => setDetailCylinder(null)}
          onOpenHistoryModal={(cyl) => {
            setDetailCylinder(null);
            setHistoryTargetNumber(cyl.cylinderNumber);
          }}
          vendors={vendors}
        />
      )}

      {historyTargetNumber && (
        <CylinderHistoryModal
          isOpen={true}
          initialCylinderNumber={historyTargetNumber}
          onClose={() => setHistoryTargetNumber(null)}
        />
      )}
    </div>
  );
};
