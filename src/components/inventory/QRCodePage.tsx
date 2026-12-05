import React, { useState, useEffect, useMemo } from 'react';
import { QrCode, Printer, Search, CheckSquare, Square, CheckCircle2, AlertCircle, Scan, ArrowRight } from 'lucide-react';
import { InventorySparepart } from '../../types';
import { QRCodeScanner } from './QRCodeScanner';
import QRCode from 'qrcode';

interface QRCodePageProps {
  spareparts: InventorySparepart[];
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

export const QRCodePage: React.FC<QRCodePageProps> = ({ spareparts, showToast }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStockCodes, setSelectedStockCodes] = useState<Record<string, boolean>>({});
  const [labelQuantities, setLabelQuantities] = useState<Record<string, number>>({});
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});

  // Filter spareparts
  const filteredSpareparts = useMemo(() => {
    return spareparts.filter(
      (sp) =>
        sp.stockCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        sp.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (sp.brand && sp.brand.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }, [spareparts, searchTerm]);

  // Generate QR data URLs for filtered spareparts
  useEffect(() => {
    filteredSpareparts.forEach((sp) => {
      const payload = `SP:${sp.stockCode}`;
      QRCode.toDataURL(
        payload,
        {
          width: 240,
          margin: 1,
          errorCorrectionLevel: 'H',
          color: { dark: '#0F172A', light: '#FFFFFF' },
        },
        (err, url) => {
          if (!err && url) {
            setQrDataUrls((prev) => ({ ...prev, [sp.stockCode]: url }));
          }
        }
      );
    });
  }, [filteredSpareparts]);

  const handleToggleSelect = (stockCode: string) => {
    setSelectedStockCodes((prev) => ({
      ...prev,
      [stockCode]: !prev[stockCode],
    }));
    if (!labelQuantities[stockCode]) {
      setLabelQuantities((prev) => ({ ...prev, [stockCode]: 1 }));
    }
  };

  const handleSelectAll = () => {
    const allSelected: Record<string, boolean> = {};
    const qtys: Record<string, number> = {};
    filteredSpareparts.forEach((sp) => {
      allSelected[sp.stockCode] = true;
      qtys[sp.stockCode] = labelQuantities[sp.stockCode] || 1;
    });
    setSelectedStockCodes(allSelected);
    setLabelQuantities(qtys);
  };

  const handleDeselectAll = () => {
    setSelectedStockCodes({});
  };

  const handleQuantityChange = (stockCode: string, qty: number) => {
    setLabelQuantities((prev) => ({
      ...prev,
      [stockCode]: Math.max(1, qty),
    }));
  };

  const selectedItemsList = useMemo(() => {
    return spareparts
      .filter((sp) => selectedStockCodes[sp.stockCode])
      .map((sp) => ({
        ...sp,
        qty: labelQuantities[sp.stockCode] || 1,
      }));
  }, [spareparts, selectedStockCodes, labelQuantities]);

  const totalLabelsCount = useMemo(() => {
    return selectedItemsList.reduce((sum, item) => sum + item.qty, 0);
  }, [selectedItemsList]);

  const handlePrintLabels = () => {
    if (selectedItemsList.length === 0) {
      showToast('Pilih minimal satu sparepart untuk dicetak.', 'error');
      return;
    }

    const printWindow = window.open('', '_blank', 'width=800,height=900');
    if (!printWindow) {
      showToast('Popup browser diblokir. Harap izinkan popup untuk mencetak label.', 'error');
      return;
    }

    let labelsHtml = '';
    selectedItemsList.forEach((item) => {
      const qrUrl = qrDataUrls[item.stockCode] || '';
      for (let i = 0; i < item.qty; i++) {
        labelsHtml += `
          <div class="label-card">
            <div class="label-header">
              <span class="module-title">WAREHOUSE HUB INVENTORY</span>
              <span class="uom-badge">${item.uom}</span>
            </div>
            <div class="label-body">
              <div class="qr-box">
                ${qrUrl ? `<img src="${qrUrl}" alt="QR" />` : '<div class="no-qr">QR</div>'}
              </div>
              <div class="info-box">
                <div class="stock-code">${item.stockCode}</div>
                <div class="description">${item.description}</div>
                <div class="footer-meta">Brand: ${item.brand || 'General'} | WH: IDMG/LBCT/SPCT</div>
              </div>
            </div>
          </div>
        `;
      }
    });

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Cetak Label QR 70x50mm - Warehouse Hub</title>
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
              font-family: Arial, Helvetica, sans-serif;
              color: #000;
              background: #fff;
            }
            .label-card {
              width: 70mm;
              height: 50mm;
              padding: 3mm 4mm;
              page-break-after: always;
              break-after: page;
              display: flex;
              flex-direction: column;
              justify-content: space-between;
              background: #fff;
              overflow: hidden;
            }
            .label-header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 1px solid #000;
              padding-bottom: 1mm;
              margin-bottom: 1.5mm;
            }
            .module-title {
              font-size: 7.5pt;
              font-weight: 900;
              letter-spacing: 0.5px;
            }
            .uom-badge {
              font-size: 7pt;
              font-weight: bold;
              border: 1px solid #000;
              padding: 0.5px 3px;
              border-radius: 2px;
            }
            .label-body {
              display: flex;
              gap: 3mm;
              align-items: center;
              flex: 1;
            }
            .qr-box {
              width: 28mm;
              height: 28mm;
              flex-shrink: 0;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .qr-box img {
              width: 100%;
              height: 100%;
              object-fit: contain;
            }
            .info-box {
              flex: 1;
              display: flex;
              flex-direction: column;
              justify-content: center;
              overflow: hidden;
            }
            .stock-code {
              font-size: 11pt;
              font-weight: 900;
              font-family: monospace;
              margin-bottom: 1mm;
              color: #000;
            }
            .description {
              font-size: 8.5pt;
              font-weight: bold;
              line-height: 1.15;
              max-height: 18mm;
              overflow: hidden;
              display: -webkit-box;
              -webkit-line-clamp: 3;
              -webkit-box-orient: vertical;
            }
            .footer-meta {
              font-size: 6pt;
              color: #333;
              margin-top: 1.5mm;
              border-top: 0.5px dashed #666;
              padding-top: 1mm;
            }
            @media print {
              body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
          </style>
        </head>
        <body>
          ${labelsHtml}
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-amber-900 via-amber-800 to-yellow-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/30 border border-amber-400/30 text-amber-200 text-xs font-semibold">
            <QrCode className="w-3.5 h-3.5 text-amber-300" />
            <span>QR Generator & Print Label (70 x 50 mm)</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">Pusat Pembuatan & Cetak QR Code Sparepart</h2>
          <p className="text-xs sm:text-sm text-amber-100 max-w-xl">
            Buat QR code dengan payload <code className="font-mono text-amber-300">SP:&lt;STOCK_CODE&gt;</code> dan cetak label thermal ukuran fisik 70x50 mm.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => setIsScannerOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition border border-white/20 flex items-center gap-2"
          >
            <Scan className="w-4 h-4 text-amber-400" />
            <span>Scan QR</span>
          </button>

          <button
            onClick={handlePrintLabels}
            disabled={selectedItemsList.length === 0}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs transition shadow-md shadow-amber-500/20 disabled:opacity-50 flex items-center gap-2"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak {totalLabelsCount} Label ({selectedItemsList.length} Item)</span>
          </button>
        </div>
      </div>

      {/* Search & Selection Toolbar */}
      <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari stock code atau deskripsi..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
          />
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          <button
            onClick={handleSelectAll}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
          >
            Pilih Semua ({filteredSpareparts.length})
          </button>
          <button
            onClick={handleDeselectAll}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
          >
            Batalkan Pilihan
          </button>
        </div>
      </div>

      {/* Spareparts Grid with QR Preview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredSpareparts.map((sp) => {
          const isSelected = !!selectedStockCodes[sp.stockCode];
          const qrUrl = qrDataUrls[sp.stockCode];
          const qty = labelQuantities[sp.stockCode] || 1;

          return (
            <div
              key={sp.stockCode}
              className={`bg-white rounded-3xl p-5 border transition-all duration-300 flex flex-col justify-between shadow-sm hover:shadow-md ${
                isSelected ? 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/10' : 'border-slate-200'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <button
                    onClick={() => handleToggleSelect(sp.stockCode)}
                    className="flex items-center gap-2 text-left group"
                  >
                    {isSelected ? (
                      <CheckSquare className="w-5 h-5 text-amber-600 shrink-0" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-300 group-hover:text-slate-400 shrink-0" />
                    )}
                    <div>
                      <span className="font-mono font-extrabold text-slate-900 text-sm block">{sp.stockCode}</span>
                      <span className="text-[10px] font-bold text-slate-500 uppercase">{sp.uom} {sp.brand ? `• ${sp.brand}` : ''}</span>
                    </div>
                  </button>

                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                    SP:{sp.stockCode}
                  </span>
                </div>

                <p className="text-xs text-slate-600 line-clamp-2 font-medium">{sp.description}</p>

                {/* QR Preview Box */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-center">
                  {qrUrl ? (
                    <img src={qrUrl} alt={sp.stockCode} className="w-28 h-28 object-contain" />
                  ) : (
                    <div className="w-28 h-28 flex items-center justify-center text-xs text-slate-400">Loading QR...</div>
                  )}
                </div>
              </div>

              {isSelected && (
                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between animate-fade-in">
                  <span className="text-xs font-bold text-slate-700">Jumlah Label:</span>
                  <input
                    type="number"
                    min="1"
                    value={qty}
                    onChange={(e) => handleQuantityChange(sp.stockCode, Number(e.target.value))}
                    className="w-20 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Scanner Modal */}
      <QRCodeScanner
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScanSuccess={(code) => {
          showToast(`Sparepart terdeteksi: ${code}`);
          setSelectedStockCodes((prev) => ({ ...prev, [code]: true }));
          setLabelQuantities((prev) => ({ ...prev, [code]: prev[code] || 1 }));
        }}
        spareparts={spareparts}
      />
    </div>
  );
};
