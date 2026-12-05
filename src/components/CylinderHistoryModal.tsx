import React, { useState, useEffect, useMemo } from 'react';
import { Cylinder, Transaction, calculateAging } from '../types';
import { getCylinderByNumber, getCylinderHistory } from '../services/cylinderService';
import { StatusBadge } from './StatusBadge';
import { AgingBadge } from './AgingBadge';
import { getVendorName } from '../utils/vendorUtils';
import {
  isCancellationTransaction,
  getCancellationLabel,
  getCancellationReason,
} from '../utils/cancellationUtils';
import {
  X,
  Search,
  History,
  MapPin,
  Building2,
  HardHat,
  User,
  Clock,
  ArrowRight,
  ArrowDown,
  Calendar,
  FileText,
  AlertTriangle,
  Flame,
  CheckCircle2,
  Lock,
  ExternalLink,
  Filter,
  ArrowDownUp,
  RotateCcw,
  PlayCircle,
  Truck,
  PackageCheck,
  Wrench,
  Copy,
  Check,
  Ban,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  initialCylinder?: Cylinder | null;
  initialCylinderNumber?: string | null;
  cylindersList?: Cylinder[];
  onClose: () => void;
  onPreviewPhoto?: (photoUrl: string, title: string) => void;
  onOpenIssueModal?: (cylinder: Cylinder) => void;
  onOpenReturnModal?: (cylinder: Cylinder) => void;
  onOpenTransferModal?: (cylinder: Cylinder, mode?: 'DISPATCH' | 'RECEIVE') => void;
}

export const CylinderHistoryModal: React.FC<Props> = ({
  isOpen,
  initialCylinder,
  initialCylinderNumber,
  cylindersList = [],
  onClose,
  onPreviewPhoto,
  onOpenIssueModal,
  onOpenReturnModal,
  onOpenTransferModal,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentCylinder, setCurrentCylinder] = useState<Cylinder | null>(null);
  const [history, setHistory] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<'NEWEST_FIRST' | 'OLDEST_FIRST'>('NEWEST_FIRST');
  const [filterEvent, setFilterEvent] = useState<string>('ALL');
  const [copiedNumber, setCopiedNumber] = useState<boolean>(false);

  // Sync when modal opens or initial props change
  useEffect(() => {
    if (!isOpen) return;

    if (initialCylinder) {
      setSearchQuery(initialCylinder.cylinderNumber);
      setCurrentCylinder(initialCylinder);
      loadHistoryForCylinder(initialCylinder.cylinderNumber, initialCylinder);
    } else if (initialCylinderNumber) {
      setSearchQuery(initialCylinderNumber);
      handleSearch(initialCylinderNumber);
    } else if (cylindersList.length > 0 && !currentCylinder) {
      const first = cylindersList[0];
      setSearchQuery(first.cylinderNumber);
      setCurrentCylinder(first);
      loadHistoryForCylinder(first.cylinderNumber, first);
    }
  }, [isOpen, initialCylinder, initialCylinderNumber]);

  const loadHistoryForCylinder = async (cylNumber: string, knownCylinder?: Cylinder | null) => {
    setLoading(true);
    setError(null);
    try {
      const cleanNum = cylNumber.trim().toUpperCase();
      let targetCyl = knownCylinder;

      if (!targetCyl) {
        targetCyl = cylindersList.find(
          (c) => c.cylinderNumber.toUpperCase() === cleanNum
        ) || null;

        if (!targetCyl) {
          targetCyl = await getCylinderByNumber(cleanNum);
        }
      }

      if (!targetCyl) {
        setCurrentCylinder(null);
        setHistory([]);
        setError(`Tabung dengan nomor "${cleanNum}" tidak ditemukan dalam database.`);
        return;
      }

      setCurrentCylinder(targetCyl);

      const records = await getCylinderHistory(cleanNum);
      setHistory(records || []);
    } catch (err: any) {
      console.error('Error loading cylinder history:', err);
      setError(err?.message || 'Gagal memuat riwayat tabung.');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (numToSearch?: string) => {
    const q = (numToSearch !== undefined ? numToSearch : searchQuery).trim().toUpperCase();
    if (!q) {
      setError('Masukkan nomor tabung untuk mencari riwayat.');
      return;
    }
    loadHistoryForCylinder(q);
  };

  const handleCopyNumber = () => {
    if (!currentCylinder) return;
    navigator.clipboard.writeText(currentCylinder.cylinderNumber);
    setCopiedNumber(true);
    setTimeout(() => setCopiedNumber(false), 2000);
  };

  const movementPath = useMemo(() => {
    if (!history || history.length === 0) {
      if (currentCylinder) {
        return [
          { name: currentCylinder.vendorId || 'Vendor', type: 'VENDOR' },
          { name: currentCylinder.currentWarehouse, type: 'WAREHOUSE' },
        ];
      }
      return [];
    }

    const chrono = [...history].sort((a, b) => {
      const tA = new Date(a.timestamp || a.transactionDate || a.createdAt || 0).getTime();
      const tB = new Date(b.timestamp || b.transactionDate || b.createdAt || 0).getTime();
      return tA - tB;
    });

    const nodes: Array<{
      name: string;
      sub?: string;
      type: 'VENDOR' | 'WAREHOUSE' | 'MAINTENANCE' | 'TRANSFER';
      date?: string;
      event?: string;
    }> = [];

    chrono.forEach((trx) => {
      if (isCancellationTransaction(trx)) {
        if (trx.newStatus === 'CANCELLED') {
          return;
        }
        const returnWh = trx.toWarehouse || trx.fromWarehouse || trx.sourceWarehouse;
        if (returnWh && (nodes.length === 0 || nodes[nodes.length - 1].name !== returnWh)) {
          nodes.push({
            name: returnWh,
            type: 'WAREHOUSE',
            date: trx.transactionDate || trx.timestamp,
            event: getCancellationLabel(trx),
          });
        }
        return;
      }

      let fromName = '';
      let fromType: 'VENDOR' | 'WAREHOUSE' | 'MAINTENANCE' | 'TRANSFER' = 'WAREHOUSE';
      let toName = '';
      let toType: 'VENDOR' | 'WAREHOUSE' | 'MAINTENANCE' | 'TRANSFER' = 'WAREHOUSE';

      switch (trx.transactionType) {
        case 'RECEIVE':
          fromName = getVendorName(trx.vendorId, trx.vendorName);
          fromType = 'VENDOR';
          toName = trx.toWarehouse || trx.destinationWarehouse || 'IDMG';
          toType = 'WAREHOUSE';
          break;

        case 'ISSUE':
          fromName = trx.fromWarehouse || trx.sourceWarehouse || 'Warehouse';
          fromType = 'WAREHOUSE';
          toName = trx.equipment ? `Maintenance (${trx.equipment})` : (trx.PIC ? `Maintenance (${trx.PIC})` : 'Maintenance');
          toType = 'MAINTENANCE';
          break;

        case 'RETURN':
          fromName = trx.equipment ? `Maintenance (${trx.equipment})` : (trx.PIC ? `Maintenance (${trx.PIC})` : 'Maintenance');
          fromType = 'MAINTENANCE';
          toName = trx.toWarehouse || trx.destinationWarehouse || 'Warehouse';
          toType = 'WAREHOUSE';
          break;

        case 'RETURN_TO_VENDOR':
          fromName = trx.fromWarehouse || trx.sourceWarehouse || 'Warehouse';
          fromType = 'WAREHOUSE';
          toName = getVendorName(trx.vendorId, trx.vendorName);
          toType = 'VENDOR';
          break;

        case 'TRANSFER':
          fromName = trx.fromWarehouse || trx.sourceWarehouse || 'Warehouse';
          fromType = 'WAREHOUSE';
          toName = trx.toWarehouse || trx.destinationWarehouse || 'Transfer In-Transit';
          toType = 'WAREHOUSE';
          break;

        case 'RECEIVE_TRANSFER':
          fromName = trx.fromWarehouse || trx.sourceWarehouse || 'Warehouse';
          fromType = 'WAREHOUSE';
          toName = trx.toWarehouse || trx.destinationWarehouse || 'Warehouse';
          toType = 'WAREHOUSE';
          break;

        default:
          fromName = trx.fromWarehouse || 'Warehouse';
          fromType = 'WAREHOUSE';
          toName = trx.toWarehouse || 'Warehouse';
          toType = 'WAREHOUSE';
          break;
      }

      if (nodes.length === 0) {
        nodes.push({
          name: fromName,
          type: fromType,
          date: trx.transactionDate || trx.timestamp,
          event: trx.transactionType,
        });
      } else if (nodes[nodes.length - 1].name !== fromName) {
        nodes.push({
          name: fromName,
          type: fromType,
          date: trx.transactionDate || trx.timestamp,
          event: trx.transactionType,
        });
      }

      if (nodes[nodes.length - 1].name !== toName) {
        nodes.push({
          name: toName,
          type: toType,
          date: trx.transactionDate || trx.timestamp,
          event: trx.transactionType,
        });
      }
    });

    return nodes;
  }, [history, currentCylinder]);

  const lastMovement = useMemo(() => {
    if (!history || history.length === 0) {
      if (currentCylinder?.lastMovementDate) {
        return {
          date: currentCylinder.lastMovementDate,
          event: 'REGISTRASI',
          description: `Registrasi awal ke Warehouse ${currentCylinder.currentWarehouse}`,
          docNumber: 'INIT-REG',
          user: currentCylinder.createdBy || 'System',
        };
      }
      return null;
    }

    const latest = [...history].sort((a, b) => {
      const tA = new Date(a.timestamp || a.transactionDate || a.createdAt || 0).getTime();
      const tB = new Date(b.timestamp || b.transactionDate || b.createdAt || 0).getTime();
      return tB - tA;
    })[0];

    const isCancel = isCancellationTransaction(latest);
    let desc = '';
    if (isCancel) {
      desc = `${getCancellationReason(latest)} (Status: ${latest.previousStatus || '-'} ➔ ${latest.newStatus})`;
    } else if (latest.transactionType === 'RECEIVE') {
      desc = `Diterima dari ${latest.vendorName || latest.vendorId || 'Vendor'} ke Warehouse ${latest.toWarehouse || latest.destinationWarehouse}`;
    } else if (latest.transactionType === 'ISSUE') {
      desc = `Dikeluarkan ke Unit ${latest.equipment || '-'} (PIC: ${latest.PIC || latest.usedBy || '-'})`;
    } else if (latest.transactionType === 'RETURN') {
      desc = `Dikembalikan dari ${latest.equipment || latest.PIC || 'Pemakai'} ke Warehouse ${latest.toWarehouse || latest.destinationWarehouse}`;
    } else if (latest.transactionType === 'TRANSFER') {
      desc = `Transfer dari ${latest.fromWarehouse || latest.sourceWarehouse} ke ${latest.toWarehouse || latest.destinationWarehouse}`;
    } else if (latest.transactionType === 'RECEIVE_TRANSFER') {
      desc = `Penerimaan transfer di Warehouse ${latest.toWarehouse || latest.destinationWarehouse}`;
    } else {
      desc = `Perubahan status: ${latest.previousStatus || '-'} ➔ ${latest.newStatus}`;
    }

    return {
      date: latest.transactionDate || latest.timestamp || latest.createdAt,
      event: isCancel ? getCancellationLabel(latest) : latest.transactionType,
      isCancellation: isCancel,
      description: desc,
      from: latest.fromWarehouse || latest.sourceWarehouse || latest.vendorName || '-',
      to: latest.toWarehouse || latest.destinationWarehouse || latest.equipment || '-',
      docNumber: latest.documentNumber || latest.referenceDocNumber || '-',
      user: latest.performedBy || latest.createdBy || '-',
      photoUrl: latest.photoUrl,
    };
  }, [history, currentCylinder]);

  const cancellationTxs = useMemo(() => {
    return history
      .filter((t) => isCancellationTransaction(t))
      .sort((a, b) => {
        const tA = new Date(a.timestamp || a.transactionDate || a.createdAt || 0).getTime();
        const tB = new Date(b.timestamp || b.transactionDate || b.createdAt || 0).getTime();
        return tB - tA;
      });
  }, [history]);

  const displayTransactions = useMemo(() => {
    let list = [...history];

    if (filterEvent === 'CANCELLATION') {
      list = list.filter((t) => isCancellationTransaction(t));
    } else if (filterEvent !== 'ALL') {
      list = list.filter((t) => t.transactionType === filterEvent);
    }

    list.sort((a, b) => {
      const tA = new Date(a.timestamp || a.transactionDate || a.createdAt || 0).getTime();
      const tB = new Date(b.timestamp || b.transactionDate || b.createdAt || 0).getTime();
      return sortOrder === 'NEWEST_FIRST' ? tB - tA : tA - tB;
    });

    return list;
  }, [history, filterEvent, sortOrder]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-[1180px] max-h-[calc(100dvh-32px)] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Header - Compact & Light */}
        <div className="px-5 py-4 border-b border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 shrink-0">
              <History className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-[#0F172A] tracking-wide">
                  CYLINDER HISTORY & MOVEMENT LEDGER
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1 font-bold">
                  <Lock className="w-3 h-3 text-purple-600" />
                  IMMUTABLE AUDIT LOG
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                Audit trail jejak perpindahan fisik, status, dan riwayat pemakaian tabung secara kronologis
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Cylinder Switcher Bar */}
        <div className="bg-[#F8FAFC] px-5 py-3 border-b border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSearch();
            }}
            className="flex-1 min-w-[260px] max-w-md flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
                placeholder="Cari Cylinder Number (e.g. ABC123456)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#CBD5E1] text-[#0F172A] placeholder-[#94A3B8] text-xs font-mono focus:border-[#2563EB] focus:outline-hidden"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition"
            >
              Cari
            </button>
          </form>

          {/* Quick Dropdown Picker if list available */}
          {cylindersList.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#64748B] font-medium hidden sm:inline">Pilih Cepat:</span>
              <select
                value={currentCylinder?.cylinderNumber || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  handleSearch(val);
                }}
                className="px-3 py-2 rounded-xl bg-white border border-[#CBD5E1] text-[#0F172A] text-xs font-mono focus:border-[#2563EB] focus:outline-hidden font-medium"
              >
                <option value="">-- Pilih Tabung Terdaftar --</option>
                {cylindersList.map((c) => (
                  <option key={c.id || c.cylinderNumber} value={c.cylinderNumber}>
                    {c.cylinderNumber} - {c.gasType} ({c.currentWarehouse})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-1 bg-[#F8FAFC]">
          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                onClick={() => setError(null)}
                className="text-rose-600 hover:text-rose-800 text-xs font-bold"
              >
                ✕
              </button>
            </div>
          )}

          {loading ? (
            <div className="text-center py-16 space-y-3">
              <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-[#64748B] font-mono">
                Mengambil riwayat mutasi tabung dari immutable ledger...
              </p>
            </div>
          ) : currentCylinder ? (
            <>
              {/* TOP INFORMATION CARD: Items 1 through 8 */}
              <div className="bg-white rounded-2xl border border-[#CBD5E1] p-4 sm:p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                  <div className="flex items-center gap-3">
                    <div className="px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200 flex items-center gap-2">
                      <span className="text-[#64748B] text-xs font-semibold">Cylinder Number:</span>
                      <span className="text-base sm:text-lg font-black font-mono text-purple-700 tracking-wider">
                        {currentCylinder.cylinderNumber}
                      </span>
                    </div>
                    <button
                      onClick={handleCopyNumber}
                      className="p-1.5 rounded-xl bg-white hover:bg-slate-50 text-[#64748B] hover:text-[#0F172A] border border-[#CBD5E1] transition"
                      title="Salin Nomor Tabung"
                    >
                      {copiedNumber ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#64748B] font-semibold">Status Saat Ini:</span>
                    <StatusBadge status={currentCylinder.status || currentCylinder.currentStatus} />
                  </div>
                </div>

                {/* 8-Point Parameter Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* 1. Current Location */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1] space-y-1">
                    <div className="text-[11px] font-bold text-[#64748B] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                      1. Current Location
                    </div>
                    <div className="text-sm font-black text-[#0F172A]">
                      Warehouse {currentCylinder.currentWarehouse}
                    </div>
                    <div className="text-xs text-[#2563EB] font-semibold truncate" title={currentCylinder.locationDetail || currentCylinder.currentLocationDetail}>
                      {currentCylinder.locationDetail || currentCylinder.currentLocationDetail || 'Main Storage Rack'}
                    </div>
                  </div>

                  {/* 2. Current Status */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1] space-y-1">
                    <div className="text-[11px] font-bold text-[#64748B] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      2. Current Status
                    </div>
                    <div className="text-sm font-black text-[#0F172A]">
                      {currentCylinder.status || currentCylinder.currentStatus}
                    </div>
                    <div className="text-xs text-[#64748B] truncate">
                      {currentCylinder.currentStatus === 'AVAILABLE' && 'Siap digunakan di rak gudang'}
                      {currentCylinder.currentStatus === 'IN_USE' && 'Sedang beroperasi di lapangan'}
                      {currentCylinder.currentStatus === 'TRANSFER' && 'Dalam ekspedisi antar-gudang'}
                      {currentCylinder.currentStatus === 'DAMAGED' && 'Perlu perbaikan / rekondisi'}
                      {currentCylinder.currentStatus === 'INSPECTION' && 'Menunggu inspeksi teknis'}
                      {currentCylinder.currentStatus === 'VENDOR' && 'Di vendor untuk refill'}
                    </div>
                  </div>

                  {/* 3. Vendor */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1] space-y-1">
                    <div className="text-[11px] font-bold text-[#64748B] flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-purple-600" />
                      3. Vendor Rekanan
                    </div>
                    <div className="text-sm font-black text-[#0F172A] truncate" title={getVendorName(currentCylinder.vendorId, currentCylinder.vendorName)}>
                      {getVendorName(currentCylinder.vendorId, currentCylinder.vendorName)}
                    </div>
                    <div className="text-xs text-[#64748B] truncate">
                      {currentCylinder.vendorId ? `Kode: ${currentCylinder.vendorId}` : 'Aset inventaris perusahaan'}
                    </div>
                  </div>

                  {/* 4. Gas Type & Size */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1] space-y-1">
                    <div className="text-[11px] font-bold text-[#64748B] flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-amber-600" />
                      4. Gas Type & Size
                    </div>
                    <div className="text-sm font-black text-[#0F172A] truncate">
                      {currentCylinder.gasType}
                    </div>
                    <div className="text-xs text-amber-700 font-mono font-semibold">
                      Ukuran: {currentCylinder.cylinderSize || currentCylinder.capacity || 'Standard'}
                    </div>
                  </div>

                  {/* 5. Aging */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1] space-y-1">
                    <div className="text-[11px] font-bold text-[#64748B] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-rose-600" />
                      5. Aging Penahanan
                    </div>
                    <div className="flex items-center gap-2">
                      <AgingBadge statusChangedAt={currentCylinder.holdingStartDate || currentCylinder.statusChangedAt} size="sm" />
                    </div>
                    <div className="text-[10px] text-[#64748B] truncate">
                      Mulai: {new Date(currentCylinder.holdingStartDate || currentCylinder.statusChangedAt || new Date().toISOString()).toLocaleDateString('id-ID', { dateStyle: 'medium' })}
                    </div>
                  </div>

                  {/* 6. Current PIC */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1] space-y-1">
                    <div className="text-[11px] font-bold text-[#64748B] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-sky-600" />
                      6. Current PIC
                    </div>
                    <div className="text-sm font-black text-[#0F172A] truncate" title={currentCylinder.currentUser || currentCylinder.currentPIC || '-'}>
                      {currentCylinder.currentUser || currentCylinder.currentPIC || '- Ready di Gudang -'}
                    </div>
                    <div className="text-xs text-[#64748B]">
                      {(currentCylinder.currentUser || currentCylinder.currentPIC) ? 'Penanggung jawab lapangan' : 'Tidak ada pemakai aktif'}
                    </div>
                  </div>

                  {/* 7. Current Equipment */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1] space-y-1">
                    <div className="text-[11px] font-bold text-[#64748B] flex items-center gap-1.5">
                      <HardHat className="w-3.5 h-3.5 text-amber-600" />
                      7. Current Equipment
                    </div>
                    <div className="text-sm font-black text-amber-800 truncate" title={currentCylinder.currentEquipment || '-'}>
                      {currentCylinder.currentEquipment || '- Tidak Terpasang -'}
                    </div>
                    <div className="text-xs text-[#64748B]">
                      {currentCylinder.currentEquipment ? 'Unit alat / mesin terpasang' : 'Tersimpan aman di rak'}
                    </div>
                  </div>

                  {/* 8. Last Movement */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-purple-200 space-y-1">
                    <div className="text-[11px] font-bold text-purple-700 flex items-center gap-1.5">
                      <ArrowRight className="w-3.5 h-3.5 text-purple-600" />
                      8. Last Movement
                    </div>
                    {lastMovement ? (
                      <>
                        <div
                          className={`text-xs font-bold truncate ${
                            (lastMovement as any).isCancellation ? 'text-rose-700' : 'text-[#0F172A]'
                          }`}
                          title={lastMovement.description}
                        >
                          {lastMovement.event}: {lastMovement.description}
                        </div>
                        <div className="text-[10px] text-[#64748B] flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-[#64748B]" />
                          <span>{new Date(lastMovement.date).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-[#64748B] italic">Belum ada mutasi</div>
                    )}
                  </div>
                </div>
              </div>

              {/* CANCELLATION ACTIVITY SUMMARY BANNER */}
              {cancellationTxs.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center shrink-0 mt-0.5">
                      <Ban className="w-4.5 h-4.5 text-rose-700" />
                    </div>
                    <div className="space-y-1 text-xs">
                      <div className="font-bold text-rose-900 flex flex-wrap items-center gap-2">
                        <span>
                          Terdapat {cancellationTxs.length} Aktivitas Pembatalan Transaksi pada Tabung Ini
                        </span>
                        <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono text-[10px] font-bold uppercase">
                          {getCancellationLabel(cancellationTxs[0])}
                        </span>
                      </div>
                      <p className="text-rose-800 leading-relaxed">
                        <span className="font-semibold">Keterangan Pembatalan Terakhir:</span>{' '}
                        {getCancellationReason(cancellationTxs[0])}
                        {cancellationTxs[0].documentNumber && (
                          <span className="text-rose-700 font-mono">
                            {' '}
                            (Dok: {cancellationTxs[0].documentNumber})
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-rose-700/90">
                        Petugas: <span className="font-semibold">{cancellationTxs[0].performedBy || cancellationTxs[0].createdBy || '-'}</span> •{' '}
                        {new Date(
                          cancellationTxs[0].timestamp ||
                            cancellationTxs[0].transactionDate ||
                            cancellationTxs[0].createdAt ||
                            new Date().toISOString()
                        ).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setFilterEvent(filterEvent === 'CANCELLATION' ? 'ALL' : 'CANCELLATION')
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition shrink-0 cursor-pointer ${
                      filterEvent === 'CANCELLATION'
                        ? 'bg-rose-600 text-white border-rose-700 hover:bg-rose-700'
                        : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-100'
                    }`}
                  >
                    {filterEvent === 'CANCELLATION'
                      ? 'Tampilkan Semua Mutasi'
                      : `Filter Pembatalan (${cancellationTxs.length})`}
                  </button>
                </div>
              )}

              {/* VISUAL MOVEMENT PATHWAY FLOWCHART */}
              <div className="bg-white rounded-2xl border border-[#CBD5E1] p-4 sm:p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                      <ArrowDownUp className="w-4 h-4 text-[#2563EB]" />
                      Visual Movement Path (Alur Perpindahan Fisik)
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Urutan transit dari asal (Vendor) hingga lokasi dan pemakaian terkini
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200 font-bold">
                    {movementPath.length} Titik Perjalanan
                  </span>
                </div>

                <div className="overflow-x-auto pb-2">
                  <div className="inline-flex items-center gap-1.5 min-w-full p-2.5 bg-[#F8FAFC] rounded-xl border border-[#CBD5E1]">
                    {movementPath.map((node, idx) => (
                      <React.Fragment key={idx}>
                        <div
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 shrink-0 ${
                            idx === movementPath.length - 1
                              ? 'bg-blue-50 border-blue-300 text-[#2563EB] ring-1 ring-blue-500/30'
                              : 'bg-white border-[#CBD5E1] text-[#334155]'
                          }`}
                        >
                          {node.type === 'VENDOR' && <Building2 className="w-3.5 h-3.5 text-purple-600" />}
                          {node.type === 'WAREHOUSE' && <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />}
                          {node.type === 'MAINTENANCE' && <Wrench className="w-3.5 h-3.5 text-amber-600" />}
                          {node.type === 'TRANSFER' && <Truck className="w-3.5 h-3.5 text-indigo-600" />}
                          <span>{node.name}</span>
                          {idx === movementPath.length - 1 && (
                            <span className="text-[9px] px-1 py-0.2 bg-[#2563EB] text-white rounded uppercase font-bold">
                              KINI
                            </span>
                          )}
                        </div>
                        {idx < movementPath.length - 1 && (
                          <ArrowRight className="w-4 h-4 text-[#94A3B8] shrink-0" />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                <div className="pt-2">
                  <div className="text-xs font-semibold text-[#64748B] mb-3">
                    Bagan Alur Vertikal (Step-by-Step Path):
                  </div>
                  <div className="max-w-md mx-auto space-y-1.5 bg-[#F8FAFC] p-4 rounded-xl border border-[#CBD5E1]">
                    {movementPath.map((step, sIdx) => {
                      const isLast = sIdx === movementPath.length - 1;
                      return (
                        <React.Fragment key={sIdx}>
                          <div
                            className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition ${
                              isLast
                                ? 'bg-blue-50/80 border-blue-300 text-[#0F172A] shadow-xs'
                                : 'bg-white border-[#CBD5E1] text-[#334155]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-7 h-7 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                                  isLast
                                    ? 'bg-[#2563EB] text-white font-black'
                                    : 'bg-slate-100 text-[#64748B] border border-[#CBD5E1]'
                                }`}
                              >
                                {sIdx + 1}
                              </div>
                              <div>
                                <div className="text-xs font-bold flex items-center gap-1.5 text-[#0F172A]">
                                  {step.type === 'VENDOR' && <Building2 className="w-3.5 h-3.5 text-purple-600" />}
                                  {step.type === 'WAREHOUSE' && <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />}
                                  {step.type === 'MAINTENANCE' && <Wrench className="w-3.5 h-3.5 text-amber-600" />}
                                  {step.type === 'TRANSFER' && <Truck className="w-3.5 h-3.5 text-indigo-600" />}
                                  <span>{step.name}</span>
                                </div>
                                <span className="text-[10px] text-[#64748B]">
                                  {step.type === 'VENDOR' && 'Pemasok Gas Rekanan'}
                                  {step.type === 'WAREHOUSE' && 'Penyimpanan Gudang'}
                                  {step.type === 'MAINTENANCE' && 'Pemakaian Alat & Lapangan'}
                                  {step.type === 'TRANSFER' && 'Transit Antar-Warehouse'}
                                </span>
                              </div>
                            </div>

                            {isLast ? (
                              <span className="px-2 py-0.5 rounded text-[10px] bg-[#2563EB] text-white font-bold tracking-wider uppercase shadow-xs">
                                Current Location
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#64748B] font-mono font-medium">
                                Langkah {sIdx + 1}
                              </span>
                            )}
                          </div>

                          {!isLast && (
                            <div className="flex justify-center py-0.5">
                              <div className="flex flex-col items-center">
                                <div className="w-0.5 h-2 bg-[#CBD5E1]" />
                                <ArrowDown className="w-4 h-4 text-[#2563EB]" />
                              </div>
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* COMPLETE DETAILED EVENT TIMELINE */}
              <div className="bg-white rounded-2xl border border-[#CBD5E1] p-4 sm:p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                      <History className="w-4 h-4 text-purple-700" />
                      Log Event Pergerakan Lengkap ({displayTransactions.length})
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Setiap event merekam tanggal, tipe mutasi, asal, tujuan, PIC, alat, dan no. dokumen
                    </p>
                  </div>

                  {/* Controls: Filter & Sort Order */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <div className="flex items-center gap-1.5 bg-[#F8FAFC] px-3 py-1.5 rounded-xl border border-[#CBD5E1]">
                      <Filter className="w-3.5 h-3.5 text-[#64748B]" />
                      <select
                        value={filterEvent}
                        onChange={(e) => setFilterEvent(e.target.value)}
                        className="bg-transparent text-[#0F172A] text-xs font-semibold focus:outline-hidden"
                      >
                        <option value="ALL">Semua Event</option>
                        <option value="RECEIVE">RECEIVE (Vendor)</option>
                        <option value="ISSUE">ISSUE (Pemakaian)</option>
                        <option value="RETURN">RETURN (Kembali dari User)</option>
                        <option value="RETURN_TO_VENDOR">RETURN_TO_VENDOR (Ke Vendor)</option>
                        <option value="TRANSFER">TRANSFER (Dispatch)</option>
                        <option value="RECEIVE_TRANSFER">RECEIVE_TRANSFER</option>
                        <option value="CANCELLATION">PEMBATALAN TRANSAKSI</option>
                        <option value="ADJUSTMENT">ADJUSTMENT</option>
                      </select>
                    </div>

                    <button
                      onClick={() => setSortOrder(sortOrder === 'NEWEST_FIRST' ? 'OLDEST_FIRST' : 'NEWEST_FIRST')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] transition font-semibold"
                      title="Ubah urutan kronologis"
                    >
                      <ArrowDownUp className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>{sortOrder === 'NEWEST_FIRST' ? 'Terbaru Dahulu' : 'Terlama Dahulu'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl text-purple-900 text-xs flex items-center gap-3">
                  <Lock className="w-4 h-4 text-purple-700 shrink-0" />
                  <div>
                    <span className="font-bold text-purple-950 uppercase">Immutable Ledger Policy:</span>{' '}
                    Seluruh riwayat mutasi bersifat read-only. Sistem melarang pengubahan atau penghapusan riwayat secara langsung guna integritas jejak audit keselamatan & kepatuhan.
                  </div>
                </div>

                {displayTransactions.length === 0 ? (
                  <div className="p-8 text-center bg-[#F8FAFC] rounded-xl border border-[#CBD5E1] space-y-2">
                    <History className="w-8 h-8 text-[#94A3B8] mx-auto" />
                    <p className="text-xs text-[#64748B] font-medium">
                      Tidak ada transaksi yang cocok dengan filter yang dipilih.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 relative before:absolute before:inset-0 before:left-4 before:w-0.5 before:bg-[#CBD5E1]">
                    {displayTransactions.map((trx, index) => {
                      const isCancel = isCancellationTransaction(trx);
                      const cancelLabel = isCancel ? getCancellationLabel(trx) : '';
                      const cancelReason = isCancel ? getCancellationReason(trx) : '';
                      const dateFormatted = new Date(
                        trx.transactionDate || trx.timestamp || trx.createdAt || new Date().toISOString()
                      ).toLocaleString('id-ID', {
                        dateStyle: 'full',
                        timeStyle: 'short',
                      });

                      return (
                        <div
                          key={trx.id || trx.transactionId || index}
                          className="relative flex items-start gap-4 pl-9"
                        >
                          <div
                            className={`absolute left-2.5 top-2.5 w-3.5 h-3.5 rounded-full border-2 border-white -translate-x-1/2 ring-4 ${
                              isCancel
                                ? 'bg-rose-600 ring-rose-100'
                                : 'bg-purple-600 ring-purple-100'
                            }`}
                          />

                          <div
                            className={`w-full rounded-xl p-4 text-xs space-y-3 transition shadow-2xs border ${
                              isCancel
                                ? 'bg-rose-50/40 hover:bg-rose-50/70 border-rose-200'
                                : 'bg-[#F8FAFC] hover:bg-white border-[#CBD5E1]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2.5 py-0.5 rounded font-black font-mono text-[10px] tracking-wider uppercase border inline-flex items-center gap-1 ${
                                    isCancel
                                      ? 'bg-rose-100 text-rose-800 border-rose-300'
                                      : trx.transactionType === 'RECEIVE'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : trx.transactionType === 'ISSUE'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : trx.transactionType === 'RETURN'
                                      ? 'bg-teal-50 text-teal-700 border-teal-200'
                                      : trx.transactionType === 'RETURN_TO_VENDOR'
                                      ? 'bg-purple-50 text-purple-700 border-purple-200'
                                      : trx.transactionType === 'TRANSFER' || trx.transactionType === 'RECEIVE_TRANSFER'
                                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                      : 'bg-slate-100 text-slate-700 border-slate-200'
                                  }`}
                                >
                                  {isCancel && <Ban className="w-3 h-3" />}
                                  {isCancel ? cancelLabel : trx.transactionType}
                                </span>

                                <div className="text-[#0F172A] font-semibold flex items-center gap-1.5">
                                  <span>{trx.previousStatus || 'INIT'}</span>
                                  <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                                  <span
                                    className={`font-bold ${
                                      trx.newStatus === 'CANCELLED' ? 'text-rose-700' : 'text-[#2563EB]'
                                    }`}
                                  >
                                    {trx.newStatus}
                                  </span>
                                </div>
                              </div>

                              <div className="text-[11px] text-[#64748B] flex items-center gap-1.5 font-medium">
                                <Calendar className={`w-3.5 h-3.5 ${isCancel ? 'text-rose-600' : 'text-purple-600'}`} />
                                <span>{dateFormatted}</span>
                              </div>
                            </div>

                            {isCancel && (
                              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-rose-700">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Keterangan Pembatalan Transaksi</span>
                                </div>
                                <p className="text-xs font-semibold text-rose-950 leading-relaxed">
                                  {cancelReason}
                                </p>
                                <div className="text-[11px] text-rose-800/90 flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5">
                                  <span>
                                    Dibatalkan oleh: <strong className="text-rose-950">{trx.performedBy || trx.createdBy || '-'}</strong>
                                  </span>
                                  <span>
                                    Status akhir tabung: <strong className="font-mono text-rose-950">{trx.newStatus}</strong>
                                  </span>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 p-3 rounded-xl bg-white border border-[#CBD5E1] text-[11px]">
                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                                  From (Asal):
                                </span>
                                <span className="text-[#0F172A] font-medium">
                                  {trx.transactionType === 'RECEIVE'
                                    ? getVendorName(trx.vendorId, trx.vendorName)
                                    : (trx.fromWarehouse || trx.sourceWarehouse || (trx.vendorId ? getVendorName(trx.vendorId, trx.vendorName) : '-'))}
                                </span>
                              </div>

                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                                  To (Tujuan):
                                </span>
                                <span className={`font-medium ${isCancel ? 'text-rose-700' : 'text-[#2563EB]'}`}>
                                  {isCancel && trx.sourceWarehouse && trx.destinationWarehouse && trx.sourceWarehouse !== trx.destinationWarehouse
                                    ? `Batal ke ${trx.destinationWarehouse} (Kembali di ${trx.sourceWarehouse})`
                                    : trx.transactionType === 'RETURN_TO_VENDOR'
                                    ? getVendorName(trx.vendorId, trx.vendorName)
                                    : (trx.toWarehouse || trx.destinationWarehouse || trx.equipment || (trx.PIC ? `PIC: ${trx.PIC}` : '-'))}
                                </span>
                              </div>

                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                                  PIC (Pemakai):
                                </span>
                                <span className="text-sky-700 font-medium">
                                  {trx.PIC || trx.usedBy || '-'}
                                </span>
                              </div>

                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                                  Equipment / Unit:
                                </span>
                                <span className="text-amber-800 font-medium">
                                  {trx.equipment || '-'}
                                </span>
                              </div>

                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                                  Document Number:
                                </span>
                                <span className="font-mono text-[#0F172A] font-semibold">
                                  {trx.documentNumber || trx.referenceDocNumber || '-'}
                                </span>
                              </div>

                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-bold tracking-wider">
                                  Operator / User:
                                </span>
                                <span className="text-[#0F172A] font-medium">
                                  {trx.performedBy || trx.createdBy || '-'}
                                </span>
                              </div>
                            </div>

                            {trx.photoUrl && (
                              <div className="pt-1">
                                <a
                                  href={trx.photoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 px-3 py-1.5 bg-white hover:bg-slate-50 border border-[#CBD5E1] rounded-xl text-xs text-[#2563EB] font-semibold transition shadow-2xs"
                                >
                                  <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                                  <span>Lihat Foto / Dokumen Lampiran</span>
                                  <ExternalLink className="w-3 h-3 text-[#64748B]" />
                                </a>
                              </div>
                            )}

                            {trx.notes && (!isCancel || trx.notes.trim() !== cancelReason.trim()) && (
                              <div className="p-2.5 rounded-xl bg-white border border-[#CBD5E1] text-[11px] text-[#334155] italic">
                                <span className="text-[#64748B] font-normal not-italic block text-[10px] uppercase font-bold">
                                  {isCancel ? 'Detail Catatan Mutasi:' : 'Catatan Petugas:'}
                                </span>
                                "{trx.notes}"
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="text-center py-16 space-y-3">
              <Search className="w-10 h-10 text-[#94A3B8] mx-auto" />
              <p className="text-sm text-[#0F172A] font-medium">
                Masukkan nomor tabung (Cylinder Number) di atas untuk melihat riwayat mutasi lengkap.
              </p>
              <p className="text-xs text-[#64748B] max-w-md mx-auto">
                Contoh: ketik <span className="text-purple-700 font-mono font-bold">ABC123456</span> atau pilih dari daftar tabung yang tersedia di sistem.
              </p>
            </div>
          )}
        </div>

        {/* Footer - Sticky at bottom */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-[#64748B] font-medium">
            <Lock className="w-3.5 h-3.5 text-purple-700" />
            <span>Storeman Read-Only Immutable Audit Log</span>
          </div>

          <div className="flex items-center gap-2">
            {currentCylinder && (
              <>
                {(currentCylinder.status === 'AVAILABLE' || currentCylinder.currentStatus === 'AVAILABLE') && onOpenIssueModal && (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenIssueModal(currentCylinder);
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition"
                  >
                    Issue Tabung
                  </button>
                )}

                {(currentCylinder.status === 'IN_USE' || currentCylinder.currentStatus === 'IN_USE') && onOpenReturnModal && (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenReturnModal(currentCylinder);
                    }}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition"
                  >
                    Return Tabung
                  </button>
                )}

                {(currentCylinder.status === 'AVAILABLE' || currentCylinder.currentStatus === 'AVAILABLE') && onOpenTransferModal && (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenTransferModal(currentCylinder, 'DISPATCH');
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition"
                  >
                    Transfer Gudang
                  </button>
                )}
              </>
            )}

            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] text-xs font-semibold transition"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
