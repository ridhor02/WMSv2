import React from 'react';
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
  ShieldCheck,
  Truck,
  Calendar,
} from 'lucide-react';
import { getWarehousePicName, getStoremanLoginName } from '../utils/vendorUtils';

export interface ReturnOutputData {
  documentNumber: string;
  deliveryNoteNumber?: string;
  transactionType: 'RETURN_TO_VENDOR' | 'RETURN_FROM_DEPT';
  returnDate: string;
  sourceWarehouseOrDept: string;
  destinationVendorOrWarehouse: string;
  vendorContactPerson?: string;
  condition: string;
  notes?: string;
  senderPIC: string;
  supervisorName?: string;
  vendorPIC?: string;
  cylinders: {
    cylinderNumber: string;
    gasType?: string;
    cylinderSize?: string;
    status?: string;
    notes?: string;
  }[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: ReturnOutputData | null;
  autoPrint?: boolean;
}

export const ReturnOutputPdfModal: React.FC<Props> = ({ isOpen, onClose, data, autoPrint = false }) => {
  React.useEffect(() => {
    if (isOpen && data && autoPrint) {
      const timer = setTimeout(() => {
        window.print();
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [isOpen, data, autoPrint]);

  if (!isOpen || !data) return null;

  const displayStoreman = getStoremanLoginName(null, data.senderPIC);
  const displaySupervisor = getWarehousePicName(
    data.sourceWarehouseOrDept,
    undefined,
    data.supervisorName
  );

  const todayStr = data.returnDate || new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();

      // Header Kop Surat
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.setTextColor(15, 23, 42);
      pdf.text('PT ANTANG GUNUNG MERATUS', 14, 15);

      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(100, 116, 139);
      pdf.text('Supply Chain Management & Industrial Gas Cylinder Asset Management', 14, 20);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`No. Dokumen: ${data.documentNumber}`, pageWidth - 14, 15, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.text(`Tanggal: ${data.returnDate}`, pageWidth - 14, 20, { align: 'right' });

      // Line Separator
      pdf.setLineWidth(0.5);
      pdf.setDrawColor(15, 23, 42);
      pdf.line(14, 23, pageWidth - 14, 23);

      // Title
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(15, 23, 42);
      pdf.text('FORM SERAH TERIMA PENGEMBALIAN TABUNG GAS', pageWidth / 2, 30, { align: 'center' });

      // Info Box
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(226, 232, 240);
      pdf.roundedRect(14, 34, pageWidth - 28, 28, 2, 2, 'FD');

      pdf.setFontSize(8.5);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`Jenis Transaksi: ${data.transactionType === 'RETURN_TO_VENDOR' ? 'Pengembalian ke Vendor (RTV)' : 'Pengembalian dari Unit/Dept'}`, 18, 40);
      pdf.text(`Warehouse / Lokasi Asal: ${data.sourceWarehouseOrDept}`, 18, 46);
      pdf.text(`Tujuan / Penerima: ${data.destinationVendorOrWarehouse}`, 18, 52);

      pdf.text(`No. Surat Jalan / DO: ${data.deliveryNoteNumber || '-'}`, 115, 40);
      pdf.text(`Kondisi Tabung: ${data.condition}`, 115, 46);
      pdf.text(`PIC Pengirim / Storeman: ${displayStoreman}`, 115, 52);

      // Table of Cylinders
      const tableRows = data.cylinders.map((cyl, idx) => [
        idx + 1,
        cyl.cylinderNumber,
        cyl.gasType || '-',
        cyl.cylinderSize || 'Standard',
        cyl.status || data.condition,
        cyl.notes || '-',
      ]);

      autoTable(pdf, {
        startY: 65,
        head: [['No', 'Nomor Tabung', 'Jenis Gas', 'Ukuran', 'Status Kondisi', 'Catatan']],
        body: tableRows,
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5, fontStyle: 'bold' },
        bodyStyles: { fontSize: 8, textColor: [51, 65, 85] },
        margin: { left: 14, right: 14 },
      });

      const finalY = (pdf as any).lastAutoTable?.finalY || 120;

      // Notes
      if (data.notes) {
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(8);
        pdf.setTextColor(100, 116, 139);
        pdf.text(`Catatan Tambahan: ${data.notes}`, 14, finalY + 7);
      }

      // Validasi 3 Pihak Signatures Block
      const sigY = finalY + (data.notes ? 16 : 10);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(15, 23, 42);

      // Storeman
      pdf.text('Disiapkan Oleh (Storeman):', 25, sigY);
      pdf.setFont('helvetica', 'normal');
      pdf.text(displayStoreman, 25, sigY + 20);
      pdf.text('( ............................................ )', 25, sigY + 25);
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Petugas Gudang / Inventory', 25, sigY + 29);

      // Supervisor
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Diperiksa Oleh (Supervisor):', 85, sigY);
      pdf.setFont('helvetica', 'normal');
      pdf.text(displaySupervisor, 85, sigY + 20);
      pdf.text('( ............................................ )', 85, sigY + 25);
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Supervisor / Logistik Manager', 85, sigY + 29);

      // Vendor / Penerima
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Diterima Oleh (Vendor):', 145, sigY);
      pdf.setFont('helvetica', 'normal');
      pdf.text(data.vendorPIC || data.vendorContactPerson || '(Perwakilan Vendor)', 145, sigY + 20);
      pdf.text('( ............................................ )', 145, sigY + 25);
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text('Driver / Representative Vendor', 145, sigY + 29);

      pdf.save(`FORM-PENGEMBALIAN-${data.documentNumber}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF download:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-xs overflow-y-auto print:p-0 print:bg-white print:static print:inset-auto">
      {/* Container */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[95vh] print:max-h-none print:bg-white print:border-none print:shadow-none print:rounded-none">
        {/* Top Control Bar (Hidden on print) */}
        <div className="p-4 bg-slate-800/90 border-b border-slate-700 flex flex-wrap items-center justify-between gap-3 print:hidden shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <span>Form Output Pengembalian Tabung (PDF)</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono font-bold">
                  VALIDASI 3 PIHAK
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Form resmi dengan validasi Storeman, Supervisor, dan Vendor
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

        {/* Printable Document Paper */}
        <div id="printable-return-document" className="p-8 sm:p-12 overflow-y-auto bg-white text-slate-900 print:p-0 print:overflow-visible font-sans">
          <style>{`
            @media print {
              body * {
                visibility: hidden;
              }
              #printable-return-document, #printable-return-document * {
                visibility: visible;
              }
              #printable-return-document {
                position: absolute;
                left: 0;
                top: 0;
                width: 100%;
                margin: 0;
                padding: 10mm;
                background: white !important;
                color: black !important;
              }
            }
          `}</style>

          {/* Letterhead Header */}
          <div className="border-b-2 border-slate-900 pb-5 mb-6 flex items-start justify-between">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-slate-900 rounded-xl flex items-center justify-center text-white font-black text-sm text-center leading-tight tracking-wider">
                AGM
              </div>
              <div>
                <h1 className="text-lg font-black uppercase tracking-wider text-slate-900">
                  PT ANTANG GUNUNG MERATUS
                </h1>
                <p className="text-xs font-semibold text-slate-600">
                  Supply Chain Management & Industrial Gas Cylinder Asset Management
                </p>
                <p className="text-[11px] text-slate-500">
                  Kawasan Mining Site & Logistics Yard • Central Gas Facility
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-mono font-bold text-slate-500">No. Dokumen:</div>
              <div className="text-xs font-mono font-black text-purple-950 bg-purple-50 px-2 py-1 rounded border border-purple-200 inline-block mb-1">
                {data.documentNumber}
              </div>
              <div className="text-[11px] text-slate-600">Tanggal: {todayStr}</div>
            </div>
          </div>

          {/* Document Title */}
          <div className="text-center my-5">
            <h2 className="text-base sm:text-lg font-black uppercase tracking-wide text-slate-900 underline decoration-2 underline-offset-4">
              FORM SERAH TERIMA PENGEMBALIAN TABUNG GAS
            </h2>
            <p className="text-xs font-medium text-slate-600 mt-1">
              {data.transactionType === 'RETURN_TO_VENDOR'
                ? 'OFFICIAL VENDOR RETURN HANDOVER FORM'
                : 'OFFICIAL DEPARTMENT RETURN HANDOVER FORM'}
            </p>
          </div>

          {/* Transaction Metadata Grid */}
          <div className="grid grid-cols-2 gap-4 my-6 p-4 rounded-xl border border-slate-200 bg-slate-50/80 text-xs">
            <div className="space-y-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">JENIS TRANSAKSI:</span>
                <span className="font-bold text-slate-900">
                  {data.transactionType === 'RETURN_TO_VENDOR'
                    ? 'Pengembalian ke Vendor (Return to Vendor)'
                    : 'Pengembalian dari Unit / Departemen'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">LOKASI / WAREHOUSE ASAL:</span>
                <span className="font-bold text-blue-700">{data.sourceWarehouseOrDept}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">TUJUAN / PENERIMA:</span>
                <span className="font-bold text-purple-700">{data.destinationVendorOrWarehouse}</span>
              </div>
            </div>

            <div className="space-y-2">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">NO. SURAT JALAN / DO:</span>
                <span className="font-mono font-bold text-slate-900">{data.deliveryNoteNumber || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">KONDISI TABUNG:</span>
                <span className="font-bold text-emerald-700">{data.condition}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">PETUGAS STOREMAN:</span>
                <span className="font-semibold text-slate-800">{displayStoreman}</span>
              </div>
            </div>
          </div>

          {/* Cylinder Items Table */}
          <div className="my-6">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-2">
              Daftar Tabung Dikembalikan ({data.cylinders.length} Unit)
            </h3>
            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white text-[10px] uppercase font-bold tracking-wider">
                    <th className="p-2 border-r border-slate-700 text-center w-10">No</th>
                    <th className="p-2 border-r border-slate-700">Nomor Tabung</th>
                    <th className="p-2 border-r border-slate-700">Jenis Gas</th>
                    <th className="p-2 border-r border-slate-700">Ukuran</th>
                    <th className="p-2 border-r border-slate-700">Status / Kondisi</th>
                    <th className="p-2">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.cylinders.map((cyl, idx) => (
                    <tr key={cyl.cylinderNumber || idx} className="hover:bg-slate-50">
                      <td className="p-2 border-r border-slate-200 text-center font-bold text-slate-600">{idx + 1}</td>
                      <td className="p-2 border-r border-slate-200 font-mono font-bold text-slate-900">{cyl.cylinderNumber}</td>
                      <td className="p-2 border-r border-slate-200 font-semibold text-slate-800">{cyl.gasType || '-'}</td>
                      <td className="p-2 border-r border-slate-200 text-slate-600">{cyl.cylinderSize || 'Standard'}</td>
                      <td className="p-2 border-r border-slate-200 font-bold text-emerald-700">{cyl.status || data.condition}</td>
                      <td className="p-2 text-slate-600 italic">{cyl.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {data.notes && (
            <div className="my-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              <strong className="font-bold">Catatan Tambahan:</strong> {data.notes}
            </div>
          )}

          {/* 3-Party Validation & Signature Block */}
          <div className="mt-8 pt-4 border-t-2 border-slate-800">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900 text-center mb-6">
              VALIDASI & TANDA TANGAN SERAH TERIMA 3 PIHAK
            </h4>

            <div className="grid grid-cols-3 gap-6 text-center text-xs">
              {/* Storeman */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">1. STOREMAN / PETUGAS GUDANG</div>
                  <p className="font-semibold text-slate-700 mt-1 mb-8">Disiapkan & Diserahkan Oleh:</p>
                </div>
                <div>
                  <div className="font-bold text-slate-900 mb-1">{displayStoreman}</div>
                  <div className="border-t border-slate-400 pt-1 font-mono text-[11px] text-slate-600">
                    ( .................................................. )
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-300">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>VERIFIED STOREMAN</span>
                  </div>
                </div>
              </div>

              {/* Supervisor */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">2. SUPERVISOR GUDANG / LOGISTIK</div>
                  <p className="font-semibold text-slate-700 mt-1 mb-8">Diperiksa & Disetujui Oleh:</p>
                </div>
                <div>
                  <div className="font-bold text-slate-900 mb-1">
                    {displaySupervisor}
                  </div>
                  <div className="border-t border-slate-400 pt-1 font-mono text-[11px] text-slate-600">
                    ( .................................................. )
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold border border-blue-300">
                    <ShieldCheck className="w-3 h-3" />
                    <span>APPROVED SUPERVISOR</span>
                  </div>
                </div>
              </div>

              {/* Vendor */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">3. VENDOR / PERWAKILAN PENERIMA</div>
                  <p className="font-semibold text-slate-700 mt-1 mb-8">Diterima Oleh:</p>
                </div>
                <div>
                  <div className="font-bold text-slate-900 mb-1">
                    {data.vendorPIC || data.vendorContactPerson || '(Perwakilan Vendor)'}
                  </div>
                  <div className="border-t border-slate-400 pt-1 font-mono text-[11px] text-slate-600">
                    ( .................................................. )
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold border border-purple-300">
                    <Truck className="w-3 h-3" />
                    <span>VERIFIKASI FISIK VENDOR</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Legal statement */}
          <div className="mt-6 pt-3 border-t border-slate-200 text-[10px] text-slate-500 text-center italic">
            Formulir serah terima ini berlaku sebagai bukti fisik sah dan tercatat secara otomatis di Sistem Inventaris Tabung Gas PT Antang Gunung Meratus.
          </div>
        </div>
      </div>
    </div>
  );
};
