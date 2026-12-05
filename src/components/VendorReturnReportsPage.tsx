import React, { useState, useEffect, useMemo } from 'react';
import {
  VendorReturnDocument,
  VendorReturnStatus,
  Warehouse,
  VendorModel,
  Cylinder,
  WarehouseModel,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { getVendorReturnsList } from '../services/cylinderDbService';
import { ReturnOutputPdfModal, ReturnOutputData } from './ReturnOutputPdfModal';
import { getWarehousePicName, getStoremanLoginName } from '../utils/vendorUtils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  FileText,
  Search,
  Filter,
  Download,
  Printer,
  Calendar,
  Building2,
  Boxes,
  CheckCircle2,
  AlertTriangle,
  ArrowUpDown,
  History,
  ShieldCheck,
  Eye,
  Truck,
  Clock,
} from 'lucide-react';

interface Props {
  cylinders: Cylinder[];
  vendors: VendorModel[];
  warehouses?: WarehouseModel[];
}

export const VendorReturnReportsPage: React.FC<Props> = ({ cylinders, vendors, warehouses = [] }) => {
  const { userProfile, currentRole, assignedWarehouse, selectedWarehouse } = useAuth();
  const assignedWh = assignedWarehouse || userProfile?.assignedWarehouse || 'ALL';
  const isAllAssigned = assignedWh === 'ALL';

  const [warehouseFilter, setWarehouseFilter] = useState<Warehouse | 'ALL'>(
    !isAllAssigned ? assignedWh : (selectedWarehouse !== 'ALL' ? selectedWarehouse : 'ALL')
  );

  useEffect(() => {
    if (!isAllAssigned) {
      setWarehouseFilter(assignedWh);
    } else if (selectedWarehouse) {
      setWarehouseFilter(selectedWarehouse);
    }
  }, [assignedWh, isAllAssigned, selectedWarehouse]);

  const [documents, setDocuments] = useState<VendorReturnDocument[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [vendorFilter, setVendorFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const [selectedDoc, setSelectedDoc] = useState<VendorReturnDocument | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
  const [outputPdfData, setOutputPdfData] = useState<ReturnOutputData | null>(null);
  const [autoPrintTrigger, setAutoPrintTrigger] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const handleOpenOutputFormPdf = (doc: VendorReturnDocument, triggerPrint: boolean = false) => {
    const resolvedStoreman = getStoremanLoginName(userProfile, doc.createdByName);
    const resolvedSupervisor = getWarehousePicName(doc.sourceWarehouse, warehouses, doc.approvedByName);
    const pdfData: ReturnOutputData = {
      documentNumber: doc.documentNumber,
      deliveryNoteNumber: doc.deliveryNoteNumber,
      transactionType: 'RETURN_TO_VENDOR',
      returnDate: doc.plannedReturnDate,
      sourceWarehouseOrDept: doc.sourceWarehouse,
      destinationVendorOrWarehouse: doc.vendorName,
      condition: doc.cylinders[0]?.condition || 'GOOD',
      notes: doc.purpose || 'Pengembalian tabung ke vendor',
      senderPIC: resolvedStoreman,
      supervisorName: resolvedSupervisor,
      vendorPIC: doc.vendorReceiverName || doc.vendorName,
      cylinders: doc.cylinders.map((c) => ({
        cylinderNumber: c.cylinderNumber,
        gasType: c.gasType,
        cylinderSize: c.size,
        status: c.condition,
        notes: `Kondisi: ${c.condition}`,
      })),
    };
    setAutoPrintTrigger(triggerPrint);
    setOutputPdfData(pdfData);
  };

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadDocs = async () => {
    try {
      setLoading(true);
      const list = await getVendorReturnsList();
      setDocuments(list || []);
    } catch (err) {
      console.error('Failed to load vendor return reports:', err);
      showToast('Gagal memuat laporan pengembalian vendor', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocs();
  }, []);

  // Filtered documents
  const filteredDocs = useMemo(() => {
    return documents.filter((doc) => {
      if (statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
      const activeWh = isAllAssigned ? warehouseFilter : assignedWh;
      if (activeWh !== 'ALL' && doc.sourceWarehouse !== activeWh) return false;
      if (vendorFilter !== 'ALL' && doc.vendorId !== vendorFilter) return false;
      if (dateFrom && doc.plannedReturnDate < dateFrom) return false;
      if (dateTo && doc.plannedReturnDate > dateTo) return false;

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
  }, [documents, statusFilter, warehouseFilter, vendorFilter, dateFrom, dateTo, searchTerm, isAllAssigned, assignedWh]);

  // KPIs
  const totalDocs = filteredDocs.length;
  const totalCylindersReturned = filteredDocs.reduce((acc, doc) => {
    if (doc.status === 'RECEIVED_BY_VENDOR') {
      return acc + doc.cylinders.length;
    }
    return acc;
  }, 0);
  const pendingConfirmationCount = filteredDocs.filter((d) => d.status === 'DISPATCHED').length;
  const inApprovalCount = filteredDocs.filter((d) => d.status === 'SUBMITTED' || d.status === 'DRAFT').length;

  const handleExportAllExcel = () => {
    const wsData = [
      ['CYLINDER INVENTORY & TRACKING SYSTEM'],
      ['REKAPITULASI LAPORAN PENGEMBALIAN TABUNG KE VENDOR (VENDOR RETURN REPORTS)'],
      [`Periode Filter: ${dateFrom || 'Semua'} s.d ${dateTo || 'Semua'}`, `Dicetak Oleh: ${userProfile?.displayName || userProfile?.email || 'Admin'}`],
      [],
      ['No', 'No Dokumen', 'Tanggal', 'Vendor', 'Warehouse Asal', 'Total Tabung', 'No. Surat Jalan', 'Status', 'Dibuat Oleh', 'Penerima Vendor'],
      ...filteredDocs.map((doc, idx) => [
        idx + 1,
        doc.documentNumber,
        doc.plannedReturnDate,
        doc.vendorName,
        doc.sourceWarehouse,
        doc.cylinders.length,
        doc.deliveryNoteNumber || '-',
        doc.status,
        doc.createdByName || doc.createdBy,
        doc.vendorReceiverName || '-',
      ]),
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    XLSX.utils.book_append_sheet(wb, ws, 'Vendor Return Report');
    XLSX.writeFile(wb, `Vendor-Return-Report-${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('Laporan Excel berhasil diunduh!');
  };

  const handlePrintPDF = (doc: VendorReturnDocument) => {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(15, 23, 42);
    pdf.text('CYLINDER INVENTORY & TRACKING SYSTEM', 14, 15);

    pdf.setFontSize(11);
    pdf.setTextColor(79, 70, 229);
    pdf.text('AUDIT LAPORAN PENGEMBALIAN TABUNG KE VENDOR', 14, 22);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`No: ${doc.documentNumber}`, pageWidth - 14, 15, { align: 'right' });
    pdf.text(`Status: ${doc.status}`, pageWidth - 14, 20, { align: 'right' });

    pdf.setDrawColor(203, 213, 225);
    pdf.setFillColor(248, 250, 252);
    pdf.roundedRect(14, 26, pageWidth - 28, 28, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor(15, 23, 42);
    pdf.text('INFORMASI AUDIT DOKUMEN', 18, 32);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text(`Vendor : ${doc.vendorName}`, 18, 38);
    pdf.text(`Warehouse Asal : ${doc.sourceWarehouse}`, 18, 43);
    pdf.text(`Tanggal Rencana : ${doc.plannedReturnDate}`, 18, 48);

    const storemanName = doc.createdByName || userProfile?.displayName || userProfile?.email || 'Storeman';
    const whObj = warehouses.find(w => w.warehouseCode === doc.sourceWarehouse);
    const supervisorName = whObj?.picName || doc.approvedByName || 'Supervisor';

    pdf.text(`No. Surat Jalan : ${doc.deliveryNoteNumber || '-'}`, 110, 38);
    pdf.text(`Dibuat Oleh : ${storemanName}`, 110, 43);
    pdf.text(`PIC / Supervisor : ${supervisorName}`, 110, 48);

    const tableData = doc.cylinders.map((c, idx) => [
      idx + 1,
      c.cylinderNumber,
      c.gasType,
      c.size || '-',
      c.condition,
      c.previousStatus,
    ]);

    autoTable(pdf, {
      startY: 58,
      head: [['No', 'Cylinder Number', 'Gas Type', 'Size', 'Condition', 'Prev Status']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
      bodyStyles: { fontSize: 7.5, textColor: [51, 65, 85] },
      margin: { left: 14, right: 14 },
    });

    pdf.save(`${doc.documentNumber}-Audit-Report.pdf`);
    showToast(`PDF Audit ${doc.documentNumber} berhasil diunduh!`);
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

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5 text-indigo-600 text-xs font-semibold uppercase tracking-wider mb-1">
            <FileText className="w-4 h-4" />
            <span>Monitoring & Analytics</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Vendor Return Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pusat monitoring, rekapitulasi audit, dan ekspor laporan pengembalian tabung kosong ke vendor.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleExportAllExcel}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Export Rekap Excel</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 block mb-1">Total Dokumen RTV</span>
            <span className="text-2xl font-bold text-slate-900">{totalDocs}</span>
          </div>
          <div className="w-12 h-12 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-center justify-center text-indigo-600">
            <FileText className="w-6 h-6" />
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 block mb-1">Tabung Diterima Vendor</span>
            <span className="text-2xl font-bold text-emerald-600">{totalCylindersReturned}</span>
          </div>
          <div className="w-12 h-12 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center text-emerald-600">
            <Boxes className="w-6 h-6" />
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 block mb-1">Menunggu Konfirmasi</span>
            <span className="text-2xl font-bold text-amber-600">{pendingConfirmationCount}</span>
          </div>
          <div className="w-12 h-12 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-center text-amber-600">
            <Truck className="w-6 h-6" />
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-medium text-slate-500 block mb-1">Dalam Proses Approval</span>
            <span className="text-2xl font-bold text-blue-600">{inApprovalCount}</span>
          </div>
          <div className="w-12 h-12 bg-blue-50 border border-blue-200 rounded-2xl flex items-center justify-center text-blue-600">
            <Clock className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Advanced Filters */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari No Dokumen, Vendor, atau Surat Jalan..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
          />
        </div>
        <div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
          >
            <option value="ALL">Semua Status RTV</option>
            <option value="DRAFT">Draft</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="DISPATCHED">Dispatched</option>
            <option value="RECEIVED_BY_VENDOR">Received by Vendor</option>
          </select>
        </div>
        {isAllAssigned && (
          <div>
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
            >
              <option value="ALL">Semua Warehouse Asal</option>
              <option value="IDMG">IDMG</option>
              <option value="LBCT">LBCT</option>
              <option value="SPCT">SPCT</option>
            </select>
          </div>
        )}
        <div>
          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
          >
            <option value="ALL">Semua Vendor</option>
            {vendors.map((v) => (
              <option key={v.vendorId} value={v.vendorId}>
                {v.vendorName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Information Banner for Cetak Ulang Form */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-emerald-900 shadow-xs">
        <div className="p-2 bg-emerald-100 rounded-xl text-emerald-700 shrink-0">
          <Printer className="w-5 h-5" />
        </div>
        <div>
          <h4 className="font-bold text-sm text-emerald-950">
            Fitur Cetak Ulang Form Pengembalian Vendor (3 Pihak)
          </h4>
          <p className="text-emerald-800 mt-0.5 leading-relaxed">
            Jika kelupaan mencetak bukti serah terima saat proses submit return vendor, Anda dapat langsung mencetak ulang kapan saja. Klik tombol <strong>'Cetak Form'</strong> pada tabel di bawah untuk membuka dokumen resmi dan langsung memicu perintah cetak browser (<code>window.print</code>).
          </p>
        </div>
      </div>

      {/* Reports Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="text-sm font-bold text-slate-900">Daftar Laporan Dokumen RTV ({filteredDocs.length})</h3>
          <span className="text-xs text-slate-500">Sumber Data: Transaksi Real-time</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/75 border-b border-slate-200 text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">No Dokumen</th>
                <th className="py-3 px-4">Tanggal / Rencana</th>
                <th className="py-3 px-4">Vendor</th>
                <th className="py-3 px-4">Warehouse</th>
                <th className="py-3 px-4">Total Tabung</th>
                <th className="py-3 px-4">No Surat Jalan</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Pembuat</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500">
                    Tidak ada dokumen pengembalian vendor yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredDocs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{doc.documentNumber}</td>
                    <td className="py-3 px-4 text-slate-700">{doc.plannedReturnDate}</td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{doc.vendorName}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold text-slate-700">{doc.sourceWarehouse}</span>
                    </td>
                    <td className="py-3 px-4 font-bold text-indigo-600">{doc.cylinders.length} Tabung</td>
                    <td className="py-3 px-4 text-slate-600 font-mono">{doc.deliveryNoteNumber || '-'}</td>
                    <td className="py-3 px-4">{getStatusBadge(doc.status)}</td>
                    <td className="py-3 px-4 text-slate-600">{doc.createdByName || doc.createdBy}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDoc(doc);
                            setIsDetailOpen(true);
                          }}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold flex items-center gap-1 transition"
                          title="Lihat Detail & Audit"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenOutputFormPdf(doc, true)}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1.5 text-xs shadow-xs transition cursor-pointer"
                          title="Cetak Form Bukti Pengembalian Vendor (Langsung Cetak)"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Cetak Form</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenOutputFormPdf(doc, false)}
                          className="p-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg transition"
                          title="Preview & Download PDF"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Modal for Reports */}
      {isDetailOpen && selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[92vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">Audit & Detail Dokumen RTV: {selectedDoc.documentNumber}</h3>
                <p className="text-xs text-slate-500">Vendor: {selectedDoc.vendorName} • Status: {selectedDoc.status}</p>
              </div>
              <button onClick={() => setIsDetailOpen(false)} className="text-slate-400 hover:text-slate-600">
                <span className="sr-only">Tutup</span>
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-400 block mb-0.5">Warehouse Asal</span>
                  <strong className="text-slate-900">{selectedDoc.sourceWarehouse}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5">Tanggal Rencana</span>
                  <strong className="text-slate-900">{selectedDoc.plannedReturnDate}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5">No. Surat Jalan</span>
                  <strong className="text-slate-900">{selectedDoc.deliveryNoteNumber || '-'}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5">Total Tabung</span>
                  <strong className="text-indigo-600">{selectedDoc.cylinders.length} Tabung</strong>
                </div>
              </div>

              {/* Audit trail details */}
              <div className="bg-slate-50/75 p-4 rounded-xl border border-slate-200 space-y-2">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <History className="w-4 h-4 text-indigo-600" />
                  <span>Jejak Audit & Persetujuan</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-slate-700">
                  <div>• Dibuat oleh (Storeman): <strong>{getStoremanLoginName(userProfile, selectedDoc.createdByName)}</strong></div>
                  <div>• Disetujui oleh (PIC WH / Supervisor): <strong>{getWarehousePicName(selectedDoc.sourceWarehouse, warehouses, selectedDoc.approvedByName)}</strong></div>
                  <div>• Dispatched oleh: <strong>{selectedDoc.dispatchedByName || '-'}</strong></div>
                  <div>• Diterima Vendor: <strong>{selectedDoc.vendorReceiverName || '-'}</strong> ({selectedDoc.vendorReceiptRef || '-'})</div>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 uppercase tracking-wider mb-2">Daftar Tabung Riting & Kondisi</h4>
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
                      {selectedDoc.cylinders.map((c, i) => (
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

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedDoc) handleOpenOutputFormPdf(selectedDoc, true);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 text-xs shadow-xs transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak Form (Print Browser)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedDoc) handleOpenOutputFormPdf(selectedDoc, false);
                  }}
                  className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-semibold flex items-center gap-1.5 text-xs shadow-xs transition"
                >
                  <FileText className="w-4 h-4" />
                  <span>Preview / Download PDF</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-semibold text-xs transition"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Output PDF Form Modal with 3-Party Validation */}
      {outputPdfData && (
        <ReturnOutputPdfModal
          isOpen={!!outputPdfData}
          onClose={() => {
            setOutputPdfData(null);
            setAutoPrintTrigger(false);
          }}
          data={outputPdfData}
          autoPrint={autoPrintTrigger}
        />
      )}
    </div>
  );
};
