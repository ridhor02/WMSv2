import React, { useState, useMemo } from 'react';
import {
  Transaction,
  TransactionType,
  TransferRecord,
  VendorModel,
  Warehouse,
  Cylinder,
  WarehouseModel,
} from '../types';
import { useAuth } from '../context/AuthContext';
import { getVendorName, getWarehousePicName, getStoremanLoginName } from '../utils/vendorUtils';
import {
  isCancellationTransaction,
  getCancelledActivityType,
  getCancellationLabel,
  getCancellationReason,
} from '../utils/cancellationUtils';
import { exportUnifiedExcel } from '../services/excelExportService';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  PackagePlus,
  PlayCircle,
  RotateCcw,
  ArrowRightLeft,
  Truck,
  FileSpreadsheet,
  Printer,
  Search,
  Filter,
  Calendar,
  Building2,
  MapPin,
  Clock,
  ArrowRight,
  ExternalLink,
  CheckCircle2,
  FileText,
  Boxes,
  RefreshCw,
  HardHat,
  User,
  Eye,
  X,
  ChevronDown,
  Ban,
} from 'lucide-react';
import { ReturnOutputPdfModal, ReturnOutputData } from './ReturnOutputPdfModal';
import { ReprintVendorReturnBatchModal } from './ReprintVendorReturnBatchModal';

export type TxReportCategory =
  | 'ALL'
  | 'RECEIVE'
  | 'ISSUE'
  | 'RETURN'
  | 'TRANSFER'
  | 'RETURN_TO_VENDOR';

interface TransactionReportsPageProps {
  transactions?: Transaction[];
  transfers?: TransferRecord[];
  cylinders?: Cylinder[];
  vendors?: VendorModel[];
  warehouses?: WarehouseModel[];
  initialCategory?: TxReportCategory;
  onBackToDashboard?: () => void;
  onViewCylinderDetail?: (cylinder: Cylinder) => void;
}

export const TransactionReportsPage: React.FC<TransactionReportsPageProps> = ({
  transactions = [],
  transfers = [],
  cylinders = [],
  vendors = [],
  warehouses = [],
  initialCategory = 'ALL',
  onBackToDashboard,
  onViewCylinderDetail,
}) => {
  const { userProfile, currentRole, selectedWarehouse } = useAuth();
  const isStoreman = currentRole === 'STOREMAN';
  const assignedWh = userProfile?.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL' ? userProfile.assignedWarehouse : selectedWarehouse;

  // Active Category tab
  const [activeCategory, setActiveCategory] = useState<TxReportCategory>(initialCategory);

  // Filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [warehouseFilter, setWarehouseFilter] = useState<Warehouse | 'ALL'>(
    userProfile?.assignedWarehouse && userProfile.assignedWarehouse !== 'ALL'
      ? userProfile.assignedWarehouse
      : selectedWarehouse !== 'ALL'
      ? selectedWarehouse
      : 'ALL'
  );
  const [vendorFilter, setVendorFilter] = useState<string>('ALL');
  const [gasTypeFilter, setGasTypeFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  // Selected row for detail preview drawer / modal
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [rtvPdfData, setRtvPdfData] = useState<ReturnOutputData | null>(null);
  const [isReprintVendorBatchModalOpen, setIsReprintVendorBatchModalOpen] = useState<boolean>(false);
  const [initialBatchDocNo, setInitialBatchDocNo] = useState<string>('');

  const handlePrintRtvFromTx = (trx: Transaction) => {
    const docNo = (trx.documentNumber || trx.returnDocumentNumber || trx.deliveryNoteNumber || '').trim();
    // Gather all transactions in the same return batch sharing the same document number
    const sameBatchTxs = docNo
      ? transactions.filter(
          (t) =>
            t.transactionType === 'RETURN_TO_VENDOR' &&
            ((t.documentNumber && t.documentNumber.trim() === docNo) ||
              (t.returnDocumentNumber && t.returnDocumentNumber.trim() === docNo) ||
              (t.deliveryNoteNumber && t.deliveryNoteNumber.trim() === docNo))
        )
      : [trx];

    const batch = sameBatchTxs.length > 0 ? sameBatchTxs : [trx];
    const first = batch[0];
    const vName = getVendorName(first.vendorId || first.destinationVendorId, first.vendorName, vendors);
    const srcWh = first.fromWarehouse || first.sourceWarehouse || 'IDMG';
    const resolvedStoreman = getStoremanLoginName(userProfile, first.createdBy || first.performedBy);
    const resolvedSupervisor = getWarehousePicName(srcWh, warehouses);

    // Collect all unique cylinders in this return batch
    const seenCyls = new Set<string>();
    const batchCylinders = batch
      .map((item) => {
        const cylObj = cylinders.find(
          (c) => c.cylinderNumber?.trim().toUpperCase() === item.cylinderNumber?.trim().toUpperCase()
        );
        return {
          cylinderNumber: item.cylinderNumber,
          gasType: cylObj?.gasType || 'INDUSTRIAL GAS',
          cylinderSize: cylObj?.cylinderSize || cylObj?.capacity || 'Standard',
          status: item.condition || 'GOOD',
          notes: item.notes || `Pengembalian ke ${vName}`,
        };
      })
      .filter((c) => {
        if (!c.cylinderNumber || seenCyls.has(c.cylinderNumber.trim().toUpperCase())) return false;
        seenCyls.add(c.cylinderNumber.trim().toUpperCase());
        return true;
      });

    const pdfData: ReturnOutputData = {
      documentNumber: docNo || `RET-${(first.id || first.cylinderNumber || 'DOC').slice(0, 8)}`,
      deliveryNoteNumber: first.deliveryNoteNumber || undefined,
      transactionType: 'RETURN_TO_VENDOR',
      returnDate: (first.transactionDate || first.timestamp || new Date().toISOString()).slice(0, 10),
      sourceWarehouseOrDept: srcWh,
      destinationVendorOrWarehouse: vName,
      condition: first.condition || 'GOOD',
      notes: first.notes || `Pengembalian batch tabung ke vendor (${batchCylinders.length} tabung)`,
      senderPIC: resolvedStoreman,
      supervisorName: resolvedSupervisor,
      vendorPIC: vName,
      cylinders:
        batchCylinders.length > 0
          ? batchCylinders
          : [
              {
                cylinderNumber: trx.cylinderNumber,
                gasType: 'INDUSTRIAL GAS',
                cylinderSize: 'Standard',
                status: trx.condition || 'GOOD',
                notes: trx.notes || `Pengembalian ke ${vName}`,
              },
            ],
    };
    setRtvPdfData(pdfData);
  };

  const showToast = (text: string, isError = false) => {
    setToastMessage({ text, isError });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Cylinder Map for quick lookup of gasType, capacity, vendor
  const cylinderMap = useMemo(() => {
    const map = new Map<string, Cylinder>();
    cylinders.forEach((c) => {
      if (c.cylinderNumber) map.set(c.cylinderNumber.trim().toUpperCase(), c);
      if (c.id) map.set(c.id.trim().toUpperCase(), c);
    });
    return map;
  }, [cylinders]);

  // Unique gas types
  const gasTypes = useMemo(() => {
    const set = new Set<string>();
    cylinders.forEach((c) => {
      if (c.gasType) set.add(c.gasType.trim());
    });
    return Array.from(set).sort();
  }, [cylinders]);

  // Category Configuration
  const categories: {
    id: TxReportCategory;
    title: string;
    description: string;
    icon: any;
    color: string;
    bgColor: string;
    badgeColor: string;
    docPrefix: string;
  }[] = [
    {
      id: 'ALL',
      title: 'Semua Transaksi',
      description: 'Seluruh riwayat mutasi tabung (Penerimaan, Pemakaian, Pengembalian, Transfer, Retur)',
      icon: Boxes,
      color: 'text-slate-800',
      bgColor: 'bg-slate-50',
      badgeColor: 'bg-slate-100 text-slate-800 border-slate-300',
      docPrefix: 'TRX-ALL',
    },
    {
      id: 'RECEIVE',
      title: 'Receive from Vendor',
      description: 'Laporan penerimaan tabung gas baru & pengisian ulang (refill) dari vendor',
      icon: PackagePlus,
      color: 'text-emerald-700',
      bgColor: 'bg-emerald-50',
      badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      docPrefix: 'RCV-VND',
    },
    {
      id: 'ISSUE',
      title: 'Transaction Issue',
      description: 'Laporan pengeluaran tabung gas ke tim lapangan, teknisi, alat & PIC maintenance',
      icon: PlayCircle,
      color: 'text-blue-700',
      bgColor: 'bg-blue-50',
      badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
      docPrefix: 'ISS-OPS',
    },
    {
      id: 'RETURN',
      title: 'Transaction Return',
      description: 'Laporan pengembalian tabung dari user lapangan kembali ke rak gudang penyimpanan',
      icon: RotateCcw,
      color: 'text-amber-700',
      bgColor: 'bg-amber-50',
      badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
      docPrefix: 'RET-INT',
    },
    {
      id: 'TRANSFER',
      title: 'Transfer Warehouse',
      description: 'Laporan mutasi dan pergerakan tabung antar-lokasi gudang (IDMG, LBCT, SPCT)',
      icon: ArrowRightLeft,
      color: 'text-indigo-700',
      bgColor: 'bg-indigo-50',
      badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-300',
      docPrefix: 'TRF-WH',
    },
    {
      id: 'RETURN_TO_VENDOR',
      title: 'Return to Vendor',
      description: 'Laporan pengiriman kembali tabung kosong (RTV) ke vendor untuk pengisian ulang',
      icon: Truck,
      color: 'text-purple-700',
      bgColor: 'bg-purple-50',
      badgeColor: 'bg-purple-100 text-purple-800 border-purple-300',
      docPrefix: 'RTV-DOC',
    },
  ];

  const currentCategoryConfig = categories.find((c) => c.id === activeCategory) || categories[0];

  // Helper date formatting
  const formatDateIndo = (dateStr?: string) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  const formatDateTimeIndo = (dateStr?: string) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const datePart = d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const timePart = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      return `${datePart} ${timePart}`;
    } catch {
      return dateStr;
    }
  };

  // Filtered dataset
  const filteredData = useMemo(() => {
    return transactions.filter((t) => {
      // 1. Category Filter
      const cancelAct = getCancelledActivityType(t);
      if (activeCategory === 'RECEIVE') {
        if (t.transactionType !== 'RECEIVE' && cancelAct !== 'RECEIVE') return false;
      } else if (activeCategory === 'ISSUE') {
        if (t.transactionType !== 'ISSUE' && cancelAct !== 'ISSUE') return false;
      } else if (activeCategory === 'RETURN') {
        if (t.transactionType !== 'RETURN' && cancelAct !== 'RETURN') return false;
      } else if (activeCategory === 'TRANSFER') {
        if (
          t.transactionType !== 'TRANSFER' &&
          t.transactionType !== 'RECEIVE_TRANSFER' &&
          cancelAct !== 'TRANSFER'
        ) {
          return false;
        }
      } else if (activeCategory === 'RETURN_TO_VENDOR') {
        if (t.transactionType !== 'RETURN_TO_VENDOR' && cancelAct !== 'RETURN_TO_VENDOR') return false;
      }

      // 2. Warehouse filter
      const activeWh = isStoreman && assignedWh && assignedWh !== 'ALL' ? assignedWh : warehouseFilter;
      if (activeWh !== 'ALL') {
        const matchWh =
          t.fromWarehouse === activeWh ||
          t.toWarehouse === activeWh ||
          t.sourceWarehouse === activeWh ||
          t.destinationWarehouse === activeWh;
        if (!matchWh) return false;
      }

      // 3. Vendor filter
      if (vendorFilter !== 'ALL') {
        const matchVendor =
          t.vendorId === vendorFilter ||
          t.destinationVendorId === vendorFilter ||
          (t.vendorName && t.vendorName.toLowerCase().includes(vendorFilter.toLowerCase()));
        if (!matchVendor) return false;
      }

      // 4. Gas Type filter
      if (gasTypeFilter !== 'ALL') {
        const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
        if (!cyl || cyl.gasType !== gasTypeFilter) return false;
      }

      // 5. Date Range filter
      if (dateFrom || dateTo) {
        const d = new Date(t.transactionDate || t.timestamp || t.createdAt || '');
        if (dateFrom && d < new Date(dateFrom)) return false;
        if (dateTo && d > new Date(dateTo + 'T23:59:59')) return false;
      }

      // 6. Search keyword
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const vName = getVendorName(t.vendorId || t.destinationVendorId, t.vendorName, vendors).toLowerCase();
        const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
        const match =
          (t.cylinderNumber || '').toLowerCase().includes(q) ||
          (t.serialNumber || t.snNumber || cyl?.serialNumber || cyl?.snNumber || '').toLowerCase().includes(q) ||
          (cyl?.barcode || cyl?.qrCodeData || '').toLowerCase().includes(q) ||
          (t.documentNumber || t.deliveryNoteNumber || t.referenceDocNumber || t.returnDocumentNumber || t.id || cyl?.returnDocumentNumber || cyl?.documentNumber || '').toLowerCase().includes(q) ||
          (t.PIC || t.usedBy || '').toLowerCase().includes(q) ||
          (t.equipment || '').toLowerCase().includes(q) ||
          (t.notes || '').toLowerCase().includes(q) ||
          (t.cancelReason || '').toLowerCase().includes(q) ||
          (cyl?.gasType || '').toLowerCase().includes(q) ||
          vName.includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [transactions, activeCategory, warehouseFilter, vendorFilter, gasTypeFilter, dateFrom, dateTo, searchTerm, cylinderMap, vendors]);

  // Counts per Category for Tab Badges
  const countsPerCategory = useMemo(() => {
    const counts: Record<TxReportCategory, number> = {
      ALL: transactions.length,
      RECEIVE: 0,
      ISSUE: 0,
      RETURN: 0,
      TRANSFER: 0,
      RETURN_TO_VENDOR: 0,
    };
    transactions.forEach((t) => {
      const cancelAct = getCancelledActivityType(t);
      if (t.transactionType === 'RECEIVE' || cancelAct === 'RECEIVE') counts.RECEIVE++;
      else if (t.transactionType === 'ISSUE' || cancelAct === 'ISSUE') counts.ISSUE++;
      else if (t.transactionType === 'RETURN' || cancelAct === 'RETURN') counts.RETURN++;
      else if (t.transactionType === 'TRANSFER' || t.transactionType === 'RECEIVE_TRANSFER' || cancelAct === 'TRANSFER') counts.TRANSFER++;
      else if (t.transactionType === 'RETURN_TO_VENDOR' || cancelAct === 'RETURN_TO_VENDOR') counts.RETURN_TO_VENDOR++;
    });
    return counts;
  }, [transactions]);

  // EXCEL EXPORT (.xlsx)
  const handleExportExcel = () => {
    try {
      setIsExporting(true);
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `Laporan_${activeCategory}_${dateStr}.xlsx`;

      const rows = filteredData.map((t, idx) => {
        const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
        const vendorDisplay = getVendorName(t.vendorId || t.destinationVendorId || cyl?.vendorId, t.vendorName || cyl?.vendorName, vendors);

        const baseRow: Record<string, any> = {
          No: idx + 1,
          'Waktu Transaksi': formatDateTimeIndo(t.transactionDate || t.timestamp || t.createdAt),
          'Nomor Dokumen': t.documentNumber || t.deliveryNoteNumber || t.referenceDocNumber || '-',
          'Jenis Transaksi': isCancellationTransaction(t) ? getCancellationLabel(t) : t.transactionType,
          'Nomor Tabung': t.cylinderNumber,
          'Jenis Gas': cyl?.gasType || '-',
          Kapasitas: cyl?.cylinderSize || cyl?.capacity || '-',
          Vendor: vendorDisplay,
          'Status Awal': t.previousStatus || '-',
          'Status Baru': t.newStatus,
        };

        if (activeCategory === 'RECEIVE') {
          baseRow['Gudang Tujuan'] = t.toWarehouse || t.destinationWarehouse || '-';
          baseRow['Surat Jalan / DO'] = t.deliveryNoteNumber || t.documentNumber || '-';
          baseRow['Penerima'] = t.createdBy || t.performedBy || '-';
        } else if (activeCategory === 'ISSUE') {
          baseRow['Gudang Asal'] = t.fromWarehouse || t.sourceWarehouse || '-';
          baseRow['PIC Lapangan'] = t.PIC || t.usedBy || '-';
          baseRow['Equipment / Unit'] = t.equipment || '-';
          baseRow['Operator Keluar'] = t.createdBy || t.performedBy || '-';
        } else if (activeCategory === 'RETURN') {
          baseRow['Gudang Kembali'] = t.toWarehouse || t.destinationWarehouse || '-';
          baseRow['Kondisi Tabung'] = t.condition || 'GOOD';
          baseRow['PIC Pengembali'] = t.PIC || t.usedBy || '-';
          baseRow['Equipment Terakhir'] = t.equipment || '-';
        } else if (activeCategory === 'TRANSFER') {
          baseRow['Gudang Asal'] = t.fromWarehouse || t.sourceWarehouse || '-';
          baseRow['Gudang Tujuan'] = t.toWarehouse || t.destinationWarehouse || '-';
          baseRow['No. Surat Transfer'] = t.documentNumber || '-';
          baseRow['Petugas'] = t.createdBy || t.performedBy || '-';
        } else if (activeCategory === 'RETURN_TO_VENDOR') {
          baseRow['Gudang Pengirim'] = t.fromWarehouse || t.sourceWarehouse || '-';
          baseRow['Vendor Tujuan'] = vendorDisplay;
          baseRow['No. Surat Jalan Vendor'] = t.deliveryNoteNumber || t.documentNumber || '-';
          baseRow['Petugas RTV'] = t.createdBy || t.performedBy || '-';
        } else {
          baseRow['Lokasi Asal'] = t.fromWarehouse || t.sourceWarehouse || vendorDisplay;
          baseRow['Lokasi Tujuan'] = t.toWarehouse || t.destinationWarehouse || t.equipment || (t.PIC ? `PIC: ${t.PIC}` : '-');
          baseRow['PIC / Unit'] = t.equipment ? `${t.equipment} (${t.PIC || '-'})` : (t.PIC || '-');
        }

        baseRow['Catatan / Remarks'] = t.notes || '-';
        return baseRow;
      });

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);

      // Auto width
      const colWidths = Object.keys(rows[0] || {}).map((k) => ({ wch: Math.max(k.length + 4, 14) }));
      ws['!cols'] = colWidths;

      XLSX.utils.book_append_sheet(wb, ws, currentCategoryConfig.title.slice(0, 31));
      XLSX.writeFile(wb, filename);

      showToast(`Berhasil mengunduh Excel: ${filename}`);
    } catch (err: any) {
      console.error(err);
      showToast(`Gagal export Excel: ${err?.message || 'Unknown error'}`, true);
    } finally {
      setIsExporting(false);
    }
  };

  // PDF EXPORT (jsPDF + autoTable)
  const handleExportPDF = () => {
    try {
      setIsExporting(true);
      const isLandscape = true;
      const doc = new jsPDF({ orientation: isLandscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = 297;
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `Laporan_${activeCategory}_${dateStr}.pdf`;

      // Header Banner
      doc.setFillColor(37, 99, 235);
      doc.rect(0, 0, pageWidth, 26, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('CYLINDER INVENTORY MANAGEMENT SYSTEM', 14, 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(`LAPORAN TRANSAKSI: ${currentCategoryConfig.title.toUpperCase()}`, 14, 18);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(`DOC: ${currentCategoryConfig.docPrefix}-${dateStr.replace(/-/g, '')}`, pageWidth - 14, 14, { align: 'right' });

      // Metadata Box
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(8);
      const metaY = 32;

      doc.setFont('helvetica', 'bold');
      doc.text('Tanggal Cetak:', 14, metaY);
      doc.setFont('helvetica', 'normal');
      doc.text(`${new Date().toLocaleString('id-ID')} WITA`, 42, metaY);

      doc.setFont('helvetica', 'bold');
      doc.text('Dicetak Oleh:', 14, metaY + 5);
      doc.setFont('helvetica', 'normal');
      doc.text(`${userProfile?.displayName || userProfile?.email || 'User'} (${currentRole})`, 42, metaY + 5);

      doc.setFont('helvetica', 'bold');
      doc.text('Filter Gudang:', 130, metaY);
      doc.setFont('helvetica', 'normal');
      doc.text(warehouseFilter === 'ALL' ? 'Semua Gudang' : warehouseFilter, 160, metaY);

      doc.setFont('helvetica', 'bold');
      doc.text('Total Transaksi:', 130, metaY + 5);
      doc.setFont('helvetica', 'normal');
      doc.text(`${filteredData.length} Dokumen / Rekaman`, 160, metaY + 5);

      doc.setFont('helvetica', 'bold');
      doc.text('Filter Vendor:', 220, metaY);
      doc.setFont('helvetica', 'normal');
      doc.text(vendorFilter === 'ALL' ? 'Semua Vendor' : getVendorName(vendorFilter, null, vendors), 245, metaY);

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.4);
      doc.line(14, metaY + 9, pageWidth - 14, metaY + 9);

      // Headers & Rows based on category
      let headers: string[] = [];
      let body: any[][] = [];

      if (activeCategory === 'RECEIVE') {
        headers = ['No', 'Tanggal', 'No. Dokumen / SJ', 'No. Tabung', 'Gas', 'Ukuran', 'Vendor Rekanan', 'Gudang Masuk', 'Status', 'Penerima'];
        body = filteredData.map((t, idx) => {
          const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
          return [
            idx + 1,
            formatDateIndo(t.transactionDate || t.timestamp),
            t.documentNumber || t.deliveryNoteNumber || '-',
            t.cylinderNumber,
            cyl?.gasType || '-',
            cyl?.cylinderSize || cyl?.capacity || '-',
            getVendorName(t.vendorId || cyl?.vendorId, t.vendorName || cyl?.vendorName, vendors),
            t.toWarehouse || t.destinationWarehouse || '-',
            t.newStatus,
            t.createdBy || t.performedBy || '-',
          ];
        });
      } else if (activeCategory === 'ISSUE') {
        headers = ['No', 'Tanggal', 'No. Dokumen', 'No. Tabung', 'Gas', 'Gudang Asal', 'PIC Lapangan', 'Equipment / Unit', 'Status Baru', 'Petugas'];
        body = filteredData.map((t, idx) => {
          const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
          return [
            idx + 1,
            formatDateIndo(t.transactionDate || t.timestamp),
            t.documentNumber || t.deliveryNoteNumber || '-',
            t.cylinderNumber,
            cyl?.gasType || '-',
            t.fromWarehouse || t.sourceWarehouse || '-',
            t.PIC || t.usedBy || '-',
            t.equipment || '-',
            t.newStatus,
            t.createdBy || t.performedBy || '-',
          ];
        });
      } else if (activeCategory === 'RETURN') {
        headers = ['No', 'Tanggal', 'No. Dokumen', 'No. Tabung', 'Gas', 'Gudang Masuk', 'Kondisi Tabung', 'PIC Pengembali', 'Equipment', 'Pemeriksa'];
        body = filteredData.map((t, idx) => {
          const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
          return [
            idx + 1,
            formatDateIndo(t.transactionDate || t.timestamp),
            t.documentNumber || t.deliveryNoteNumber || '-',
            t.cylinderNumber,
            cyl?.gasType || '-',
            t.toWarehouse || t.destinationWarehouse || '-',
            t.condition || 'GOOD',
            t.PIC || t.usedBy || '-',
            t.equipment || '-',
            t.createdBy || t.performedBy || '-',
          ];
        });
      } else if (activeCategory === 'TRANSFER') {
        headers = ['No', 'Tanggal', 'No. Transfer', 'No. Tabung', 'Gas', 'Dari Gudang', 'Ke Gudang', 'Status Transfer', 'Keterangan / Doc', 'Petugas'];
        body = filteredData.map((t, idx) => {
          const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
          const isCancel = isCancellationTransaction(t);
          return [
            idx + 1,
            formatDateIndo(t.transactionDate || t.timestamp),
            t.documentNumber || '-',
            t.cylinderNumber,
            cyl?.gasType || '-',
            t.fromWarehouse || t.sourceWarehouse || '-',
            isCancel && t.destinationWarehouse
              ? `Batal ke ${t.destinationWarehouse}`
              : (t.toWarehouse || t.destinationWarehouse || '-'),
            isCancel ? getCancellationLabel(t) : t.transactionType,
            isCancel ? getCancellationReason(t) : (t.documentNumber || t.deliveryNoteNumber || '-'),
            t.createdBy || t.performedBy || '-',
          ];
        });
      } else if (activeCategory === 'RETURN_TO_VENDOR') {
        headers = ['No', 'Tanggal', 'No. Surat Jalan RTV', 'No. Tabung', 'Gas', 'Gudang Asal', 'Vendor Tujuan', 'Status', 'Catatan / Alasan', 'Petugas'];
        body = filteredData.map((t, idx) => {
          const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
          const isCancel = isCancellationTransaction(t);
          return [
            idx + 1,
            formatDateIndo(t.transactionDate || t.timestamp),
            t.documentNumber || t.deliveryNoteNumber || '-',
            t.cylinderNumber,
            cyl?.gasType || '-',
            t.fromWarehouse || t.sourceWarehouse || '-',
            getVendorName(t.vendorId || t.destinationVendorId || cyl?.vendorId, t.vendorName || cyl?.vendorName, vendors),
            isCancel ? getCancellationLabel(t) : t.newStatus,
            isCancel ? getCancellationReason(t) : (t.notes || 'Pengembalian tabung kosong ke vendor refill'),
            t.createdBy || t.performedBy || '-',
          ];
        });
      } else {
        headers = ['No', 'Waktu', 'Tipe Transaksi', 'No. Tabung', 'Gas', 'Asal', 'Tujuan', 'Keterangan / PIC', 'Doc #', 'Operator'];
        body = filteredData.map((t, idx) => {
          const cyl = cylinderMap.get(t.cylinderNumber?.trim().toUpperCase());
          const vName = getVendorName(t.vendorId || t.destinationVendorId || cyl?.vendorId, t.vendorName || cyl?.vendorName, vendors);
          const isCancel = isCancellationTransaction(t);
          return [
            idx + 1,
            formatDateIndo(t.transactionDate || t.timestamp),
            isCancel ? getCancellationLabel(t) : t.transactionType,
            t.cylinderNumber,
            cyl?.gasType || '-',
            t.fromWarehouse || t.sourceWarehouse || vName,
            t.toWarehouse || t.destinationWarehouse || t.equipment || (t.PIC ? `PIC: ${t.PIC}` : '-'),
            isCancel ? `Batal: ${getCancellationReason(t)}` : (t.equipment ? `${t.equipment}` : (t.PIC || vName)),
            t.documentNumber || t.deliveryNoteNumber || '-',
            t.createdBy || t.performedBy || '-',
          ];
        });
      }

      autoTable(doc, {
        head: [headers],
        body: body,
        startY: metaY + 13,
        styles: {
          fontSize: 7.5,
          cellPadding: 2,
          overflow: 'linebreak',
          textColor: [30, 41, 59],
        },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          lineWidth: 0.2,
          lineColor: [203, 213, 225],
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        margin: { left: 14, right: 14 },
      });

      // Footer
      const totalPages = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `Halaman ${i} dari ${totalPages} • Sistem Manajemen Tabung Gas Industri PT Karunia • Dokumen Resmi Terverifikasi`,
          pageWidth / 2,
          204,
          { align: 'center' }
        );
      }

      doc.save(filename);
      showToast(`Berhasil mengunduh PDF: ${filename}`);
    } catch (err: any) {
      console.error(err);
      showToast(`Gagal export PDF: ${err?.message || 'Unknown error'}`, true);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 animate-bounce-short ${
            toastMessage.isError
              ? 'bg-rose-50 text-rose-800 border-rose-300'
              : 'bg-emerald-50 text-emerald-800 border-emerald-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Top Banner Header */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-blue-50 text-blue-700 border border-blue-200">
              Transaction Reports Engine
            </span>
            <span className="text-xs text-slate-400">• Excel & PDF Export Ready</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-[#2563EB]" />
            Laporan Riwayat Transaksi Tabung
          </h1>
          <p className="text-xs text-[#64748B] mt-1 max-w-3xl">
            Unduh laporan rekapan berkala dalam format <strong>Excel (.xlsx)</strong> dan <strong>PDF resmi</strong> untuk setiap transaksi operasional: Penerimaan dari Vendor, Transaksi Issue ke Lapangan, Pengembalian Tabung, Mutasi Antar-Gudang, dan Retur ke Vendor.
          </p>
        </div>

        {/* Global Action Export Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Button to open reprint batch modal by No. Return Vendor */}
          <button
            type="button"
            onClick={() => {
              setInitialBatchDocNo('');
              setIsReprintVendorBatchModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            title="Cari & Cetak Ulang Berdasarkan Nomor Return Vendor (Satu Kesatuan Batch)"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Ulang No. Return Vendor</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting || filteredData.length === 0}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            title="Download Laporan Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleExportPDF}
            disabled={isExporting || filteredData.length === 0}
            className="flex items-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
            title="Download Laporan PDF Resmi"
          >
            <Printer className="w-4 h-4" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* 5 Transaction Category Cards / Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {categories.map((cat) => {
          const IconComp = cat.icon;
          const isSelected = activeCategory === cat.id;
          const count = countsPerCategory[cat.id] || 0;

          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`p-3.5 rounded-2xl border text-left transition relative flex flex-col justify-between ${
                isSelected
                  ? 'bg-white border-[#2563EB] shadow-md ring-2 ring-blue-500/20'
                  : 'bg-white border-[#E2E8F0] hover:bg-slate-50/80 hover:border-[#CBD5E1]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-2">
                <div
                  className={`p-2 rounded-xl ${
                    isSelected ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <IconComp className="w-4 h-4" />
                </div>
                <span
                  className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {count}
                </span>
              </div>

              <div>
                <h4
                  className={`text-xs font-bold truncate ${
                    isSelected ? 'text-[#2563EB]' : 'text-[#0F172A]'
                  }`}
                >
                  {cat.title}
                </h4>
                <p className="text-[10px] text-[#64748B] line-clamp-1 mt-0.5">
                  {cat.id === 'ALL' ? 'Total Riwayat' : cat.docPrefix}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#2563EB]" />
            <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
              Filter Transaksi {currentCategoryConfig.title}
            </span>
            <span className="text-xs text-[#64748B]">
              ({filteredData.length} data ditemukan)
            </span>
          </div>

          {(searchTerm || warehouseFilter !== 'ALL' || vendorFilter !== 'ALL' || gasTypeFilter !== 'ALL' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setWarehouseFilter('ALL');
                setVendorFilter('ALL');
                setGasTypeFilter('ALL');
                setDateFrom('');
                setDateTo('');
              }}
              className="text-xs text-rose-600 hover:text-rose-700 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Reset Semua Filter
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          {/* Search Box */}
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari No Tabung, Dokumen, PIC, Vendor..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-[#CBD5E1] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:bg-white"
            />
          </div>

          {/* Warehouse */}
          {!isStoreman && (
            <div>
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value as any)}
                className="w-full bg-slate-50 border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
              >
                <option value="ALL">Semua Lokasi Gudang</option>
                <option value="IDMG">Warehouse IDMG</option>
                <option value="LBCT">Warehouse LBCT</option>
                <option value="SPCT">Warehouse SPCT</option>
              </select>
            </div>
          )}

          {/* Vendor */}
          <div>
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="w-full bg-slate-50 border border-[#CBD5E1] rounded-xl px-3 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB] font-medium"
            >
              <option value="ALL">Semua Vendor</option>
              {vendors.map((v) => (
                <option key={v.vendorId} value={v.vendorId}>
                  {v.vendorName}
                </option>
              ))}
            </select>
          </div>

          {/* Date From */}
          <div>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full bg-slate-50 border border-[#CBD5E1] rounded-xl px-2.5 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              title="Dari Tanggal"
            />
          </div>

          {/* Date To */}
          <div>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full bg-slate-50 border border-[#CBD5E1] rounded-xl px-2.5 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
              title="Sampai Tanggal"
            />
          </div>
        </div>
      </div>

      {/* Main Data Table */}
      <div className="bg-white border border-[#CBD5E1] rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
          <div className="flex items-center gap-2">
            <span className="font-bold text-xs text-[#0F172A]">
              Tabel Riwayat Mutasi: {currentCategoryConfig.title}
            </span>
            <span className="text-[11px] text-[#64748B]">
              (Menampilkan {filteredData.length} baris)
            </span>
          </div>

          <div className="text-xs text-[#64748B]">
            Klik baris atau tombol detail untuk melihat lampiran foto / dokumen serah terima
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#CBD5E1] text-[#475569] font-bold text-[11px] uppercase tracking-wider">
                <th className="py-3 px-3.5 w-12 text-center">No</th>
                <th className="py-3 px-3.5">Waktu Transaksi</th>
                <th className="py-3 px-3.5">No. Dokumen</th>
                <th className="py-3 px-3.5">Nomor Tabung</th>
                <th className="py-3 px-3.5">Jenis Gas & Ukuran</th>
                <th className="py-3 px-3.5">Vendor Rekanan</th>
                <th className="py-3 px-3.5">Pergerakan (Dari &rarr; Ke)</th>
                <th className="py-3 px-3.5">Status Baru</th>
                <th className="py-3 px-3.5">PIC / Operator</th>
                <th className="py-3 px-3.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
              {filteredData.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500">
                    <Boxes className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-bold text-slate-700">Tidak ada transaksi ditemukan</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Silakan sesuaikan filter pencarian atau tanggal transaksi di atas.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredData.map((trx, idx) => {
                  const cyl = cylinderMap.get(trx.cylinderNumber?.trim().toUpperCase());
                  const vendorDisplay = getVendorName(
                    trx.vendorId || trx.destinationVendorId || cyl?.vendorId,
                    trx.vendorName || cyl?.vendorName,
                    vendors
                  );

                  const isCancel = isCancellationTransaction(trx);
                  const cancelLabel = isCancel ? getCancellationLabel(trx) : '';
                  const cancelReason = isCancel ? getCancellationReason(trx) : '';

                  let fromLabel = trx.fromWarehouse || trx.sourceWarehouse || '-';
                  let toLabel = trx.toWarehouse || trx.destinationWarehouse || '-';

                  if (isCancel && trx.sourceWarehouse && trx.destinationWarehouse && trx.sourceWarehouse !== trx.destinationWarehouse) {
                    fromLabel = trx.sourceWarehouse;
                    toLabel = `Batal ke ${trx.destinationWarehouse}`;
                  } else if (trx.transactionType === 'RECEIVE') {
                    fromLabel = vendorDisplay;
                    toLabel = trx.toWarehouse || trx.destinationWarehouse || 'Gudang';
                  } else if (trx.transactionType === 'ISSUE') {
                    fromLabel = trx.fromWarehouse || trx.sourceWarehouse || 'Gudang';
                    toLabel = trx.equipment ? `Unit: ${trx.equipment}` : (trx.PIC ? `PIC: ${trx.PIC}` : 'Lapangan');
                  } else if (trx.transactionType === 'RETURN') {
                    fromLabel = trx.equipment ? `Unit: ${trx.equipment}` : (trx.PIC ? `PIC: ${trx.PIC}` : 'Lapangan');
                    toLabel = trx.toWarehouse || trx.destinationWarehouse || 'Gudang';
                  } else if (trx.transactionType === 'RETURN_TO_VENDOR') {
                    fromLabel = trx.fromWarehouse || trx.sourceWarehouse || 'Gudang';
                    toLabel = vendorDisplay;
                  }

                  return (
                    <tr
                      key={trx.id || trx.transactionId || `${trx.cylinderNumber}-${idx}`}
                      className={`transition-colors ${
                        isCancel ? 'bg-rose-50/40 hover:bg-rose-50/80' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-3.5 text-center font-mono text-[11px] text-slate-400">
                        {idx + 1}
                      </td>

                      {/* Timestamp */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-semibold text-[#0F172A]">
                          {formatDateIndo(trx.transactionDate || trx.timestamp || trx.createdAt)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {formatDateTimeIndo(trx.transactionDate || trx.timestamp || trx.createdAt).split(' ')[1] || ''}
                        </div>
                      </td>

                      {/* Document # */}
                      <td className="py-3 px-3.5">
                        <span className="font-mono font-bold text-[#0F172A] bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {trx.documentNumber || trx.deliveryNoteNumber || trx.referenceDocNumber || '-'}
                        </span>
                        {isCancel && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-mono font-bold text-[9px] uppercase">
                              <Ban className="w-2.5 h-2.5" />
                              {cancelLabel}
                            </span>
                          </div>
                        )}
                        {trx.deliveryNoteNumber && trx.deliveryNoteNumber !== trx.documentNumber && (
                          <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                            SJ: {trx.deliveryNoteNumber}
                          </div>
                        )}
                      </td>

                      {/* Cylinder # */}
                      <td className="py-3 px-3.5">
                        <div className="font-mono font-black text-sm text-[#2563EB]">
                          {trx.cylinderNumber}
                        </div>
                      </td>

                      {/* Gas & Size */}
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-[#0F172A]">{cyl?.gasType || '-'}</div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {cyl?.cylinderSize || cyl?.capacity || 'Std'}
                        </div>
                      </td>

                      {/* Vendor */}
                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-purple-700 truncate max-w-[160px]" title={vendorDisplay}>
                          {vendorDisplay}
                        </div>
                        {(trx.vendorId || cyl?.vendorId) && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            Kode: {trx.vendorId || cyl?.vendorId}
                          </div>
                        )}
                      </td>

                      {/* Movement */}
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-semibold text-slate-700 truncate max-w-[100px]" title={fromLabel}>
                            {fromLabel}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span
                            className={`font-bold truncate max-w-[120px] ${
                              isCancel ? 'text-rose-700' : 'text-blue-700'
                            }`}
                            title={toLabel}
                          >
                            {toLabel}
                          </span>
                        </div>
                        {isCancel ? (
                          <div
                            className="text-[10px] text-rose-700 font-medium mt-0.5 truncate max-w-[230px]"
                            title={`Keterangan Pembatalan: ${cancelReason}`}
                          >
                            Ket. Batal: {cancelReason}
                          </div>
                        ) : (
                          trx.condition && (
                            <div className="text-[10px] text-amber-700 font-medium mt-0.5">
                              Kondisi: {trx.condition}
                            </div>
                          )
                        )}
                      </td>

                      {/* New Status */}
                      <td className="py-3 px-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono font-bold text-[10px] border ${
                            trx.newStatus === 'CANCELLED'
                              ? 'bg-rose-100 text-rose-800 border-rose-300'
                              : trx.newStatus === 'AVAILABLE'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : trx.newStatus === 'IN_USE'
                              ? 'bg-blue-100 text-blue-800 border-blue-300'
                              : trx.newStatus === 'EMPTY'
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : trx.newStatus === 'RETURNED_TO_VENDOR' || trx.newStatus === 'VENDOR'
                              ? 'bg-purple-100 text-purple-800 border-purple-300'
                              : 'bg-slate-100 text-slate-800 border-slate-300'
                          }`}
                        >
                          {trx.newStatus}
                        </span>
                      </td>

                      {/* PIC / User */}
                      <td className="py-3 px-3.5">
                        <div className="font-medium text-[#0F172A] truncate max-w-[130px]" title={trx.PIC || trx.usedBy || trx.createdBy}>
                          {trx.PIC || trx.usedBy || trx.createdBy || '-'}
                        </div>
                        {trx.equipment && (
                          <div className="text-[10px] text-slate-500 truncate max-w-[130px]">
                            Unit: {trx.equipment}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {trx.transactionType === 'RETURN_TO_VENDOR' && (
                            <button
                              type="button"
                              onClick={() => handlePrintRtvFromTx(trx)}
                              className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold transition cursor-pointer text-[11px] flex items-center gap-1 shadow-xs"
                              title="Cetak Form Pengembalian Lengkap (Satu Kesatuan Batch Berdasarkan No. Return)"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Cetak Batch</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedTx(trx)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 rounded-lg font-semibold transition border border-slate-200 hover:border-blue-300 cursor-pointer text-[11px]"
                            title="Lihat Rincian Dokumen"
                          >
                            Rincian
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* DETAIL MODAL DRAWER FOR SELECTED TRANSACTION */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-fade-in">
          <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#CBD5E1] flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#2563EB]" />
                <h3 className="font-bold text-sm text-[#0F172A]">
                  Rincian Dokumen Transaksi
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-[#334155] overflow-y-auto max-h-[80vh]">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold">Nomor Tabung:</span>
                  <p className="font-mono font-black text-base text-[#2563EB]">
                    {selectedTx.cylinderNumber}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold">Tipe Transaksi:</span>
                  {isCancellationTransaction(selectedTx) ? (
                    <p className="font-bold text-rose-700 inline-flex items-center gap-1 mt-0.5">
                      <Ban className="w-3.5 h-3.5" />
                      {getCancellationLabel(selectedTx)}
                    </p>
                  ) : (
                    <p className="font-bold text-slate-800">{selectedTx.transactionType}</p>
                  )}
                </div>
              </div>

              {isCancellationTransaction(selectedTx) && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-rose-700">
                    <Ban className="w-3.5 h-3.5" />
                    <span>Keterangan Aktivitas Pembatalan</span>
                  </div>
                  <p className="text-xs font-semibold text-rose-950">
                    {getCancellationReason(selectedTx)}
                  </p>
                  <p className="text-[11px] text-rose-800">
                    Status tabung: <span className="font-mono font-bold">{selectedTx.previousStatus || '-'} ➔ {selectedTx.newStatus}</span>
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Nomor Dokumen:</span>
                  <span className="font-mono font-bold text-slate-800">
                    {selectedTx.documentNumber || selectedTx.deliveryNoteNumber || '-'}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Tanggal Transaksi:</span>
                  <span className="font-semibold text-slate-800">
                    {formatDateTimeIndo(selectedTx.transactionDate || selectedTx.timestamp || selectedTx.createdAt)}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Vendor Terkait:</span>
                  <span className="font-semibold text-purple-700 text-right">
                    {getVendorName(selectedTx.vendorId || selectedTx.destinationVendorId, selectedTx.vendorName, vendors)}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Dari (Asal):</span>
                  <span className="font-medium text-slate-800">
                    {selectedTx.fromWarehouse || selectedTx.sourceWarehouse || '-'}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Ke (Tujuan):</span>
                  <span className="font-medium text-blue-700">
                    {selectedTx.toWarehouse || selectedTx.destinationWarehouse || selectedTx.equipment || (selectedTx.PIC ? `PIC: ${selectedTx.PIC}` : '-')}
                  </span>
                </div>

                {selectedTx.PIC && (
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">PIC Lapangan:</span>
                    <span className="font-semibold text-slate-800">{selectedTx.PIC}</span>
                  </div>
                )}

                {selectedTx.equipment && (
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Equipment / Alat:</span>
                    <span className="font-semibold text-amber-700">{selectedTx.equipment}</span>
                  </div>
                )}

                {selectedTx.condition && (
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Kondisi Tabung:</span>
                    <span className="font-semibold text-slate-800">{selectedTx.condition}</span>
                  </div>
                )}

                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Operator / Pencatat:</span>
                  <span className="font-medium text-slate-800">
                    {selectedTx.createdBy || selectedTx.performedBy || '-'}
                  </span>
                </div>

                {selectedTx.notes && (
                  <div className="pt-2">
                    <span className="text-slate-500 block mb-1">Catatan / Keterangan:</span>
                    <p className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 italic">
                      "{selectedTx.notes}"
                    </p>
                  </div>
                )}

                {selectedTx.photoUrl && (
                  <div className="pt-2">
                    <span className="text-slate-500 block mb-1">Foto Lampiran / Surat Jalan:</span>
                    <a
                      href={selectedTx.photoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-xl font-semibold hover:bg-blue-100 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka Foto Lampiran</span>
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              {selectedTx.transactionType === 'RETURN_TO_VENDOR' ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrintRtvFromTx(selectedTx)}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition shadow-xs"
                    title="Cetak langsung seluruh tabung dalam batch dokumen ini"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Cetak Dokumen Batch Retur</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const docNo = selectedTx.documentNumber || selectedTx.returnDocumentNumber || selectedTx.deliveryNoteNumber || '';
                      setInitialBatchDocNo(docNo);
                      setIsReprintVendorBatchModalOpen(true);
                    }}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-purple-700 font-bold rounded-xl text-xs border border-purple-200 transition"
                    title="Buka panel pencarian & cetak ulang batch retur vendor"
                  >
                    Kelola Cetak Ulang Batch
                  </button>
                </div>
              ) : <div />}
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-xl text-xs"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RTV Output Form Print Modal */}
      {rtvPdfData && (
        <ReturnOutputPdfModal
          isOpen={!!rtvPdfData}
          onClose={() => setRtvPdfData(null)}
          data={rtvPdfData}
          autoPrint={true}
        />
      )}

      {/* Unified Batch Reprint Modal */}
      <ReprintVendorReturnBatchModal
        isOpen={isReprintVendorBatchModalOpen}
        onClose={() => {
          setIsReprintVendorBatchModalOpen(false);
          setInitialBatchDocNo('');
        }}
        transactions={transactions}
        cylinders={cylinders}
        vendors={vendors}
        warehouses={warehouses}
        initialDocumentNumber={initialBatchDocNo}
      />
    </div>
  );
};
