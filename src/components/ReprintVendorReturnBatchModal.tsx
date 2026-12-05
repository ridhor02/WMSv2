import React, { useState, useMemo, useEffect } from 'react';
import { Transaction, Cylinder, VendorModel, WarehouseModel } from '../types';
import { ReturnOutputPdfModal, ReturnOutputData } from './ReturnOutputPdfModal';
import { getWarehousePicName, getStoremanLoginName, getVendorName } from '../utils/vendorUtils';
import { useAuth } from '../context/AuthContext';
import {
  X,
  Printer,
  Search,
  FileText,
  Boxes,
  Truck,
  Calendar,
  Building2,
  CheckCircle2,
  User,
  ShieldCheck,
  RotateCcw,
  Clock,
  Layers,
  ArrowRight,
} from 'lucide-react';

export interface VendorReturnBatch {
  documentNumber: string;
  deliveryNoteNumber?: string;
  returnDate: string;
  sourceWarehouse: string;
  vendorId?: string;
  vendorName: string;
  condition: string;
  notes?: string;
  senderPIC: string;
  cylinders: {
    cylinderNumber: string;
    gasType: string;
    cylinderSize: string;
    status: string;
    notes?: string;
  }[];
  rawTransactions: Transaction[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  cylinders: Cylinder[];
  vendors: VendorModel[];
  warehouses?: WarehouseModel[];
  initialDocumentNumber?: string;
}

export const ReprintVendorReturnBatchModal: React.FC<Props> = ({
  isOpen,
  onClose,
  transactions = [],
  cylinders = [],
  vendors = [],
  warehouses = [],
  initialDocumentNumber,
}) => {
  const { userProfile } = useAuth();
  const [searchTerm, setSearchTerm] = useState<string>(initialDocumentNumber || '');
  const [selectedBatch, setSelectedBatch] = useState<VendorReturnBatch | null>(null);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState<boolean>(false);
  const [pdfDataToPrint, setPdfDataToPrint] = useState<ReturnOutputData | null>(null);

  // Build cylinder lookup map
  const cylinderMap = useMemo(() => {
    const map = new Map<string, Cylinder>();
    cylinders.forEach((c) => {
      if (c.cylinderNumber) map.set(c.cylinderNumber.trim().toUpperCase(), c);
      if (c.id) map.set(c.id.trim().toUpperCase(), c);
    });
    return map;
  }, [cylinders]);

  // Group all RETURN_TO_VENDOR transactions by documentNumber as a unified batch
  const returnBatches = useMemo<VendorReturnBatch[]>(() => {
    const groups = new Map<string, Transaction[]>();

    transactions.forEach((tx) => {
      if (tx.transactionType !== 'RETURN_TO_VENDOR') return;
      const docNo = (tx.documentNumber || tx.returnDocumentNumber || tx.deliveryNoteNumber || `RET-${(tx.id || 'DOC').slice(0, 8)}`).trim();
      if (!groups.has(docNo)) {
        groups.set(docNo, []);
      }
      groups.get(docNo)!.push(tx);
    });

    const batchList: VendorReturnBatch[] = [];

    groups.forEach((txList, docNo) => {
      const first = txList[0];
      const vName = getVendorName(first.vendorId || first.destinationVendorId, first.vendorName, vendors);
      const srcWh = first.fromWarehouse || first.sourceWarehouse || 'IDMG';
      const storeman = getStoremanLoginName(userProfile, first.createdBy || first.performedBy);

      // Collect all unique cylinders under this document number
      const batchCylinders = txList.map((tx) => {
        const cyl = cylinderMap.get(tx.cylinderNumber?.trim().toUpperCase());
        return {
          cylinderNumber: tx.cylinderNumber,
          gasType: cyl?.gasType || 'INDUSTRIAL GAS',
          cylinderSize: cyl?.cylinderSize || cyl?.capacity || 'Standard',
          status: tx.condition || 'GOOD',
          notes: tx.notes || `Pengembalian ke ${vName}`,
        };
      });

      // Deduplicate cylinders by cylinderNumber just in case
      const uniqueCylsMap = new Map<string, typeof batchCylinders[0]>();
      batchCylinders.forEach((c) => {
        if (!uniqueCylsMap.has(c.cylinderNumber)) {
          uniqueCylsMap.set(c.cylinderNumber, c);
        }
      });

      batchList.push({
        documentNumber: docNo,
        deliveryNoteNumber: first.deliveryNoteNumber || undefined,
        returnDate: (first.transactionDate || first.timestamp || new Date().toISOString()).slice(0, 10),
        sourceWarehouse: srcWh,
        vendorId: first.vendorId || first.destinationVendorId || undefined,
        vendorName: vName,
        condition: first.condition || 'GOOD',
        notes: first.notes || undefined,
        senderPIC: storeman,
        cylinders: Array.from(uniqueCylsMap.values()),
        rawTransactions: txList,
      });
    });

    // Sort by return date descending
    batchList.sort((a, b) => new Date(b.returnDate).getTime() - new Date(a.returnDate).getTime());
    return batchList;
  }, [transactions, cylinderMap, vendors, userProfile]);

  // Set initial selected batch if initialDocumentNumber is passed
  useEffect(() => {
    if (initialDocumentNumber && returnBatches.length > 0) {
      const found = returnBatches.find(
        (b) => b.documentNumber.toLowerCase() === initialDocumentNumber.toLowerCase()
      );
      if (found) {
        setSelectedBatch(found);
      }
    } else if (returnBatches.length > 0 && !selectedBatch) {
      setSelectedBatch(returnBatches[0]);
    }
  }, [initialDocumentNumber, returnBatches]);

  // Filter batches by search term
  const filteredBatches = useMemo(() => {
    if (!searchTerm.trim()) return returnBatches;
    const q = searchTerm.toLowerCase();
    return returnBatches.filter((b) => {
      const matchDoc = b.documentNumber.toLowerCase().includes(q);
      const matchSJ = (b.deliveryNoteNumber || '').toLowerCase().includes(q);
      const matchVendor = b.vendorName.toLowerCase().includes(q);
      const matchWh = b.sourceWarehouse.toLowerCase().includes(q);
      const matchCyl = b.cylinders.some((c) => c.cylinderNumber.toLowerCase().includes(q));
      return matchDoc || matchSJ || matchVendor || matchWh || matchCyl;
    });
  }, [returnBatches, searchTerm]);

  // Handle triggering print modal for a batch
  const handleOpenPrintBatch = (batch: VendorReturnBatch) => {
    const supervisor = getWarehousePicName(batch.sourceWarehouse, warehouses);
    const pdfData: ReturnOutputData = {
      documentNumber: batch.documentNumber,
      deliveryNoteNumber: batch.deliveryNoteNumber,
      transactionType: 'RETURN_TO_VENDOR',
      returnDate: batch.returnDate,
      sourceWarehouseOrDept: batch.sourceWarehouse,
      destinationVendorOrWarehouse: batch.vendorName,
      condition: batch.condition,
      notes: batch.notes || 'Pengembalian tabung ke vendor resmi',
      senderPIC: batch.senderPIC,
      supervisorName: supervisor,
      vendorPIC: batch.vendorName,
      cylinders: batch.cylinders.map((c) => ({
        cylinderNumber: c.cylinderNumber,
        gasType: c.gasType,
        cylinderSize: c.cylinderSize,
        status: c.status,
        notes: c.notes,
      })),
    };
    setPdfDataToPrint(pdfData);
    setIsPdfModalOpen(true);
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-5xl shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
          {/* Header */}
          <div className="p-4 sm:p-5 bg-slate-800/95 border-b border-slate-700/80 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <Printer className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-black text-slate-100">
                    Cetak Ulang Dokumen Retur Vendor (Per No. Return)
                  </h2>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold uppercase tracking-wider font-mono">
                    SATU KESATUAN BATCH
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Cari berdasarkan Nomor Dokumen Retur Vendor dan cetak seluruh tabung yang terasosiasi secara utuh.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-700/80 transition"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Search & Filter Bar */}
          <div className="p-4 bg-slate-800/50 border-b border-slate-700/60 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari No. Return Vendor (misal: RET-VND-20261109-982), No. Surat Jalan, Vendor, atau No. Tabung..."
                className="w-full pl-10 pr-24 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder-slate-500 text-xs font-semibold focus:outline-none focus:border-emerald-500 transition"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="text-[11px] text-slate-400 mt-2 flex items-center justify-between">
              <span>
                Total Dokumen Retur Ditemukan: <strong className="text-emerald-400">{filteredBatches.length}</strong> nomor return
              </span>
              <span className="text-slate-500 text-[10px]">
                *Seluruh tabung dalam satu nomor pengembalian akan dicetak dalam satu formulir resmi
              </span>
            </div>
          </div>

          {/* Main Grid: Left List + Right Detail Preview */}
          <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-hidden min-h-0">
            {/* Left Column: List of Return Batches */}
            <div className="md:col-span-5 border-r border-slate-800 overflow-y-auto max-h-[55vh] md:max-h-none divide-y divide-slate-800/80 bg-slate-900/60">
              {filteredBatches.length > 0 ? (
                filteredBatches.map((batch) => {
                  const isSelected = selectedBatch?.documentNumber === batch.documentNumber;
                  return (
                    <div
                      key={batch.documentNumber}
                      onClick={() => setSelectedBatch(batch)}
                      className={`p-3.5 cursor-pointer transition flex flex-col gap-1.5 ${
                        isSelected
                          ? 'bg-purple-900/25 border-l-4 border-purple-500 text-slate-100'
                          : 'hover:bg-slate-800/50 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-xs text-purple-300 truncate">
                          {batch.documentNumber}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                          {batch.cylinders.length} Tabung
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-slate-200 truncate flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{batch.vendorName}</span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          <span>{batch.returnDate}</span>
                        </span>
                        <span className="font-semibold text-slate-300">Gudang {batch.sourceWarehouse}</span>
                      </div>

                      {batch.deliveryNoteNumber && (
                        <div className="text-[10px] text-slate-500 font-mono">
                          Surat Jalan: {batch.deliveryNoteNumber}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="p-8 text-center text-slate-500 text-xs">
                  Tidak ditemukan nomor return vendor yang sesuai dengan pencarian "{searchTerm}".
                </div>
              )}
            </div>

            {/* Right Column: Selected Batch Inspector & Action */}
            <div className="md:col-span-7 p-4 sm:p-5 overflow-y-auto bg-slate-900 flex flex-col justify-between space-y-4">
              {selectedBatch ? (
                <div className="space-y-4">
                  {/* Summary Header Card */}
                  <div className="p-4 rounded-2xl bg-slate-800/70 border border-slate-700/80 space-y-2.5">
                    <div className="flex items-start justify-between gap-3 border-b border-slate-700/60 pb-2.5">
                      <div>
                        <span className="text-[10px] font-bold text-purple-400 uppercase tracking-wider block">
                          Nomor Dokumen Retur Vendor:
                        </span>
                        <h3 className="font-mono font-black text-base text-slate-100">
                          {selectedBatch.documentNumber}
                        </h3>
                        {selectedBatch.deliveryNoteNumber && (
                          <div className="text-xs text-slate-400 mt-0.5">
                            No. Surat Jalan / DO: <span className="font-mono text-slate-200 font-bold">{selectedBatch.deliveryNoteNumber}</span>
                          </div>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          Total Tabung
                        </span>
                        <span className="text-lg font-black text-emerald-400 font-mono">
                          {selectedBatch.cylinders.length} Unit
                        </span>
                      </div>
                    </div>

                    {/* Metadata Grid */}
                    <div className="grid grid-cols-2 gap-2.5 text-xs text-slate-300">
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">Vendor Penerima:</span>
                        <strong className="text-slate-100">{selectedBatch.vendorName}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">Gudang Asal:</span>
                        <strong className="text-slate-100">Gudang {selectedBatch.sourceWarehouse}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">Tanggal Pengembalian:</span>
                        <span>{selectedBatch.returnDate}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase font-bold">PIC Pengirim:</span>
                        <span>{selectedBatch.senderPIC}</span>
                      </div>
                    </div>

                    {selectedBatch.notes && (
                      <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-700/60 italic">
                        Catatan: "{selectedBatch.notes}"
                      </div>
                    )}
                  </div>

                  {/* Cylinders List in this batch (Satu Kesatuan) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-200 flex items-center gap-1.5">
                        <Boxes className="w-4 h-4 text-purple-400" />
                        <span>Daftar Tabung dalam Dokumen Ini ({selectedBatch.cylinders.length} Unit):</span>
                      </span>
                      <span className="text-[10px] text-emerald-400 font-semibold">
                        Semua tabung dicetak dalam 1 dokumen
                      </span>
                    </div>

                    <div className="border border-slate-700/80 rounded-xl overflow-hidden bg-slate-950/60 max-h-48 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-800/90 text-slate-300 text-[11px] border-b border-slate-700">
                            <th className="py-2 px-3 font-bold w-10 text-center">No</th>
                            <th className="py-2 px-3 font-bold">Nomor Tabung</th>
                            <th className="py-2 px-3 font-bold">Jenis Gas</th>
                            <th className="py-2 px-3 font-bold">Ukuran</th>
                            <th className="py-2 px-3 font-bold text-right">Kondisi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 text-slate-300">
                          {selectedBatch.cylinders.map((cyl, idx) => (
                            <tr key={cyl.cylinderNumber} className="hover:bg-slate-800/40">
                              <td className="py-1.5 px-3 text-center text-slate-500 font-mono text-[11px]">
                                {idx + 1}
                              </td>
                              <td className="py-1.5 px-3 font-mono font-bold text-slate-100">
                                {cyl.cylinderNumber}
                              </td>
                              <td className="py-1.5 px-3">{cyl.gasType}</td>
                              <td className="py-1.5 px-3 text-slate-400 text-[11px]">{cyl.cylinderSize}</td>
                              <td className="py-1.5 px-3 text-right">
                                <span className="text-[10px] px-2 py-0.5 rounded font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                  {cyl.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-12 text-center text-slate-500 text-xs">
                  Pilih nomor return vendor di sebelah kiri untuk melihat rincian batch dan mencetak ulang.
                </div>
              )}

              {/* Bottom Action Footer */}
              {selectedBatch && (
                <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
                  <div className="text-[11px] text-slate-400">
                    Format: <strong className="text-slate-200">Berita Acara / Surat Jalan Pengembalian Tabung Resmi</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenPrintBatch(selectedBatch)}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black shadow-lg shadow-purple-600/30 transition cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Cetak Ulang Dokumen Batch ({selectedBatch.cylinders.length} Tabung)</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Render Official PDF Modal */}
      {isPdfModalOpen && pdfDataToPrint && (
        <ReturnOutputPdfModal
          isOpen={isPdfModalOpen}
          onClose={() => {
            setIsPdfModalOpen(false);
            setPdfDataToPrint(null);
          }}
          data={pdfDataToPrint}
          autoPrint={false}
        />
      )}
    </>
  );
};
