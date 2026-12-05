import React from 'react';
import { Cylinder, Warehouse, WarehouseModel } from '../types';
import { StockOnHandMatrix } from './StockOnHandMatrix';
import { X, Boxes, ShieldCheck } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  cylinders: Cylinder[];
  selectedWarehouse?: Warehouse | 'ALL';
  warehouses?: WarehouseModel[];
}

export const StockOnHandModal: React.FC<Props> = ({
  isOpen,
  onClose,
  cylinders,
  selectedWarehouse = 'ALL',
  warehouses,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-6xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0] bg-white sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-600/20">
              <Boxes className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-[#0F172A]">
                  Laporan Lengkap Stock On Hand (SOH)
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  Live Cylinder State
                </span>
              </div>
              <p className="text-xs text-[#64748B]">
                Multi-Warehouse Matrix: IDMG, LBCT, SPCT • Export Excel & CSV
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition"
            title="Tutup Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6 bg-[#F8FAFC]">
          <StockOnHandMatrix
            cylinders={cylinders}
            selectedWarehouse={selectedWarehouse}
            warehouses={warehouses}
          />
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-[#E2E8F0] bg-white flex items-center justify-between text-xs text-[#64748B]">
          <span>
            Total Tabung Terverifikasi: <strong className="text-[#0F172A]">{cylinders.length} Unit</strong>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-semibold rounded-lg text-xs transition"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
