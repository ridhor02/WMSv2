import React, { useState, useMemo, useEffect } from 'react';
import { Cylinder, VendorModel, calculateAging } from '../types';
import { useAuth } from '../context/AuthContext';
import { mergeDuplicateTransferCylinder } from '../services/cylinderDbService';
import { getVendorName } from '../utils/vendorUtils';
import { StatusBadge } from './StatusBadge';
import {
  X,
  GitMerge,
  Search,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  MapPin,
  Flame,
  Building2,
  Loader2,
  Sparkles,
  Trash2,
  ShieldCheck,
} from 'lucide-react';

interface MergeCylinderModalProps {
  isOpen: boolean;
  onClose: () => void;
  cylinders: Cylinder[];
  vendors?: VendorModel[];
  initialKeepCylinder?: Cylinder | null;
  initialDuplicateCylinder?: Cylinder | null;
  onMerged?: (message: string) => void;
}

interface PotentialDuplicatePair {
  id: string;
  reason: string;
  keep: Cylinder;
  duplicate: Cylinder;
}

export const MergeCylinderModal: React.FC<MergeCylinderModalProps> = ({
  isOpen,
  onClose,
  cylinders,
  vendors = [],
  initialKeepCylinder = null,
  initialDuplicateCylinder = null,
  onMerged,
}) => {
  const { userProfile, currentRole } = useAuth();

  const [keepId, setKeepId] = useState<string>('');
  const [dupId, setDupId] = useState<string>('');
  const [keepSearch, setKeepSearch] = useState<string>('');
  const [dupSearch, setDupSearch] = useState<string>('');
  const [stateSource, setStateSource] = useState<'KEEP' | 'DUPLICATE'>('KEEP');
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeCylinders = useMemo(() => {
    return cylinders
      .filter((c) => {
        const st = (c.status || c.currentStatus || '').trim().toUpperCase();
        return st !== 'CANCELLED' && st !== 'DELETED';
      })
      .sort((a, b) => a.cylinderNumber.localeCompare(b.cylinderNumber));
  }, [cylinders]);

  const getCylKey = (c: Cylinder) => c.id || c.cylinderId || c.cylinderNumber;

  const keepCyl = useMemo(
    () => activeCylinders.find((c) => getCylKey(c) === keepId) || null,
    [activeCylinders, keepId]
  );

  const dupCyl = useMemo(
    () => activeCylinders.find((c) => getCylKey(c) === dupId) || null,
    [activeCylinders, dupId]
  );

  // Detect potential duplicates automatically:
  // 1. Exact or normalized same Serial Number (SN)
  // 2. Identical trailing digits (6+ digits) with same Gas Type & Size (e.g. typo 118084068 vs 218084068)
  const potentialDuplicates = useMemo<PotentialDuplicatePair[]>(() => {
    const pairs: PotentialDuplicatePair[] = [];
    const seenPairKeys = new Set<string>();

    const addPair = (a: Cylinder, b: Cylinder, pairReason: string) => {
      const kA = getCylKey(a);
      const kB = getCylKey(b);
      if (kA === kB) return;
      const sortedKey = [kA, kB].sort().join('||');
      if (seenPairKeys.has(sortedKey)) return;
      seenPairKeys.add(sortedKey);

      const stA = a.currentStatus || a.status;
      const stB = b.currentStatus || b.status;
      // If one is stuck in TRANSFER and the other is received, recommend keeping the TRANSFER one
      // so the received warehouse/status is adopted onto the renamed PN.
      let keep = a;
      let duplicate = b;
      if (stB === 'TRANSFER' && stA !== 'TRANSFER') {
        keep = b;
        duplicate = a;
      }
      pairs.push({ id: sortedKey, reason: pairReason, keep, duplicate });
    };

    // 1. Exact / normalized Serial Number match
    const byNormSn = new Map<string, Cylinder[]>();
    activeCylinders.forEach((c) => {
      const rawSn = (c.serialNumber || c.snNumber || '').trim().toUpperCase();
      if (!rawSn || rawSn === '-' || rawSn === 'N/A') return;
      const normSn = rawSn.replace(/[^A-Z0-9]/g, '');
      if (normSn.length < 4) return;
      const arr = byNormSn.get(normSn) || [];
      arr.push(c);
      byNormSn.set(normSn, arr);
    });

    byNormSn.forEach((list) => {
      if (list.length < 2) return;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const snLabel = list[i].serialNumber || list[i].snNumber || '';
          addPair(list[i], list[j], `Serial Number (SN) sama: ${snLabel}`);
        }
      }
    });

    // 2. Similar cylinder number (same last 6+ digits + same gasType + same size)
    const bySuffix = new Map<string, Cylinder[]>();
    activeCylinders.forEach((c) => {
      const digits = (c.cylinderNumber || '').replace(/\D/g, '');
      if (digits.length < 6) return;
      const suffix = digits.slice(-6);
      const key = `${suffix}|${(c.gasType || '').toUpperCase()}|${(c.cylinderSize || c.capacity || '').toUpperCase()}`;
      const arr = bySuffix.get(key) || [];
      arr.push(c);
      bySuffix.set(key, arr);
    });

    bySuffix.forEach((list) => {
      if (list.length < 2) return;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          addPair(
            list[i],
            list[j],
            `Nomor tabung sangat mirip (${list[i].gasType}, ${list[i].cylinderSize || list[i].capacity || 'Std'})`
          );
        }
      }
    });

    return pairs;
  }, [activeCylinders]);

  // Sync initial selection when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setReason('');
    setKeepSearch('');
    setDupSearch('');

    if (initialKeepCylinder && initialDuplicateCylinder) {
      const kId = getCylKey(initialKeepCylinder);
      const dId = getCylKey(initialDuplicateCylinder);
      setKeepId(kId);
      setDupId(dId);
      const kSt = initialKeepCylinder.currentStatus || initialKeepCylinder.status;
      const dSt = initialDuplicateCylinder.currentStatus || initialDuplicateCylinder.status;
      setStateSource(kSt === 'TRANSFER' && dSt !== 'TRANSFER' ? 'DUPLICATE' : 'KEEP');
    } else if (potentialDuplicates.length > 0) {
      const first = potentialDuplicates[0];
      setKeepId(getCylKey(first.keep));
      setDupId(getCylKey(first.duplicate));
      const kSt = first.keep.currentStatus || first.keep.status;
      const dSt = first.duplicate.currentStatus || first.duplicate.status;
      setStateSource(kSt === 'TRANSFER' && dSt !== 'TRANSFER' ? 'DUPLICATE' : 'KEEP');
    } else {
      setKeepId('');
      setDupId('');
      setStateSource('KEEP');
    }
  }, [isOpen, initialKeepCylinder, initialDuplicateCylinder]);

  // Auto-adjust recommended stateSource when user picks a pair where keep is TRANSFER & dup is not
  useEffect(() => {
    if (!keepCyl || !dupCyl) return;
    const kSt = keepCyl.currentStatus || keepCyl.status;
    const dSt = dupCyl.currentStatus || dupCyl.status;
    if (kSt === 'TRANSFER' && dSt !== 'TRANSFER') {
      setStateSource('DUPLICATE');
    } else {
      setStateSource('KEEP');
    }
  }, [keepId, dupId]);

  const filteredKeepOptions = useMemo(() => {
    const q = keepSearch.trim().toLowerCase();
    return activeCylinders.filter((c) => {
      if (getCylKey(c) === dupId) return false;
      if (!q) return true;
      return (
        c.cylinderNumber.toLowerCase().includes(q) ||
        (c.serialNumber || c.snNumber || '').toLowerCase().includes(q) ||
        (c.gasType || '').toLowerCase().includes(q) ||
        (c.currentWarehouse || '').toLowerCase().includes(q)
      );
    });
  }, [activeCylinders, dupId, keepSearch]);

  const filteredDupOptions = useMemo(() => {
    const q = dupSearch.trim().toLowerCase();
    return activeCylinders.filter((c) => {
      if (getCylKey(c) === keepId) return false;
      if (!q) return true;
      return (
        c.cylinderNumber.toLowerCase().includes(q) ||
        (c.serialNumber || c.snNumber || '').toLowerCase().includes(q) ||
        (c.gasType || '').toLowerCase().includes(q) ||
        (c.currentWarehouse || '').toLowerCase().includes(q)
      );
    });
  }, [activeCylinders, keepId, dupSearch]);

  if (!isOpen) return null;

  const handleSwap = () => {
    const prevKeep = keepId;
    setKeepId(dupId);
    setDupId(prevKeep);
  };

  const handleApplySuggestion = (pair: PotentialDuplicatePair) => {
    setKeepId(getCylKey(pair.keep));
    setDupId(getCylKey(pair.duplicate));
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!userProfile) {
      setErrorMsg('Sesi login tidak valid. Silakan login ulang.');
      return;
    }
    if (!keepCyl || !dupCyl) {
      setErrorMsg('Pilih kedua tabung (Tabung Utama & Tabung Duplikat) terlebih dahulu.');
      return;
    }
    if (getCylKey(keepCyl) === getCylKey(dupCyl)) {
      setErrorMsg('Tabung Utama dan Tabung Duplikat tidak boleh sama.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await mergeDuplicateTransferCylinder({
        keepCylinderId: getCylKey(keepCyl),
        duplicateCylinderId: getCylKey(dupCyl),
        stateSource,
        reason: reason.trim() || undefined,
        user: {
          uid: userProfile.uid,
          email: userProfile.email,
          displayName: userProfile.displayName || userProfile.email,
          role: currentRole,
        },
      });

      const finalWh = result.keptCylinder.currentWarehouse;
      const finalSt = result.keptCylinder.currentStatus || result.keptCylinder.status;
      onMerged?.(
        `Merger berhasil: Duplikat ${dupCyl.cylinderNumber} dihapus dan digabungkan ke PN resmi ${keepCyl.cylinderNumber} (WH ${finalWh} • ${finalSt}).`
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal melakukan merger tabung.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const gasMismatch =
    keepCyl &&
    dupCyl &&
    (keepCyl.gasType || '').trim().toUpperCase() !== (dupCyl.gasType || '').trim().toUpperCase();

  const previewTargetCyl = stateSource === 'DUPLICATE' && dupCyl ? dupCyl : keepCyl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-4xl max-h-[92vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#F8FAFC] border-b border-[#CBD5E1] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
              <GitMerge className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#0F172A] flex items-center gap-2">
                Merger Tabung Duplikat
              </h2>
              <p className="text-xs text-[#64748B]">
                Gabungkan dua data tabung yang sebenarnya satu fisik yang sama, sinkronkan status & transfer, lalu hapus duplikatnya.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-slate-200/70 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Auto-Detected Potential Duplicates */}
          {potentialDuplicates.length > 0 && (
            <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Terdeteksi {potentialDuplicates.length} Pasangan Tabung Sama / Potensi Duplikat (Klik untuk Pilih Cepat)
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {potentialDuplicates.map((pair) => {
                  const isActive =
                    (keepId === getCylKey(pair.keep) && dupId === getCylKey(pair.duplicate)) ||
                    (keepId === getCylKey(pair.duplicate) && dupId === getCylKey(pair.keep));
                  return (
                    <button
                      key={pair.id}
                      type="button"
                      onClick={() => handleApplySuggestion(pair)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                        isActive
                          ? 'bg-white border-amber-500 ring-2 ring-amber-200 shadow-xs'
                          : 'bg-white/90 border-amber-200 hover:border-amber-400 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0F172A]">
                        <span className="font-mono text-[#2563EB]">{pair.keep.cylinderNumber}</span>
                        <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="font-mono text-rose-700">{pair.duplicate.cylinderNumber}</span>
                      </div>
                      <div className="text-[11px] text-amber-900 font-medium">{pair.reason}</div>
                      <div className="text-[10px] text-[#64748B] flex items-center justify-between gap-2">
                        <span>
                          {pair.keep.currentWarehouse} ({pair.keep.currentStatus || pair.keep.status})
                        </span>
                        <span>
                          {pair.duplicate.currentWarehouse} ({pair.duplicate.currentStatus || pair.duplicate.status})
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Dual Picker Section */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
            {/* LEFT: Primary Cylinder (KEEP) */}
            <div className="bg-blue-50/40 border border-blue-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                  <span className="text-xs font-black text-blue-950 uppercase tracking-wide">
                    1. Tabung Utama (Dipertahankan)
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-[#2563EB] text-white text-[10px] font-bold">
                  PN RESMI
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={keepSearch}
                  onChange={(e) => setKeepSearch(e.target.value)}
                  placeholder="Cari No. Tabung / SN / Gas..."
                  className="w-full pl-8 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <select
                value={keepId}
                onChange={(e) => setKeepId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              >
                <option value="">-- Pilih Tabung Utama ({filteredKeepOptions.length}) --</option>
                {filteredKeepOptions.map((c) => (
                  <option key={getCylKey(c)} value={getCylKey(c)}>
                    {c.cylinderNumber} | {c.gasType} | WH {c.currentWarehouse} ({c.currentStatus || c.status})
                    {c.serialNumber || c.snNumber ? ` | SN: ${c.serialNumber || c.snNumber}` : ''}
                  </option>
                ))}
              </select>

              {keepCyl && (
                <div className="bg-white border border-blue-200 rounded-xl p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-black text-sm text-[#2563EB]">
                      {keepCyl.cylinderNumber}
                    </span>
                    <StatusBadge status={keepCyl.currentStatus || keepCyl.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#334155]">
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Serial Number:</span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {keepCyl.serialNumber || keepCyl.snNumber || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Gas & Ukuran:</span>
                      <span className="font-semibold flex items-center gap-1">
                        <Flame className="w-3 h-3 text-amber-600 shrink-0" />
                        {keepCyl.gasType} ({keepCyl.cylinderSize || keepCyl.capacity || 'Std'})
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Warehouse & Lokasi:</span>
                      <span className="font-semibold flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#2563EB] shrink-0" />
                        {keepCyl.currentWarehouse}
                      </span>
                      <span className="text-[10px] text-[#64748B] block truncate" title={keepCyl.locationDetail}>
                        {keepCyl.locationDetail || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Vendor & Aging:</span>
                      <span className="font-semibold text-purple-700 block truncate">
                        {getVendorName(keepCyl.vendorId, keepCyl.vendorName, vendors)}
                      </span>
                      <span className="text-[10px] text-[#64748B]">
                        {calculateAging(keepCyl.holdingStartDate || keepCyl.statusChangedAt).days} hari
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* CENTER: Swap Button */}
            <div className="flex lg:flex-col items-center justify-center">
              <button
                type="button"
                onClick={handleSwap}
                disabled={!keepId && !dupId}
                title="Tukar posisi Tabung Utama dan Duplikat"
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#2563EB] border border-[#CBD5E1] transition disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            {/* RIGHT: Duplicate Cylinder (DELETE & MERGE FROM) */}
            <div className="bg-rose-50/40 border border-rose-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-600" />
                  <span className="text-xs font-black text-rose-950 uppercase tracking-wide">
                    2. Tabung Duplikat (Dihapus)
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                  AKAN DIHAPUS
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dupSearch}
                  onChange={(e) => setDupSearch(e.target.value)}
                  placeholder="Cari No. Tabung / SN / Gas..."
                  className="w-full pl-8 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-rose-500"
                />
              </div>

              <select
                value={dupId}
                onChange={(e) => setDupId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-rose-300 rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-rose-500"
              >
                <option value="">-- Pilih Tabung Duplikat ({filteredDupOptions.length}) --</option>
                {filteredDupOptions.map((c) => (
                  <option key={getCylKey(c)} value={getCylKey(c)}>
                    {c.cylinderNumber} | {c.gasType} | WH {c.currentWarehouse} ({c.currentStatus || c.status})
                    {c.serialNumber || c.snNumber ? ` | SN: ${c.serialNumber || c.snNumber}` : ''}
                  </option>
                ))}
              </select>

              {dupCyl && (
                <div className="bg-white border border-rose-200 rounded-xl p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-black text-sm text-rose-700">
                      {dupCyl.cylinderNumber}
                    </span>
                    <StatusBadge status={dupCyl.currentStatus || dupCyl.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#334155]">
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Serial Number:</span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {dupCyl.serialNumber || dupCyl.snNumber || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Gas & Ukuran:</span>
                      <span className="font-semibold flex items-center gap-1">
                        <Flame className="w-3 h-3 text-amber-600 shrink-0" />
                        {dupCyl.gasType} ({dupCyl.cylinderSize || dupCyl.capacity || 'Std'})
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Warehouse & Lokasi:</span>
                      <span className="font-semibold flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
                        {dupCyl.currentWarehouse}
                      </span>
                      <span className="text-[10px] text-[#64748B] block truncate" title={dupCyl.locationDetail}>
                        {dupCyl.locationDetail || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[10px]">Vendor & Aging:</span>
                      <span className="font-semibold text-purple-700 block truncate">
                        {getVendorName(dupCyl.vendorId, dupCyl.vendorName, vendors)}
                      </span>
                      <span className="text-[10px] text-[#64748B]">
                        {calculateAging(dupCyl.holdingStartDate || dupCyl.statusChangedAt).days} hari
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {gasMismatch && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Perhatian:</strong> Jenis gas kedua tabung berbeda ({keepCyl?.gasType} vs {dupCyl?.gasType}). Pastikan keduanya benar-benar merupakan fisik tabung yang sama sebelum melakukan merger.
              </span>
            </div>
          )}

          {/* Status & Warehouse Source Selector */}
          {keepCyl && dupCyl && (
            <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-2xl p-4 space-y-3">
              <div className="text-xs font-bold text-[#0F172A]">
                Pilih Lokasi Gudang & Status Akhir untuk PN {keepCyl.cylinderNumber}:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label
                  className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition ${
                    stateSource === 'KEEP'
                      ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-300'
                      : 'bg-white border-[#CBD5E1] hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="stateSource"
                    checked={stateSource === 'KEEP'}
                    onChange={() => setStateSource('KEEP')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-[#0F172A]">
                      Pertahankan Status Tabung Utama ({keepCyl.cylinderNumber})
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      WH <strong>{keepCyl.currentWarehouse}</strong> • Status{' '}
                      <strong>{keepCyl.currentStatus || keepCyl.status}</strong>
                    </div>
                  </div>
                </label>

                <label
                  className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition ${
                    stateSource === 'DUPLICATE'
                      ? 'bg-blue-50 border-blue-400 ring-1 ring-blue-300'
                      : 'bg-white border-[#CBD5E1] hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="stateSource"
                    checked={stateSource === 'DUPLICATE'}
                    onChange={() => setStateSource('DUPLICATE')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-[#0F172A] flex flex-wrap items-center gap-1.5">
                      <span>Ambil Status dari Duplikat ({dupCyl.cylinderNumber})</span>
                      {(keepCyl.currentStatus || keepCyl.status) === 'TRANSFER' &&
                        (dupCyl.currentStatus || dupCyl.status) !== 'TRANSFER' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase">
                            Direkomendasikan
                          </span>
                        )}
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      WH <strong>{dupCyl.currentWarehouse}</strong> • Status{' '}
                      <strong>{dupCyl.currentStatus || dupCyl.status}</strong>
                    </div>
                  </div>
                </label>
              </div>

              {/* Reason input */}
              <div className="pt-1">
                <label className="block text-[11px] font-bold text-[#334155] mb-1">
                  Catatan / Alasan Merger (Opsional)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Duplikat akibat perubahan nomor tabung saat proses transfer"
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {/* Final Impact Summary */}
              {previewTargetCyl && (
                <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-[11px] text-emerald-950 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Hasil Akhir Setelah Merger:</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-emerald-900">
                    <li>
                      Tabung <strong className="font-mono">{keepCyl.cylinderNumber}</strong> dipertahankan di{' '}
                      <strong>WH {previewTargetCyl.currentWarehouse}</strong> dengan status{' '}
                      <strong className="font-mono">{previewTargetCyl.currentStatus || previewTargetCyl.status}</strong>.
                    </li>
                    <li>
                      Dokumen transfer terkait <strong className="font-mono">{dupCyl.cylinderNumber}</strong> otomatis dialihkan ke{' '}
                      <strong className="font-mono">{keepCyl.cylinderNumber}</strong> dan mutasi penggabungan tercatat di riwayat.
                    </li>
                    <li>
                      Data duplikat <strong className="font-mono text-rose-700">{dupCyl.cylinderNumber}</strong> akan dihapus permanen dari daftar stok.
                    </li>
                  </ul>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#CBD5E1] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-[#64748B] flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <span>Perubahan bersifat atomik & tercatat pada Audit Log</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-[#334155] border border-[#CBD5E1] text-xs font-semibold transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || !keepCyl || !dupCyl}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memproses Merger...</span>
                </>
              ) : (
                <>
                  <GitMerge className="w-4 h-4" />
                  <span>
                    {keepCyl && dupCyl
                      ? `Merger ke ${keepCyl.cylinderNumber} (Hapus ${dupCyl.cylinderNumber})`
                      : 'Proses Merger Tabung'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
