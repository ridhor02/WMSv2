import React, { useState, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Cylinder,
  TransferRecord,
  VendorModel,
  Transaction,
  Warehouse,
  UserProfile,
  WarehouseModel,
  getCylinderAging,
  isCylinderReturnedToVendor,
  isValidForStockOnHand,
} from '../types';
import { getVendorName } from '../utils/vendorUtils';
import {
  FileText,
  Download,
  Filter,
  Printer,
  FileSpreadsheet,
  Calendar,
  Layers,
  ArrowRightLeft,
  Truck,
  AlertTriangle,
  CheckCircle2,
  Search,
  RefreshCw,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { exportMasterWorkbook } from '../services/excelExportService';

interface ReportsPageProps {
  cylinders: Cylinder[];
  transfers: TransferRecord[];
  vendors: VendorModel[];
  transactions?: Transaction[];
  warehouses: Warehouse[];
  warehousesModel?: WarehouseModel[];
  selectedWarehouse: Warehouse | 'ALL';
  userProfile?: UserProfile | null;
}

type ReportType =
  | 'STOCK_ON_HAND'
  | 'VENDOR_RECONCILIATION'
  | 'CYLINDER_MOVEMENT'
  | 'AGING_REPORT'
  | 'CYLINDER_HISTORY'
  | 'TRANSFER_REPORT'
  | 'DAMAGED_CYLINDER'
  | 'EMPTY_CYLINDER';

export const ReportsPage: React.FC<ReportsPageProps> = ({
  cylinders,
  transfers,
  vendors,
  transactions = [],
  warehouses,
  selectedWarehouse,
  userProfile,
}) => {
  const { currentRole, userProfile: authUserProfile } = useAuth();
  const profileToUse = userProfile || authUserProfile;
  const isStoreman = currentRole === 'STOREMAN';
  const assignedWh = profileToUse?.assignedWarehouse && profileToUse.assignedWarehouse !== 'ALL'
    ? profileToUse.assignedWarehouse
    : selectedWarehouse;

  const [reportType, setReportType] = useState<ReportType>('STOCK_ON_HAND');

  // Filters
  const [filterWarehouse, setFilterWarehouse] = useState<string>(assignedWh);
  const [filterVendor, setFilterVendor] = useState<string>('ALL');
  const [filterGasType, setFilterGasType] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [agingCategoryFilter, setAgingCategoryFilter] = useState<string>('ALL');

  // Interactive physical counts for Vendor Reconciliation UI
  const [physicalData, setPhysicalData] = useState<Record<string, { count: string; condition: string; remarks: string }>>({});

  // UI state
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reportTitles: Record<ReportType, string> = {
    STOCK_ON_HAND: 'Stock On Hand Report & Valuation',
    VENDOR_RECONCILIATION: 'Vendor Reconciliation Report & Physical Check',
    CYLINDER_MOVEMENT: 'Cylinder Movement & Transaction Log',
    AGING_REPORT: 'Cylinder Aging & Duration Analysis (>90d)',
    CYLINDER_HISTORY: 'Cylinder Event History & Audit Log',
    TRANSFER_REPORT: 'Inter-Warehouse Transfer Audit Report',
    DAMAGED_CYLINDER: 'Damaged & Inspection Cylinder Report',
    EMPTY_CYLINDER: 'Empty Cylinder Monitoring Report (Non-Stock On Hand)',
  };

  const reportIds: Record<ReportType, string> = {
    STOCK_ON_HAND: 'RPT-SOH-001',
    VENDOR_RECONCILIATION: 'RPT-VR-002',
    CYLINDER_MOVEMENT: 'RPT-MOV-003',
    AGING_REPORT: 'RPT-AG-004',
    CYLINDER_HISTORY: 'RPT-HIS-005',
    TRANSFER_REPORT: 'RPT-TRF-006',
    DAMAGED_CYLINDER: 'RPT-DMG-007',
    EMPTY_CYLINDER: 'RPT-EMP-008',
  };

  // Base filtered cylinders (excluding RETURNED_TO_VENDOR for warehouse stock and reconciliation unless specified)
  const baseFilteredCylinders = useMemo(() => {
    return cylinders.filter((c) => {
      if (isCylinderReturnedToVendor(c)) return false;
      if (reportType === 'STOCK_ON_HAND' && !isValidForStockOnHand(c)) return false;

      const status = (c.status || c.currentStatus || '').toUpperCase();
      const activeWhFilter = isStoreman && assignedWh && assignedWh !== 'ALL' ? assignedWh : filterWarehouse;
      if (activeWhFilter !== 'ALL' && c.currentWarehouse !== activeWhFilter) return false;
      if (filterVendor !== 'ALL' && c.vendorId !== filterVendor && c.vendorName !== filterVendor) return false;
      if (filterGasType !== 'ALL' && c.gasType !== filterGasType) return false;
      if (filterStatus !== 'ALL' && status !== filterStatus) return false;

      const aging = getCylinderAging(c);
      if (agingCategoryFilter !== 'ALL' && aging.category !== agingCategoryFilter) return false;

      if (dateFrom || dateTo) {
        const itemDate = new Date(c.holdingStartDate || c.createdAt || '');
        if (dateFrom && itemDate < new Date(dateFrom)) return false;
        if (dateTo && itemDate > new Date(dateTo + 'T23:59:59')) return false;
      }

      if (
        searchKeyword.trim() &&
        !(c.id || c.cylinderNumber || '').toLowerCase().includes(searchKeyword.toLowerCase()) &&
        !c.gasType.toLowerCase().includes(searchKeyword.toLowerCase()) &&
        !(c.vendorName || '').toLowerCase().includes(searchKeyword.toLowerCase())
      )
        return false;

      return true;
    });
  }, [cylinders, filterWarehouse, filterVendor, filterGasType, filterStatus, agingCategoryFilter, dateFrom, dateTo, searchKeyword]);

  // Report-specific datasets
  const reportDatasets = useMemo(() => {
    switch (reportType) {
      case 'STOCK_ON_HAND':
        return baseFilteredCylinders.filter(c => (c.status || c.currentStatus) !== 'VENDOR');
      case 'VENDOR_RECONCILIATION':
        return baseFilteredCylinders.filter(c => (c.status || c.currentStatus) === 'VENDOR' || c.vendorId || c.vendorName);
      case 'AGING_REPORT':
        return baseFilteredCylinders.filter(c => getCylinderAging(c).days > 90);
      case 'DAMAGED_CYLINDER':
        return baseFilteredCylinders.filter(c => {
          const st = (c.status || c.currentStatus || '').toUpperCase();
          return st === 'DAMAGED' || st === 'INSPECTION' || st === 'REPAIR';
        });
      case 'EMPTY_CYLINDER':
        return baseFilteredCylinders.filter(c => {
          const st = (c.status || c.currentStatus || '').toUpperCase();
          return st === 'EMPTY';
        });
      default:
        return baseFilteredCylinders;
    }
  }, [reportType, baseFilteredCylinders]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (dateFrom || dateTo) {
        const tDate = new Date(t.transactionDate || t.timestamp || '');
        if (dateFrom && tDate < new Date(dateFrom)) return false;
        if (dateTo && tDate > new Date(dateTo + 'T23:59:59')) return false;
      }
      if (
        searchKeyword.trim() &&
        !(t.cylinderNumber || '').toLowerCase().includes(searchKeyword.toLowerCase()) &&
        !(t.documentNumber || t.deliveryNoteNumber || '').toLowerCase().includes(searchKeyword.toLowerCase())
      )
        return false;
      return true;
    });
  }, [transactions, dateFrom, dateTo, searchKeyword]);

  const filteredTransfers = useMemo(() => {
    return transfers.filter((tr) => {
      const status = (tr.status || '').toUpperCase();
      if (status.includes('RETURN') || status.includes('VENDOR')) return false;
      const activeWhFilter = isStoreman && assignedWh && assignedWh !== 'ALL' ? assignedWh : filterWarehouse;
      if (activeWhFilter !== 'ALL' && tr.sourceWarehouse !== activeWhFilter && tr.destinationWarehouse !== activeWhFilter)
        return false;
      if (dateFrom || dateTo) {
        const trDate = new Date(tr.transferDate || '');
        if (dateFrom && trDate < new Date(dateFrom)) return false;
        if (dateTo && trDate > new Date(dateTo + 'T23:59:59')) return false;
      }
      return true;
    });
  }, [transfers, filterWarehouse, dateFrom, dateTo]);

  // Summary Metrics
  const summaryMetrics = useMemo(() => {
    const totalRecords = reportDatasets.length;
    const available = baseFilteredCylinders.filter((c) => (c.status || c.currentStatus) === 'AVAILABLE').length;
    const inUse = baseFilteredCylinders.filter((c) => (c.status || c.currentStatus) === 'IN_USE').length;
    const atVendor = baseFilteredCylinders.filter((c) => (c.status || c.currentStatus) === 'VENDOR').length;
    const damaged = baseFilteredCylinders.filter((c) => (c.status || c.currentStatus) === 'DAMAGED').length;
    const overdue90 = baseFilteredCylinders.filter((c) => getCylinderAging(c).days > 90).length;

    return { totalRecords, available, inUse, atVendor, damaged, overdue90 };
  }, [baseFilteredCylinders, reportDatasets]);

  const generatedByName = userProfile?.displayName || userProfile?.email || 'System Administrator';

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

  const formattedTimestamp = formatDateTimeIndo(new Date().toISOString());

  const showToastMsg = (msg: string, isError = false) => {
    if (isError) {
      setErrorMessage(msg);
      setTimeout(() => setErrorMessage(null), 4000);
    } else {
      setSuccessMessage(msg);
      setTimeout(() => setSuccessMessage(null), 4000);
    }
  };

  // 1. EXCEL EXPORT (.xlsx) with SheetJS tailored per report type
  const handleExportMasterAll = () => {
    try {
      setIsExporting(true);
      const currentDateStr = new Date().toISOString().slice(0, 10);

      // Sheet 1: Stock On Hand
      const sohData = cylinders.filter(c => !isCylinderReturnedToVendor(c) && isValidForStockOnHand(c) && (c.status || c.currentStatus) !== 'VENDOR').map((c, idx) => {
        const aging = getCylinderAging(c);
        return [
          idx + 1,
          c.id || c.cylinderNumber,
          c.barcode || '-',
          c.serialNumber || c.snNumber || '-',
          c.gasType,
          c.cylinderSize || c.capacity || '-',
          c.currentWarehouse || '-',
          c.status || c.currentStatus,
          getVendorName(c.vendorId, c.vendorName, vendors),
          formatDateIndo(c.holdingStartDate),
          `${aging.days} hari`,
          formatDateIndo(c.lastMovementDate || c.updatedAt),
        ];
      });

      // Sheet 2: Vendor Reconciliation
      const vendorData = cylinders.filter(c => !isCylinderReturnedToVendor(c) && ((c.status || c.currentStatus) === 'VENDOR' || c.vendorId || c.vendorName)).map((c, idx) => {
        const aging = getCylinderAging(c);
        const vObj = vendors.find(v => v.vendorId === c.vendorId || v.vendorName === c.vendorName);
        return [
          idx + 1,
          vObj?.vendorCode || c.vendorId || '-',
          c.vendorName || vObj?.vendorName || '-',
          c.id || c.cylinderNumber,
          c.gasType,
          c.cylinderSize || c.capacity || '-',
          c.currentWarehouse || '-',
          c.status || c.currentStatus,
          1,
          formatDateIndo(c.holdingStartDate),
          `${aging.days} hari`,
          formatDateIndo(new Date().toISOString()),
          generatedByName,
        ];
      });

      // Sheet 3: Cylinder Movement
      const movementData = transactions.map((t, idx) => [
        idx + 1,
        formatDateTimeIndo(t.transactionDate || t.timestamp),
        t.transactionType,
        t.cylinderNumber,
        t.sourceWarehouse || t.fromWarehouse || '-',
        t.destinationWarehouse || t.toWarehouse || '-',
        t.vendorName || t.vendorId || t.PIC || '-',
        t.previousStatus || '-',
        t.newStatus || (t as any).status || '-',
        t.documentNumber || t.deliveryNoteNumber || '-',
        t.createdBy || '-',
        t.notes || '-',
      ]);

      // Sheet 4: Aging Analysis (>90d)
      const agingData = cylinders.filter(c => !isCylinderReturnedToVendor(c) && getCylinderAging(c).days > 90).map((c, idx) => {
        const aging = getCylinderAging(c);
        return [
          idx + 1,
          c.id || c.cylinderNumber,
          getVendorName(c.vendorId, c.vendorName, vendors),
          c.gasType,
          c.cylinderSize || c.capacity || '-',
          c.currentWarehouse || '-',
          formatDateIndo(c.holdingStartDate),
          `${aging.days} hari`,
          aging.category,
          c.status || c.currentStatus,
          aging.days > 120 ? 'Segera Tarik / RTV' : 'Inspeksi Berkala',
        ];
      });

      // Sheet 5: Transfers
      const transferData = transfers.map((tr, idx) => [
        idx + 1,
        formatDateIndo(tr.transferDate),
        tr.documentNumber,
        tr.cylinderNumber,
        tr.sourceWarehouse,
        tr.destinationWarehouse,
        tr.status,
        formatDateIndo((tr as any).dispatchedAt || tr.transferDate),
        formatDateIndo(tr.receivedAt),
        tr.sender || '-',
        tr.receiver || '-',
        tr.notes || '-',
      ]);

      // Sheet 6: Damaged Cylinders
      const damagedData = cylinders.filter(c => {
        const st = (c.status || c.currentStatus || '').toUpperCase();
        return st === 'DAMAGED' || st === 'INSPECTION' || st === 'REPAIR';
      }).map((c, idx) => [
        idx + 1,
        c.id || c.cylinderNumber,
        c.gasType,
        c.cylinderSize || c.capacity || '-',
        c.currentWarehouse || '-',
        c.status || c.currentStatus,
        (c as any).damageType || 'Kerusakan Fisik',
        formatDateIndo((c as any).damagedDate || c.updatedAt),
        (c as any).actionRequired || 'Perbaikan / RTV',
      ]);

      exportMasterWorkbook({
        filename: `Master_All_Processes_And_Transactions_${currentDateStr}.xlsx`,
        sheets: [
          {
            sheetName: 'Stock On Hand',
            title: 'LAPORAN STOCK ON HAND',
            headers: ['No', 'Cylinder Number', 'Barcode', 'Serial Number', 'Gas Type', 'Size', 'Warehouse', 'Status', 'Vendor', 'Holding Start', 'Aging Days', 'Last Movement'],
            data: sohData,
          },
          {
            sheetName: 'Vendor Reconciliation',
            title: 'LAPORAN REKONSILIASI VENDOR',
            headers: ['No', 'Vendor Code', 'Vendor Name', 'Cylinder Number', 'Gas Type', 'Size', 'Warehouse', 'System Status', 'System Qty', 'Holding Start', 'Aging Days', 'Check Date', 'Checked By'],
            data: vendorData,
          },
          {
            sheetName: 'Cylinder Movement',
            title: 'LAPORAN PERGERAKAN & TRANSAKSI TABUNG',
            headers: ['No', 'Date/Time', 'Type', 'Cylinder #', 'From', 'To', 'Vendor/User', 'Prev Status', 'New Status', 'Doc #', 'User', 'Remarks'],
            data: movementData,
          },
          {
            sheetName: 'Aging Report (>90d)',
            title: 'LAPORAN AGING TABUNG (>90 HARI)',
            headers: ['No', 'Cylinder #', 'Vendor', 'Gas Type', 'Size', 'Warehouse', 'Holding Start', 'Aging Days', 'Category', 'Status', 'Action Required'],
            data: agingData,
          },
          {
            sheetName: 'Inter-Warehouse Transfers',
            title: 'LAPORAN TRANSFER ANTAR WAREHOUSE',
            headers: ['No', 'Transfer Date', 'Doc Number', 'Cylinder #', 'Source', 'Destination', 'Status', 'Dispatch Date', 'Receive Date', 'Sender', 'Receiver', 'Remarks'],
            data: transferData,
          },
          {
            sheetName: 'Damaged & Inspection',
            title: 'LAPORAN TABUNG RUSAK & INSPEKSI',
            headers: ['No', 'Cylinder #', 'Gas Type', 'Size', 'Warehouse', 'Status', 'Damage Type', 'Report Date', 'Action Required'],
            data: damagedData,
          },
        ],
      });

      showToastMsg('Berhasil mengunduh Master Workbook Excel berisi seluruh proses & transaksi!');
    } catch (err: any) {
      console.error(err);
      showToastMsg(`Gagal export Master Excel: ${err?.message || 'Unknown error'}`, true);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = () => {
    try {
      setIsExporting(true);
      const wb = XLSX.utils.book_new();
      const currentDateStr = new Date().toISOString().slice(0, 10);

      if (reportType === 'STOCK_ON_HAND') {
        const summaryData = [
          ['CYLINDER INVENTORY & TRACKING SYSTEM'],
          [reportTitles.STOCK_ON_HAND],
          ['Report ID:', reportIds.STOCK_ON_HAND],
          ['Generated At:', formattedTimestamp],
          ['Generated By:', generatedByName],
          ['Filters Applied:', `Warehouse: ${filterWarehouse}, Vendor: ${filterVendor}, Gas: ${filterGasType}, Status: ${filterStatus}`],
          [],
          ['METRIC', 'COUNT'],
          ['Total Stock Records', reportDatasets.length],
          ['Available Stock', summaryMetrics.available],
          ['In Use', summaryMetrics.inUse],
          ['Damaged / Inspection', summaryMetrics.damaged],
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryData), 'Summary');

        const rows = reportDatasets.map((c, idx) => {
          const aging = getCylinderAging(c);
          return {
            No: idx + 1,
            'Cylinder Number': c.id || c.cylinderNumber,
            'Barcode': c.barcode || '-',
            'Serial Number': c.serialNumber || c.snNumber || '-',
            'Gas Type': c.gasType,
            Size: c.cylinderSize || c.capacity || '-',
            Warehouse: c.currentWarehouse || '-',
            Status: c.status || c.currentStatus,
            Vendor: getVendorName(c.vendorId, c.vendorName, vendors),
            'Holding Start': formatDateIndo(c.holdingStartDate),
            'Aging Days': `${aging.days} hari`,
            'Last Movement': formatDateIndo(c.lastMovementDate || c.updatedAt),
          };
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Stock On Hand');
        XLSX.writeFile(wb, `Stock_On_Hand_Report_${currentDateStr}.xlsx`);
      } else if (reportType === 'VENDOR_RECONCILIATION') {
        const rows = reportDatasets.map((c, idx) => {
          const aging = getCylinderAging(c);
          const pData = physicalData[c.id || c.cylinderNumber] || { count: '', condition: '', remarks: '' };
          const pCountNum = pData.count !== '' ? Number(pData.count) : null;
          const sysQty = 1;
          const variance = pCountNum !== null ? pCountNum - sysQty : '-';
          let reconStatus = 'NOT COUNTED';
          if (pCountNum !== null) {
            if (pCountNum === sysQty) reconStatus = 'MATCH';
            else if (pCountNum < sysQty) reconStatus = 'SHORTAGE';
            else reconStatus = 'SURPLUS';
          }
          const vObj = vendors.find(v => v.vendorId === c.vendorId || v.vendorName === c.vendorName);

          return {
            No: idx + 1,
            'Vendor Code': vObj?.vendorCode || c.vendorId || '-',
            'Vendor Name': c.vendorName || vObj?.vendorName || '-',
            'Cylinder Number': c.id || c.cylinderNumber,
            'Gas Type': c.gasType,
            Size: c.cylinderSize || c.capacity || '-',
            Warehouse: c.currentWarehouse || '-',
            'System Status': c.status || c.currentStatus,
            'System Quantity': sysQty,
            'System Holding Start': formatDateIndo(c.holdingStartDate),
            'System Aging Days': `${aging.days} hari`,
            'Physical Count': pData.count,
            'Physical Condition': pData.condition || 'GOOD',
            'Physical Location': c.currentWarehouse || '-',
            'Physical Check Date': formatDateIndo(new Date().toISOString()),
            'Checked By': generatedByName,
            'Manual Remarks': pData.remarks || '-',
            'Variance': variance,
            'Reconciliation Status': reconStatus,
            'Follow-up Action': reconStatus === 'SHORTAGE' ? 'Investigasi Kehilangan / RTV' : reconStatus === 'SURPLUS' ? 'Catat Penyesuaian Stok' : 'Sesuai',
          };
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Vendor Reconciliation');
        XLSX.writeFile(wb, `Vendor_Reconciliation_Report_${currentDateStr}.xlsx`);
      } else if (reportType === 'CYLINDER_MOVEMENT') {
        const rows = filteredTransactions.map((t, idx) => ({
          No: idx + 1,
          'Transaction Date/Time': formatDateTimeIndo(t.transactionDate || t.timestamp),
          'Cylinder Number': t.cylinderNumber,
          'Transaction Type': t.transactionType,
          'Source Warehouse': t.sourceWarehouse || t.fromWarehouse || '-',
          'Destination Warehouse': t.destinationWarehouse || t.toWarehouse || '-',
          'Vendor / User': t.vendorName || t.vendorId || t.PIC || t.usedBy || '-',
          'Previous Status': t.previousStatus || '-',
          'New Status': t.newStatus || (t as any).status || '-',
          'Document Number': t.documentNumber || t.deliveryNoteNumber || '-',
          'Performed By': t.createdBy || '-',
          Remarks: t.notes || (t as any).remarks || '-',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Cylinder Movement');
        XLSX.writeFile(wb, `Cylinder_Movement_Report_${currentDateStr}.xlsx`);
      } else if (reportType === 'AGING_REPORT') {
        const rows = reportDatasets.map((c, idx) => {
          const aging = getCylinderAging(c);
          return {
            No: idx + 1,
            'Cylinder Number': c.id || c.cylinderNumber,
            Vendor: getVendorName(c.vendorId, c.vendorName, vendors),
            'Gas Type': c.gasType,
            Size: c.cylinderSize || c.capacity || '-',
            Warehouse: c.currentWarehouse || '-',
            'Holding Start': formatDateIndo(c.holdingStartDate),
            'Aging Days': `${aging.days} hari`,
            'Aging Category': aging.category,
            'Current Status': c.status || c.currentStatus,
            'Last Movement': formatDateIndo(c.lastMovementDate || c.updatedAt),
            'Recommended Action': aging.days > 120 ? 'Segera Tarik / RTV ke Vendor' : 'Inspeksi Berkala',
          };
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Aging Analysis (>90d)');
        XLSX.writeFile(wb, `Aging_Analysis_Report_${currentDateStr}.xlsx`);
      } else if (reportType === 'TRANSFER_REPORT') {
        const rows = filteredTransfers.map((tr, idx) => ({
          No: idx + 1,
          'Transfer Date': formatDateIndo(tr.transferDate),
          'Transfer Document Number': tr.documentNumber,
          'Cylinder Number': tr.cylinderNumber,
          'Source Warehouse': tr.sourceWarehouse,
          'Destination Warehouse': tr.destinationWarehouse,
          'Transfer Status': tr.status,
          'Dispatch Date': formatDateIndo((tr as any).dispatchedAt || tr.transferDate),
          'Received Date': formatDateIndo(tr.receivedAt),
          'Dispatched By': tr.sender || '-',
          'Received By': tr.receiver || '-',
          Remarks: tr.notes || '-',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Inter-Warehouse Transfer');
        XLSX.writeFile(wb, `Inter_Warehouse_Transfer_Report_${currentDateStr}.xlsx`);
      } else if (reportType === 'CYLINDER_HISTORY') {
        const rows = filteredTransactions.map((t, idx) => ({
          No: idx + 1,
          Timestamp: formatDateTimeIndo(t.transactionDate || t.timestamp),
          'Event Type': t.transactionType,
          'Entity Type': 'Cylinder',
          'Entity ID': t.cylinderNumber,
          Action: t.transactionType,
          'Previous Value': t.previousStatus || '-',
          'New Value': t.newStatus || (t as any).status || '-',
          'Performed By': t.createdBy || '-',
          'Reference / Doc Number': t.documentNumber || t.deliveryNoteNumber || '-',
          Remarks: t.notes || '-',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Event History Log');
        XLSX.writeFile(wb, `Event_History_Log_${currentDateStr}.xlsx`);
      } else if (reportType === 'DAMAGED_CYLINDER') {
        const rows = reportDatasets.map((c, idx) => ({
          No: idx + 1,
          'Cylinder Number': c.id || c.cylinderNumber,
          'Gas Type': c.gasType,
          Size: c.cylinderSize || c.capacity || '-',
          Warehouse: c.currentWarehouse || '-',
          'Current Status': c.status || c.currentStatus,
          'Damage / Inspection Type': (c as any).damageType || (c as any).inspectionType || 'Kerusakan Fisik / Korosi',
          'Report Date': formatDateIndo((c as any).damagedDate || c.updatedAt),
          'Reported By': (c as any).damagedBy || generatedByName,
          'Inspection Result': (c as any).inspectionResult || 'Perlu Perbaikan / Uji Tekan',
          'Action Required': (c as any).actionRequired || 'Kirim ke Bengkel Perbaikan / RTV',
          'Resolution Date': formatDateIndo((c as any).resolutionDate) || '-',
          Remarks: c.notes || (c as any).damageDescription || '-',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Damaged & Inspection');
        XLSX.writeFile(wb, `Damaged_Inspection_Report_${currentDateStr}.xlsx`);
      } else if (reportType === 'EMPTY_CYLINDER') {
        const rows = reportDatasets.map((c, idx) => ({
          No: idx + 1,
          'Cylinder Number': c.id || c.cylinderNumber,
          'Gas Type': c.gasType,
          Size: c.cylinderSize || c.capacity || '-',
          Warehouse: c.currentWarehouse || '-',
          Vendor: getVendorName(c.vendorId, c.vendorName, vendors),
          'Current Status': c.status || c.currentStatus,
          'Stock Status': 'Non Stock On Hand (Empty)',
          'Holding Start': formatDateIndo(c.holdingStartDate),
          'Last Movement': formatDateIndo(c.lastMovementDate || c.updatedAt),
          Remarks: c.notes || '-',
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Empty Cylinders');
        XLSX.writeFile(wb, `Empty_Cylinder_Monitoring_Report_${currentDateStr}.xlsx`);
      }

      showToastMsg('Berhasil mengunduh laporan Excel (.xlsx)');
    } catch (err: any) {
      console.error(err);
      showToastMsg(`Gagal export Excel: ${err?.message || 'Unknown error'}`, true);
    } finally {
      setIsExporting(false);
    }
  };

  // 2. PDF EXPORT with jsPDF + AutoTable tailored per report type
  const handleExportPDF = () => {
    try {
      setIsExporting(true);
      const isLandscape = reportType === 'VENDOR_RECONCILIATION' || reportType === 'CYLINDER_MOVEMENT' || reportType === 'TRANSFER_REPORT' || reportType === 'DAMAGED_CYLINDER';
      const doc = new jsPDF({ orientation: isLandscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = isLandscape ? 297 : 210;
      const currentDateStr = new Date().toISOString().slice(0, 10);

      // Header Banner
      doc.setFillColor(37, 99, 235);
      doc.rect(0, 0, pageWidth, 28, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text('CYLINDER INVENTORY & TRACKING SYSTEM', 14, 11);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(reportTitles[reportType], 14, 20);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`REF: ${reportIds[reportType]}`, pageWidth - 14, 15, { align: 'right' });

      // Metadata section
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(8.5);

      const metaY = 36;
      doc.setFont('helvetica', 'bold');
      doc.text('Generated At:', 14, metaY);
      doc.setFont('helvetica', 'normal');
      doc.text(formattedTimestamp, 42, metaY);

      doc.setFont('helvetica', 'bold');
      doc.text('Generated By:', 14, metaY + 6);
      doc.setFont('helvetica', 'normal');
      doc.text(generatedByName, 42, metaY + 6);

      doc.setFont('helvetica', 'bold');
      doc.text('Active Filters:', pageWidth - 110, metaY);
      doc.setFont('helvetica', 'normal');
      doc.text(`Warehouse: ${filterWarehouse} | Gas: ${filterGasType} | Status: ${filterStatus}`, pageWidth - 82, metaY);

      doc.setFont('helvetica', 'bold');
      doc.text('Total Records:', pageWidth - 110, metaY + 6);
      doc.setFont('helvetica', 'normal');
      doc.text(`${reportType === 'CYLINDER_MOVEMENT' ? filteredTransactions.length : reportType === 'TRANSFER_REPORT' ? filteredTransfers.length : reportDatasets.length} items`, pageWidth - 82, metaY + 6);

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(14, metaY + 11, pageWidth - 14, metaY + 11);

      // Table Setup per report type
      let tableHeaders: string[] = [];
      let tableData: any[][] = [];

      if (reportType === 'STOCK_ON_HAND') {
        tableHeaders = ['No', 'Cylinder #', 'Barcode', 'Serial #', 'Gas Type', 'Size', 'Warehouse', 'Status', 'Vendor', 'Holding Start', 'Aging', 'Last Movement'];
        tableData = reportDatasets.map((c, idx) => {
          const aging = getCylinderAging(c);
          return [
            idx + 1,
            c.id || c.cylinderNumber,
            c.barcode || '-',
            c.serialNumber || c.snNumber || '-',
            c.gasType,
            c.cylinderSize || c.capacity || '-',
            c.currentWarehouse || '-',
            c.status || c.currentStatus,
            getVendorName(c.vendorId, c.vendorName, vendors),
            formatDateIndo(c.holdingStartDate),
            `${aging.days} hari`,
            formatDateIndo(c.lastMovementDate || c.updatedAt),
          ];
        });
      } else if (reportType === 'VENDOR_RECONCILIATION') {
        tableHeaders = ['No', 'Vendor', 'Cylinder #', 'Gas', 'Sys Status', 'Sys Aging', 'Phys Count', 'Condition', 'Variance', 'Status', 'Remarks'];
        tableData = reportDatasets.map((c, idx) => {
          const aging = getCylinderAging(c);
          const pData = physicalData[c.id || c.cylinderNumber] || { count: '', condition: 'GOOD', remarks: '' };
          const pCountNum = pData.count !== '' ? Number(pData.count) : null;
          const variance = pCountNum !== null ? pCountNum - 1 : '-';
          let reconStatus = 'NOT COUNTED';
          if (pCountNum !== null) {
            if (pCountNum === 1) reconStatus = 'MATCH';
            else if (pCountNum < 1) reconStatus = 'SHORTAGE';
            else reconStatus = 'SURPLUS';
          }
          return [
            idx + 1,
            getVendorName(c.vendorId, c.vendorName, vendors),
            c.id || c.cylinderNumber,
            c.gasType,
            c.status || c.currentStatus,
            `${aging.days} hari`,
            pData.count !== '' ? pData.count : '[   ]',
            pData.condition || 'GOOD',
            variance,
            reconStatus,
            pData.remarks || '-',
          ];
        });
      } else if (reportType === 'CYLINDER_MOVEMENT') {
        tableHeaders = ['No', 'Date/Time', 'Type', 'Cylinder #', 'From', 'To', 'Vendor/User', 'Prev Status', 'New Status', 'Doc #', 'User'];
        tableData = filteredTransactions.map((t, idx) => [
          idx + 1,
          formatDateTimeIndo(t.transactionDate || t.timestamp),
          t.transactionType,
          t.cylinderNumber,
          t.sourceWarehouse || t.fromWarehouse || '-',
          t.destinationWarehouse || t.toWarehouse || '-',
          t.vendorName || t.vendorId || t.PIC || '-',
          t.previousStatus || '-',
          t.newStatus || (t as any).status || '-',
          t.documentNumber || t.deliveryNoteNumber || '-',
          t.createdBy || '-',
        ]);
      } else if (reportType === 'AGING_REPORT') {
        tableHeaders = ['No', 'Cylinder #', 'Vendor', 'Gas Type', 'Size', 'Warehouse', 'Holding Start', 'Aging Days', 'Category', 'Status', 'Action'];
        tableData = reportDatasets.map((c, idx) => {
          const aging = getCylinderAging(c);
          return [
            idx + 1,
            c.id || c.cylinderNumber,
            getVendorName(c.vendorId, c.vendorName, vendors),
            c.gasType,
            c.cylinderSize || c.capacity || '-',
            c.currentWarehouse || '-',
            formatDateIndo(c.holdingStartDate),
            `${aging.days} hari`,
            aging.category,
            c.status || c.currentStatus,
            aging.days > 120 ? 'Tarik / RTV' : 'Inspeksi',
          ];
        });
      } else if (reportType === 'TRANSFER_REPORT') {
        tableHeaders = ['No', 'Transfer Date', 'Doc Number', 'Cylinder #', 'Source', 'Destination', 'Status', 'Dispatch', 'Receive', 'Sender', 'Receiver'];
        tableData = filteredTransfers.map((tr, idx) => [
          idx + 1,
          formatDateIndo(tr.transferDate),
          tr.documentNumber,
          tr.cylinderNumber,
          tr.sourceWarehouse,
          tr.destinationWarehouse,
          tr.status,
          formatDateIndo((tr as any).dispatchedAt || tr.transferDate),
          formatDateIndo(tr.receivedAt),
          tr.sender || '-',
          tr.receiver || '-',
        ]);
      } else if (reportType === 'CYLINDER_HISTORY') {
        tableHeaders = ['No', 'Timestamp', 'Event Type', 'Entity ID', 'Action', 'Prev Value', 'New Value', 'Performed By', 'Ref / Doc'];
        tableData = filteredTransactions.map((t, idx) => [
          idx + 1,
          formatDateTimeIndo(t.transactionDate || t.timestamp),
          t.transactionType,
          t.cylinderNumber,
          t.transactionType,
          t.previousStatus || '-',
          t.newStatus || (t as any).status || '-',
          t.createdBy || '-',
          t.documentNumber || '-',
        ]);
      } else if (reportType === 'DAMAGED_CYLINDER') {
        tableHeaders = ['No', 'Cylinder #', 'Gas Type', 'Size', 'Warehouse', 'Status', 'Damage Type', 'Report Date', 'Action Required', 'Remarks'];
        tableData = reportDatasets.map((c, idx) => [
          idx + 1,
          c.id || c.cylinderNumber,
          c.gasType,
          c.cylinderSize || c.capacity || '-',
          c.currentWarehouse || '-',
          c.status || c.currentStatus,
          (c as any).damageType || 'Kerusakan Fisik',
          formatDateIndo((c as any).damagedDate || c.updatedAt),
          (c as any).actionRequired || 'Perbaikan / RTV',
          c.notes || '-',
        ]);
      } else if (reportType === 'EMPTY_CYLINDER') {
        tableHeaders = ['No', 'Cylinder #', 'Gas Type', 'Size', 'Warehouse', 'Vendor', 'Status', 'Stock Status', 'Holding Start', 'Remarks'];
        tableData = reportDatasets.map((c, idx) => [
          idx + 1,
          c.id || c.cylinderNumber,
          c.gasType,
          c.cylinderSize || c.capacity || '-',
          c.currentWarehouse || '-',
          getVendorName(c.vendorId, c.vendorName, vendors),
          c.status || c.currentStatus,
          'Non Stock',
          formatDateIndo(c.holdingStartDate),
          c.notes || '-',
        ]);
      } else {
        tableHeaders = ['No', 'Cylinder #', 'Gas Type', 'Size', 'Warehouse', 'Status', 'Damage Type', 'Report Date', 'Action Required', 'Remarks'];
        tableData = reportDatasets.map((c, idx) => [
          idx + 1,
          c.id || c.cylinderNumber,
          c.gasType,
          c.cylinderSize || c.capacity || '-',
          c.currentWarehouse || '-',
          c.status || c.currentStatus,
          (c as any).damageType || 'Kerusakan Fisik',
          formatDateIndo((c as any).damagedDate || c.updatedAt),
          (c as any).actionRequired || 'Perbaikan / RTV',
          c.notes || '-',
        ]);
      }

      autoTable(doc, {
        startY: metaY + 16,
        head: [tableHeaders],
        body: tableData,
        theme: 'grid',
        headStyles: { 
          fillColor: [37, 99, 235], 
          textColor: [255, 255, 255], 
          fontStyle: 'bold', 
          fontSize: 8,
          halign: 'center'
        },
        bodyStyles: { 
          fontSize: 7.5, 
          textColor: [51, 65, 85],
          cellPadding: 2
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: 14, right: 14 },
        showHead: 'everyPage',
        didDrawPage: (data: any) => {
          const pageCount = (doc as any).internal.getNumberOfPages();
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text('Cylinder Inventory & Tracking System — Internal Confidential Report', 14, isLandscape ? 204 : 288);
          doc.text(`Halaman ${data.pageNumber} dari ${pageCount}`, pageWidth - 14, isLandscape ? 204 : 288, { align: 'right' });
        },
      });

      doc.save(`Cylinder_${reportType}_${currentDateStr}.pdf`);
      showToastMsg('Berhasil mengunduh laporan PDF siap cetak');
    } catch (err: any) {
      console.error(err);
      showToastMsg(`Gagal export PDF: ${err?.message || 'Unknown error'}`, true);
    } finally {
      setIsExporting(false);
    }
  };

  // 3. Replaced raw CSV export with professional Excel export for consistency
  const handleExportCSV = () => {
    handleExportExcel();
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16 animate-fade-in">
      {/* Toast Feedback */}
      {successMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}
      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Header & Report Selector Card */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl font-extrabold text-[#0F172A] flex items-center gap-2">
              <FileText className="w-6 h-6 text-[#2563EB]" />
              <span>Professional Reporting & Export Center</span>
            </h1>
            <p className="text-xs text-[#64748B] mt-1">
              Generate audit-ready reports in Excel (.xlsx), PDF, and CSV with complete filter compliance & security.
            </p>
          </div>

          {/* Export Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={isExporting}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold border border-[#CBD5E1] transition shadow-2xs"
              title="Cetak Halaman"
            >
              <Printer className="w-4 h-4 text-[#64748B]" />
              <span>Print</span>
            </button>
            <button
              onClick={handleExportCSV}
              disabled={isExporting}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition shadow-md"
              title="Unduh Excel (.xlsx) Cepat"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel (.xlsx)</span>
            </button>
            <button
              onClick={handleExportPDF}
              disabled={isExporting}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition shadow-md shadow-red-600/20"
              title="Unduh Laporan PDF Siap Cetak"
            >
              <FileText className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
            <button
              onClick={handleExportMasterAll}
              disabled={isExporting}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-md shadow-emerald-600/20"
              title="Unduh Master Semua Proses & Transaksi (.xlsx)"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export All (.xlsx)</span>
            </button>
            <button
              onClick={handleExportExcel}
              disabled={isExporting}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition shadow-md shadow-blue-600/20"
              title="Unduh Workbook Excel (.xlsx) Lengkap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Report Type Selector Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {[
            { id: 'STOCK_ON_HAND', label: 'Stock On Hand Report', icon: Layers },
            { id: 'VENDOR_RECONCILIATION', label: 'Vendor Reconciliation', icon: Truck },
            { id: 'CYLINDER_MOVEMENT', label: 'Cylinder Movement', icon: ArrowRightLeft },
            { id: 'AGING_REPORT', label: 'Aging Analysis (>90d)', icon: Calendar },
            { id: 'TRANSFER_REPORT', label: 'Inter-Warehouse Transfer', icon: RefreshCw },
            { id: 'CYLINDER_HISTORY', label: 'Event History Log', icon: FileText },
            { id: 'DAMAGED_CYLINDER', label: 'Damaged & Inspection', icon: AlertTriangle },
            { id: 'EMPTY_CYLINDER', label: 'Empty Cylinder Monitoring', icon: Layers },
          ].map((r) => {
            const IconComponent = r.icon;
            const isSelected = reportType === r.id;
            return (
              <button
                key={r.id}
                onClick={() => setReportType(r.id as ReportType)}
                className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-xs font-semibold text-left transition border ${
                  isSelected
                    ? 'bg-blue-50 text-[#2563EB] border-blue-300 shadow-2xs font-bold ring-1 ring-blue-500/20'
                    : 'bg-white text-[#334155] border-[#E2E8F0] hover:bg-slate-50 hover:text-[#0F172A]'
                }`}
              >
                <IconComponent className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#2563EB]' : 'text-[#64748B]'}`} />
                <span className="truncate">{r.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Summary Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold text-[#64748B] uppercase tracking-wider">Total Records</p>
          <p className="text-xl font-extrabold text-[#0F172A] mt-1">{summaryMetrics.totalRecords}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Available Stock</p>
          <p className="text-xl font-extrabold text-emerald-700 mt-1">{summaryMetrics.available}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">In Use</p>
          <p className="text-xl font-extrabold text-blue-700 mt-1">{summaryMetrics.inUse}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">At Vendor</p>
          <p className="text-xl font-extrabold text-amber-700 mt-1">{summaryMetrics.atVendor}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold text-red-600 uppercase tracking-wider">Damaged</p>
          <p className="text-xl font-extrabold text-red-700 mt-1">{summaryMetrics.damaged}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 shadow-2xs">
          <p className="text-[10px] font-bold text-purple-600 uppercase tracking-wider">Overdue &gt;90d</p>
          <p className="text-xl font-extrabold text-purple-700 mt-1">{summaryMetrics.overdue90}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs">
        <div className="text-xs font-bold text-[#64748B] uppercase tracking-wider mb-3 flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-[#2563EB]" /> Advanced Filter Options ({reportTitles[reportType]})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 text-xs">
          {!isStoreman && (
            <div>
              <label className="block text-[#64748B] mb-1 font-semibold">Warehouse</label>
              <select
                value={filterWarehouse}
                onChange={(e) => setFilterWarehouse(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
              >
                <option value="ALL">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[#64748B] mb-1 font-semibold">Vendor</label>
            <select
              value={filterVendor}
              onChange={(e) => setFilterVendor(e.target.value)}
              className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
            >
              <option value="ALL">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.vendorId} value={v.vendorId}>
                  {v.vendorName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[#64748B] mb-1 font-semibold">Gas Type</label>
            <select
              value={filterGasType}
              onChange={(e) => setFilterGasType(e.target.value)}
              className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
            >
              <option value="ALL">All Gases</option>
              <option value="Oxygen (O2)">Oxygen (O2)</option>
              <option value="Nitrogen (N2)">Nitrogen (N2)</option>
              <option value="Argon (Ar)">Argon (Ar)</option>
              <option value="Acetylene (C2H2)">Acetylene (C2H2)</option>
              <option value="Carbon Dioxide (CO2)">Carbon Dioxide (CO2)</option>
            </select>
          </div>

          <div>
            <label className="block text-[#64748B] mb-1 font-semibold">Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="AVAILABLE">AVAILABLE</option>
              <option value="IN_USE">IN USE</option>
              <option value="TRANSFER">IN TRANSFER</option>
              <option value="VENDOR">AT VENDOR</option>
              <option value="DAMAGED">DAMAGED</option>
            </select>
          </div>

          <div>
            <label className="block text-[#64748B] mb-1 font-semibold">Date From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
            />
          </div>

          <div>
            <label className="block text-[#64748B] mb-1 font-semibold">Date To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full bg-white border border-[#CBD5E1] rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
            />
          </div>

          <div>
            <label className="block text-[#64748B] mb-1 font-semibold">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Cylinder # / Vendor"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="w-full bg-white border border-[#CBD5E1] rounded-xl pl-8 pr-3 py-2 text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600 font-medium"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Live Preview Report Section */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E2E8F0] gap-2 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#0F172A]">{reportTitles[reportType]}</h2>
              <span className="px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] font-mono text-[10px] font-bold border border-blue-200">
                {reportIds[reportType]}
              </span>
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              Generated by {generatedByName} • {formattedTimestamp} • Total Items: {reportType === 'CYLINDER_MOVEMENT' ? filteredTransactions.length : reportType === 'TRANSFER_REPORT' ? filteredTransfers.length : reportDatasets.length}
            </p>
          </div>
          {reportType === 'VENDOR_RECONCILIATION' && (
            <div className="text-[11px] bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl font-semibold">
              💡 Masukkan hasil hitung fisik langsung pada tabel di bawah untuk rekonsiliasi.
            </div>
          )}
        </div>

        {/* Dynamic Table Preview based on Report Type */}
        <div className="overflow-x-auto">
          {reportType === 'CYLINDER_MOVEMENT' ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-[#64748B] border-b border-[#E2E8F0] uppercase tracking-wider">
                  <th className="p-3 font-semibold">No</th>
                  <th className="p-3 font-semibold">Date/Time</th>
                  <th className="p-3 font-semibold">Type</th>
                  <th className="p-3 font-semibold">Cylinder #</th>
                  <th className="p-3 font-semibold">From</th>
                  <th className="p-3 font-semibold">To</th>
                  <th className="p-3 font-semibold">Vendor / User</th>
                  <th className="p-3 font-semibold">Status Change</th>
                  <th className="p-3 font-semibold">Doc #</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-[#64748B]">
                      Tidak ada data pergerakan tabung.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.slice(0, 50).map((t, idx) => (
                    <tr key={t.id || idx} className="hover:bg-slate-50/80 transition">
                      <td className="p-3 text-slate-400 font-medium">{idx + 1}</td>
                      <td className="p-3 font-mono">{formatDateTimeIndo(t.transactionDate || t.timestamp)}</td>
                      <td className="p-3 font-bold text-blue-600">{t.transactionType}</td>
                      <td className="p-3 font-mono font-bold text-[#0F172A]">{t.cylinderNumber}</td>
                      <td className="p-3">{t.sourceWarehouse || t.fromWarehouse || '-'}</td>
                      <td className="p-3">{t.destinationWarehouse || t.toWarehouse || '-'}</td>
                      <td className="p-3">{t.vendorName || t.vendorId || t.PIC || '-'}</td>
                      <td className="p-3 font-mono text-[10px]">{t.previousStatus || '-'} ➔ {t.newStatus || (t as any).status || '-'}</td>
                      <td className="p-3 font-mono">{t.documentNumber || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : reportType === 'VENDOR_RECONCILIATION' ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-[#64748B] border-b border-[#E2E8F0] uppercase tracking-wider">
                  <th className="p-3 font-semibold">No</th>
                  <th className="p-3 font-semibold">Vendor</th>
                  <th className="p-3 font-semibold">Cylinder #</th>
                  <th className="p-3 font-semibold">Gas</th>
                  <th className="p-3 font-semibold">Sys Status</th>
                  <th className="p-3 font-semibold">Sys Aging</th>
                  <th className="p-3 font-semibold bg-blue-50 text-blue-800">Physical Count (Input)</th>
                  <th className="p-3 font-semibold bg-blue-50 text-blue-800">Condition (Input)</th>
                  <th className="p-3 font-semibold">Variance</th>
                  <th className="p-3 font-semibold">Recon Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
                {reportDatasets.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="text-center py-12 text-[#64748B]">
                      Tidak ada tabung di vendor untuk rekonsiliasi.
                    </td>
                  </tr>
                ) : (
                  reportDatasets.slice(0, 50).map((c, idx) => {
                    const aging = getCylinderAging(c);
                    const cylId = c.id || c.cylinderNumber;
                    const pData = physicalData[cylId] || { count: '', condition: 'GOOD', remarks: '' };
                    const pCountNum = pData.count !== '' ? Number(pData.count) : null;
                    const variance = pCountNum !== null ? pCountNum - 1 : '-';
                    let reconStatus = 'NOT COUNTED';
                    let badgeColor = 'bg-slate-100 text-slate-700 border-slate-200';
                    if (pCountNum !== null) {
                      if (pCountNum === 1) {
                        reconStatus = 'MATCH';
                        badgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                      } else if (pCountNum < 1) {
                        reconStatus = 'SHORTAGE';
                        badgeColor = 'bg-red-50 text-red-700 border-red-200';
                      } else {
                        reconStatus = 'SURPLUS';
                        badgeColor = 'bg-amber-50 text-amber-700 border-amber-200';
                      }
                    }

                    return (
                      <tr key={cylId} className="hover:bg-slate-50/80 transition">
                        <td className="p-3 text-slate-400 font-medium">{idx + 1}</td>
                        <td className="p-3 font-semibold text-[#0F172A]">{getVendorName(c.vendorId, c.vendorName, vendors)}</td>
                        <td className="p-3 font-bold font-mono text-[#2563EB]">{cylId}</td>
                        <td className="p-3">{c.gasType}</td>
                        <td className="p-3 font-mono text-[10px]">{c.status || c.currentStatus}</td>
                        <td className="p-3">{aging.days} hari</td>
                        <td className="p-2 bg-blue-50/40">
                          <input
                            type="number"
                            min="0"
                            max="1"
                            placeholder="0/1"
                            value={pData.count}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPhysicalData(prev => ({
                                ...prev,
                                [cylId]: { ...pData, count: val }
                              }));
                            }}
                            className="w-16 bg-white border border-blue-300 rounded-lg px-2 py-1 text-center font-bold text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600"
                          />
                        </td>
                        <td className="p-2 bg-blue-50/40">
                          <select
                            value={pData.condition}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPhysicalData(prev => ({
                                ...prev,
                                [cylId]: { ...pData, condition: val }
                              }));
                            }}
                            className="bg-white border border-blue-300 rounded-lg px-2 py-1 text-xs text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-blue-600"
                          >
                            <option value="GOOD">Good</option>
                            <option value="DAMAGED">Damaged</option>
                            <option value="MISSING">Missing</option>
                          </select>
                        </td>
                        <td className="p-3 font-mono font-bold">{variance}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeColor}`}>
                            {reconStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : reportType === 'TRANSFER_REPORT' ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-[#64748B] border-b border-[#E2E8F0] uppercase tracking-wider">
                  <th className="p-3 font-semibold">No</th>
                  <th className="p-3 font-semibold">Transfer Date</th>
                  <th className="p-3 font-semibold">Doc Number</th>
                  <th className="p-3 font-semibold">Cylinder #</th>
                  <th className="p-3 font-semibold">Source</th>
                  <th className="p-3 font-semibold">Destination</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold">Sender / Receiver</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
                {filteredTransfers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-12 text-[#64748B]">
                      Tidak ada data transfer antar warehouse.
                    </td>
                  </tr>
                ) : (
                  filteredTransfers.slice(0, 50).map((tr, idx) => (
                    <tr key={tr.id || idx} className="hover:bg-slate-50/80 transition">
                      <td className="p-3 text-slate-400 font-medium">{idx + 1}</td>
                      <td className="p-3 font-mono">{formatDateIndo(tr.transferDate)}</td>
                      <td className="p-3 font-mono font-bold text-[#2563EB]">{tr.documentNumber}</td>
                      <td className="p-3 font-mono">{tr.cylinderNumber}</td>
                      <td className="p-3 font-semibold">{tr.sourceWarehouse}</td>
                      <td className="p-3 font-semibold">{tr.destinationWarehouse}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {tr.status}
                        </span>
                      </td>
                      <td className="p-3 text-slate-600">{tr.sender || '-'} ➔ {tr.receiver || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : reportType === 'EMPTY_CYLINDER' ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-purple-50 text-purple-900 border-b border-purple-200 uppercase tracking-wider">
                  <th className="p-3 font-semibold">No</th>
                  <th className="p-3 font-semibold">Cylinder Number</th>
                  <th className="p-3 font-semibold">Gas Type</th>
                  <th className="p-3 font-semibold">Size</th>
                  <th className="p-3 font-semibold">Warehouse</th>
                  <th className="p-3 font-semibold">Vendor</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold">Stock Classification</th>
                  <th className="p-3 font-semibold">Registered / Holding Start</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
                {reportDatasets.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-[#64748B]">
                      Tidak ada tabung dengan status Empty (Kosong).
                    </td>
                  </tr>
                ) : (
                  reportDatasets.slice(0, 50).map((c, idx) => (
                    <tr key={c.id || c.cylinderNumber} className="hover:bg-purple-50/40 transition">
                      <td className="p-3 text-slate-400 font-medium">{idx + 1}</td>
                      <td className="p-3 font-bold font-mono text-purple-700">{c.id || c.cylinderNumber}</td>
                      <td className="p-3 font-medium">{c.gasType}</td>
                      <td className="p-3">{c.cylinderSize || c.capacity || '-'}</td>
                      <td className="p-3 font-semibold">{c.currentWarehouse || '-'}</td>
                      <td className="p-3">{getVendorName(c.vendorId, c.vendorName, vendors)}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                          {c.status || c.currentStatus}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                          Non Stock On Hand
                        </span>
                      </td>
                      <td className="p-3 font-mono">{formatDateIndo(c.holdingStartDate || c.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : reportType === 'STOCK_ON_HAND' ? (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-[#64748B] border-b border-[#E2E8F0] uppercase tracking-wider">
                  <th className="p-3 font-semibold">No</th>
                  <th className="p-3 font-semibold">Cylinder Number</th>
                  <th className="p-3 font-semibold">Barcode</th>
                  <th className="p-3 font-semibold">Serial Number</th>
                  <th className="p-3 font-semibold">Gas Type</th>
                  <th className="p-3 font-semibold">Warehouse</th>
                  <th className="p-3 font-semibold">Vendor</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold">Aging (Days)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
                {reportDatasets.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-[#64748B]">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <FileText className="w-8 h-8 text-slate-300" />
                        <p className="font-bold text-slate-600">Tidak ada data stock on hand.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  reportDatasets.slice(0, 50).map((c, idx) => {
                    const aging = getCylinderAging(c);
                    return (
                      <tr key={c.id || c.cylinderNumber} className="hover:bg-slate-50/80 transition">
                        <td className="p-3 text-slate-400 font-medium">{idx + 1}</td>
                        <td className="p-3 font-bold font-mono text-[#2563EB]">{c.id || c.cylinderNumber}</td>
                        <td className="p-3 font-mono text-slate-700">{c.barcode || '-'}</td>
                        <td className="p-3 font-mono text-emerald-700 font-bold">{c.serialNumber || c.snNumber || '-'}</td>
                        <td className="p-3 font-medium">{c.gasType}</td>
                        <td className="p-3 font-semibold text-[#0F172A]">{c.currentWarehouse || '-'}</td>
                        <td className="p-3 font-medium text-[#0F172A]">{getVendorName(c.vendorId, c.vendorName, vendors)}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                            {c.status || c.currentStatus}
                          </span>
                        </td>
                        <td className="p-3">
                          <span
                            className={`font-bold ${
                              aging.days > 90
                                ? 'text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200'
                                : 'text-emerald-600'
                            }`}
                          >
                            {aging.days} hari ({aging.category})
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-[#64748B] border-b border-[#E2E8F0] uppercase tracking-wider">
                  <th className="p-3 font-semibold">No</th>
                  <th className="p-3 font-semibold">Cylinder Number</th>
                  <th className="p-3 font-semibold">Gas Type</th>
                  <th className="p-3 font-semibold">Warehouse</th>
                  <th className="p-3 font-semibold">Vendor</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold">Aging (Days)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-[#334155]">
                {reportDatasets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-[#64748B]">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <FileText className="w-8 h-8 text-slate-300" />
                        <p className="font-bold text-slate-600">Tidak ada data untuk laporan ini.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  reportDatasets.slice(0, 50).map((c, idx) => {
                    const aging = getCylinderAging(c);
                    return (
                      <tr key={c.id || c.cylinderNumber} className="hover:bg-slate-50/80 transition">
                        <td className="p-3 text-slate-400 font-medium">{idx + 1}</td>
                        <td className="p-3 font-bold font-mono text-[#2563EB]">{c.id || c.cylinderNumber}</td>
                        <td className="p-3 font-medium">{c.gasType}</td>
                        <td className="p-3 font-semibold text-[#0F172A]">{c.currentWarehouse || '-'}</td>
                        <td className="p-3 font-medium text-[#0F172A]">{getVendorName(c.vendorId, c.vendorName, vendors)}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                            {c.status || c.currentStatus}
                          </span>
                        </td>
                        <td className="p-3">
                          <span
                            className={`font-bold ${
                              aging.days > 90
                                ? 'text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200'
                                : 'text-emerald-600'
                            }`}
                          >
                            {aging.days} hari ({aging.category})
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
