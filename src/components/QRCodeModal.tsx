import React, { useEffect, useState } from 'react';
import { Cylinder } from '../types';
import QRCode from 'qrcode';
import {
  X,
  QrCode,
  Download,
  Printer,
  Copy,
  Check,
  Building2,
  MapPin,
  Flame,
  Clock,
  ShieldCheck,
  Eye,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { AgingBadge } from './AgingBadge';
import { getVendorName } from '../utils/vendorUtils';

interface Props {
  cylinder: Cylinder | null;
  onClose: () => void;
  onViewDetails?: (cylinder: Cylinder) => void;
}

export const QRCodeModal: React.FC<Props> = ({
  cylinder,
  onClose,
  onViewDetails,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copiedId, setCopiedId] = useState(false);
  const [isGenerating, setIsGenerating] = useState(true);

  const uniqueCylinderId = cylinder?.cylinderId || cylinder?.cylinderNumber || '';

  useEffect(() => {
    if (!cylinder || !uniqueCylinderId) return;

    setIsGenerating(true);
    // Generate high-contrast, high-resolution QR code based on unique Cylinder ID
    QRCode.toDataURL(
      uniqueCylinderId,
      {
        width: 360,
        margin: 2,
        errorCorrectionLevel: 'H', // High error correction level for curved gas cylinders
        color: {
          dark: '#0F172A',
          light: '#FFFFFF',
        },
      },
      (err, url) => {
        setIsGenerating(false);
        if (!err && url) {
          setDataUrl(url);
        }
      }
    );
  }, [cylinder, uniqueCylinderId]);

  if (!cylinder) return null;

  const handleCopyId = () => {
    navigator.clipboard.writeText(uniqueCylinderId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handlePrint = () => {
    if (!dataUrl) return;

    const printWindow = window.open('', '_blank', 'width=650,height=800');
    if (!printWindow) return;

    const printDate = new Date().toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const receiveDateRaw = cylinder.holdingStartDate || cylinder.createdAt || cylinder.lastMovementDate || '';
    let formattedReceiveDate = '-';
    if (receiveDateRaw) {
      try {
        const d = new Date(receiveDateRaw);
        if (!isNaN(d.getTime())) {
          formattedReceiveDate = d.toLocaleDateString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
          });
        } else {
          formattedReceiveDate = receiveDateRaw;
        }
      } catch {
        formattedReceiveDate = receiveDateRaw;
      }
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Label QR Tabung - ${cylinder.cylinderNumber}</title>
          <style>
            @page {
              size: 70mm 50mm landscape;
              margin: 0mm;
            }
            * {
              box-sizing: border-box;
              margin: 0;
              padding: 0;
            }
            body {
              font-family: Arial, Helvetica, "Segoe UI", sans-serif;
              color: #000;
              background: #fff;
              display: flex;
              justify-content: center;
              align-items: center;
              height: 100vh;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .label-container {
              width: 70mm;
              height: 50mm;
              max-height: 50mm;
              padding: 1.8mm 2.2mm;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              background: #fff;
              overflow: hidden;
            }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 1.2px solid #000;
              padding-bottom: 1px;
              margin-bottom: 1.5px;
            }
            .company {
              font-size: 7.5pt;
              font-weight: 900;
              text-transform: uppercase;
              color: #000;
              letter-spacing: 0;
            }
            .system-name {
              font-size: 5.8pt;
              font-weight: 800;
              color: #000;
            }
            .content-body {
              display: flex;
              gap: 2mm;
              align-items: center;
              flex: 1;
              min-height: 0;
            }
            .qr-wrap {
              flex-shrink: 0;
              display: flex;
              flex-direction: column;
              align-items: center;
            }
            .qr-img {
              width: 24mm;
              height: 24mm;
              display: block;
              image-rendering: pixelated;
            }
            .qr-id {
              font-family: monospace;
              font-size: 5.5pt;
              color: #000;
              margin-top: 1px;
              font-weight: 800;
            }
            .info-wrap {
              flex: 1;
              display: flex;
              flex-direction: column;
              justify-content: center;
              overflow: hidden;
            }
            .cyl-title {
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
              font-size: 10pt;
              font-weight: 900;
              letter-spacing: 0;
              color: #ffffff;
              background: #000000;
              padding: 1px 3px;
              border-radius: 2px;
              text-align: center;
              margin-bottom: 1.5px;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .spec-table {
              width: 100%;
              border-collapse: collapse;
              font-size: 6.5pt;
              table-layout: fixed;
            }
            .spec-table td {
              padding: 0.8px 1px;
              border-bottom: 0.8px solid #000;
              word-break: break-word;
              overflow: hidden;
            }
            .spec-table td.label {
              font-weight: 800;
              color: #000;
              width: 36%;
              font-size: 6pt;
              white-space: nowrap;
            }
            .spec-table td.val {
              font-weight: 900;
              color: #000;
              font-size: 6.5pt;
              overflow-wrap: anywhere;
            }
            .status-tag {
              display: inline-block;
              font-weight: 900;
              padding: 0.2px 2.5px;
              border-radius: 2px;
              border: 0.8px solid #000;
              font-size: 5.8pt;
              text-transform: uppercase;
              background: #fff;
              color: #000;
            }
            .footer {
              border-top: 0.8px solid #000;
              padding-top: 1px;
              font-size: 5pt;
              font-weight: 700;
              color: #000;
              display: flex;
              justify-content: space-between;
              align-items: center;
            }
            @media print {
              body {
                padding: 0;
                margin: 0;
                height: auto;
                width: 70mm;
                height: 50mm;
              }
              .label-container {
                border: none;
                width: 70mm;
                height: 50mm;
              }
            }
          </style>
        </head>
        <body>
          <div class="label-container">
            <div class="header">
              <div class="company">PT ANTANG GUNUNG MERATUS</div>
              <div class="system-name">CYLINDER TRACKING</div>
            </div>

            <div class="content-body">
              <div class="qr-wrap">
                <img src="${dataUrl}" class="qr-img" alt="QR ${cylinder.cylinderNumber}" />
                <div class="qr-id">${uniqueCylinderId}</div>
              </div>
              <div class="info-wrap">
                <div class="cyl-title">${cylinder.cylinderNumber}</div>
                <table class="spec-table">
                  <tr>
                    <td class="label">Jenis Gas:</td>
                    <td class="val">${cylinder.gasType}</td>
                  </tr>
                  <tr>
                    <td class="label">Kapasitas:</td>
                    <td class="val">${cylinder.cylinderSize || cylinder.capacity || '-'}</td>
                  </tr>
                  <tr>
                    <td class="label">Vendor:</td>
                    <td class="val">${getVendorName(cylinder.vendorId, cylinder.vendorName)}</td>
                  </tr>
                  <tr>
                    <td class="label">Tgl Masuk:</td>
                    <td class="val">${formattedReceiveDate}</td>
                  </tr>
                  <tr>
                    <td class="label">Status:</td>
                    <td class="val"><span class="status-tag">${cylinder.currentStatus || cylinder.status}</span></td>
                  </tr>
                </table>
              </div>
            </div>

            <div class="footer">
              <span>Print: ${printDate}</span>
              <span>Thermal 70x50mm Die-Cut</span>
            </div>
          </div>
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
                window.close();
              }, 300);
            };
          </script>
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto animate-fade-in">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl w-full max-w-[440px] max-h-[calc(100dvh-32px)] shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-[#CBD5E1] flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 border border-blue-200 text-[#2563EB] rounded-xl shadow-xs">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm text-[#0F172A]">
                  Label QR Code Tabung
                </h3>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200">
                  ID-Based
                </span>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Pindai dengan kamera smartphone untuk detail & transaksi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4 bg-white">
          {/* QR Code Card */}
          <div className="p-4 bg-[#F8FAFC] border border-[#CBD5E1] rounded-2xl flex flex-col items-center shadow-2xs">
            {isGenerating ? (
              <div className="w-48 h-48 sm:w-52 sm:h-52 flex flex-col items-center justify-center text-[#64748B] gap-2">
                <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
                <span className="text-xs font-semibold">Membuat QR Code...</span>
              </div>
            ) : dataUrl ? (
              <>
                <img
                  src={dataUrl}
                  alt={`QR Code ${cylinder.cylinderNumber}`}
                  className="w-48 h-48 sm:w-52 sm:h-52 object-contain bg-white p-2 rounded-xl border border-[#CBD5E1] shadow-2xs"
                />
                <span className="mt-2.5 text-[10px] font-extrabold text-[#64748B] tracking-wider uppercase">
                  Scan dengan kamera smartphone
                </span>
              </>
            ) : (
              <div className="w-48 h-48 sm:w-52 sm:h-52 flex items-center justify-center text-rose-600 text-xs font-medium">
                Gagal memuat QR Code
              </div>
            )}
          </div>

          {/* Cylinder Identity & Info Card */}
          <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-2xl p-3.5 space-y-3">
            {/* Header Area: Number & Status */}
            <div className="flex items-center justify-between pb-2.5 border-b border-[#CBD5E1]">
              <div>
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider block">
                  Nomor Tabung
                </span>
                <span className="text-base font-black font-mono text-[#0F172A] tracking-wide">
                  {cylinder.cylinderNumber}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-[#64748B] uppercase font-bold tracking-wider block mb-0.5">
                  Status
                </span>
                <StatusBadge status={cylinder.currentStatus || cylinder.status} />
              </div>
            </div>

            {/* Cylinder ID with copy */}
            <div className="flex items-center justify-between text-xs bg-white p-2.5 rounded-xl border border-[#CBD5E1]">
              <span className="text-[#64748B] text-[11px] font-medium">Unique Cylinder ID:</span>
              <button
                type="button"
                onClick={handleCopyId}
                className="flex items-center gap-1.5 font-mono text-[#2563EB] hover:text-blue-700 font-bold transition"
                title="Salin Cylinder ID"
              >
                <span>{uniqueCylinderId}</span>
                {copiedId ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                )}
              </button>
            </div>

            {/* 2-Column Specs: Gas Type & Capacity */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-white p-2.5 rounded-xl border border-[#CBD5E1]">
                <span className="text-[10px] text-[#64748B] block font-medium">Jenis Gas:</span>
                <span className="font-bold text-[#0F172A] flex items-center gap-1 mt-0.5">
                  <Flame className="w-3 h-3 text-[#2563EB] shrink-0" />
                  <span className="truncate">{cylinder.gasType}</span>
                </span>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-[#CBD5E1]">
                <span className="text-[10px] text-[#64748B] block font-medium">Kapasitas / Ukuran:</span>
                <span className="font-bold text-[#0F172A] truncate block mt-0.5">
                  {cylinder.cylinderSize || cylinder.capacity || '-'}
                </span>
              </div>
            </div>

            {/* 2-Column Specs: Location & Vendor */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-white p-2.5 rounded-xl border border-[#CBD5E1]">
                <span className="text-[10px] text-[#64748B] block font-medium">Lokasi Gudang:</span>
                <span className="font-bold text-[#0F172A] flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 text-[#2563EB] shrink-0" />
                  <span>WH {cylinder.currentWarehouse || '-'}</span>
                </span>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-[#CBD5E1]">
                <span className="text-[10px] text-[#64748B] block font-medium">Tanggal Masuk (Receive):</span>
                <span className="font-bold text-[#0F172A] truncate block mt-0.5 font-mono">
                  {cylinder.holdingStartDate || cylinder.createdAt?.slice(0, 10) || '-'}
                </span>
              </div>
            </div>

            {/* Aging Row */}
            <div className="flex items-center justify-between pt-2.5 border-t border-[#CBD5E1] text-xs">
              <span className="text-[#64748B] flex items-center gap-1 font-medium">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Aging Tabung:</span>
              </span>
              <AgingBadge statusChangedAt={cylinder.holdingStartDate || cylinder.statusChangedAt} size="sm" />
            </div>
          </div>

          {/* Thermal Print Setup Tip */}
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-[11px] text-amber-950 space-y-1.5 shadow-2xs">
            <div className="font-extrabold flex items-center gap-1.5 text-amber-950">
              <Printer className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Panduan Setting Driver Printer Thermal (70mm x 50mm Die-Cut):</span>
            </div>
            <ul className="list-disc list-inside text-amber-900 space-y-1 font-medium">
              <li><strong>Ukuran Kertas (Paper Size):</strong> Set ke <code>70 x 50 mm</code> (Die-Cut Label) pada preferensi printer.</li>
              <li><strong>Orientasi (Orientation):</strong> Pilih <code>Landscape (Mendatar)</code>.</li>
              <li><strong>Margin Halaman:</strong> Set ke <code>None</code> atau <code>0 mm</code> (Tanpa Margin Header/Footer).</li>
              <li><strong>Skala Cetak (Scale):</strong> Gunakan <code>100%</code> / <code>Actual Size</code> (Jangan gunakan "Fit to Page").</li>
              <li><strong>Kepadatan Cetak (Dither/Darkness):</strong> Set ke <code>Monochrome / High Darkness</code> agar garis & QR tajam terbaca scanner.</li>
            </ul>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handlePrint}
                disabled={!dataUrl}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-xs transition h-[40px]"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Label (Stiker)</span>
              </button>

              {dataUrl && (
                <a
                  href={dataUrl}
                  download={`QR_${cylinder.cylinderNumber}_${uniqueCylinderId}.png`}
                  className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-white hover:bg-[#F1F5F9] text-[#0F172A] text-xs font-semibold rounded-xl border border-[#CBD5E1] transition h-[40px]"
                >
                  <Download className="w-4 h-4 text-[#2563EB]" />
                  <span>Download PNG</span>
                </a>
              )}
            </div>

            {onViewDetails && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewDetails(cylinder);
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-white hover:bg-[#F1F5F9] text-[#2563EB] border border-[#CBD5E1] text-xs font-semibold transition h-[40px]"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Buka Detail Lengkap & Aksi Operasional</span>
              </button>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex items-center justify-between text-xs text-[#64748B] shrink-0">
          <span className="flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>ISO/IEC 18004 Compliant</span>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] text-[#0F172A] font-semibold border border-[#CBD5E1] transition"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
