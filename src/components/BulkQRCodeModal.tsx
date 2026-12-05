import React, { useEffect, useState, useMemo } from 'react';
import { Cylinder } from '../types';
import QRCode from 'qrcode';
import { getVendorName } from '../utils/vendorUtils';
import {
  X,
  Printer,
  QrCode,
  Check,
  CheckSquare,
  Square,
  Building2,
  Calendar,
  Layers,
  MapPin,
  Sparkles,
  Download,
  Flame,
  Clock,
  ShieldCheck,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  cylinders: Cylinder[];
}

export const BulkQRCodeModal: React.FC<Props> = ({ isOpen, onClose, cylinders }) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [isGenerating, setIsGenerating] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Sync selected IDs when cylinders prop changes
  useEffect(() => {
    if (cylinders && cylinders.length > 0) {
      setSelectedIds(cylinders.map((c) => c.id || c.cylinderId || c.cylinderNumber));
    } else {
      setSelectedIds([]);
    }
  }, [cylinders]);

  // Generate high-resolution QR codes in parallel for all selected cylinders
  useEffect(() => {
    if (!isOpen || !cylinders || cylinders.length === 0) return;

    let isMounted = true;
    setIsGenerating(true);

    const generateAllQrs = async () => {
      const newQrMap: Record<string, string> = {};

      const promises = cylinders.map((c) => {
        const idKey = c.id || c.cylinderId || c.cylinderNumber || '';
        const codeValue = c.cylinderId || c.cylinderNumber || c.id || idKey;

        return new Promise<void>((resolve) => {
          QRCode.toDataURL(
            codeValue,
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
              if (!err && url) {
                newQrMap[idKey] = url;
              }
              resolve();
            }
          );
        });
      });

      await Promise.all(promises);

      if (isMounted) {
        setQrMap(newQrMap);
        setIsGenerating(false);
      }
    };

    generateAllQrs();

    return () => {
      isMounted = false;
    };
  }, [isOpen, cylinders]);

  // Selected cylinders list
  const activeSelectedCylinders = useMemo(() => {
    return cylinders.filter((c) => {
      const idKey = c.id || c.cylinderId || c.cylinderNumber;
      return selectedIds.includes(idKey);
    });
  }, [cylinders, selectedIds]);

  // Filtered view list for searching within modal
  const filteredModalCylinders = useMemo(() => {
    if (!searchTerm.trim()) return cylinders;
    const q = searchTerm.toLowerCase();
    return cylinders.filter(
      (c) =>
        c.cylinderNumber.toLowerCase().includes(q) ||
        (c.serialNumber || c.snNumber || '').toLowerCase().includes(q) ||
        (c.barcode || c.qrCodeData || '').toLowerCase().includes(q) ||
        (c.returnDocumentNumber || c.documentNumber || '').toLowerCase().includes(q) ||
        c.gasType.toLowerCase().includes(q) ||
        (c.currentWarehouse || '').toLowerCase().includes(q)
    );
  }, [cylinders, searchTerm]);

  if (!isOpen) return null;

  const toggleSelectAll = () => {
    if (selectedIds.length === cylinders.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(cylinders.map((c) => c.id || c.cylinderId || c.cylinderNumber));
    }
  };

  const toggleSelectOne = (idKey: string) => {
    if (selectedIds.includes(idKey)) {
      setSelectedIds(selectedIds.filter((id) => id !== idKey));
    } else {
      setSelectedIds([...selectedIds, idKey]);
    }
  };

  const formatDate = (rawDate?: string) => {
    if (!rawDate) return '-';
    try {
      const d = new Date(rawDate);
      if (isNaN(d.getTime())) return rawDate;
      return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return rawDate;
    }
  };

  const handlePrintBulk = () => {
    if (activeSelectedCylinders.length === 0) return;

    const printWindow = window.open('', '_blank', 'width=750,height=900');
    if (!printWindow) {
      alert('Gagal membuka jendela cetak. Pastikan pop-up blocker diizinkan.');
      return;
    }

    const printDate = new Date().toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const labelHtmlBlocks = activeSelectedCylinders
      .map((c) => {
        const idKey = c.id || c.cylinderId || c.cylinderNumber;
        const codeValue = c.cylinderId || c.cylinderNumber || c.id;
        const qrUrl = qrMap[idKey] || '';
        const recDate = formatDate(c.holdingStartDate || c.createdAt || c.lastMovementDate);

        return `
          <div class="label-container">
            <div class="header">
              <div class="company">PT ANTANG GUNUNG MERATUS</div>
              <div class="system-name">CYLINDER TRACKING</div>
            </div>

            <div class="content-body">
              <div class="qr-wrap">
                <img src="${qrUrl}" class="qr-img" alt="QR ${c.cylinderNumber}" />
                <div class="qr-id">${codeValue}</div>
              </div>
              <div class="info-wrap">
                <div class="cyl-title">${c.cylinderNumber}</div>
                <table class="spec-table">
                  <tr>
                    <td class="label">Jenis Gas:</td>
                    <td class="val">${c.gasType || '-'}</td>
                  </tr>
                  <tr>
                    <td class="label">Kapasitas:</td>
                    <td class="val">${c.cylinderSize || c.capacity || '-'}</td>
                  </tr>
                  <tr>
                    <td class="label">Vendor:</td>
                    <td class="val">${getVendorName(c.vendorId, c.vendorName)}</td>
                  </tr>
                  <tr>
                    <td class="label">Tgl Masuk:</td>
                    <td class="val">${recDate}</td>
                  </tr>
                  <tr>
                    <td class="label">Status:</td>
                    <td class="val"><span class="status-tag">${c.currentStatus || c.status || 'AVAILABLE'}</span></td>
                  </tr>
                </table>
              </div>
            </div>

            <div class="footer">
              <span>Print: ${printDate}</span>
              <span>Thermal 70x50mm Die-Cut</span>
            </div>
          </div>
        `;
      })
      .join('');

    const fullHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Cetak Label QR Massal (${activeSelectedCylinders.length} Tabung)</title>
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
              page-break-after: always;
              break-after: page;
            }
            .label-container:last-child {
              page-break-after: avoid;
              break-after: avoid;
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
          ${labelHtmlBlocks}
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(fullHtml);
    printWindow.document.close();

    // Trigger auto print
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 400);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4 animate-fadeIn overflow-y-auto">
      <div className="bg-white border border-[#CBD5E1] rounded-2xl shadow-2xl w-full max-w-5xl my-8 overflow-hidden flex flex-col max-h-[90vh]">
        {/* MODAL HEADER */}
        <div className="px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black tracking-wide text-white">
                  Cetak QR Massal (Bulk Label Generator)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-500/30 text-blue-200 border border-blue-400/40">
                  Layout 70x50mm
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Pilih tabung dan cetak label QR thermal secara langsung dengan standar PT Antang Gunung Meratus
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
            title="Tutup Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MODAL TOOLBAR & STATS */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              onClick={toggleSelectAll}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center gap-2 transition shadow-2xs"
            >
              {selectedIds.length === cylinders.length ? (
                <CheckSquare className="w-4 h-4 text-[#2563EB]" />
              ) : (
                <Square className="w-4 h-4 text-slate-400" />
              )}
              <span>{selectedIds.length === cylinders.length ? 'Batal Pilih Semua' : 'Pilih Semua'}</span>
            </button>

            <span className="text-xs font-bold text-slate-700 font-mono">
              Terpilih: <strong className="text-[#2563EB] text-sm">{activeSelectedCylinders.length}</strong> / {cylinders.length} Tabung
            </span>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <div className="relative flex-1 sm:w-64">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari no tabung / gas..."
                className="w-full px-3 py-1.5 pl-8 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-[#2563EB]"
              />
              <QrCode className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            </div>

            <button
              onClick={handlePrintBulk}
              disabled={activeSelectedCylinders.length === 0 || isGenerating}
              className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold text-xs shadow-md flex items-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Label Massal ({activeSelectedCylinders.length})</span>
            </button>
          </div>
        </div>

        {/* MODAL BODY GRID PREVIEW */}
        <div className="p-6 overflow-y-auto flex-1 bg-slate-100/70 custom-scrollbar space-y-4">
          {isGenerating ? (
            <div className="p-12 text-center text-slate-500 bg-white rounded-2xl border border-slate-200 shadow-2xs">
              <div className="w-8 h-8 border-3 border-[#2563EB] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-xs font-bold text-slate-800">Membentuk Kode QR Resolusi Tinggi...</p>
              <p className="text-[11px] text-slate-500 mt-1">Menyiapkan layout label 70x50mm untuk cetak thermal</p>
            </div>
          ) : filteredModalCylinders.length === 0 ? (
            <div className="p-12 text-center text-slate-500 bg-white rounded-2xl border border-slate-200">
              Tidak ada tabung yang cocok dengan pencarian.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredModalCylinders.map((c) => {
                const idKey = c.id || c.cylinderId || c.cylinderNumber;
                const isSelected = selectedIds.includes(idKey);
                const qrUrl = qrMap[idKey];
                const recDate = formatDate(c.holdingStartDate || c.createdAt || c.lastMovementDate);

                return (
                  <div
                    key={idKey}
                    onClick={() => toggleSelectOne(idKey)}
                    className={`p-3.5 rounded-2xl border transition cursor-pointer relative flex flex-col justify-between select-none ${
                      isSelected
                        ? 'bg-white border-[#2563EB] ring-2 ring-blue-600/20 shadow-md'
                        : 'bg-white/80 border-slate-200 opacity-60 hover:opacity-100 hover:border-slate-300'
                    }`}
                  >
                    {/* CHECKBOX INDICATOR */}
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-5 h-5 rounded-md flex items-center justify-center transition ${
                            isSelected ? 'bg-[#2563EB] text-white' : 'bg-slate-100 border border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[10px] font-black uppercase text-slate-700 tracking-wider">
                          PT ANTANG GUNUNG MERATUS
                        </span>
                      </div>
                      <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        70x50mm
                      </span>
                    </div>

                    {/* LABEL PREVIEW CONTENT */}
                    <div className="flex items-center gap-3 py-1">
                      <div className="shrink-0 flex flex-col items-center bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                        {qrUrl ? (
                          <img src={qrUrl} alt={`QR ${c.cylinderNumber}`} className="w-16 h-16 object-contain" />
                        ) : (
                          <div className="w-16 h-16 bg-slate-200 animate-pulse rounded" />
                        )}
                        <span className="text-[8px] font-mono font-bold text-slate-800 mt-1 truncate max-w-[80px]">
                          {c.cylinderNumber}
                        </span>
                      </div>

                      <div className="flex-1 space-y-1 text-slate-800">
                        <div className="font-mono font-extrabold text-sm text-[#0F172A] bg-slate-100 px-2 py-0.5 rounded border border-slate-300 text-center">
                          {c.cylinderNumber}
                        </div>
                        <div className="text-[11px] font-bold text-slate-900 flex justify-between border-b border-slate-100 pb-0.5">
                          <span className="text-slate-500 font-normal">Gas:</span>
                          <span className="font-extrabold text-blue-700">{c.gasType}</span>
                        </div>
                        <div className="text-[11px] font-bold text-slate-900 flex justify-between border-b border-slate-100 pb-0.5">
                          <span className="text-slate-500 font-normal">Kapasitas:</span>
                          <span>{c.cylinderSize || c.capacity || '-'}</span>
                        </div>
                        <div className="text-[11px] font-bold text-slate-900 flex justify-between">
                          <span className="text-slate-500 font-normal">Tgl Masuk:</span>
                          <span>{recDate}</span>
                        </div>
                      </div>
                    </div>

                    {/* LABEL FOOTER PREVIEW */}
                    <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[9px] font-semibold text-slate-500">
                      <span>Status: <strong className="text-slate-900">{c.currentStatus || c.status}</strong></span>
                      <span className="text-blue-600 font-bold">Die-Cut Label</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 font-medium">
            💡 Label QR akan dicetak langsung menggunakan pengaturan printer thermal (Rekomendasi: Ukuran Kertas 70x50mm Landscape, Scale 100%, Margins None).
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
            >
              Batal
            </button>
            <button
              onClick={handlePrintBulk}
              disabled={activeSelectedCylinders.length === 0 || isGenerating}
              className="px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold text-xs shadow-md flex items-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Sekarang ({activeSelectedCylinders.length} Unit)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
