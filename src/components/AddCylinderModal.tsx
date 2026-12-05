import React, { useState, useEffect } from 'react';
import { Warehouse, VendorModel, CylinderPhotoMetadata } from '../types';
import { useAuth } from '../context/AuthContext';
import { registerCylinder } from '../services/cylinderService';
import { getVendors } from '../services/cylinderDbService';
import { CylinderPhotoUploader } from './CylinderPhotoUploader';
import { getAvailableCylinderSizes, registerNewCylinderSize } from '../utils/cylinderSizeManager';
import {
  X,
  PlusCircle,
  Plus,
  AlertTriangle,
  ShieldCheck,
  Building2,
  Camera,
  Upload,
  MapPin,
  Flame,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AddCylinderModal: React.FC<Props> = ({ isOpen, onClose, onSuccess }) => {
  const { userProfile, currentRole, selectedWarehouse, hasPermission, canAccessWarehouse } = useAuth();

  const canCreate = hasPermission('CYLINDER_MASTER', 'create');

  const [cylinderNumber, setCylinderNumber] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [gasType, setGasType] = useState('Oxygen (O2)');
  const [capacity, setCapacity] = useState('6 m³ (40L)');
  const [warehouse, setWarehouse] = useState<Warehouse>(
    selectedWarehouse !== 'ALL' ? selectedWarehouse : 'IDMG'
  );
  const [vendorId, setVendorId] = useState<string>('');
  const [locationDetail, setLocationDetail] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoMetadataId, setPhotoMetadataId] = useState<string | null>(null);
  const [photoStoragePath, setPhotoStoragePath] = useState<string | null>(null);
  const [isLegacyEmpty, setIsLegacyEmpty] = useState(false);

  const [vendors, setVendors] = useState<VendorModel[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isAddingCustomSize, setIsAddingCustomSize] = useState(false);
  const [newSizeInput, setNewSizeInput] = useState('');
  const [sizeList, setSizeList] = useState<string[]>(() => getAvailableCylinderSizes());

  const handleAddNewSize = () => {
    if (!newSizeInput.trim()) return;
    const updated = registerNewCylinderSize(newSizeInput.trim());
    setSizeList(updated);
    setCapacity(newSizeInput.trim());
    setNewSizeInput('');
    setIsAddingCustomSize(false);
  };

  const resetForm = () => {
    setCylinderNumber('');
    setSerialNumber('');
    setGasType('Oxygen (O2)');
    setCapacity('6 m³ (40L)');
    setWarehouse(selectedWarehouse !== 'ALL' ? selectedWarehouse : 'IDMG');
    setVendorId('');
    setLocationDetail('');
    setNotes('');
    setPhotoUrl('');
    setPhotoMetadataId(null);
    setPhotoStoragePath(null);
    setIsLegacyEmpty(false);
    setErrorMessage(null);
  };

  const handleCloseModal = () => {
    resetForm();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      resetForm();
      return;
    }

    if (selectedWarehouse !== 'ALL') {
      setWarehouse(selectedWarehouse);
    }

    getVendors()
      .then((list) => setVendors(list))
      .catch((err) => console.warn('Could not load vendors:', err));
  }, [isOpen, selectedWarehouse]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanNum = cylinderNumber.trim().toUpperCase();
    if (!cleanNum) {
      setErrorMessage('Nomor tabung (Cylinder Number) wajib diisi!');
      return;
    }

    if (cleanNum.length < 3) {
      setErrorMessage('Nomor tabung minimal 3 karakter (contoh: CYL-OX-101).');
      return;
    }

    if (!canCreate) {
      setErrorMessage('Akses Ditolak (403): Sesi Anda tidak memiliki izin Create (Tambah Tabung) dari Administrator.');
      return;
    }

    setIsSubmitting(true);
    try {
      const performer = userProfile || {
        uid: 'operator',
        email: 'operator@cylinder.internal',
        displayName: `${currentRole} Operator`,
        role: currentRole,
      };

      await registerCylinder(
        {
          cylinderNumber: cleanNum,
          serialNumber: serialNumber.trim() || null,
          gasType,
          capacity,
          cylinderSize: capacity,
          warehouse,
          vendorId: vendorId || null,
          locationDetail: locationDetail.trim() || 'Main Storage Rack',
          notes: isLegacyEmpty ? `[LEGACY / SALDO AWAL KOSONG] ${notes.trim()}` : notes.trim(),
          photoUrl: photoUrl.trim(),
          photoMetadataId: photoMetadataId || null,
          photoStoragePath: photoStoragePath || null,
          initialStatus: isLegacyEmpty ? 'EMPTY' : 'AVAILABLE',
        },
        performer
      );

      // Reset form after successful registration
      resetForm();
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to register cylinder:', err);
      setErrorMessage(err.message || 'Terjadi kesalahan saat mendaftarkan tabung.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const commonGases = [
    'Oxygen (O2)',
    'Acetylene (C2H2)',
    'Argon (Ar)',
    'Nitrogen (N2)',
    'CO2 Carbon Dioxide',
    'Helium (He)',
    'Hydrogen (H2)',
    'LPG Industrial',
  ];

  const commonCapacities = [
    '6 m³ (40L)',
    '7 m³ (50L)',
    '10 m³',
    '40 L',
    '50 L',
    '25 kg',
    '50 kg',
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-[680px] max-h-[calc(100dvh-32px)] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 border border-blue-200 text-[#2563EB] rounded-xl shadow-xs">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-[#0F172A]">
                Tambah Data Tabung (Cylinder Master)
              </h3>
              <p className="text-[11px] text-[#64748B]">
                Registrasi induk tabung baru, pencegahan duplikat unik, &amp; pembuatan QR otomatis
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseModal}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto flex-1 space-y-4 bg-white">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-rose-900">Kesalahan Validasi</span>
                {errorMessage}
              </div>
            </div>
          )}

          {/* Cylinder Number & Serial Number Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Nomor Barcode / No. Tabung <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={cylinderNumber}
                onChange={(e) => setCylinderNumber(e.target.value.toUpperCase())}
                placeholder="Contoh: CYL-OX-901"
                className="w-full px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono text-[#2563EB] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] uppercase tracking-wider font-bold shadow-2xs"
              />
              <p className="text-[10px] text-[#64748B] mt-1">
                Wajib unik di sistem.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                SN Tabung (Serial Number)
              </label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value.toUpperCase())}
                placeholder="Contoh: SN-88001"
                className="w-full px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono text-emerald-700 placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] uppercase tracking-wider font-bold shadow-2xs"
              />
              <p className="text-[10px] text-[#64748B] mt-1">
                Serial Number pabrik / manufaktur.
              </p>
            </div>
          </div>

          {/* Gas Type & Capacity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Jenis Gas <span className="text-red-500">*</span>
              </label>
              <select
                value={gasType}
                onChange={(e) => setGasType(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs"
              >
                {commonGases.map((gas) => (
                  <option key={gas} value={gas}>
                    {gas}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-[#0F172A]">
                  Kapasitas / Ukuran <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsAddingCustomSize(!isAddingCustomSize)}
                  className="text-[11px] font-semibold text-[#2563EB] hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  {isAddingCustomSize ? 'Batal' : '+ Tambah Ukuran'}
                </button>
              </div>

              {isAddingCustomSize ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newSizeInput}
                    onChange={(e) => setNewSizeInput(e.target.value)}
                    placeholder="Contoh: 15 m³, 30L, 100 kg"
                    className="flex-1 px-3 py-2 bg-white border border-[#2563EB] rounded-xl text-xs text-[#0F172A] focus:outline-none"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddNewSize();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddNewSize}
                    className="px-3 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-semibold"
                  >
                    Simpan
                  </button>
                </div>
              ) : (
                <select
                  value={capacity}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW__') {
                      setIsAddingCustomSize(true);
                    } else {
                      setCapacity(e.target.value);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs"
                >
                  {sizeList.map((cap) => (
                    <option key={cap} value={cap}>
                      {cap}
                    </option>
                  ))}
                  <option value="__ADD_NEW__">+ Tambah Ukuran Baru...</option>
                </select>
              )}
            </div>
          </div>

          {/* Warehouse Initial & Vendor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1">
                Warehouse Masuk <span className="text-red-500">*</span>
              </label>
              <select
                value={warehouse}
                onChange={(e) => setWarehouse(e.target.value as Warehouse)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs"
              >
                <option value="IDMG">Warehouse IDMG</option>
                <option value="LBCT">Warehouse LBCT</option>
                <option value="SPCT">Warehouse SPCT</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F172A] mb-1 flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-[#7C3AED]" />
                Vendor Rekanan
              </label>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] shadow-2xs"
              >
                <option value="">-- Internal / Tanpa Vendor --</option>
                {vendors
                  .filter((v) => v.status === 'ACTIVE' || (v.status === undefined && v.isActive !== false))
                  .map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.vendorName} ({v.vendorCode || v.vendorId})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* Location Detail */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
              Detail Lokasi Rak / Bay
            </label>
            <input
              type="text"
              value={locationDetail}
              onChange={(e) => setLocationDetail(e.target.value)}
              placeholder="Contoh: Rack Bay C-02 / Area Barat"
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-2xs"
            />
          </div>

          {/* Photo Upload via Firebase Storage with Pre-upload Preview */}
          <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#CBD5E1]">
            <CylinderPhotoUploader
              cylinderNumber={cylinderNumber}
              photoType="CYLINDER_MASTER"
              existingPhotoUrl={photoUrl}
              label="Foto Master Tabung (Fisik, Body Emboss, Valve)"
              onPhotoUploaded={(url, metadata) => {
                setPhotoUrl(url);
                setPhotoMetadataId(metadata.photoId);
                setPhotoStoragePath(metadata.storagePath || null);
              }}
              onPhotoRemoved={() => {
                setPhotoUrl('');
                setPhotoMetadataId(null);
                setPhotoStoragePath(null);
              }}
            />
          </div>

          {/* Legacy Opening Stock Empty Cylinder Checkbox */}
          <div className="p-3.5 bg-purple-50/60 border border-purple-200 rounded-xl space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isLegacyEmpty}
                onChange={(e) => setIsLegacyEmpty(e.target.checked)}
                className="mt-0.5 w-4 h-4 text-purple-600 rounded border-purple-300 focus:ring-purple-500"
              />
              <div>
                <span className="font-extrabold text-xs text-purple-950 block">
                  Input Tabung Kosong dari Proses Sebelum Ada Program Ini (Opening Stock / Legacy)
                </span>
                <span className="text-[11px] text-purple-800 leading-snug block mt-0.5">
                  Centang jika tabung ini merupakan saldo awal / tabung kosong fisik eksisting dari proses operasional sebelum sistem digital ini diterapkan. Status otomatis diset ke <strong className="font-bold">EMPTY (Tabung Kosong)</strong>.
                </span>
              </div>
            </label>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold text-[#0F172A] mb-1">
              Catatan Kondisi / Tekanan Awal
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Tekanan 150 bar, segel utuh dari supplier"
              className="w-full px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-2xs"
            />
          </div>

          {/* Info guarantee */}
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex items-center gap-2.5 text-xs text-[#0F172A]">
            <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
            <span>
              Status tabung otomatis disetel ke <strong className="text-[#2563EB]">AVAILABLE</strong> dan di-record ke log transaksi &amp; audit.
            </span>
          </div>

          {/* Submit buttons */}
          <div className="pt-3 border-t border-[#CBD5E1] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] text-xs font-semibold transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition"
            >
              {isSubmitting ? 'Mendaftarkan...' : 'Daftarkan Tabung'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
