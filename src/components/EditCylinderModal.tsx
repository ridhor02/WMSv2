import React, { useState, useEffect, useMemo } from 'react';
import { Cylinder, VendorModel, CylinderSizeModel } from '../types';
import { useAuth } from '../context/AuthContext';
import { updateCylinder, getVendors } from '../services/cylinderDbService';
import { CylinderPhotoUploader } from './CylinderPhotoUploader';
import {
  X,
  Edit3,
  Plus,
  Building2,
  MapPin,
  AlertTriangle,
  FileText,
  Flame,
  CheckCircle2,
} from 'lucide-react';

interface Props {
  cylinder: Cylinder | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (updatedNumber: string) => void;
  cylinderSizes?: CylinderSizeModel[];
}

export const EditCylinderModal: React.FC<Props> = ({
  cylinder,
  isOpen,
  onClose,
  onSuccess,
  cylinderSizes = [],
}) => {
  const { userProfile, hasPermission } = useAuth();
  const canUpdate = hasPermission('CYLINDER_MASTER', 'update');

  const [cylinderNumberInput, setCylinderNumberInput] = useState('');
  const [serialNumberInput, setSerialNumberInput] = useState('');
  const [gasType, setGasType] = useState('');
  const [cylinderSize, setCylinderSize] = useState('');
  const [vendorId, setVendorId] = useState<string>('');
  const [locationDetail, setLocationDetail] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoMetadataId, setPhotoMetadataId] = useState<string | null>(null);
  const [photoStoragePath, setPhotoStoragePath] = useState<string | null>(null);

  const [vendors, setVendors] = useState<VendorModel[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeSizes = useMemo(() => {
    const list = (cylinderSizes || []).filter((s) => s.isActive !== false).map((s) => s.sizeName);
    return list.length > 0 ? list : ['6 m³ (40L)', '7 m³ (50L)', '10 m³', '40 L', '50 L', '25 kg', '50 kg'];
  }, [cylinderSizes]);

  const resetForm = () => {
    setCylinderNumberInput('');
    setSerialNumberInput('');
    setGasType('');
    setCylinderSize('');
    setVendorId('');
    setLocationDetail('');
    setNotes('');
    setPhotoUrl('');
    setPhotoMetadataId(null);
    setPhotoStoragePath(null);
    setErrorMessage(null);
  };

  const handleCloseModal = () => {
    resetForm();
    onClose();
  };

  useEffect(() => {
    if (!cylinder || !isOpen) {
      resetForm();
      return;
    }

    setCylinderNumberInput(cylinder.cylinderNumber || '');
    setSerialNumberInput(cylinder.serialNumber || cylinder.snNumber || '');
    setGasType(cylinder.gasType || 'Oxygen (O2)');
    setCylinderSize(cylinder.cylinderSize || cylinder.capacity || '6 m³ (40L)');
    setVendorId(cylinder.vendorId || '');
    setLocationDetail(cylinder.locationDetail || cylinder.currentLocationDetail || '');
    setNotes(cylinder.notes || '');
    setPhotoUrl(cylinder.photoUrl || '');
    setPhotoMetadataId(cylinder.photoMetadataId || null);
    setPhotoStoragePath(cylinder.photoStoragePath || null);
    setErrorMessage(null);

    // Load vendors list
    getVendors()
      .then((vList) => setVendors(vList))
      .catch((err) => console.warn('Could not load vendors:', err));
  }, [cylinder, isOpen]);

  if (!isOpen || !cylinder) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!cylinderNumberInput.trim()) {
      setErrorMessage('Nomor tabung wajib diisi!');
      return;
    }

    if (!gasType.trim() || !cylinderSize.trim()) {
      setErrorMessage('Jenis gas dan kapasitas tabung wajib diisi!');
      return;
    }

    if (!canUpdate) {
      setErrorMessage('Akses Ditolak (403): Sesi Anda tidak memiliki izin Update (Edit Tabung) dari Administrator.');
      return;
    }

    setIsSubmitting(true);
    try {
      const performer = userProfile || {
        uid: 'operator',
        email: 'operator@cylinder.internal',
        displayName: 'Operator',
      };

      await updateCylinder(
        cylinder.cylinderNumber,
        {
          newCylinderNumber: cylinderNumberInput.trim(),
          serialNumber: serialNumberInput.trim() || null,
          snNumber: serialNumberInput.trim() || null,
          gasType: gasType.trim(),
          cylinderSize: cylinderSize.trim(),
          vendorId: vendorId || null,
          locationDetail: locationDetail.trim(),
          notes: notes.trim(),
          photoUrl: photoUrl.trim() || null,
          photoMetadataId: photoMetadataId || null,
          photoStoragePath: photoStoragePath || null,
        },
        performer
      );

      resetForm();
      onSuccess(cylinderNumberInput.trim());
      onClose();
    } catch (err: any) {
      console.error('Failed to update cylinder:', err);
      setErrorMessage(err.message || 'Gagal menyimpan perubahan data tabung.');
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
        {/* Header - Compact & Light */}
        <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-50 border border-blue-200 text-[#2563EB] rounded-xl shadow-xs">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm text-[#0F172A]">
                  Edit Data Tabung: <span className="font-mono text-[#2563EB]">{cylinder.cylinderNumber}</span>
                </h3>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Warehouse: <strong className="text-[#0F172A]">{cylinder.currentWarehouse}</strong> • Status:{' '}
                <strong className="text-[#0F172A]">{cylinder.status || cylinder.currentStatus}</strong>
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

        {/* Scrollable Content Body */}
        <div className="overflow-y-auto flex-1 p-5 space-y-3.5 bg-white">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-rose-900">Kesalahan</span>
                {errorMessage}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} id="edit-cylinder-form" className="space-y-3.5">
            {/* Editable Cylinder Number & Serial Number Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1">
                  <Edit3 className="w-3.5 h-3.5 text-[#2563EB]" />
                  No. Barcode / No. Tabung <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={cylinderNumberInput}
                  onChange={(e) => setCylinderNumberInput(e.target.value)}
                  placeholder="Contoh: CYL-OX-101"
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                />
                <p className="text-[10px] text-[#64748B] mt-1">
                  Ubah nomor tabung jika ada kesalahan ketik (typo).
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  SN Tabung (Serial Number)
                </label>
                <input
                  type="text"
                  value={serialNumberInput}
                  onChange={(e) => setSerialNumberInput(e.target.value)}
                  placeholder="Contoh: SN-88001"
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono font-bold text-emerald-700 focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                />
                <p className="text-[10px] text-[#64748B] mt-1">
                  Serial Number pabrik / manufaktur tabung.
                </p>
              </div>
            </div>

            {/* Gas Type & Size */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-[#2563EB]" />
                  Jenis Gas <span className="text-rose-600">*</span>
                </label>
                <select
                  value={gasType}
                  onChange={(e) => setGasType(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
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
                  <label className="text-xs font-semibold text-[#0F172A]">
                    Kapasitas / Ukuran <span className="text-rose-600">*</span>
                  </label>
                </div>
                <select
                  value={cylinderSize}
                  onChange={(e) => setCylinderSize(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
                >
                  {activeSizes.map((cap) => (
                    <option key={cap} value={cap}>
                      {cap}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Vendor Assignment */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-purple-600" />
                Vendor Asal / Rekanan Pengisian Gas
              </label>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
              >
                <option value="">-- Tanpa Vendor Khusus (Milik Internal) --</option>
                {vendors
                  .filter((v) => v.status === 'ACTIVE' || (v.status === undefined && v.isActive !== false) || v.vendorId === vendorId)
                  .map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.vendorName} ({v.vendorCode || v.vendorId})
                    </option>
                  ))}
              </select>
            </div>

            {/* Location Detail */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                Lokasi Detail Rak / Bay di Warehouse
              </label>
              <input
                type="text"
                value={locationDetail}
                onChange={(e) => setLocationDetail(e.target.value)}
                placeholder="Contoh: Bay A-02 / Rak Khusus Oksigen"
                className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB]"
              />
            </div>

            {/* Photo Upload via Firebase Storage with Preview */}
            <CylinderPhotoUploader
              cylinderNumber={cylinder.cylinderNumber}
              photoType="CYLINDER_MASTER"
              existingPhotoUrl={photoUrl}
              label="Foto Fisik Tabung / Label Inspeksi"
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

            {/* Notes */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-600" />
                Catatan Kondisi / Uji Tekan
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan inspeksi visual, kelayakan valve, dll..."
                className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] placeholder-[#94A3B8] focus:outline-none focus:border-[#2563EB] focus:ring-1 focus:ring-[#2563EB] resize-none"
              />
            </div>
          </form>
        </div>

        {/* Footer - Sticky at bottom */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCloseModal}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-xs font-medium text-[#334155] transition"
          >
            Batal
          </button>
          <button
            type="submit"
            form="edit-cylinder-form"
            disabled={isSubmitting}
            className="px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-xs font-bold text-white shadow-md transition flex items-center gap-2"
          >
            {isSubmitting ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </div>
    </div>
  );
};
