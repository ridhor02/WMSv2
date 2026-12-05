import React, { useState, useMemo } from 'react';
import { X, CheckCircle2, AlertTriangle, PackagePlus, Upload, Trash2 } from 'lucide-react';

interface RowData {
  barcode: string;
  sn: string;
  isValid: boolean;
  error?: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: { barcode: string; sn: string }[]) => void;
}

export const BulkSerialNumberMatchModal: React.FC<Props> = ({ isOpen, onClose, onConfirm }) => {
  const [inputText, setInputText] = useState('');
  
  const parsedRows = useMemo(() => {
    if (!inputText.trim()) return [];
    
    return inputText.split(/\r?\n/).filter(line => line.trim()).map((line, index) => {
      const parts = line.split(/[,\t|]+/);
      const barcode = parts[0]?.trim();
      const sn = parts[1]?.trim();
      
      let error = '';
      if (!barcode) error = 'Barcode wajib diisi';
      else if (!sn) error = 'SN wajib diisi';
      
      return {
        barcode,
        sn,
        isValid: !!barcode && !!sn,
        error
      };
    });
  }, [inputText]);

  const allValid = parsedRows.length > 0 && parsedRows.every(r => r.isValid);

  const handleConfirm = () => {
    if (allValid) {
      onConfirm(parsedRows.map(r => ({ barcode: r.barcode, sn: r.sn })));
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] shadow-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b flex items-center justify-between">
          <h3 className="font-bold text-lg">Bulk Serial Number Entry</h3>
          <button onClick={onClose}><X className="w-5 h-5" /></button>
        </div>
        
        <div className="p-5 overflow-y-auto space-y-4">
          <textarea
            className="w-full h-32 p-3 border rounded-xl font-mono text-xs"
            placeholder="Masukkan Barcode,SN per baris (Contoh: B-001,SN-100)"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
          
          {parsedRows.length > 0 && (
            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-2 text-left">Barcode</th>
                    <th className="p-2 text-left">SN</th>
                    <th className="p-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.map((row, i) => (
                    <tr key={i} className="border-t">
                      <td className="p-2">{row.barcode}</td>
                      <td className="p-2">{row.sn}</td>
                      <td className="p-2">
                        {row.isValid ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <AlertTriangle className="w-4 h-4 text-red-500" />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-4 border-t flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border">Batal</button>
          <button 
            onClick={handleConfirm} 
            disabled={!allValid}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white disabled:opacity-50"
          >
            Submit
          </button>
        </div>
      </div>
    </div>
  );
};
