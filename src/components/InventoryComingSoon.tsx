import React from 'react';
import { Barcode, ArrowLeft, Building2, ShieldCheck, Sparkles, Clock } from 'lucide-react';

interface InventoryComingSoonProps {
  onReturnToHub: () => void;
}

export const InventoryComingSoon: React.FC<InventoryComingSoonProps> = ({ onReturnToHub }) => {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col font-sans">
      {/* Top Bar */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 sm:px-8 py-4 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onReturnToHub}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-2 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Warehouse Hub</span>
          </button>
          <div className="h-5 w-[1px] bg-slate-200 hidden sm:block" />
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center font-black">
              <Barcode className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-xs sm:text-sm font-extrabold text-[#0F172A] tracking-tight">
                Kartu Stock & Barcode
              </h1>
              <p className="text-[10px] text-slate-500">Modul Inventaris & Suku Cadang</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Segera Hadir
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-16 flex items-center justify-center">
        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200 shadow-xl text-center space-y-6 max-w-2xl w-full">
          <div className="w-20 h-20 rounded-3xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto shadow-inner">
            <Barcode className="w-10 h-10" />
          </div>

          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold border border-amber-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Staged Release Tahap Berikutnya</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Modul Kartu Stock & Barcode Sedang Dalam Pengembangan
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
              Modul ini akan menyediakan sistem manajemen inventaris sparepart terintegrasi, kartu stock digital real-time, pencatatan Goods Receipt / Stock Out, serta pencetakan label barcode Code-128 standar industri ukuran 70 &times; 50 mm.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 text-left">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-xs font-bold text-slate-900">Master Sparepart</p>
              <p className="text-[11px] text-slate-500">Katalog unik dengan part number & OEM.</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-xs font-bold text-slate-900">Kartu Stock Digital</p>
              <p className="text-[11px] text-slate-500">Mutasi masuk & keluar terotomasi.</p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-1">
              <p className="text-xs font-bold text-slate-900">Cetak Barcode</p>
              <p className="text-[11px] text-slate-500">Format Code-128 ukuran 70x50 mm.</p>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100">
            <button
              onClick={onReturnToHub}
              className="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition shadow-lg shadow-blue-600/20 inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Warehouse Hub</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
