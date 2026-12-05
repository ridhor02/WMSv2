import React, { useState, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  X,
  Printer,
  Download,
  FileText,
  CheckCircle2,
  Building2,
  User,
  Truck,
  Calendar,
  AlertTriangle,
  ShieldCheck,
  Check,
  Info,
  Layers,
  ArrowRight,
  Save,
  RotateCcw,
} from 'lucide-react';
import { Warehouse } from '../types';
import { updateTransferCylinderStatusInDb } from '../services/cylinderDbService';

export interface TransferReceiptCylinderItem {
  cylinderNumber: string;
  gasType?: string;
  cylinderSize?: string;
  status: 'EMPTY' | 'AVAILABLE' | string;
  notes?: string;
}

export interface TransferReceiptData {
  documentNumber: string;
  transferDate: string;
  sourceWarehouse: Warehouse | string;
  destinationWarehouse: Warehouse | string;
  senderPIC: string;
  receiverPIC?: string;
  driverName?: string;
  vehicleNumber?: string;
  notes?: string;
  transferStatus?: string;
  cylinders: TransferReceiptCylinderItem[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: TransferReceiptData | null;
  autoPrint?: boolean;
}

export const TransferReceiptPdfModal: React.FC<Props> = ({
  isOpen,
  onClose,
  data,
  autoPrint = false,
}) => {
  const [activeViewTab, setActiveViewTab] = useState<'MAIN' | 'DRIVER_ATTACHMENT'>('MAIN');
  const [cylindersList, setCylindersList] = useState<TransferReceiptCylinderItem[]>([]);
  const [modifiedIndexes, setModifiedIndexes] = useState<Set<number>>(new Set());
  const [isSavingDb, setIsSavingDb] = useState<boolean>(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Sync internal cylinders list whenever data changes
  useEffect(() => {
    if (data?.cylinders) {
      setCylindersList(data.cylinders);
      setModifiedIndexes(new Set());
    }
  }, [data]);

  // Auto-print effect - must be called unconditionally before any early returns
  useEffect(() => {
    if (isOpen && data && autoPrint) {
      const timer = setTimeout(() => {
        window.print();
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [isOpen, data, autoPrint]);

  // Reset view tab when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveViewTab('MAIN');
      setSaveSuccessMsg(null);
    }
  }, [isOpen]);

  const handleToggleCylinderStatus = (idx: number) => {
    setCylindersList((prev) => {
      const copy = [...prev];
      const current = copy[idx];
      const isCurrentEmpty = (current.status || '').toUpperCase() === 'EMPTY';
      copy[idx] = {
        ...current,
        status: isCurrentEmpty ? 'AVAILABLE' : 'EMPTY',
      };
      return copy;
    });
    setModifiedIndexes((prev) => {
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
    setSaveSuccessMsg(null);
  };

  const handleResetCylinders = () => {
    if (data?.cylinders) {
      setCylindersList(data.cylinders);
      setModifiedIndexes(new Set());
      setSaveSuccessMsg(null);
    }
  };

  const handleSaveStatusChanges = async () => {
    if (!data?.documentNumber) return;
    setIsSavingDb(true);
    setSaveSuccessMsg(null);
    try {
      for (const idx of Array.from(modifiedIndexes)) {
        const item = cylindersList[idx];
        if (item) {
          const st = (item.status || '').toUpperCase() === 'EMPTY' ? 'EMPTY' : 'AVAILABLE';
          await updateTransferCylinderStatusInDb(data.documentNumber, item.cylinderNumber, st);
        }
      }
      setModifiedIndexes(new Set());
      setSaveSuccessMsg('Perubahan status berhasil disimpan ke database inventaris!');
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (err: any) {
      console.error('Failed to save status changes:', err);
    } finally {
      setIsSavingDb(false);
    }
  };

  if (!isOpen || !data) return null;

  // Filter cylinders by live status
  const emptyCylinders = cylindersList.filter(
    (c) => (c.status || '').toUpperCase() === 'EMPTY'
  );
  const availableCylinders = cylindersList.filter(
    (c) => (c.status || '').toUpperCase() !== 'EMPTY'
  );
  const hasEmptyCylinders = emptyCylinders.length > 0;

  const formattedDate = data.transferDate
    ? new Date(data.transferDate).toLocaleString('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();

      // =========================================================================
      // PAGE 1: SURAT BUKTI TRANSFER TABUNG ANTAR-GUDANG (MAIN MANIFEST)
      // =========================================================================
      // Kop Surat
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.setTextColor(15, 23, 42);
      pdf.text('PT ANTANG GUNUNG MERATUS', 14, 15);

      pdf.setFontSize(8.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(100, 116, 139);
      pdf.text('Supply Chain Management & Industrial Gas Cylinder Asset Management', 14, 20);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`No. Dokumen: ${data.documentNumber}`, pageWidth - 14, 15, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.text(`Tanggal: ${formattedDate}`, pageWidth - 14, 20, { align: 'right' });

      // Line Separator
      pdf.setLineWidth(0.5);
      pdf.setDrawColor(15, 23, 42);
      pdf.line(14, 23, pageWidth - 14, 23);

      // Title
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(15, 23, 42);
      pdf.text('SURAT BUKTI TRANSFER TABUNG ANTAR-GUDANG', pageWidth / 2, 30, { align: 'center' });

      // Info Box
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(226, 232, 240);
      pdf.roundedRect(14, 34, pageWidth - 28, 30, 2, 2, 'FD');

      pdf.setFontSize(8.5);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(15, 23, 42);
      pdf.text(`Gudang Asal: WH ${data.sourceWarehouse}`, 18, 41);
      pdf.text(`Gudang Tujuan: WH ${data.destinationWarehouse}`, 18, 47);
      pdf.text(`PIC Pengirim (Storeman): ${data.senderPIC}`, 18, 53);
      pdf.text(`Rencana Penerima: ${data.receiverPIC || '-'}`, 18, 59);

      pdf.text(`Driver / Pengemudi: ${data.driverName || '-'}`, 115, 41);
      pdf.text(`No. Polisi Armada: ${data.vehicleNumber || '-'}`, 115, 47);
      pdf.text(
        `Total Tabung: ${cylindersList.length} Unit (${availableCylinders.length} Available, ${emptyCylinders.length} Empty)`,
        115,
        53
      );
      pdf.text(
        `Lampiran Driver: ${hasEmptyCylinders ? 'YA (Tabung Empty)' : 'TIDAK PERLU (Semua Available)'}`,
        115,
        59
      );

      // Notice Box regarding driver attachment rule
      if (hasEmptyCylinders) {
        pdf.setFillColor(254, 243, 199);
        pdf.setDrawColor(245, 158, 11);
        pdf.roundedRect(14, 67, pageWidth - 28, 8, 1, 1, 'FD');
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(146, 64, 14);
        pdf.text(
          `* PERHATIAN: Terdapat ${emptyCylinders.length} unit tabung berstatus EMPTY (Kosong). Lembar Lampiran Khusus Driver disertakan pada Halaman 2 untuk dibawa driver.`,
          18,
          72
        );
      } else {
        pdf.setFillColor(240, 253, 244);
        pdf.setDrawColor(74, 222, 128);
        pdf.roundedRect(14, 67, pageWidth - 28, 8, 1, 1, 'FD');
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(22, 101, 52);
        pdf.text(
          `* INFORMASI: Seluruh tabung berstatus AVAILABLE (Berisi). Sesuai SOP, Form Lampiran Pengangkutan Driver tidak diperlukan.`,
          18,
          72
        );
      }

      // Table of all cylinders
      const tableRows = cylindersList.map((cyl, idx) => [
        idx + 1,
        cyl.cylinderNumber,
        cyl.gasType || '-',
        cyl.cylinderSize || 'Standard',
        (cyl.status || '').toUpperCase() === 'EMPTY' ? 'EMPTY (KOSONG)' : 'AVAILABLE (BERISI)',
        cyl.notes || '-',
      ]);

      autoTable(pdf, {
        startY: 78,
        head: [['No', 'Nomor Tabung', 'Jenis Gas', 'Ukuran / Kapasitas', 'Status Tabung', 'Keterangan']],
        body: tableRows,
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 7.5, textColor: [51, 65, 85] },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 32, fontStyle: 'bold' },
          2: { cellWidth: 38 },
          3: { cellWidth: 30 },
          4: { cellWidth: 36, fontStyle: 'bold' },
          5: { cellWidth: 'auto' },
        },
        margin: { left: 14, right: 14 },
      });

      const finalY1 = (pdf as any).lastAutoTable?.finalY || 130;

      // Notes
      if (data.notes) {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(7.5);
        pdf.setTextColor(100, 116, 139);
        pdf.text(`Catatan Tambahan: ${data.notes}`, 14, finalY1 + 6);
      }

      // Signatures Block
      const sigY1 = finalY1 + (data.notes ? 13 : 9);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);

      // Storeman Asal
      pdf.text('Diserahkan Oleh (Storeman Asal):', 20, sigY1);
      pdf.setFont('helvetica', 'normal');
      pdf.text(data.senderPIC, 20, sigY1 + 17);
      pdf.text('( ............................................ )', 20, sigY1 + 22);
      pdf.setFontSize(7);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`Gudang WH ${data.sourceWarehouse}`, 20, sigY1 + 26);

      // Driver
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Dibawa Oleh (Driver / Pengemudi):', 85, sigY1);
      pdf.setFont('helvetica', 'normal');
      pdf.text(data.driverName || '( ............................................ )', 85, sigY1 + 17);
      pdf.text('( ............................................ )', 85, sigY1 + 22);
      pdf.setFontSize(7);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`Armada: ${data.vehicleNumber || 'Truk / Pickup'}`, 85, sigY1 + 26);

      // Penerima
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Diterima Oleh (Storeman Tujuan):', 145, sigY1);
      pdf.setFont('helvetica', 'normal');
      pdf.text(data.receiverPIC || '( ............................................ )', 145, sigY1 + 17);
      pdf.text('( ............................................ )', 145, sigY1 + 22);
      pdf.setFontSize(7);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`Gudang WH ${data.destinationWarehouse}`, 145, sigY1 + 26);

      // =========================================================================
      // PAGE 2: FORM LAMPIRAN DRIVER (HANYA UNTUK TABUNG STATUS EMPTY)
      // =========================================================================
      if (hasEmptyCylinders) {
        pdf.addPage();

        // Kop Lampiran
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(14);
        pdf.setTextColor(15, 23, 42);
        pdf.text('PT ANTANG GUNUNG MERATUS', 14, 15);

        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(100, 116, 139);
        pdf.text('Supply Chain Management & Industrial Gas Cylinder Asset Management', 14, 20);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(15, 23, 42);
        pdf.text(`Lampiran No. Dokumen: ${data.documentNumber}`, pageWidth - 14, 15, { align: 'right' });
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.text(`Tanggal: ${formattedDate}`, pageWidth - 14, 20, { align: 'right' });

        // Line Separator
        pdf.setLineWidth(0.5);
        pdf.setDrawColor(15, 23, 42);
        pdf.line(14, 23, pageWidth - 14, 23);

        // Title
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11.5);
        pdf.setTextColor(180, 83, 9);
        pdf.text('SURAT JALAN & LAMPIRAN DRIVER (KHUSUS TABUNG KOSONG / EMPTY)', pageWidth / 2, 30, {
          align: 'center',
        });

        // Subtitle driver instructions
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(15, 23, 42);
        pdf.text(
          'FORM INI WAJIB DIBAWA OLEH DRIVER SELAMA PENGANGKUTAN ANTAR-GUDANG',
          pageWidth / 2,
          35,
          { align: 'center' }
        );

        // Driver Info Box
        pdf.setFillColor(254, 243, 199);
        pdf.setDrawColor(245, 158, 11);
        pdf.roundedRect(14, 38, pageWidth - 28, 26, 2, 2, 'FD');

        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(146, 64, 14);
        pdf.text(`Driver / Pengemudi: ${data.driverName || 'Petugas Driver / Ekspedisi'}`, 18, 44);
        pdf.text(`No. Polisi Armada: ${data.vehicleNumber || '-'}`, 18, 50);
        pdf.text(`Rute Perjalanan: WH ${data.sourceWarehouse} -> WH ${data.destinationWarehouse}`, 18, 56);

        pdf.text(`Total Tabung Kosong: ${emptyCylinders.length} Unit`, 115, 44);
        pdf.text(`Kondisi Tabung: EMPTY (KOSONG)`, 115, 50);
        pdf.text(`Pemeriksaan Fisik: WAJIB DILAKUKAN SEBELUM BERANGKAT`, 115, 56);

        // Instructions
        pdf.setFontSize(7.5);
        pdf.setFont('helvetica', 'italic');
        pdf.setTextColor(71, 85, 105);
        pdf.text(
          'Instruksi Driver: Periksa bahwa safety valve tertutup dan tutup pengaman (cap) terpasang dengan baik. Dokumen ini diserahkan ke Storeman Gudang Tujuan.',
          14,
          69
        );

        // Table of EMPTY cylinders only
        const emptyTableRows = emptyCylinders.map((cyl, idx) => [
          idx + 1,
          cyl.cylinderNumber,
          cyl.gasType || '-',
          cyl.cylinderSize || 'Standard',
          'EMPTY (KOSONG)',
          'Terpasang & Rapat',
          '[  ] Sesuai Fisik',
        ]);

        autoTable(pdf, {
          startY: 73,
          head: [
            [
              'No',
              'Nomor Tabung Kosong',
              'Jenis Gas',
              'Ukuran',
              'Status',
              'Tutup Pengaman (Cap)',
              'Ceklist Driver',
            ],
          ],
          body: emptyTableRows,
          theme: 'grid',
          headStyles: { fillColor: [180, 83, 9], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold' },
          bodyStyles: { fontSize: 7.5, textColor: [51, 65, 85] },
          columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 32, fontStyle: 'bold' },
            2: { cellWidth: 32 },
            3: { cellWidth: 26 },
            4: { cellWidth: 28, fontStyle: 'bold' },
            5: { cellWidth: 30, halign: 'center' },
            6: { cellWidth: 24, halign: 'center' },
          },
          margin: { left: 14, right: 14 },
        });

        const finalY2 = (pdf as any).lastAutoTable?.finalY || 135;

        // Driver Validation Signatures Block
        const sigY2 = finalY2 + 10;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(15, 23, 42);

        // 1. Storeman Asal
        pdf.text('1. Diserahkan Oleh (Storeman Asal):', 18, sigY2);
        pdf.setFont('helvetica', 'normal');
        pdf.text(data.senderPIC, 18, sigY2 + 18);
        pdf.text('( ............................................ )', 18, sigY2 + 23);
        pdf.setFontSize(7);
        pdf.setTextColor(100, 116, 139);
        pdf.text(`WH ${data.sourceWarehouse} (Serah Terima Tabung Kosong)`, 18, sigY2 + 27);

        // 2. Driver
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(15, 23, 42);
        pdf.text('2. Diangkut Oleh (Driver Pengemudi):', 82, sigY2);
        pdf.setFont('helvetica', 'normal');
        pdf.text(data.driverName || 'Driver Ekspedisi', 82, sigY2 + 18);
        pdf.text('( ............................................ )', 82, sigY2 + 23);
        pdf.setFontSize(7);
        pdf.setTextColor(100, 116, 139);
        pdf.text(`No. Pol: ${data.vehicleNumber || '-'}`, 82, sigY2 + 27);

        // 3. Storeman Tujuan
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(15, 23, 42);
        pdf.text('3. Diterima Oleh (Storeman Tujuan):', 145, sigY2);
        pdf.setFont('helvetica', 'normal');
        pdf.text(data.receiverPIC || '( ............................................ )', 145, sigY2 + 18);
        pdf.text('( ............................................ )', 145, sigY2 + 23);
        pdf.setFontSize(7);
        pdf.setTextColor(100, 116, 139);
        pdf.text(`WH ${data.destinationWarehouse} (Verifikasi Tabung Kosong)`, 145, sigY2 + 27);
      }

      pdf.save(`BUKTI-TRANSFER-${data.documentNumber}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF download:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static print:inset-auto animate-fade-in">
      {/* Modal Container */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[96vh] print:max-h-none print:bg-white print:border-none print:shadow-none print:rounded-none">
        {/* Top Control Bar (Hidden on print) */}
        <div className="p-4 bg-slate-800/90 border-b border-slate-700 flex flex-wrap items-center justify-between gap-3 print:hidden shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-100">
                  Form Bukti Transfer Antar-Gudang
                </h2>
                {hasEmptyCylinders ? (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800 font-mono font-bold flex items-center gap-1">
                    <Truck className="w-3 h-3" />
                    <span>ADA LAMPIRAN DRIVER ({emptyCylinders.length} EMPTY)</span>
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono font-bold">
                    SEMUA AVAILABLE (TANPA LAMPIRAN DRIVER)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Dokumen resmi pergerakan tabung antar-warehouse dengan verifikasi driver
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPdf}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-md transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF</span>
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak / Simpan PDF</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition"
              title="Tutup Form"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Switcher for Preview (Hidden on print) */}
        {hasEmptyCylinders && (
          <div className="px-6 py-2 bg-slate-800/50 border-b border-slate-700 flex items-center gap-2 print:hidden shrink-0">
            <span className="text-xs text-slate-400 font-semibold mr-2">Tampilan Pratinjau:</span>
            <button
              onClick={() => setActiveViewTab('MAIN')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeViewTab === 'MAIN'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-700/60 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Halaman 1: Bukti Transfer Utama</span>
            </button>
            <button
              onClick={() => setActiveViewTab('DRIVER_ATTACHMENT')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeViewTab === 'DRIVER_ATTACHMENT'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-slate-700/60 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Halaman 2: Lampiran Khusus Driver ({emptyCylinders.length} Tabung Kosong)</span>
            </button>
          </div>
        )}

        {/* Printable & Scrollable Paper Preview */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6 bg-slate-900/60 print:overflow-visible print:p-0 print:bg-white">
          {/* ========================================================================= */}
          {/* PAGE 1: MAIN TRANSFER RECEIPT */}
          {/* ========================================================================= */}
          <div
            className={`max-w-3xl mx-auto bg-white text-slate-900 p-8 rounded-xl shadow-lg border border-slate-200 print:shadow-none print:border-none print:p-0 print:max-w-none ${
              hasEmptyCylinders && activeViewTab === 'DRIVER_ATTACHMENT' ? 'hidden print:block' : 'block'
            }`}
          >
            {/* Kop Surat */}
            <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4 mb-4">
              <div>
                <h1 className="text-xl font-black text-slate-900 tracking-wider">
                  PT ANTANG GUNUNG MERATUS
                </h1>
                <p className="text-xs text-slate-500 font-medium">
                  Supply Chain Management & Industrial Gas Cylinder Asset Management
                </p>
                <div className="mt-2 text-xs font-bold text-blue-700 flex items-center gap-1.5">
                  <Truck className="w-4 h-4" />
                  <span>DOKUMEN TRANSFER ASSET ANTAR-WAREHOUSE</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[11px] font-mono font-bold bg-slate-100 text-slate-900 px-2.5 py-1 rounded border border-slate-300 inline-block">
                  No: {data.documentNumber}
                </span>
                <p className="text-xs text-slate-500 mt-1.5">Tanggal: {formattedDate}</p>
                <span className="inline-block mt-1 text-[10px] uppercase font-black px-2 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                  {data.transferStatus || 'TRANSFER'}
                </span>
              </div>
            </div>

            {/* Title */}
            <div className="text-center my-3">
              <h2 className="text-base font-extrabold uppercase tracking-wide text-slate-900">
                SURAT BUKTI TRANSFER TABUNG ANTAR-GUDANG
              </h2>
            </div>

            {/* Information Grid Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">Gudang Asal (Source):</span>
                    <span className="font-extrabold text-blue-700">WH {data.sourceWarehouse}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">Gudang Tujuan (Dest):</span>
                    <span className="font-extrabold text-emerald-700">WH {data.destinationWarehouse}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">Storeman Pengirim:</span>
                    <span className="font-bold text-slate-800">{data.senderPIC}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">Rencana Penerima:</span>
                    <span className="font-bold text-slate-800">{data.receiverPIC || '-'}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">Driver / Pengemudi:</span>
                    <span className="font-bold text-slate-800">{data.driverName || '-'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">No. Polisi Armada:</span>
                    <span className="font-mono font-bold text-slate-800">{data.vehicleNumber || '-'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">Komposisi Tabung:</span>
                    <span className="font-extrabold text-slate-900">
                      {cylindersList.length} Unit ({availableCylinders.length} Available, {emptyCylinders.length} Empty)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 font-medium w-36">Lampiran Driver:</span>
                    <span
                      className={`font-extrabold px-1.5 py-0.5 rounded text-[10px] ${
                        hasEmptyCylinders
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      }`}
                    >
                      {hasEmptyCylinders ? 'YA (Wajib Dibawa Driver)' : 'TIDAK PERLU (Semua Available)'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Success Save Banner */}
            {saveSuccessMsg && (
              <div className="p-3 mb-4 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 flex items-center justify-between gap-2 animate-fade-in print:hidden">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-bold">{saveSuccessMsg}</span>
                </div>
              </div>
            )}

            {/* Status Changes Notification & Save to DB Button */}
            {modifiedIndexes.size > 0 && (
              <div className="p-3 mb-4 rounded-xl bg-blue-50 border border-blue-300 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-3 animate-fade-in print:hidden">
                <div className="flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-600 shrink-0" />
                  <div>
                    <span className="font-bold">Perubahan Status Terdeteksi: </span>
                    <span>
                      {modifiedIndexes.size} status tabung telah disesuaikan. Format dokumen & lampiran driver langsung
                      disinkronkan.
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetCylinders}
                    disabled={isSavingDb}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold text-xs flex items-center gap-1 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveStatusChanges}
                    disabled={isSavingDb}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSavingDb ? 'Menyimpan...' : 'Simpan Status ke Database'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Notice Callout */}
            {hasEmptyCylinders ? (
              <div className="p-3 mb-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold">Perhatian Khusus Driver:</strong> Terdapat{' '}
                  <strong className="font-extrabold">{emptyCylinders.length} unit</strong> tabung berstatus{' '}
                  <strong className="font-extrabold text-amber-950">EMPTY (Kosong)</strong>. Dokumen ini
                  dilengkapi dengan <strong>Form Lampiran Pengangkutan Driver (Halaman 2)</strong> yang wajib
                  dibawa selama perjalanan dan diserahkan ke Storeman tujuan.
                </div>
              </div>
            ) : (
              <div className="p-3 mb-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold">Informasi:</strong> Seluruh tabung dalam transfer ini berstatus{' '}
                  <strong className="font-extrabold text-emerald-950">AVAILABLE (Berisi)</strong>. Sesuai
                  ketentuan operasional, form lampiran pengangkutan tabung kosong untuk driver{' '}
                  <span className="font-semibold underline">tidak diperlukan</span>.
                </div>
              </div>
            )}

            {/* Cylinders Table */}
            <div className="mb-6">
              <div className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>Rincian Tabung yang Ditransfer ({cylindersList.length} Unit)</span>
                <span className="text-[11px] text-slate-500 font-normal">
                  WH {data.sourceWarehouse} ➔ WH {data.destinationWarehouse}
                </span>
              </div>
              <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white text-[11px]">
                    <th className="p-2 border border-slate-300 text-center w-10">No</th>
                    <th className="p-2 border border-slate-300">Nomor Tabung</th>
                    <th className="p-2 border border-slate-300">Jenis Gas</th>
                    <th className="p-2 border border-slate-300">Ukuran / Kapasitas</th>
                    <th className="p-2 border border-slate-300">Status Aktual</th>
                    <th className="p-2 border border-slate-300 print:hidden text-center">Sesuaikan</th>
                    <th className="p-2 border border-slate-300">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {cylindersList.map((cyl, idx) => {
                    const isEmpty = (cyl.status || '').toUpperCase() === 'EMPTY';
                    return (
                      <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                        <td className="p-2 border border-slate-300 text-center font-medium">{idx + 1}</td>
                        <td className="p-2 border border-slate-300 font-mono font-bold text-slate-900">
                          {cyl.cylinderNumber}
                        </td>
                        <td className="p-2 border border-slate-300 font-medium">{cyl.gasType || '-'}</td>
                        <td className="p-2 border border-slate-300">{cyl.cylinderSize || 'Standard'}</td>
                        <td className="p-2 border border-slate-300">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black ${
                              isEmpty
                                ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            }`}
                          >
                            {isEmpty ? 'EMPTY (KOSONG)' : 'AVAILABLE (BERISI)'}
                          </span>
                        </td>
                        <td className="p-2 border border-slate-300 print:hidden text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleCylinderStatus(idx)}
                            className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[10px] font-semibold text-slate-700 transition cursor-pointer"
                            title="Klik untuk mengubah status aktual tabung ini"
                          >
                            Ubah ke {isEmpty ? 'AVAILABLE' : 'EMPTY'}
                          </button>
                        </td>
                        <td className="p-2 border border-slate-300 text-slate-600">{cyl.notes || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Notes if any */}
            {data.notes && (
              <div className="mb-6 p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600">
                <span className="font-bold text-slate-700">Catatan: </span>
                <span>{data.notes}</span>
              </div>
            )}

            {/* Signatures */}
            <div className="pt-4 border-t border-slate-200">
              <div className="grid grid-cols-3 gap-6 text-center text-xs">
                <div>
                  <p className="font-bold text-slate-800">Diserahkan Oleh (Storeman Asal):</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Gudang WH {data.sourceWarehouse}</p>
                  <div className="h-16 flex items-end justify-center">
                    <p className="font-semibold text-slate-800 border-b border-slate-400 pb-1 px-4">
                      {data.senderPIC}
                    </p>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Petugas Storeman Pengirim</p>
                </div>

                <div>
                  <p className="font-bold text-slate-800">Dibawa Oleh (Driver):</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {data.vehicleNumber ? `Armada: ${data.vehicleNumber}` : 'Pengemudi / Ekspedisi'}
                  </p>
                  <div className="h-16 flex items-end justify-center">
                    <p className="font-semibold text-slate-800 border-b border-slate-400 pb-1 px-4">
                      {data.driverName || '( ............................................ )'}
                    </p>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Driver Pengangkut Tabung</p>
                </div>

                <div>
                  <p className="font-bold text-slate-800">Diterima Oleh (Storeman Tujuan):</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Gudang WH {data.destinationWarehouse}</p>
                  <div className="h-16 flex items-end justify-center">
                    <p className="font-semibold text-slate-800 border-b border-slate-400 pb-1 px-4">
                      {data.receiverPIC || '( ............................................ )'}
                    </p>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Petugas Storeman Penerima</p>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* PAGE 2: DRIVER ATTACHMENT (ONLY FOR EMPTY CYLINDERS) */}
          {/* ========================================================================= */}
          {hasEmptyCylinders ? (
            <div
              className={`max-w-3xl mx-auto bg-white text-slate-900 p-8 rounded-xl shadow-lg border border-slate-200 print:shadow-none print:border-none print:p-0 print:max-w-none print:break-before-page mt-6 print:mt-0 ${
                activeViewTab === 'MAIN' ? 'hidden print:block' : 'block'
              }`}
            >
              {/* Kop Lampiran */}
              <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4 mb-4">
                <div>
                  <h1 className="text-xl font-black text-slate-900 tracking-wider">
                    PT ANTANG GUNUNG MERATUS
                  </h1>
                  <p className="text-xs text-slate-500 font-medium">
                    Supply Chain Management & Industrial Gas Cylinder Asset Management
                  </p>
                  <div className="mt-2 text-xs font-black text-amber-700 flex items-center gap-1.5 uppercase">
                    <Truck className="w-4 h-4" />
                    <span>LAMPIRAN KHUSUS PENGANGKUTAN DRIVER (TABUNG KOSONG / EMPTY)</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-mono font-bold bg-amber-50 text-amber-900 px-2.5 py-1 rounded border border-amber-300 inline-block">
                    Lampiran SJ No: {data.documentNumber}
                  </span>
                  <p className="text-xs text-slate-500 mt-1.5">Tanggal: {formattedDate}</p>
                  <span className="inline-block mt-1 text-[10px] uppercase font-black px-2 py-0.5 rounded bg-amber-600 text-white">
                    FORM WAJIB DRIVER
                  </span>
                </div>
              </div>

              {/* Title & Banner */}
              <div className="text-center my-3 bg-amber-50 border border-amber-200 p-2.5 rounded-xl">
                <h2 className="text-sm font-black uppercase tracking-wide text-amber-950">
                  SURAT JALAN & LAMPIRAN PENGANGKUTAN DRIVER (KHUSUS TABUNG KOSONG)
                </h2>
                <p className="text-[11px] text-amber-800 font-medium mt-0.5">
                  Wajib Dibawa oleh Pengemudi / Driver Selama Perjalanan Antar-Warehouse
                </p>
              </div>

              {/* Driver & Trip Info Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-4 text-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium w-36">Driver / Pengemudi:</span>
                      <span className="font-extrabold text-slate-900">{data.driverName || 'Driver Ekspedisi'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium w-36">No. Polisi Armada:</span>
                      <span className="font-mono font-extrabold text-blue-700">{data.vehicleNumber || '-'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium w-36">Rute Pengiriman:</span>
                      <span className="font-bold text-slate-800 flex items-center gap-1">
                        WH {data.sourceWarehouse} <ArrowRight className="w-3 h-3 text-slate-400" /> WH{' '}
                        {data.destinationWarehouse}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium w-36">Total Tabung Kosong:</span>
                      <span className="font-extrabold text-amber-800">{emptyCylinders.length} Unit Tabung EMPTY</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium w-36">Status Kondisi:</span>
                      <span className="font-bold text-slate-800">EMPTY / HABIS PAKAI (KOSONG)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-medium w-36">Pemeriksaan Fisik:</span>
                      <span className="font-bold text-emerald-700">Wajib Cek Valve & Safety Cap</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Driver Safety Instructions */}
              <div className="mb-4 p-3 bg-amber-50/80 rounded-xl border border-amber-200 text-xs text-amber-950 space-y-1">
                <p className="font-extrabold flex items-center gap-1.5 text-amber-900">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  <span>Petunjuk Keselamatan & Prosedur Driver:</span>
                </p>
                <ol className="list-decimal pl-5 space-y-0.5 text-[11px] text-amber-900 leading-relaxed">
                  <li>Pastikan seluruh tabung kosong diletakkan berdiri tegak dan diikat kokoh menggunakan webbing / palet.</li>
                  <li>Periksa bahwa katup utama (main valve) tertutup rapat dan tutup pengaman tabung (cap) terpasang.</li>
                  <li>Bawa lembar lampiran ini di dalam kendaraan selama perjalanan antar-gudang.</li>
                  <li>Serahkan dokumen ini kepada Storeman Gudang {data.destinationWarehouse} untuk pencocokan fisik sebelum membongkar muatan.</li>
                </ol>
              </div>

              {/* Table of EMPTY cylinders only */}
              <div className="mb-6">
                <div className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center justify-between">
                  <span>Daftar Rincian Tabung Kosong yang Diangkut Driver ({emptyCylinders.length} Unit)</span>
                  <span className="text-[11px] text-amber-700 font-bold">Khusus Status EMPTY</span>
                </div>
                <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-amber-800 text-white text-[11px]">
                      <th className="p-2 border border-slate-300 text-center w-10">No</th>
                      <th className="p-2 border border-slate-300">Nomor Tabung Kosong</th>
                      <th className="p-2 border border-slate-300">Jenis Gas</th>
                      <th className="p-2 border border-slate-300">Ukuran</th>
                      <th className="p-2 border border-slate-300 text-center">Status</th>
                      <th className="p-2 border border-slate-300 text-center">Tutup Valve (Cap)</th>
                      <th className="p-2 border border-slate-300 text-center">Cek Driver</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emptyCylinders.map((cyl, idx) => (
                      <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-amber-50/40'}>
                        <td className="p-2 border border-slate-300 text-center font-medium">{idx + 1}</td>
                        <td className="p-2 border border-slate-300 font-mono font-bold text-slate-900">
                          {cyl.cylinderNumber}
                        </td>
                        <td className="p-2 border border-slate-300 font-medium">{cyl.gasType || '-'}</td>
                        <td className="p-2 border border-slate-300">{cyl.cylinderSize || 'Standard'}</td>
                        <td className="p-2 border border-slate-300 text-center">
                          <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                            EMPTY
                          </span>
                        </td>
                        <td className="p-2 border border-slate-300 text-center text-[11px] text-emerald-700 font-semibold">
                          Terpasang & Rapat
                        </td>
                        <td className="p-2 border border-slate-300 text-center font-mono font-semibold text-slate-500">
                          [ &nbsp;&nbsp; ]
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Driver 3-Party Handover Signatures */}
              <div className="pt-4 border-t border-slate-200">
                <div className="grid grid-cols-3 gap-6 text-center text-xs">
                  <div>
                    <p className="font-bold text-slate-800">1. Diserahkan Oleh:</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Storeman WH {data.sourceWarehouse}</p>
                    <div className="h-16 flex items-end justify-center">
                      <p className="font-semibold text-slate-800 border-b border-slate-400 pb-1 px-4">
                        {data.senderPIC}
                      </p>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">Serah Fisik Tabung Kosong</p>
                  </div>

                  <div>
                    <p className="font-bold text-slate-800">2. Diangkut Oleh:</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Driver / Pengemudi</p>
                    <div className="h-16 flex items-end justify-center">
                      <p className="font-semibold text-slate-800 border-b border-slate-400 pb-1 px-4">
                        {data.driverName || 'Driver Ekspedisi'}
                      </p>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {data.vehicleNumber ? `Plat: ${data.vehicleNumber}` : 'Armada Pengangkut'}
                    </p>
                  </div>

                  <div>
                    <p className="font-bold text-slate-800">3. Diterima Oleh:</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Storeman WH {data.destinationWarehouse}</p>
                    <div className="h-16 flex items-end justify-center">
                      <p className="font-semibold text-slate-800 border-b border-slate-400 pb-1 px-4">
                        {data.receiverPIC || '( ............................................ )'}
                      </p>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">Verifikasi Fisik Tabung Kosong</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* When no empty cylinders, show an explanation in preview tab if clicked */
            activeViewTab === 'DRIVER_ATTACHMENT' && (
              <div className="max-w-2xl mx-auto bg-white p-8 rounded-xl text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Form Lampiran Driver Tidak Diperlukan
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Seluruh tabung yang ditransfer dalam dokumen ini berstatus <strong>AVAILABLE (Berisi)</strong>. Sesuai
                  ketentuan sistem, Form Lampiran Pengangkutan Tabung Kosong untuk driver hanya diterbitkan jika
                  terdapat tabung yang berstatus <strong>EMPTY</strong>.
                </p>
                <button
                  onClick={() => setActiveViewTab('MAIN')}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold"
                >
                  Kembali ke Bukti Transfer Utama
                </button>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
