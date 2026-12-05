import React, { useState, useEffect, useMemo } from 'react';
import {
  VendorReturnDocument,
  VendorReturnStatus,
  VendorReturnItem,
  Warehouse,
  VendorModel,
  Cylinder,
  UserProfile,
  UserRole,
  ReturnCondition,
  CylinderStatus,
  WarehouseModel,
} from '../types';
import { useAuth } from '../context/AuthContext';
import {
  getVendorReturnsList,
  saveVendorReturnDocument,
  updateVendorReturnsDocumentStatus,
} from '../services/cylinderDbService';
import { getVendorName, getWarehousePicName, getStoremanLoginName } from '../utils/vendorUtils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  Truck,
  FileText,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  Building2,
  Boxes,
  Printer,
  Download,
  Search,
  AlertTriangle,
  Check,
  X,
  ShieldCheck,
  User,
  Calendar,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  vendors: VendorModel[];
  warehouses?: WarehouseModel[];
  onRefreshCylinders?: () => void;
}

export const VendorReturnApprovalPage: React.FC<Props> = ({
  cylinders,
  vendors,
  warehouses = [],
  onRefreshCylinders,
}) => {
  const { userProfile, currentRole, assignedWarehouse } = useAuth();

  const [documents, setDocuments] = useState<VendorReturnDocument[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modals & States
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [selectedDoc, setSelectedDoc] = useState<VendorReturnDocument | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState<boolean>(false);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [targetRejectDocId, setTargetRejectDocId] = useState<string | null>(null);

  // Receive by Vendor confirmation modal
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState<boolean>(false);
  const [targetReceiveDoc, setTargetReceiveDoc] = useState<VendorReturnDocument | null>(null);
  const [vendorReceiverName, setVendorReceiverName] = useState<string>('');
  const [vendorReceiverTitle, setVendorReceiverTitle] = useState<string>('Perwakilan Vendor');
  const [vendorReceiptRef, setVendorReceiptRef] = useState<string>('');

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadDocuments = async () => {
    try {
      setLoading(true);
      const list = await getVendorReturnsList();
      setDocuments(list || []);
    } catch (err) {
      console.error('Failed to load vendor return documents:', err);
      showToast('Gagal memuat dokumen pengembalian vendor', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const isStoreman = currentRole === 'STOREMAN';
  const assignedWh = assignedWarehouse || userProfile?.assignedWarehouse || 'ALL';
  const isAllAssigned = assignedWh === 'ALL';

  const [warehouseFilter, setWarehouseFilter] = useState<Warehouse | 'ALL'>(
    isAllAssigned ? 'ALL' : assignedWh
  );

  useEffect(() => {
    if (!isAllAssigned) {
      setWarehouseFilter(assignedWh);
    }
  }, [assignedWh, isAllAssigned]);

  // Filtered documents
  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      if (statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
      const activeWh = isAllAssigned ? warehouseFilter : assignedWh;
      if (activeWh !== 'ALL' && doc.sourceWarehouse !== activeWh) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchDoc = doc.documentNumber.toLowerCase().includes(q);
        const matchVendor = doc.vendorName.toLowerCase().includes(q);
        const matchDelivery = (doc.deliveryNoteNumber || '').toLowerCase().includes(q);
        const matchPurpose = doc.purpose.toLowerCase().includes(q);
        const matchCylinder = doc.cylinders.some(
          (c) =>
            (c.cylinderNumber || '').toLowerCase().includes(q) ||
            ((c as any).serialNumber || (c as any).snNumber || '').toLowerCase().includes(q) ||
            ((c as any).barcode || (c as any).qrCodeData || '').toLowerCase().includes(q)
        );
        return matchDoc || matchVendor || matchDelivery || matchPurpose || matchCylinder;
      }
      return true;
    });
  }, [documents, statusFilter, warehouseFilter, searchTerm, isAllAssigned, assignedWh]);

  // Workflow Action Handlers
  const handleCreateNew = () => {
    setSelectedDoc(null);
    setIsFormOpen(true);
  };

  const handleEdit = (doc: VendorReturnDocument) => {
    setSelectedDoc(doc);
    setIsFormOpen(true);
  };

  const handleView = (doc: VendorReturnDocument) => {
    setSelectedDoc(doc);
    setIsDetailOpen(true);
  };

  const handleSubmitForApproval = async (doc: VendorReturnDocument) => {
    try {
      await updateVendorReturnsDocumentStatus(doc.id, 'SUBMITTED', {
        submittedBy: userProfile?.uid || 'user',
        submittedByName: userProfile?.displayName || userProfile?.email || 'Storeman',
        submittedAt: new Date().toISOString(),
      });
      showToast(`Dokumen ${doc.documentNumber} berhasil diajukan untuk approval!`);
      loadDocuments();
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengajukan dokumen', 'error');
    }
  };

  const handleApprove = async (doc: VendorReturnDocument) => {
    if (currentRole !== 'ADMIN' && currentRole !== 'SUPERVISOR') {
      showToast('Hanya Supervisor atau Admin yang berwenang menyetujui dokumen!', 'error');
      return;
    }
    try {
      await updateVendorReturnsDocumentStatus(doc.id, 'APPROVED', {
        approvedBy: userProfile?.uid || 'user',
        approvedByName: userProfile?.displayName || userProfile?.email || 'Supervisor',
        approvedAt: new Date().toISOString(),
        approvalNotes: 'Disetujui oleh Supervisor/Admin setelah verifikasi rincian tabung.',
      });
      showToast(`Dokumen ${doc.documentNumber} telah DISETUJUI (APPROVED)!`);
      loadDocuments();
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyetujui dokumen', 'error');
    }
  };

  const handleOpenReject = (docId: string) => {
    if (currentRole !== 'ADMIN' && currentRole !== 'SUPERVISOR') {
      showToast('Hanya Supervisor atau Admin yang berwenang menolak dokumen!', 'error');
      return;
    }
    setTargetRejectDocId(docId);
    setRejectReason('');
    setIsRejectModalOpen(true);
  };

  const handleConfirmReject = async () => {
    if (!targetRejectDocId || !rejectReason.trim()) {
      showToast('Harap isi alasan penolakan dokumen!', 'error');
      return;
    }
    try {
      await updateVendorReturnsDocumentStatus(targetRejectDocId, 'REJECTED', {
        rejectedBy: userProfile?.uid || 'user',
        rejectedByName: userProfile?.displayName || userProfile?.email || 'Supervisor',
        rejectedAt: new Date().toISOString(),
        rejectionReason: rejectReason.trim(),
      });
      showToast('Dokumen ditolak.');
      setRejectReason('');
      setTargetRejectDocId(null);
      setIsRejectModalOpen(false);
      loadDocuments();
    } catch (err: any) {
      showToast(err?.message || 'Gagal menolak dokumen', 'error');
    }
  };

  const handleDispatch = async (doc: VendorReturnDocument) => {
    try {
      await updateVendorReturnsDocumentStatus(doc.id, 'DISPATCHED', {
        dispatchedBy: userProfile?.uid || 'user',
        dispatchedByName: userProfile?.displayName || userProfile?.email || 'Storeman',
        dispatchedAt: new Date().toISOString(),
        deliveryOfficer: userProfile?.displayName || 'Tim Ekspedisi / Logistik',
      });
      showToast(`Dokumen ${doc.documentNumber} dikonfirmasi DISPATCHED (Dalam Pengiriman ke Vendor).`);
      loadDocuments();
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengkonfirmasi dispatch', 'error');
    }
  };

  const handleOpenReceiveModal = (doc: VendorReturnDocument) => {
    setTargetReceiveDoc(doc);
    setVendorReceiverName('');
    setVendorReceiverTitle('Perwakilan Vendor');
    setVendorReceiptRef(`BAST-${Date.now().toString().slice(-6)}`);
    setIsReceiveModalOpen(true);
  };

  const handleConfirmReceiveByVendor = async () => {
    if (!targetReceiveDoc) return;
    if (!vendorReceiverName.trim()) {
      showToast('Nama perwakilan vendor wajib diisi!', 'error');
      return;
    }
    try {
      await updateVendorReturnsDocumentStatus(targetReceiveDoc.id, 'RECEIVED_BY_VENDOR', {
        receivedAt: new Date().toISOString(),
        receivedByVendor: userProfile?.uid || 'user',
        vendorReceiverName: vendorReceiverName.trim(),
        vendorReceiverTitle: vendorReceiverTitle.trim(),
        vendorReceiptRef: vendorReceiptRef.trim() || undefined,
      }, targetReceiveDoc.cylinders, {
        uid: userProfile?.uid || 'user',
        email: userProfile?.email || 'storeman@company.com',
        displayName: userProfile?.displayName || 'Storeman',
        role: currentRole,
        assignedWarehouse: assignedWarehouse,
      });

      showToast(`Penerimaan vendor dikonfirmasi! Tabung resmi berstatus RETURNED_TO_VENDOR.`);
      setVendorReceiverName('');
      setVendorReceiverTitle('Perwakilan Vendor');
      setVendorReceiptRef('');
      setTargetReceiveDoc(null);
      setIsReceiveModalOpen(false);
      loadDocuments();
      if (onRefreshCylinders) onRefreshCylinders();
    } catch (err: any) {
      showToast(err?.message || 'Gagal mencatat penerimaan vendor', 'error');
    }
  };

  // PDF Export
  const handleExportPDF = (doc: VendorReturnDocument) => {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();

    // Header
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(15, 23, 42);
    pdf.text('CYLINDER INVENTORY & TRACKING SYSTEM', 14, 15);

    pdf.setFontSize(11);
    pdf.setTextColor(79, 70, 229);
    pdf.text('FORM PENGEMBALIAN TABUNG KE VENDOR (VENDOR RETURN FORM)', 14, 22);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Ref No: ${doc.documentNumber}`, pageWidth - 14, 15, { align: 'right' });
    pdf.text(`Status: ${doc.status}`, pageWidth - 14, 20, { align: 'right' });

    // Metadata Box
    pdf.setDrawColor(203, 213, 225);
    pdf.setFillColor(248, 250, 252);
    pdf.roundedRect(14, 26, pageWidth - 28, 28, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(15, 23, 42);
    pdf.text('INFORMASI DOKUMEN & VENDOR', 18, 32);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text(`Nama Vendor : ${doc.vendorName}`, 18, 38);
    pdf.text(`Warehouse Asal : ${doc.sourceWarehouse}`, 18, 43);
    pdf.text(`Tanggal Rencana : ${doc.plannedReturnDate}`, 18, 48);

    pdf.text(`No. Surat Jalan : ${doc.deliveryNoteNumber || '-'}`, 110, 38);
    pdf.text(`Dibuat Oleh : ${doc.createdByName || doc.createdBy}`, 110, 43);
    pdf.text(`Tujuan/Alasan : ${doc.purpose}`, 110, 48);

    // Table of Cylinders
    const tableData = doc.cylinders.map((c, idx) => [
      idx + 1,
      c.cylinderNumber,
      c.gasType,
      c.size || '-',
      c.currentWarehouse,
      c.condition,
      c.previousStatus,
      c.notes || '-',
    ]);

    autoTable(pdf, {
      startY: 58,
      head: [['No', 'Cylinder Number', 'Gas Type', 'Size', 'Warehouse', 'Condition', 'Prev Status', 'Notes']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: [51, 65, 85] },
      margin: { left: 14, right: 14 },
    });

    const finalY = (pdf as any).lastAutoTable.finalY + 8;

    // Signature Blocks
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(15, 23, 42);
    pdf.text('PENGESAHAN & TANDA TANGAN SERAH TERIMA', 14, finalY);

    const boxWidth = 36;
    const boxHeight = 30;
    const startY = finalY + 4;
    const spacing = 38;

    const storemanName = getStoremanLoginName(userProfile, doc.createdByName);
    const supervisorName = getWarehousePicName(doc.sourceWarehouse, warehouses, doc.approvedByName);

    const signatures = [
      { role: 'Dibuat Oleh', name: storemanName, title: 'Storeman Logistik' },
      { role: 'Diperiksa', name: 'Quality Inspector', title: 'Tim QC' },
      { role: 'Disetujui', name: supervisorName, title: 'Warehouse Supervisor / PIC' },
      { role: 'Diserahkan', name: doc.dispatchedByName || 'Delivery Officer', title: 'Petugas Pengiriman' },
      { role: 'Diterima Vendor', name: doc.vendorReceiverName || '(Belum Diterima)', title: doc.vendorReceiverTitle || 'Perwakilan Vendor' },
    ];

    signatures.forEach((sig, i) => {
      const bx = 14 + i * spacing;
      pdf.setDrawColor(203, 213, 225);
      pdf.setFillColor(255, 255, 255);
      pdf.roundedRect(bx, startY, boxWidth, boxHeight, 1, 1, 'FD');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.text(sig.role, bx + 2, startY + 4);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.5);
      pdf.text(sig.name, bx + 2, startY + 16);
      pdf.text(sig.title, bx + 2, startY + 20);
    });

    pdf.save(`${doc.documentNumber}-Vendor-Return.pdf`);
    showToast(`PDF ${doc.documentNumber} berhasil diunduh!`);
  };

  // Excel Export
  const handleExportExcel = (doc: VendorReturnDocument) => {
    const wsData = [
      ['CYLINDER INVENTORY & TRACKING SYSTEM'],
      ['LAPORAN PENGEMBALIAN TABUNG KE VENDOR (VENDOR RETURN)'],
      [`No. Dokumen: ${doc.documentNumber}`, `Status: ${doc.status}`],
      [`Vendor: ${doc.vendorName}`, `Warehouse: ${doc.sourceWarehouse}`, `Tanggal: ${doc.plannedReturnDate}`],
      [],
      ['No', 'Cylinder Number', 'Gas Type', 'Size', 'Warehouse', 'Condition', 'Previous Status', 'Notes'],
      ...doc.cylinders.map((c, idx) => [
        idx + 1,
        c.cylinderNumber,
        c.gasType,
        c.size,
        c.currentWarehouse,
        c.condition,
        c.previousStatus,
        c.notes || '',
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    XLSX.utils.book_append_sheet(wb, ws, 'Vendor Return');
    XLSX.writeFile(wb, `${doc.documentNumber}-report.xlsx`);
    showToast(`Excel ${doc.documentNumber} berhasil diunduh!`);
  };

  const getStatusBadge = (status: VendorReturnStatus) => {
    switch (status) {
      case 'DRAFT':
        return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">Draft</span>;
      case 'SUBMITTED':
        return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">Submitted</span>;
      case 'APPROVED':
        return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Approved</span>;
      case 'REJECTED':
        return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">Rejected</span>;
      case 'DISPATCHED':
        return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">Dispatched</span>;
      case 'RECEIVED_BY_VENDOR':
        return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">Received by Vendor</span>;
      case 'CANCELLED':
        return <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-500 border border-zinc-200">Cancelled</span>;
    }
  };

  return (
    <div className="p-4 sm:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 animate-fade-in">
          <div className={`px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold text-white border ${toast.type === 'success' ? 'bg-emerald-600 border-emerald-500' : 'bg-red-600 border-red-500'}`}>
            {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5 text-indigo-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <Truck className="w-4 h-4" />
            <span>Workflow & Compliance</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Vendor Return Report & Approval</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola dokumen pengembalian tabung ke vendor, alur persetujuan supervisor, dispatch, dan konfirmasi serah terima BAST.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={handleCreateNew}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Dokumen RTV Baru</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari berdasarkan No Dokumen, Vendor, atau Surat Jalan..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
        <div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="ALL">Semua Status Dokumen</option>
            <option value="DRAFT">Draft</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="DISPATCHED">Dispatched</option>
            <option value="RECEIVED_BY_VENDOR">Received by Vendor</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
        {isAllAssigned && (
          <div>
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="ALL">Semua Warehouse</option>
              <option value="IDMG">IDMG - Main Gas Storage</option>
              <option value="LBCT">LBCT - Port Terminal</option>
              <option value="SPCT">SPCT - Distribution Hub</option>
            </select>
          </div>
        )}
      </div>

      {/* Documents Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            Daftar Dokumen Pengembalian Vendor ({filteredDocuments.length})
          </span>
          <span className="text-xs text-slate-500">
            Role Aktif: <strong className="text-indigo-600">{currentRole}</strong>
          </span>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <span className="text-xs text-slate-500">Memuat data pengembalian vendor...</span>
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="p-12 text-center">
            <Truck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">Tidak ada dokumen pengembalian vendor</p>
            <p className="text-xs text-slate-500 mt-1">Buat dokumen baru menggunakan tombol di atas untuk memulai.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                  <th className="py-3 px-4">No. Dokumen</th>
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4">Warehouse</th>
                  <th className="py-3 px-4">Jumlah Tabung</th>
                  <th className="py-3 px-4">Tanggal Rencana</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi & Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                {filteredDocuments.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      <div>{doc.documentNumber}</div>
                      <div className="text-[10px] text-slate-400 font-normal">SJ: {doc.deliveryNoteNumber || '-'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{getVendorName(doc.vendorId, doc.vendorName, vendors)}</div>
                      <div className="text-[10px] text-slate-400">Oleh: {doc.createdByName || doc.createdBy}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-700">
                        {doc.sourceWarehouse}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-indigo-600">
                      {doc.cylinders.length} Tabung
                    </td>
                    <td className="py-3 px-4 text-slate-600">{doc.plannedReturnDate}</td>
                    <td className="py-3 px-4">{getStatusBadge(doc.status)}</td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => handleView(doc)}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-medium transition"
                        title="Lihat Detail"
                      >
                        Detail
                      </button>

                      {/* DRAFT -> Submit */}
                      {doc.status === 'DRAFT' && (
                        <button
                          onClick={() => handleSubmitForApproval(doc)}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition"
                          title="Ajukan untuk approval"
                        >
                          Submit
                        </button>
                      )}

                      {/* SUBMITTED -> Approve / Reject (Supervisor / Admin) */}
                      {doc.status === 'SUBMITTED' && (currentRole === 'ADMIN' || currentRole === 'SUPERVISOR') && (
                        <>
                          <button
                            onClick={() => handleApprove(doc)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium transition"
                            title="Setujui dokumen"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => handleOpenReject(doc.id)}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-medium transition"
                            title="Tolak dokumen"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {/* APPROVED -> Dispatch */}
                      {doc.status === 'APPROVED' && (
                        <button
                          onClick={() => handleDispatch(doc)}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-medium transition"
                          title="Konfirmasi pengiriman/dispatch ke vendor"
                        >
                          Dispatch
                        </button>
                      )}

                      {/* DISPATCHED -> Received by Vendor (BAST) */}
                      {doc.status === 'DISPATCHED' && (
                        <button
                          onClick={() => handleOpenReceiveModal(doc)}
                          className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium transition"
                          title="Catat penerimaan dan serah terima vendor"
                        >
                          Vendor Receive
                        </button>
                      )}

                      {/* Print PDF */}
                      <button
                        onClick={() => handleExportPDF(doc)}
                        className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition inline-flex items-center"
                        title="Cetak/Export PDF Resmi"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>

                      {/* Export Excel */}
                      <button
                        onClick={() => handleExportExcel(doc)}
                        className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition inline-flex items-center"
                        title="Export Excel Rekonsiliasi"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reject Modal */}
      {isRejectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-2">Tolak Dokumen Pengembalian</h3>
            <p className="text-xs text-slate-500 mb-4">Berikan alasan penolakan agar pembuat dokumen dapat memperbaikinya.</p>
            <textarea
              rows={3}
              placeholder="Tuliskan alasan penolakan..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
            <div className="flex items-center justify-end gap-3 mt-4">
              <button
                onClick={() => setIsRejectModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmReject}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-sm"
              >
                Konfirmasi Penolakan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vendor Receive Modal */}
      {isReceiveModalOpen && targetReceiveDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Konfirmasi Serah Terima Vendor (BAST)</h3>
              <button onClick={() => setIsReceiveModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Dokumen: <strong className="text-slate-800">{targetReceiveDoc.documentNumber}</strong> ({targetReceiveDoc.vendorName}). 
              Konfirmasi ini akan memperbarui status tabung menjadi <span className="font-semibold text-indigo-600">RETURNED_TO_VENDOR</span> secara resmi.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Nama Perwakilan Penerima Vendor *</label>
                <input
                  type="text"
                  placeholder="Contoh: Budi Santoso"
                  value={vendorReceiverName}
                  onChange={(e) => setVendorReceiverName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Jabatan / Titel Penerima</label>
                <input
                  type="text"
                  placeholder="Contoh: Warehouse Supervisor / Receiving Officer"
                  value={vendorReceiverTitle}
                  onChange={(e) => setVendorReceiverTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Nomor Referensi / BAST Vendor</label>
                <input
                  type="text"
                  placeholder="Nomor Berita Acara / Tanda Terima Vendor"
                  value={vendorReceiptRef}
                  onChange={(e) => setVendorReceiptRef(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setIsReceiveModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmReceiveByVendor}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold shadow-sm"
              >
                Simpan & Selesaikan Pengembalian
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Document Modal */}
      {isFormOpen && (
        <VendorReturnFormModal
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          onSuccess={() => {
            setIsFormOpen(false);
            loadDocuments();
            if (onRefreshCylinders) onRefreshCylinders();
          }}
          existingDoc={selectedDoc}
          cylinders={cylinders}
          vendors={vendors}
          existingDocuments={documents}
        />
      )}

      {/* Detail Modal */}
      {isDetailOpen && selectedDoc && (
        <VendorReturnDetailModal
          isOpen={isDetailOpen}
          onClose={() => setIsDetailOpen(false)}
          document={selectedDoc}
          onPrintPDF={() => handleExportPDF(selectedDoc)}
          onExportExcel={() => handleExportExcel(selectedDoc)}
        />
      )}
    </div>
  );
};

const generateDeliveryNoteNumber = (wh: Warehouse, dateStr: string, allDocs: VendorReturnDocument[]) => {
  const cleanDate = (dateStr || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const prefix = `SJ-RTV-${wh}-${cleanDate}-`;
  
  let maxSeq = 0;
  allDocs.forEach((d) => {
    const sj = d.deliveryNoteNumber || '';
    if (sj.startsWith(prefix)) {
      const parts = sj.split('-');
      const lastPart = parts[parts.length - 1];
      const num = parseInt(lastPart, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  });

  const nextSeq = maxSeq + 1;
  const paddedSeq = String(nextSeq).padStart(3, '0');
  return `${prefix}${paddedSeq}`;
};

interface FormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  existingDoc: VendorReturnDocument | null;
  cylinders: Cylinder[];
  vendors: VendorModel[];
  existingDocuments: VendorReturnDocument[];
}

const VendorReturnFormModal: React.FC<FormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  existingDoc,
  cylinders,
  vendors,
  existingDocuments,
}) => {
  const { userProfile, currentRole, assignedWarehouse } = useAuth();

  const [sourceWarehouse, setSourceWarehouse] = useState<Warehouse>(
    existingDoc?.sourceWarehouse || (assignedWarehouse !== 'ALL' ? assignedWarehouse : 'IDMG')
  );
  const [selectedVendorId, setSelectedVendorId] = useState<string>(
    existingDoc?.vendorId || vendors[0]?.vendorId || 'VND-SAMATOR'
  );
  const [documentNumber, setDocumentNumber] = useState<string>(
    existingDoc?.documentNumber || `RTV-${new Date().getFullYear()}-${Math.floor(Math.random() * 9000 + 1000)}`
  );
  const [plannedReturnDate, setPlannedReturnDate] = useState<string>(
    existingDoc?.plannedReturnDate || new Date().toISOString().slice(0, 10)
  );

  const [deliveryNoteNumber, setDeliveryNoteNumber] = useState<string>(() => {
    if (existingDoc?.deliveryNoteNumber) {
      return existingDoc.deliveryNoteNumber;
    }
    const today = existingDoc?.plannedReturnDate || new Date().toISOString().slice(0, 10);
    const wh = existingDoc?.sourceWarehouse || (assignedWarehouse !== 'ALL' ? assignedWarehouse : 'IDMG');
    return generateDeliveryNoteNumber(wh, today, existingDocuments);
  });

  const [isManualEdit, setIsManualEdit] = useState<boolean>(Boolean(existingDoc?.deliveryNoteNumber));

  useEffect(() => {
    if (!existingDoc && !isManualEdit) {
      const autoNum = generateDeliveryNoteNumber(sourceWarehouse, plannedReturnDate, existingDocuments);
      setDeliveryNoteNumber(autoNum);
    }
  }, [sourceWarehouse, plannedReturnDate, existingDoc, isManualEdit, existingDocuments]);

  const handleRegenerateNumber = () => {
    const autoNum = generateDeliveryNoteNumber(sourceWarehouse, plannedReturnDate, existingDocuments);
    setDeliveryNoteNumber(autoNum);
    setIsManualEdit(false);
  };
  const [purpose, setPurpose] = useState<string>(existingDoc?.purpose || 'Pengembalian tabung kosong ke vendor utama');
  const [notes, setNotes] = useState<string>(existingDoc?.notes || '');

  // Selected cylinder numbers
  const [selectedNumbers, setSelectedNumbers] = useState<string[]>(
    existingDoc ? existingDoc.cylinders.map((c) => c.cylinderNumber) : []
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Eligible cylinders (Empty or Available in source warehouse)
  const eligibleCylinders = useMemo(() => {
    return cylinders.filter((c) => {
      if (c.currentWarehouse !== sourceWarehouse) return false;
      // Must be EMPTY or AVAILABLE (not in use or already returned)
      if (c.currentStatus === 'IN_USE' || c.currentStatus === 'TRANSFER' || c.currentStatus === 'RETURNED_TO_VENDOR') {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return c.cylinderNumber.toLowerCase().includes(q) || c.gasType.toLowerCase().includes(q);
      }
      return true;
    });
  }, [cylinders, sourceWarehouse, searchQuery]);

  if (!isOpen) return null;

  const handleToggleCylinder = (cylNum: string) => {
    if (selectedNumbers.includes(cylNum)) {
      setSelectedNumbers(selectedNumbers.filter((n) => n !== cylNum));
    } else {
      setSelectedNumbers([...selectedNumbers, cylNum]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (selectedNumbers.length === 0) {
      setError('Pilih minimal satu nomor tabung untuk dikembalikan ke vendor!');
      return;
    }
    if (!documentNumber.trim()) {
      setError('Nomor dokumen wajib diisi!');
      return;
    }

    try {
      setLoading(true);
      const currentVendorObj = vendors.find((v) => v.vendorId === selectedVendorId);
      const vendorName = currentVendorObj?.vendorName || selectedVendorId;

      const items: VendorReturnItem[] = selectedNumbers.map((num) => {
        const found = cylinders.find((c) => c.cylinderNumber === num);
        return {
          cylinderNumber: num,
          gasType: found?.gasType || 'OXYGEN',
          size: found?.cylinderSize || '40L',
          vendorId: selectedVendorId,
          vendorName: vendorName,
          currentWarehouse: sourceWarehouse,
          previousStatus: found?.currentStatus || 'EMPTY',
          condition: 'GOOD',
          notes: 'Tabung kosong siap kembali ke vendor',
        };
      });

      const docData: VendorReturnDocument = {
        id: existingDoc?.id || `RTV-${Date.now()}`,
        documentNumber: documentNumber.trim(),
        plannedReturnDate,
        vendorId: selectedVendorId,
        vendorName,
        sourceWarehouse,
        purpose: purpose.trim(),
        deliveryNoteNumber: deliveryNoteNumber.trim() || undefined,
        status: existingDoc?.status || 'APPROVED',
        notes: notes.trim() || undefined,
        cylinders: items,
        createdBy: userProfile?.uid || 'user',
        createdByName: getStoremanLoginName(userProfile),
        createdAt: existingDoc?.createdAt || new Date().toISOString(),
      };

      await saveVendorReturnDocument(docData);
      setLoading(false);
      // Reset form
      setDocumentNumber(`RTV-${new Date().getFullYear()}-${Math.floor(Math.random() * 9000 + 1000)}`);
      setDeliveryNoteNumber('');
      setPurpose('Pengembalian tabung kosong ke vendor utama');
      setNotes('');
      setSelectedNumbers([]);
      setSearchQuery('');
      setError(null);
      onSuccess();
    } catch (err: any) {
      console.error('Failed to save vendor return doc:', err);
      setError(err?.message || 'Gagal menyimpan dokumen pengembalian vendor');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {existingDoc ? 'Edit Dokumen Pengembalian Vendor' : 'Buat Dokumen RTV Baru'}
              </h3>
              <p className="text-xs text-slate-500">Pilih tabung kosong yang akan dikembalikan ke vendor utama.</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Nomor Dokumen *</label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Pilih Vendor *</label>
              <select
                value={selectedVendorId}
                onChange={(e) => setSelectedVendorId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
              >
                {vendors.map((v) => (
                  <option key={v.vendorId} value={v.vendorId}>
                    {v.vendorName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Warehouse Asal *</label>
              <select
                value={sourceWarehouse}
                onChange={(e) => setSourceWarehouse(e.target.value as Warehouse)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
              >
                <option value="IDMG">IDMG - Main Gas Storage</option>
                <option value="LBCT">LBCT - Port Terminal</option>
                <option value="SPCT">SPCT - Distribution Hub</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Tanggal Rencana Return *</label>
              <input
                type="date"
                value={plannedReturnDate}
                onChange={(e) => setPlannedReturnDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-bold text-slate-700">No. Surat Jalan Vendor</label>
                {!existingDoc && (
                  <button
                    type="button"
                    onClick={handleRegenerateNumber}
                    className="text-[10px] text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1 underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Generate Ulang</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                placeholder="SJ-RTV-..."
                value={deliveryNoteNumber}
                onChange={(e) => {
                  setDeliveryNoteNumber(e.target.value);
                  setIsManualEdit(true);
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 font-mono"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                {isManualEdit ? 'Nomor disesuaikan manual.' : 'Dibuat otomatis (SJ-RTV-{WH}-{YYYYMMDD}-{SEQ}).'}
              </span>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Tujuan / Alasan Pengembalian</label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
              />
            </div>
          </div>

          {/* Cylinder Selection Grid */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Pilih Tabung Eligible ({selectedNumbers.length} Dipilih)
              </label>
              <div className="w-64">
                <input
                  type="text"
                  placeholder="Cari nomor tabung..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl bg-slate-50/50 p-2 space-y-1.5">
              {eligibleCylinders.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Tidak ada tabung eligible di warehouse {sourceWarehouse} (berstatus EMPTY atau AVAILABLE).
                </div>
              ) : (
                eligibleCylinders.map((cyl) => {
                  const isSelected = selectedNumbers.includes(cyl.cylinderNumber);
                  return (
                    <div
                      key={cyl.cylinderNumber}
                      onClick={() => handleToggleCylinder(cyl.cylinderNumber)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                        isSelected ? 'bg-indigo-50 border-indigo-300 text-indigo-900 font-medium' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                        />
                        <div>
                          <span className="font-bold font-mono text-slate-900">{cyl.cylinderNumber}</span>
                          <span className="ml-2 text-slate-500">({cyl.gasType} - {cyl.cylinderSize})</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-700">
                          {cyl.currentStatus}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </form>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <span className="text-xs text-slate-500">Total Terpilih: <strong className="text-indigo-600">{selectedNumbers.length} Tabung</strong></span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-sm flex items-center gap-2"
            >
              {loading && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
              <span>Simpan Dokumen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface DetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: VendorReturnDocument;
  onPrintPDF: () => void;
  onExportExcel: () => void;
}

const VendorReturnDetailModal: React.FC<DetailModalProps> = ({
  isOpen,
  onClose,
  document,
  onPrintPDF,
  onExportExcel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <h3 className="text-base font-bold text-slate-900">Detail Dokumen RTV: {document.documentNumber}</h3>
            <p className="text-xs text-slate-500">Vendor: {document.vendorName} • Status: {document.status}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <span className="text-slate-400 block mb-0.5">Warehouse Asal</span>
              <strong className="text-slate-900">{document.sourceWarehouse}</strong>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Tanggal Rencana</span>
              <strong className="text-slate-900">{document.plannedReturnDate}</strong>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">No. Surat Jalan</span>
              <strong className="text-slate-900">{document.deliveryNoteNumber || '-'}</strong>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">Total Tabung</span>
              <strong className="text-indigo-600">{document.cylinders.length} Tabung</strong>
            </div>
          </div>

          <div>
            <h4 className="font-bold text-slate-800 uppercase tracking-wider mb-2">Daftar Tabung RTV</h4>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-600 uppercase">
                    <th className="py-2.5 px-3">No</th>
                    <th className="py-2.5 px-3">Cylinder Number</th>
                    <th className="py-2.5 px-3">Gas Type</th>
                    <th className="py-2.5 px-3">Size</th>
                    <th className="py-2.5 px-3">Condition</th>
                    <th className="py-2.5 px-3">Prev Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {document.cylinders.map((c, i) => (
                    <tr key={c.cylinderNumber}>
                      <td className="py-2 px-3">{i + 1}</td>
                      <td className="py-2 px-3 font-mono font-bold text-slate-900">{c.cylinderNumber}</td>
                      <td className="py-2 px-3">{c.gasType}</td>
                      <td className="py-2 px-3">{c.size}</td>
                      <td className="py-2 px-3">{c.condition}</td>
                      <td className="py-2 px-3">{c.previousStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={onPrintPDF}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-semibold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF</span>
            </button>
            <button
              onClick={onExportExcel}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>Export Excel</span>
            </button>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-semibold"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
