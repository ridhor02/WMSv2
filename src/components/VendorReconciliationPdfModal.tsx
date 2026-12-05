import React, { useState, useMemo, useEffect } from 'react';
import { Cylinder, VendorModel, VendorReconciliationSummary, WarehouseModel, Transaction, calculateAging } from '../types';
import { useAuth } from '../context/AuthContext';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  X,
  Printer,
  Download,
  Building2,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  FileText,
  MapPin,
  Sliders,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Boxes,
  RotateCcw,
  Layers,
  Edit3,
  Check,
  Sparkles,
} from 'lucide-react';

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const getShortVendorCode = (vendorId: string, vendors: VendorModel[]): string => {
  if (!vendorId || vendorId === 'ALL') return 'ALL-VND';
  const found = vendors.find((v) => v.vendorId === vendorId);
  const name = (found?.vendorName || vendorId).toUpperCase();
  if (name.includes('SAMATOR')) return 'SAMATOR';
  if (name.includes('ANEKA')) return 'ANEKAGAS';
  if (name.includes('LINDE')) return 'LINDE';
  if (name.includes('AIR LIQUIDE')) return 'AIRLIQUIDE';
  return vendorId.toUpperCase().replace(/[^A-Z0-9-]/g, '');
};

export const generateAutoReconDocNumber = (
  whCode: string,
  vendorId: string,
  vendors: VendorModel[] = [],
  targetDate: Date = new Date(),
  forceNextSequence: boolean = false
): string => {
  const year = targetDate.getFullYear();
  const monthIdx = targetDate.getMonth();
  const romanMonth = ROMAN_MONTHS[monthIdx] || 'I';

  // Format clean warehouse code
  const cleanWh = whCode === 'ALL' ? 'MULTI' : whCode.toUpperCase().replace(/[^A-Z0-9]/g, '');

  // Format clean vendor identifier
  const cleanVnd = getShortVendorCode(vendorId, vendors);

  // Get or increment auto sequence per month/year
  let seqNumber = 1;
  const storageKey = `agm_reconciliation_seq_${year}_${monthIdx + 1}`;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed > 0) {
        seqNumber = forceNextSequence ? parsed + 1 : parsed;
      }
    }
    localStorage.setItem(storageKey, String(seqNumber));
  } catch {
    seqNumber = 1;
  }

  const seqStr = String(seqNumber).padStart(3, '0');
  return `FORM-RECON/AGM/${cleanWh}/${cleanVnd}/${year}/${romanMonth}/${seqStr}`;
};

interface Props {
  isOpen: boolean;
  onClose: () => void;
  vendor: VendorModel | null;
  summary: VendorReconciliationSummary;
  cylinders: Cylinder[];
  filteredCylinders?: Cylinder[];
  warehouses?: WarehouseModel[];
  initialWarehouseFilter?: string;
  initialVendorId?: string;
  allVendors?: VendorModel[];
  allTransactions?: Transaction[];
}

export const VendorReconciliationPdfModal: React.FC<Props> = ({
  isOpen,
  onClose,
  vendor,
  summary,
  cylinders,
  filteredCylinders,
  warehouses = [],
  initialWarehouseFilter = 'ALL',
  initialVendorId,
  allVendors = [],
  allTransactions = [],
}) => {
  const { userProfile } = useAuth();

  // 1. Interactive Filter Selection inside Modal
  const [activeVendorId, setActiveVendorId] = useState<string>(
    vendor?.vendorId || initialVendorId || summary.vendorId || 'ALL'
  );
  const [activeWarehouse, setActiveWarehouse] = useState<string>(initialWarehouseFilter || 'ALL');
  const [isSignersPanelOpen, setIsSignersPanelOpen] = useState<boolean>(false);
  const [downloadSuccessToast, setDownloadSuccessToast] = useState<string | null>(null);

  // 2. Signers state (Admin, Storeman, Supervisor Warehouse, Vendor Rep)
  const [adminName, setAdminName] = useState<string>('');
  const [adminTitle, setAdminTitle] = useState<string>('Admin Asset & Inventory Management');
  const [storemanName, setStoremanName] = useState<string>('');
  const [storemanTitle, setStoremanTitle] = useState<string>('Storeman / Pelaksana Gudang');
  const [supervisorName, setSupervisorName] = useState<string>('');
  const [supervisorTitle, setSupervisorTitle] = useState<string>('Warehouse Supervisor');
  const [vendorRepName, setVendorRepName] = useState<string>('');
  const [vendorRepTitle, setVendorRepTitle] = useState<string>('Koordinator Logistik & Distribusi Vendor');
  const [customDocNumber, setCustomDocNumber] = useState<string>('');
  const [customDocDate, setCustomDocDate] = useState<string>('');

  // Synchronize state when modal opens or initial props change
  useEffect(() => {
    if (isOpen) {
      const vId = vendor?.vendorId || initialVendorId || summary.vendorId || 'ALL';
      setActiveVendorId(vId);

      const wh = initialWarehouseFilter || 'ALL';
      setActiveWarehouse(wh);

      // Default Admin Name
      const currentAdmin = userProfile?.displayName || userProfile?.username || 'Administrator Asset';
      setAdminName(currentAdmin);

      // Default Storeman
      setStoremanName('Staff Storeman Lapangan');

      // Default Supervisor based on warehouse
      const whObj = warehouses.find((w) => w.warehouseCode === wh);
      const supDefault = whObj?.picName || (wh === 'IDMG' ? 'Budi Santoso' : wh === 'LBCT' ? 'Ahmad Dani' : wh === 'SPCT' ? 'Hendro Wijaya' : 'Budi Santoso');
      setSupervisorName(supDefault);
      setSupervisorTitle(wh === 'ALL' ? 'Head of Warehouse & Asset Logistics (Multi-Site)' : `Warehouse Supervisor (${wh})`);

      // Default Vendor Rep
      const currentVnd = allVendors.find((v) => v.vendorId === vId) || vendor;
      setVendorRepName(currentVnd?.contactPerson || 'Kepala Distribusi Gas Vendor');

      // Default Date & Auto System Doc Number
      const todayFormatted = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      setCustomDocDate(todayFormatted);

      const autoDocNo = generateAutoReconDocNumber(wh, vId, allVendors, new Date(), false);
      setCustomDocNumber(autoDocNo);
      setDownloadSuccessToast(null);
    }
  }, [isOpen, vendor, initialVendorId, initialWarehouseFilter, summary, warehouses, allVendors, userProfile]);

  // Handle manual or automatic regeneration of next sequence
  const handleRegenerateDocNumber = (forceIncrement: boolean = false) => {
    const autoDocNo = generateAutoReconDocNumber(activeWarehouse, activeVendorId, allVendors, new Date(), forceIncrement);
    setCustomDocNumber(autoDocNo);
    if (forceIncrement) {
      setDownloadSuccessToast(`Nomor dokumen urut baru berhasil dibuat otomatis: ${autoDocNo}`);
      setTimeout(() => setDownloadSuccessToast(null), 3500);
    }
  };

  // Update supervisor info when active warehouse changes
  const handleWarehouseChange = (whCode: string) => {
    setActiveWarehouse(whCode);
    const whObj = warehouses.find((w) => w.warehouseCode === whCode);
    if (whCode !== 'ALL' && whObj) {
      setSupervisorName(whObj.picName || 'Budi Santoso');
      setSupervisorTitle(`Supervisor Warehouse (${whCode})`);
    } else if (whCode === 'ALL') {
      setSupervisorName('Budi Santoso');
      setSupervisorTitle('Head of Warehouse & Asset Logistics (Multi-Site)');
    }

    const autoDocNo = generateAutoReconDocNumber(whCode, activeVendorId, allVendors, new Date(), false);
    setCustomDocNumber(autoDocNo);
  };

  const handleVendorChange = (vId: string) => {
    setActiveVendorId(vId);
    const foundVnd = allVendors.find((v) => v.vendorId === vId);
    if (foundVnd) {
      setVendorRepName(foundVnd.contactPerson || 'Kepala Distribusi Gas Vendor');
    }

    const autoDocNo = generateAutoReconDocNumber(activeWarehouse, vId, allVendors, new Date(), false);
    setCustomDocNumber(autoDocNo);
  };

  // Find active vendor model
  const activeVendorModel = useMemo(() => {
    if (activeVendorId === 'ALL') return null;
    return allVendors.find((v) => v.vendorId === activeVendorId) || (vendor?.vendorId === activeVendorId ? vendor : null);
  }, [allVendors, activeVendorId, vendor]);

  const activeVendorDisplayName = useMemo(() => {
    if (activeVendorId === 'ALL') return 'Semua Vendor (Konsolidasi Multi-Vendor)';
    if (activeVendorModel) return activeVendorModel.vendorName;
    if (activeVendorId === 'VND-SAMATOR') return 'PT Samator Gas Industri Tbk';
    if (activeVendorId === 'VND-ANEKAGAS') return 'PT Aneka Gas Industri';
    if (activeVendorId === 'VND-LINDE') return 'PT Linde Indonesia';
    return activeVendorId;
  }, [activeVendorId, activeVendorModel]);

  // Current Warehouse Model
  const currentWarehouseModel = useMemo(() => {
    if (activeWarehouse === 'ALL') return null;
    return warehouses.find((w) => w.warehouseCode === activeWarehouse) || null;
  }, [warehouses, activeWarehouse]);

  // 3. Dynamic Calculation per Vendor & per Warehouse
  const dynamicReportData = useMemo(() => {
    // A. Filter Cylinders
    const fleet = cylinders.filter((c) => {
      // 1. Vendor
      if (activeVendorId !== 'ALL' && c.vendorId !== activeVendorId) {
        return false;
      }
      // 2. Exclude cylinders already returned
      if (c.currentStatus === 'VENDOR' || c.currentStatus === 'RETURNED' || c.currentStatus === 'RETURNED_TO_VENDOR') {
        return false;
      }
      // 3. Warehouse
      if (activeWarehouse !== 'ALL' && c.currentWarehouse !== activeWarehouse) {
        return false;
      }
      return true;
    }).sort((a, b) => {
      const ageA = calculateAging(a.holdingStartDate).days;
      const ageB = calculateAging(b.holdingStartDate).days;
      return ageB - ageA;
    });

    // B. Calculate Received & Returned Transactions
    let totalReceived = 0;
    let totalReturned = 0;

    if (allTransactions && allTransactions.length > 0) {
      const relevantTxs = allTransactions.filter((t) => {
        if (activeVendorId !== 'ALL' && t.vendorId !== activeVendorId) return false;
        if (activeWarehouse !== 'ALL') {
          const matchWh =
            t.fromWarehouse === activeWarehouse ||
            t.toWarehouse === activeWarehouse ||
            t.sourceWarehouse === activeWarehouse ||
            t.destinationWarehouse === activeWarehouse;
          if (!matchWh) return false;
        }
        return true;
      });

      totalReceived = relevantTxs
        .filter((t) => t.transactionType === 'RECEIVE')
        .reduce((sum, t) => sum + (t.quantity || 1), 0);

      totalReturned = relevantTxs
        .filter(
          (t) =>
            (t.transactionType === 'RETURN' && (t.newStatus === 'VENDOR' || t.newStatus === 'RETURNED')) ||
            t.newStatus === 'VENDOR' ||
            t.transactionType === 'RETURN_TO_VENDOR'
        )
        .reduce((sum, t) => sum + (t.quantity || 1), 0);
    } else {
      totalReceived = summary.totalReceived;
      totalReturned = summary.totalReturned;
    }

    const calculatedOutstanding = totalReceived > totalReturned ? totalReceived - totalReturned : fleet.length;
    const outstandingCount = fleet.length;

    // C. Breakdown Statuses
    const available = fleet.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
    const inUse = fleet.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
    const empty = fleet.filter((c) => (c.status || c.currentStatus || '').trim().toUpperCase() === 'EMPTY').length;
    const transfer = fleet.filter((c) => (c.status || c.currentStatus) === 'TRANSFER').length;
    const damaged = fleet.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;
    const other = fleet.length - (available + inUse + empty + transfer + damaged);

    // D. Breakdown Aging
    let overdueAbove90 = 0;
    let warning61to90 = 0;
    let monitor31to60 = 0;
    let normal0to30 = 0;

    fleet.forEach((c) => {
      const age = calculateAging(c.holdingStartDate);
      if (age.days > 90) overdueAbove90++;
      else if (age.days >= 61) warning61to90++;
      else if (age.days >= 31) monitor31to60++;
      else normal0to30++;
    });

    // E. Breakdown per Warehouse (if ALL warehouses selected)
    const whCounts = {
      IDMG: fleet.filter((c) => c.currentWarehouse === 'IDMG').length,
      LBCT: fleet.filter((c) => c.currentWarehouse === 'LBCT').length,
      SPCT: fleet.filter((c) => c.currentWarehouse === 'SPCT').length,
    };

    return {
      fleet,
      totalReceived,
      totalReturned,
      calculatedOutstanding,
      outstandingCount,
      statuses: { available, inUse, empty, transfer, damaged, other },
      aging: { normal0to30, monitor31to60, warning61to90, overdueAbove90 },
      whCounts,
    };
  }, [cylinders, activeVendorId, activeWarehouse, allTransactions, summary]);

  // Helper to draw 4-column signature block in jsPDF
  const drawSignaturesBlock = (pdf: jsPDF, startY: number, pageWidth: number) => {
    // Header Klausul
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    pdf.text('LEMBAR PENGESAHAN BERITA ACARA REKONSILIASI FISIK & DATA TABUNG', pageWidth / 2, startY, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      'Formulir Berita Acara Rekonsiliasi ini disusun secara objektif dan sah berdasarkan pencatatan transaksi terverifikasi sistem terpusat (Immutable Digital Ledger).',
      pageWidth / 2,
      startY + 4,
      { align: 'center', maxWidth: pageWidth - 28 }
    );

    const sigY = startY + 9;
    const colWidth = (pageWidth - 28 - 9) / 4;
    const sigBoxHeight = 36;

    const signers = [
      {
        step: '1. Dibuat Oleh:',
        role: 'Admin Asset & Inventory',
        name: adminName || 'Admin Inventory',
        title: adminTitle,
      },
      {
        step: '2. Diperiksa Fisik:',
        role: 'Storeman / Pelaksana Gudang',
        name: storemanName || 'Storeman Gudang',
        title: storemanTitle,
      },
      {
        step: '3. Disetujui Oleh:',
        role: `Supervisor Warehouse (${activeWarehouse === 'ALL' ? 'Multi-Site' : activeWarehouse})`,
        name: supervisorName || 'Supervisor Warehouse',
        title: supervisorTitle,
      },
      {
        step: '4. Dikonfirmasi Oleh:',
        role: 'Perwakilan Resmi Vendor',
        name: vendorRepName || 'Perwakilan Vendor',
        title: (activeVendorDisplayName || 'Vendor Gas').slice(0, 24),
      },
    ];

    signers.forEach((s, idx) => {
      const colX = 14 + idx * (colWidth + 3);

      // Card box
      pdf.setFillColor(250, 250, 250);
      pdf.setDrawColor(203, 213, 225);
      pdf.roundedRect(colX, sigY, colWidth, sigBoxHeight, 1.5, 1.5, 'FD');

      // Title
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(s.step, colX + colWidth / 2, sigY + 4, { align: 'center' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(s.role, colX + colWidth / 2, sigY + 7.5, { align: 'center' });

      // Sign mark hint
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(5.5);
      pdf.setTextColor(148, 163, 184);
      pdf.text('[ Tanda Tangan ]', colX + colWidth / 2, sigY + 19, { align: 'center' });

      // Bottom Name & Title
      pdf.setLineWidth(0.3);
      pdf.setDrawColor(148, 163, 184);
      pdf.line(colX + 3, sigY + 25, colX + colWidth - 3, sigY + 25);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(s.name.slice(0, 22), colX + colWidth / 2, sigY + 28.5, { align: 'center' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(s.title.slice(0, 24), colX + colWidth / 2, sigY + 31.5, { align: 'center' });
      pdf.text(`Tgl: ${customDocDate}`, colX + colWidth / 2, sigY + 34.5, { align: 'center' });
    });
  };

  // 4. Reliable Direct PDF Download Generator via jsPDF
  const handleDownloadPdf = () => {
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      // Kop Surat
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.setTextColor(15, 23, 42);
      pdf.text('PT ANTANG GUNUNG MERATUS', 14, 14);

      pdf.setFontSize(7.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(100, 116, 139);
      pdf.text('Supply Chain Management & Industrial Gas Cylinder Asset Tracking', 14, 18.5);
      pdf.text('Kawasan Site Terpadu • Gudang IDMG • LBCT Terminal • SPCT Port', 14, 22.5);

      // Box No. Dokumen
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`No. Dokumen: ${customDocNumber}`, pageWidth - 14, 14, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.text(`Tanggal: ${customDocDate}`, pageWidth - 14, 18.5, { align: 'right' });
      pdf.text(`Status: TERVERIFIKASI DIGITAL`, pageWidth - 14, 22.5, { align: 'right' });

      // Garis Pembatas Kop
      pdf.setLineWidth(0.6);
      pdf.setDrawColor(15, 23, 42);
      pdf.line(14, 25.5, pageWidth - 14, 25.5);

      // Judul Laporan
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text('BERITA ACARA & FORMULIR REKONSILIASI SALDO TABUNG GAS', pageWidth / 2, 31, { align: 'center' });
      pdf.setFontSize(7.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(71, 85, 105);
      pdf.text('GAS CYLINDER PHYSICAL & LEDGER RECONCILIATION STATEMENT REPORT', pageWidth / 2, 35, { align: 'center' });

      // Box Pihak I & Pihak II
      const boxX = 14;
      const boxY = 38;
      const boxW = pageWidth - 28;
      const boxH = 28;

      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.4);
      pdf.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, 'FD');

      // Garis Pemisah Vertikal Antara Pihak I dan Pihak II
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.3);
      pdf.line(104, boxY + 2.5, 104, boxY + boxH - 2.5);

      // Left Column (Pihak I - Vendor)
      const col1X = 18;
      const col1MaxW = 82;

      pdf.setFontSize(7);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(109, 40, 217); // purple
      pdf.text('PIHAK I (VENDOR GAS RESMI):', col1X, boxY + 4.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text(activeVendorDisplayName, col1X, boxY + 9.0, { maxWidth: col1MaxW });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.8);
      pdf.setTextColor(71, 85, 105);
      pdf.text(`ID Vendor: ${activeVendorId} | PIC: ${vendorRepName}`, col1X, boxY + 13.5, { maxWidth: col1MaxW });
      pdf.text(`Kontak / Telp: ${activeVendorModel?.phone || '-'}`, col1X, boxY + 17.5, { maxWidth: col1MaxW });

      const rawAddr = activeVendorModel?.address || 'Site Gas Distribution Area';
      const cleanAddr = rawAddr.length > 52 ? rawAddr.slice(0, 50) + '...' : rawAddr;
      pdf.text(`Alamat: ${cleanAddr}`, col1X, boxY + 21.5, { maxWidth: col1MaxW });

      // Right Column (Pihak II - Perusahaan & Gudang)
      const col2X = 108;
      const col2MaxW = 84;

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(29, 78, 216); // blue
      pdf.text('PIHAK II (PENGGUNA / PERUSAHAAN):', col2X, boxY + 4.5);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text('PT ANTANG GUNUNG MERATUS', col2X, boxY + 9.0, { maxWidth: col2MaxW });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.8);
      pdf.setTextColor(71, 85, 105);
      const whLabel =
        activeWarehouse === 'ALL'
          ? 'Semua Gudang (Konsolidasi Multi-Warehouse IDMG, LBCT, SPCT)'
          : `Gudang ${activeWarehouse} - ${currentWarehouseModel?.name || activeWarehouse}`;
      const cleanWhLabel = whLabel.length > 52 ? whLabel.slice(0, 50) + '...' : whLabel;
      pdf.text(`Lokasi: ${cleanWhLabel}`, col2X, boxY + 13.5, { maxWidth: col2MaxW });

      pdf.text(`Supervisor: ${supervisorName} | Admin: ${adminName}`, col2X, boxY + 17.5, { maxWidth: col2MaxW });
      pdf.text('Basis Data: Ledger Mutasi Terpusat Firestore', col2X, boxY + 21.5, { maxWidth: col2MaxW });

      // Summary Statement KPI Box (Received, Returned, Outstanding, Overdue >90)
      const kpiY = 68.5;
      const kpiW = (pageWidth - 28 - 9) / 4;

      // Received
      pdf.setFillColor(239, 246, 255);
      pdf.setDrawColor(191, 219, 254);
      pdf.roundedRect(14, kpiY, kpiW, 13, 1.2, 1.2, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(29, 78, 216);
      pdf.text('TOTAL RECEIVED', 14 + kpiW / 2, kpiY + 3.8, { align: 'center' });
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(dynamicReportData.totalReceived), 14 + kpiW / 2, kpiY + 8.5, { align: 'center' });
      pdf.setFontSize(6);
      pdf.setTextColor(71, 85, 105);
      pdf.text('Tabung Diterima', 14 + kpiW / 2, kpiY + 11.5, { align: 'center' });

      // Returned
      pdf.setFillColor(240, 253, 250);
      pdf.setDrawColor(153, 246, 228);
      pdf.roundedRect(14 + kpiW + 3, kpiY, kpiW, 13, 1.2, 1.2, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(13, 148, 136);
      pdf.text('TOTAL RETURNED', 14 + kpiW + 3 + kpiW / 2, kpiY + 3.8, { align: 'center' });
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(dynamicReportData.totalReturned), 14 + kpiW + 3 + kpiW / 2, kpiY + 8.5, { align: 'center' });
      pdf.setFontSize(6);
      pdf.setTextColor(71, 85, 105);
      pdf.text('Dikembalikan ke Vendor', 14 + kpiW + 3 + kpiW / 2, kpiY + 11.5, { align: 'center' });

      // Outstanding
      pdf.setFillColor(250, 245, 255);
      pdf.setDrawColor(192, 132, 252);
      pdf.roundedRect(14 + (kpiW + 3) * 2, kpiY, kpiW, 13, 1.2, 1.2, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(126, 34, 206);
      pdf.text('OUTSTANDING SISA', 14 + (kpiW + 3) * 2 + kpiW / 2, kpiY + 3.8, { align: 'center' });
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(dynamicReportData.outstandingCount), 14 + (kpiW + 3) * 2 + kpiW / 2, kpiY + 8.5, { align: 'center' });
      pdf.setFontSize(6);
      pdf.setTextColor(126, 34, 206);
      pdf.text('Tabung di Site Saat Ini', 14 + (kpiW + 3) * 2 + kpiW / 2, kpiY + 11.5, { align: 'center' });

      // Overdue
      pdf.setFillColor(255, 241, 242);
      pdf.setDrawColor(254, 205, 211);
      pdf.roundedRect(14 + (kpiW + 3) * 3, kpiY, kpiW, 13, 1.2, 1.2, 'FD');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(6.5);
      pdf.setTextColor(225, 29, 72);
      pdf.text('OVERDUE >90 HARI', 14 + (kpiW + 3) * 3 + kpiW / 2, kpiY + 3.8, { align: 'center' });
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text(String(dynamicReportData.aging.overdueAbove90), 14 + (kpiW + 3) * 3 + kpiW / 2, kpiY + 8.5, { align: 'center' });
      pdf.setFontSize(6);
      pdf.setTextColor(225, 29, 72);
      pdf.text('Holding >90 Hari', 14 + (kpiW + 3) * 3 + kpiW / 2, kpiY + 11.5, { align: 'center' });

      // AutoTable for Itemized Cylinders
      const tableRows = dynamicReportData.fleet.map((cyl, idx) => {
        const aging = calculateAging(cyl.holdingStartDate);
        const holdingStr = cyl.holdingStartDate ? new Date(cyl.holdingStartDate).toLocaleDateString('id-ID') : '-';
        const picStr =
          cyl.currentPIC || cyl.currentEquipment
            ? `${cyl.currentPIC || '-'} ${cyl.currentEquipment ? `(${cyl.currentEquipment})` : ''}`
            : '-';
        return [
          String(idx + 1),
          cyl.cylinderNumber,
          cyl.gasType,
          cyl.cylinderSize || cyl.capacity || '-',
          `${cyl.currentWarehouse}${cyl.currentLocationDetail ? ` (${cyl.currentLocationDetail})` : ''}`,
          cyl.currentStatus,
          holdingStr,
          `${aging.days} hr`,
          picStr,
        ];
      });

      autoTable(pdf, {
        startY: 84.5,
        head: [['No', 'Nomor Tabung', 'Jenis Gas', 'Ukuran', 'Gudang / Lokasi', 'Status', 'Holding Start', 'Aging', 'PIC / Equipment']],
        body: tableRows.length > 0 ? tableRows : [['-', 'Tidak ada tabung outstanding', '-', '-', '-', '-', '-', '-', '-']],
        theme: 'grid',
        headStyles: {
          fillColor: [15, 23, 42],
          textColor: [255, 255, 255],
          fontSize: 7,
          fontStyle: 'bold',
          halign: 'left',
          cellPadding: 1.8,
        },
        bodyStyles: {
          fontSize: 6.5,
          textColor: [30, 41, 59],
          cellPadding: 1.5,
        },
        columnStyles: {
          0: { cellWidth: 7, halign: 'center' },
          1: { fontStyle: 'bold' },
          7: { halign: 'right', fontStyle: 'bold' },
        },
        margin: { left: 14, right: 14 },
        didDrawPage: (hookData) => {
          const str = `Halaman ${hookData.pageNumber} • Dokumen Resmi Rekonsiliasi Tabung PT Antang Gunung Meratus`;
          pdf.setFontSize(6);
          pdf.setTextColor(148, 163, 184);
          pdf.text(str, pageWidth - 14, pageHeight - 6, { align: 'right' });
        },
      });

      // Position after table
      const finalY = (pdf as any).lastAutoTable?.finalY || 100;

      // If signature doesn't fit on this page, create new page
      if (finalY + 48 > pageHeight - 12) {
        pdf.addPage();
        drawSignaturesBlock(pdf, 20, pageWidth);
      } else {
        drawSignaturesBlock(pdf, finalY + 5, pageWidth);
      }

      const cleanVnd = (activeVendorDisplayName || 'VENDOR').replace(/[^a-zA-Z0-9]/g, '_');
      const cleanWh = (activeWarehouse || 'ALL').replace(/[^a-zA-Z0-9]/g, '_');
      const filename = `Form_Rekonsiliasi_Tabung_${cleanWh}_${cleanVnd}_${new Date().toISOString().slice(0, 10)}.pdf`;
      pdf.save(filename);

      setDownloadSuccessToast(`File PDF "${filename}" berhasil diunduh!`);
      setTimeout(() => setDownloadSuccessToast(null), 4000);
      return true;
    } catch (err: any) {
      console.error('Failed to generate PDF:', err);
      return false;
    }
  };

  // 5. Print with Auto Fallback to PDF Download
  const handlePrintWithFallback = () => {
    try {
      // Check if inside sandboxed iframe or if window.print triggers
      window.print();
    } catch (e) {
      console.warn('window.print() not available or blocked in sandbox, fallback to direct PDF download:', e);
      handleDownloadPdf();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static print:inset-auto">
      {/* Container */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-6xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[96vh] print:max-h-none print:bg-white print:border-none print:shadow-none print:rounded-none">
        {/* Top Control Bar (Hidden on Print) */}
        <div className="p-4 sm:p-5 bg-slate-800/95 border-b border-slate-700/80 flex flex-col gap-4 print:hidden shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-black text-slate-100">
                    Cetak Form Rekonsiliasi Tabung
                  </h2>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold uppercase tracking-wider font-mono">
                    TTD ADMIN S/D SUPERVISOR
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Format Berita Acara Rekonsiliasi resmi per vendor dan per warehouse siap cetak atau simpan PDF.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-end sm:self-center">
              <button
                type="button"
                onClick={() => setIsSignersPanelOpen(!isSignersPanelOpen)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition border ${
                  isSignersPanelOpen
                    ? 'bg-purple-600 text-white border-purple-500'
                    : 'bg-slate-700/80 hover:bg-slate-700 text-slate-200 border-slate-600'
                }`}
                title="Sesuaikan nama Admin, Storeman, Supervisor Warehouse, dan Vendor"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Sesuaikan Penandatangan</span>
                {isSignersPanelOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {/* Tombol Simpan / Download PDF Langsung */}
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black shadow-lg shadow-purple-600/30 transition cursor-pointer"
                title="Unduh langsung file PDF Berita Acara Rekonsiliasi resmi"
              >
                <Download className="w-4 h-4" />
                <span>Simpan PDF (Download)</span>
              </button>

              {/* Tombol Cetak Dokumen via Printer Browser */}
              <button
                type="button"
                onClick={handlePrintWithFallback}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-100 text-xs font-bold border border-slate-600 transition cursor-pointer"
                title="Cetak langsung ke mesin printer fisik"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Printer</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-700/80 transition"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Toast Notification if PDF Downloaded */}
          {downloadSuccessToast && (
            <div className="p-3 bg-emerald-950/80 border border-emerald-500/50 rounded-xl text-emerald-200 text-xs flex items-center gap-2 animate-fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="font-medium">{downloadSuccessToast}</span>
            </div>
          )}

          {/* Quick Filter Selectors: Per Vendor & Per Warehouse */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-slate-700/60">
            {/* Vendor Selector */}
            <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-700 rounded-xl px-3 py-2">
              <Building2 className="w-4 h-4 text-purple-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <label className="block text-[10px] font-bold text-slate-400 uppercase">Vendor Gas:</label>
                <select
                  value={activeVendorId}
                  onChange={(e) => handleVendorChange(e.target.value)}
                  className="w-full bg-transparent text-xs font-bold text-slate-100 focus:outline-none cursor-pointer"
                >
                  <option value="ALL" className="bg-slate-800 text-white">Semua Vendor (Konsolidasi Multi-Vendor)</option>
                  {allVendors.map((v) => (
                    <option key={v.vendorId} value={v.vendorId} className="bg-slate-800 text-white">
                      {v.vendorName} ({v.vendorId})
                    </option>
                  ))}
                  {allVendors.length === 0 && (
                    <>
                      <option value="VND-SAMATOR" className="bg-slate-800 text-white">PT Samator Gas Industri Tbk</option>
                      <option value="VND-ANEKAGAS" className="bg-slate-800 text-white">PT Aneka Gas Industri</option>
                      <option value="VND-LINDE" className="bg-slate-800 text-white">PT Linde Indonesia</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            {/* Warehouse Selector */}
            <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-700 rounded-xl px-3 py-2">
              <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <label className="block text-[10px] font-bold text-slate-400 uppercase">Warehouse / Lokasi:</label>
                <select
                  value={activeWarehouse}
                  onChange={(e) => handleWarehouseChange(e.target.value)}
                  className="w-full bg-transparent text-xs font-bold text-slate-100 focus:outline-none cursor-pointer"
                >
                  <option value="ALL" className="bg-slate-800 text-white">Semua Gudang (Konsolidasi Site)</option>
                  <option value="IDMG" className="bg-slate-800 text-white">Gudang IDMG - Indramayu Central</option>
                  <option value="LBCT" className="bg-slate-800 text-white">Gudang LBCT - Lubuk Cupak</option>
                  <option value="SPCT" className="bg-slate-800 text-white">Gudang SPCT - Simpang Ciawi</option>
                </select>
              </div>
            </div>

            {/* Document Info preview */}
            <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-700 rounded-xl px-3 py-2 sm:col-span-2 lg:col-span-1">
              <Sparkles className="w-4 h-4 text-purple-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase">
                    No. Dokumen (Auto Sistem):
                  </label>
                  <button
                    type="button"
                    onClick={() => handleRegenerateDocNumber(true)}
                    className="text-[9px] text-purple-400 hover:text-purple-300 font-bold flex items-center gap-0.5 cursor-pointer transition hover:underline"
                    title="Generate nomor urut baru otomatis dari sistem"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>No. Baru</span>
                  </button>
                </div>
                <div className="text-xs font-mono font-bold text-purple-200 truncate" title={customDocNumber}>
                  {customDocNumber}
                </div>
              </div>
            </div>
          </div>

          {/* Collapsible Signers Customization Drawer */}
          {isSignersPanelOpen && (
            <div className="p-4 bg-slate-900/90 rounded-2xl border border-purple-500/30 space-y-3 animate-fade-in text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-700/80">
                <span className="font-bold text-purple-300 flex items-center gap-1.5">
                  <Edit3 className="w-4 h-4" />
                  <span>Pengaturan Nama &amp; Jabatan Penandatangan (Tanda Tangan Berjenjang)</span>
                </span>
                <span className="text-[11px] text-slate-400">Data ini langsung tercetak pada dokumen PDF &amp; Print</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* 1. Admin */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-slate-300 uppercase">1. Nama Admin:</label>
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Nama Admin Inventory"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-xs font-bold focus:outline-none focus:border-purple-500"
                  />
                  <input
                    type="text"
                    value={adminTitle}
                    onChange={(e) => setAdminTitle(e.target.value)}
                    placeholder="Jabatan Admin"
                    className="w-full px-2.5 py-1 rounded-lg bg-slate-800/60 border border-slate-700/80 text-slate-300 text-[11px] focus:outline-none focus:border-purple-500"
                  />
                </div>

                {/* 2. Storeman */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-slate-300 uppercase">2. Nama Storeman:</label>
                  <input
                    type="text"
                    value={storemanName}
                    onChange={(e) => setStoremanName(e.target.value)}
                    placeholder="Nama Storeman Gudang"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-xs font-bold focus:outline-none focus:border-purple-500"
                  />
                  <input
                    type="text"
                    value={storemanTitle}
                    onChange={(e) => setStoremanTitle(e.target.value)}
                    placeholder="Jabatan Storeman"
                    className="w-full px-2.5 py-1 rounded-lg bg-slate-800/60 border border-slate-700/80 text-slate-300 text-[11px] focus:outline-none focus:border-purple-500"
                  />
                </div>

                {/* 3. Supervisor */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-slate-300 uppercase">3. Nama Supervisor Warehouse:</label>
                  <input
                    type="text"
                    value={supervisorName}
                    onChange={(e) => setSupervisorName(e.target.value)}
                    placeholder="Nama Supervisor Warehouse"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-xs font-bold focus:outline-none focus:border-purple-500"
                  />
                  <input
                    type="text"
                    value={supervisorTitle}
                    onChange={(e) => setSupervisorTitle(e.target.value)}
                    placeholder="Jabatan Supervisor"
                    className="w-full px-2.5 py-1 rounded-lg bg-slate-800/60 border border-slate-700/80 text-slate-300 text-[11px] focus:outline-none focus:border-purple-500"
                  />
                </div>

                {/* 4. Vendor Representative */}
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-slate-300 uppercase">4. Nama Perwakilan Vendor:</label>
                  <input
                    type="text"
                    value={vendorRepName}
                    onChange={(e) => setVendorRepName(e.target.value)}
                    placeholder="Nama Perwakilan Vendor"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-xs font-bold focus:outline-none focus:border-purple-500"
                  />
                  <input
                    type="text"
                    value={vendorRepTitle}
                    onChange={(e) => setVendorRepTitle(e.target.value)}
                    placeholder="Jabatan Vendor"
                    className="w-full px-2.5 py-1 rounded-lg bg-slate-800/60 border border-slate-700/80 text-slate-300 text-[11px] focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              {/* Doc Number & Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-bold text-slate-300 uppercase">
                      Nomor Dokumen Formulir:
                    </label>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono font-bold flex items-center gap-1 border border-purple-500/30">
                      <Sparkles className="w-2.5 h-2.5" />
                      OTOMATIS DARI SISTEM
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={customDocNumber}
                      onChange={(e) => setCustomDocNumber(e.target.value)}
                      placeholder="Nomor dokumen dibuat otomatis dari sistem"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-xs font-mono font-bold focus:outline-none focus:border-purple-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleRegenerateDocNumber(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shrink-0 flex items-center gap-1.5 transition shadow cursor-pointer"
                      title="Generate nomor urut berikutnya dari sistem"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>No. Baru</span>
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                    <span>Format: FORM-RECON/AGM/[GUDANG]/[VENDOR]/[TAHUN]/[BULAN]/[URUT]</span>
                    <span className="text-emerald-400 font-semibold">Tersinkron Otomatis</span>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 uppercase mb-1">Tanggal Cetak Dokumen:</label>
                  <input
                    type="text"
                    value={customDocDate}
                    onChange={(e) => setCustomDocDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-xs font-bold focus:outline-none focus:border-purple-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    Diambil otomatis dari penanggalan sistem saat formulir dibuka.
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Printable Document Sheet (On-Screen WYSIWYG & Print Output) */}
        <div className="p-8 sm:p-12 overflow-y-auto bg-white text-slate-900 print:p-0 print:overflow-visible font-sans">
          <style>{`
            @media print {
              @page {
                size: A4 portrait;
                margin: 12mm 14mm 14mm 14mm;
              }
              body {
                background: white !important;
                color: #0f172a !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              header, nav, footer, .print\\:hidden {
                display: none !important;
              }
              .break-inside-avoid {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }
            }
          `}</style>

          {/* Letterhead Formal */}
          <div className="border-b-2 border-slate-900 pb-4 mb-5 flex items-start justify-between">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-slate-900 rounded-2xl flex items-center justify-center text-white font-black text-xl tracking-wider shadow-sm shrink-0">
                {activeWarehouse === 'ALL' ? 'AGM' : activeWarehouse}
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-black uppercase tracking-wider text-slate-900 leading-tight">
                  PT ANTANG GUNUNG MERATUS
                </h1>
                <p className="text-xs font-bold text-slate-700">
                  Supply Chain Management &amp; Industrial Gas Cylinder Asset Tracking
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Kawasan Site Terpadu • Gudang IDMG • LBCT Terminal • SPCT Port
                </p>
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="flex items-center justify-end gap-1.5">
                <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">No. Dokumen:</span>
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 font-bold border border-purple-200">
                  AUTO SISTEM
                </span>
              </div>
              <div className="text-xs font-mono font-black text-slate-900 mt-0.5">{customDocNumber}</div>
              <div className="text-[11px] text-slate-600 mt-1">Tanggal: <strong>{customDocDate}</strong></div>
              <div className="text-[10px] text-slate-500 font-mono">Status: <span className="text-emerald-700 font-bold">TERVERIFIKASI DIGITAL</span></div>
            </div>
          </div>

          {/* Document Title Banner */}
          <div className="text-center my-5">
            <h2 className="text-base sm:text-lg font-black uppercase tracking-wide text-slate-900 underline decoration-2 underline-offset-4">
              BERITA ACARA &amp; FORMULIR REKONSILIASI SALDO TABUNG GAS
            </h2>
            <p className="text-xs font-semibold text-slate-600 mt-1 uppercase tracking-wider">
              GAS CYLINDER PHYSICAL &amp; LEDGER RECONCILIATION STATEMENT REPORT
            </p>
          </div>

          {/* Vendor & Warehouse Info Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6 my-5 p-4 rounded-2xl border border-slate-200 bg-slate-50 text-xs divide-y md:divide-y-0 md:divide-x divide-slate-200">
            <div className="space-y-1 pr-0 md:pr-4">
              <span className="text-[10px] uppercase font-black text-purple-700 tracking-wider block">
                PIHAK I (VENDOR GAS RESMI):
              </span>
              <div className="text-sm font-black text-slate-900 mt-1">{activeVendorDisplayName}</div>
              <div className="text-slate-600 mt-1">ID Vendor: <span className="font-mono font-bold text-slate-800">{activeVendorId}</span></div>
              <div className="text-slate-600">Kontak Person / PIC: <strong className="text-slate-800">{vendorRepName}</strong></div>
              <div className="text-slate-600">Telepon / Kontak: {activeVendorModel?.phone || '-'}</div>
              <div className="text-slate-600 break-words leading-relaxed">
                Alamat: <span className="text-slate-800">{activeVendorModel?.address || 'Site Gas Distribution Area'}</span>
              </div>
            </div>

            <div className="space-y-1 pt-3 md:pt-0 md:pl-4">
              <span className="text-[10px] uppercase font-black text-blue-700 tracking-wider block">
                PIHAK II (PENGGUNA / PERUSAHAAN):
              </span>
              <div className="text-sm font-black text-slate-900 mt-1">PT ANTANG GUNUNG MERATUS</div>
              <div className="text-slate-600 mt-1 break-words leading-relaxed">
                Lokasi Cakupan: <strong className="text-blue-900">{activeWarehouse === 'ALL' ? 'Semua Gudang (Konsolidasi Multi-Warehouse IDMG, LBCT, SPCT)' : `Gudang ${activeWarehouse} - ${currentWarehouseModel?.name || activeWarehouse}`}</strong>
              </div>
              <div className="text-slate-600">Supervisor Gudang: <strong className="text-slate-800">{supervisorName}</strong></div>
              <div className="text-slate-600">Admin Inventory: <strong className="text-slate-800">{adminName}</strong></div>
              <div className="text-slate-600">Basis Data: <span className="font-bold text-emerald-700">Ledger Mutasi Terpusat Firestore</span></div>
            </div>
          </div>

          {/* Section 1: Ringkasan Saldo Tabung */}
          <div className="my-5">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 mb-2 flex items-center gap-1.5">
              <span>1. RINGKASAN SALDO REKONSILIASI TABUNG (RECONCILIATION SUMMARY)</span>
            </h3>

            <div className="grid grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/70">
                <span className="text-[10px] font-bold text-blue-700 uppercase block">Total Received</span>
                <span className="text-2xl font-black text-blue-950 font-mono mt-0.5 block">
                  {dynamicReportData.totalReceived}
                </span>
                <span className="text-[10px] text-blue-600 font-medium">Tabung Diterima</span>
              </div>

              <div className="p-3 rounded-xl border border-teal-200 bg-teal-50/70">
                <span className="text-[10px] font-bold text-teal-700 uppercase block">Total Returned</span>
                <span className="text-2xl font-black text-teal-950 font-mono mt-0.5 block">
                  {dynamicReportData.totalReturned}
                </span>
                <span className="text-[10px] text-teal-600 font-medium">Dikembalikan ke Vendor</span>
              </div>

              <div className="p-3 rounded-xl border-2 border-purple-500 bg-purple-50/90 shadow-xs">
                <span className="text-[10px] font-black text-purple-800 uppercase block">Outstanding Sisa</span>
                <span className="text-2xl font-black text-purple-950 font-mono mt-0.5 block">
                  {dynamicReportData.outstandingCount}
                </span>
                <span className="text-[10px] font-bold text-purple-700">Tabung di Site Saat Ini</span>
              </div>

              <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/70">
                <span className="text-[10px] font-bold text-rose-700 uppercase block">Overdue &gt;90 Hari</span>
                <span className="text-2xl font-black text-rose-950 font-mono mt-0.5 block">
                  {dynamicReportData.aging.overdueAbove90}
                </span>
                <span className="text-[10px] text-rose-600 font-medium">Holding &gt;90 Hari</span>
              </div>
            </div>
          </div>

          {/* Section 2: Breakdown Operasional */}
          <div className="my-5">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 mb-2">
              2. BREAKDOWN STATUS OPERASIONAL &amp; KONDISI TABUNG
            </h3>

            <div className="grid grid-cols-2 gap-4 text-xs">
              {/* Breakdown Warehouse if ALL, or Warehouse Location Details if specific */}
              {activeWarehouse === 'ALL' ? (
                <table className="w-full border-collapse border border-slate-300 text-left">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800 text-[11px]">
                      <th className="border border-slate-300 p-2 font-bold">Lokasi Warehouse</th>
                      <th className="border border-slate-300 p-2 font-bold text-right">Jumlah Unit</th>
                      <th className="border border-slate-300 p-2 font-bold text-right">Persentase</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 p-2 font-medium">Gudang IDMG (Indramayu Central)</td>
                      <td className="border border-slate-300 p-2 text-right font-mono font-bold">{dynamicReportData.whCounts.IDMG}</td>
                      <td className="border border-slate-300 p-2 text-right text-slate-600">
                        {dynamicReportData.outstandingCount > 0 ? ((dynamicReportData.whCounts.IDMG / dynamicReportData.outstandingCount) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 p-2 font-medium">Gudang LBCT (Lubuk Cupak)</td>
                      <td className="border border-slate-300 p-2 text-right font-mono font-bold">{dynamicReportData.whCounts.LBCT}</td>
                      <td className="border border-slate-300 p-2 text-right text-slate-600">
                        {dynamicReportData.outstandingCount > 0 ? ((dynamicReportData.whCounts.LBCT / dynamicReportData.outstandingCount) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 p-2 font-medium">Gudang SPCT (Simpang Ciawi)</td>
                      <td className="border border-slate-300 p-2 text-right font-mono font-bold">{dynamicReportData.whCounts.SPCT}</td>
                      <td className="border border-slate-300 p-2 text-right text-slate-600">
                        {dynamicReportData.outstandingCount > 0 ? ((dynamicReportData.whCounts.SPCT / dynamicReportData.outstandingCount) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                    <tr className="bg-slate-50 font-bold">
                      <td className="border border-slate-300 p-2">Total Tabung di Site</td>
                      <td className="border border-slate-300 p-2 text-right font-mono font-black">{dynamicReportData.outstandingCount}</td>
                      <td className="border border-slate-300 p-2 text-right">100%</td>
                    </tr>
                  </tbody>
                </table>
              ) : (
                <div className="border border-slate-300 rounded-xl p-3 bg-slate-50 space-y-2">
                  <div className="font-bold text-slate-800 text-[11px] uppercase border-b border-slate-200 pb-1 flex items-center justify-between">
                    <span>Rincian Gudang: {activeWarehouse}</span>
                    <span className="font-mono text-purple-700 font-bold">{dynamicReportData.fleet.length} Unit</span>
                  </div>
                  <div className="space-y-1 text-slate-600 text-[11px]">
                    <div>Nama Fasilitas: <strong className="text-slate-800">{currentWarehouseModel?.name || activeWarehouse}</strong></div>
                    <div>Supervisor Gudang: <strong className="text-slate-800">{supervisorName}</strong></div>
                    <div>Alamat / Site: {currentWarehouseModel?.address || 'Site Area PT AGM'}</div>
                    <div>PIC Kontak: {currentWarehouseModel?.phone || '-'}</div>
                    <div className="pt-1 text-[10px] text-slate-500">
                      *Seluruh tabung yang tercantum di bawah secara fisik berlokasi di {activeWarehouse}.
                    </div>
                  </div>
                </div>
              )}

              {/* Status Breakdown Table */}
              <table className="w-full border-collapse border border-slate-300 text-left">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 text-[11px]">
                    <th className="border border-slate-300 p-2 font-bold">Status Fisik &amp; Operasional</th>
                    <th className="border border-slate-300 p-2 font-bold text-right">Jumlah Unit</th>
                    <th className="border border-slate-300 p-2 font-bold text-right">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-300 p-2 font-medium">AVAILABLE (Siap Pakai / Full)</td>
                    <td className="border border-slate-300 p-2 text-right font-mono font-bold text-emerald-700">{dynamicReportData.statuses.available}</td>
                    <td className="border border-slate-300 p-2 text-[10px] text-slate-500">Rak penyimpanan tabung siap</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 p-2 font-medium">IN USE (Sedang Digunakan di Site)</td>
                    <td className="border border-slate-300 p-2 text-right font-mono font-bold text-amber-700">{dynamicReportData.statuses.inUse}</td>
                    <td className="border border-slate-300 p-2 text-[10px] text-slate-500">Unit operasional / equipment</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 p-2 font-medium">EMPTY (Kosong Siap Return)</td>
                    <td className="border border-slate-300 p-2 text-right font-mono font-bold text-slate-700">{dynamicReportData.statuses.empty}</td>
                    <td className="border border-slate-300 p-2 text-[10px] text-slate-500">Siap dikembalikan ke vendor</td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 p-2 font-medium">DAMAGED (Rusak / Karantina)</td>
                    <td className="border border-slate-300 p-2 text-right font-mono font-bold text-rose-700">{dynamicReportData.statuses.damaged}</td>
                    <td className="border border-slate-300 p-2 text-[10px] text-slate-500">Karantina / butuh perbaikan</td>
                  </tr>
                  <tr className="bg-slate-50 font-bold">
                    <td className="border border-slate-300 p-2">Total Saldo Terverifikasi</td>
                    <td className="border border-slate-300 p-2 text-right font-mono font-black">{dynamicReportData.outstandingCount}</td>
                    <td className="border border-slate-300 p-2 text-[10px] text-emerald-800 font-bold">Akurasi 100%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Itemized Table */}
          <div className="my-5">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 mb-2 flex items-center justify-between">
              <span>3. DAFTAR RINCIAN FISIK TABUNG OUTSTANDING ({dynamicReportData.fleet.length} UNIT)</span>
              <span className="text-[10px] font-normal text-slate-500 lowercase">
                *diurutkan dari durasi holding / aging terlama
              </span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-slate-300 text-[10px] text-left">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-300 p-1.5 font-bold text-center w-8">No</th>
                    <th className="border border-slate-300 p-1.5 font-bold">Nomor Tabung</th>
                    <th className="border border-slate-300 p-1.5 font-bold">Jenis Gas</th>
                    <th className="border border-slate-300 p-1.5 font-bold">Kapasitas</th>
                    <th className="border border-slate-300 p-1.5 font-bold">Lokasi Gudang &amp; Rak</th>
                    <th className="border border-slate-300 p-1.5 font-bold">Status</th>
                    <th className="border border-slate-300 p-1.5 font-bold">Holding Start</th>
                    <th className="border border-slate-300 p-1.5 font-bold text-right">Aging</th>
                    <th className="border border-slate-300 p-1.5 font-bold">PIC / Equipment Lapangan</th>
                  </tr>
                </thead>
                <tbody>
                  {dynamicReportData.fleet.map((cyl, idx) => {
                    const aging = calculateAging(cyl.holdingStartDate);
                    return (
                      <tr key={cyl.cylinderNumber} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                        <td className="border border-slate-300 p-1.5 text-center font-mono">{idx + 1}</td>
                        <td className="border border-slate-300 p-1.5 font-mono font-bold text-slate-900">
                          {cyl.cylinderNumber}
                        </td>
                        <td className="border border-slate-300 p-1.5 font-semibold">{cyl.gasType}</td>
                        <td className="border border-slate-300 p-1.5">{cyl.cylinderSize || cyl.capacity || '-'}</td>
                        <td className="border border-slate-300 p-1.5">
                          <span className="font-bold text-slate-800">{cyl.currentWarehouse}</span>
                          {cyl.currentLocationDetail && (
                            <span className="text-slate-500 block text-[9px]">{cyl.currentLocationDetail}</span>
                          )}
                        </td>
                        <td className="border border-slate-300 p-1.5 font-semibold">
                          <span
                            className={
                              cyl.currentStatus === 'IN_USE'
                                ? 'text-amber-800'
                                : cyl.currentStatus === 'TRANSFER'
                                ? 'text-blue-800'
                                : cyl.currentStatus === 'DAMAGED'
                                ? 'text-rose-800 font-bold'
                                : cyl.currentStatus === 'EMPTY'
                                ? 'text-slate-600'
                                : 'text-emerald-800 font-bold'
                            }
                          >
                            {cyl.currentStatus}
                          </span>
                        </td>
                        <td className="border border-slate-300 p-1.5 font-mono">
                          {cyl.holdingStartDate ? new Date(cyl.holdingStartDate).toLocaleDateString('id-ID') : '-'}
                        </td>
                        <td className="border border-slate-300 p-1.5 text-right font-mono font-bold">
                          <span className={aging.isOverdue ? 'text-red-700 font-black' : aging.days > 60 ? 'text-amber-700' : 'text-slate-800'}>
                            {aging.days} hari
                          </span>
                        </td>
                        <td className="border border-slate-300 p-1.5 text-slate-700 truncate max-w-[180px]">
                          {cyl.currentPIC || cyl.currentEquipment ? (
                            <span>{cyl.currentPIC || '-'} {cyl.currentEquipment ? `(${cyl.currentEquipment})` : ''}</span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {dynamicReportData.fleet.length === 0 && (
                    <tr>
                      <td colSpan={9} className="border border-slate-300 p-4 text-center text-slate-500 italic">
                        Tidak ada unit tabung outstanding untuk kriteria vendor &amp; gudang ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Statement of Truth & Legal Clause */}
          <div className="my-5 p-3 rounded-xl border border-slate-200 bg-slate-50 text-[10px] text-slate-600 leading-relaxed">
            <p>
              <strong>Klausul Pengesahan Rekonsiliasi:</strong> Formulir Berita Acara Rekonsiliasi ini disusun secara objektif dan sah berdasarkan pencatatan transaksi terverifikasi sistem terpusat (Immutable Digital Ledger). Rincian jumlah tabung diterima, tabung dikembalikan, serta sisa saldo fisik tabung yang tercantum di atas telah ditinjau dan disetujui bersama oleh Administrator Asset, Pelaksana Gudang, Supervisor Warehouse, dan Perwakilan Resmi Vendor.
            </p>
          </div>

          {/* Formal 4-Column Signatures Block: Dari Admin Sampai Supervisor Warehousenya */}
          <div className="mt-8 pt-4 border-t-2 border-slate-900 break-inside-avoid print:break-inside-avoid">
            <div className="text-[11px] font-black text-slate-800 uppercase tracking-wider mb-4 text-center">
              LEMBAR PENGESAHAN BERITA ACARA REKONSILIASI FISIK &amp; DATA TABUNG
            </div>

            <div className="grid grid-cols-4 gap-3 text-center text-xs">
              {/* 1. Admin */}
              <div className="flex flex-col justify-between border border-slate-300 rounded-xl p-3 bg-slate-50/60">
                <div>
                  <p className="font-black text-slate-800 text-[11px] uppercase">1. Dibuat Oleh:</p>
                  <p className="text-[10px] text-slate-500 font-bold mt-0.5">Admin Asset &amp; Inventory</p>
                </div>
                <div className="my-9">
                  <span className="text-[9px] text-slate-400 italic">[ Tanda Tangan &amp; Paraf ]</span>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1 font-bold text-slate-900 text-xs truncate" title={adminName}>
                    {adminName || 'Admin Inventory'}
                  </div>
                  <p className="text-[10px] text-slate-600 truncate">{adminTitle}</p>
                  <p className="text-[9px] text-slate-400 font-mono mt-0.5">Tgl: {customDocDate}</p>
                </div>
              </div>

              {/* 2. Storeman */}
              <div className="flex flex-col justify-between border border-slate-300 rounded-xl p-3 bg-slate-50/60">
                <div>
                  <p className="font-black text-slate-800 text-[11px] uppercase">2. Diperiksa Fisik:</p>
                  <p className="text-[10px] text-slate-500 font-bold mt-0.5">Storeman / Pelaksana Gudang</p>
                </div>
                <div className="my-9">
                  <span className="text-[9px] text-slate-400 italic">[ Tanda Tangan Lapangan ]</span>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1 font-bold text-slate-900 text-xs truncate" title={storemanName}>
                    {storemanName || 'Storeman Gudang'}
                  </div>
                  <p className="text-[10px] text-slate-600 truncate">{storemanTitle}</p>
                  <p className="text-[9px] text-slate-400 font-mono mt-0.5">Tgl: {customDocDate}</p>
                </div>
              </div>

              {/* 3. Supervisor Warehouse */}
              <div className="flex flex-col justify-between border-2 border-purple-400 rounded-xl p-3 bg-purple-50/40">
                <div>
                  <p className="font-black text-purple-900 text-[11px] uppercase">3. Disetujui Oleh:</p>
                  <p className="text-[10px] text-purple-700 font-bold mt-0.5">
                    Supervisor Warehouse ({activeWarehouse === 'ALL' ? 'Multi-Site' : activeWarehouse})
                  </p>
                </div>
                <div className="my-9">
                  <span className="text-[9px] text-purple-500 italic">[ Tanda Tangan &amp; Cap Approval ]</span>
                </div>
                <div>
                  <div className="border-t border-purple-400 pt-1 font-black text-slate-900 text-xs truncate" title={supervisorName}>
                    {supervisorName || 'Supervisor Warehouse'}
                  </div>
                  <p className="text-[10px] text-slate-600 truncate">{supervisorTitle}</p>
                  <p className="text-[9px] text-slate-400 font-mono mt-0.5">Tgl: {customDocDate}</p>
                </div>
              </div>

              {/* 4. Vendor Representative */}
              <div className="flex flex-col justify-between border border-slate-300 rounded-xl p-3 bg-slate-50/60">
                <div>
                  <p className="font-black text-slate-800 text-[11px] uppercase">4. Dikonfirmasi Oleh:</p>
                  <p className="text-[10px] text-slate-500 font-bold mt-0.5">Perwakilan Resmi Vendor</p>
                </div>
                <div className="my-9">
                  <span className="text-[9px] text-slate-400 italic">[ Tanda Tangan &amp; Stempel Vendor ]</span>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1 font-bold text-slate-900 text-xs truncate" title={vendorRepName}>
                    {vendorRepName || 'Perwakilan Vendor'}
                  </div>
                  <p className="text-[10px] text-slate-600 truncate">{activeVendorDisplayName}</p>
                  <p className="text-[9px] text-slate-400 font-mono mt-0.5">Tgl: {customDocDate}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
