import * as XLSX from 'xlsx';
import { VendorModel, Warehouse, ReturnCondition } from '../types';

/**
 * Header Kolom Template Excel Penerimaan (Receive from Vendor)
 * Disesuaikan khusus dengan spesifikasi:
 * 1. Receive Date
 * 2. Warehouse ID
 * 3. Vendor Code
 * 4. Cylinder Number
 * 5. Gas Type
 * 6. Cylinder Capacity
 * 7. Unit
 * 8. Condition
 * 9. Document Number / Surat Jalan*
 * 10. Location
 * 11. Serial Number
 * 12. Catatan Penerimaan (Notes)
 */
export const RECEIVE_EXCEL_HEADERS = [
  'Receive Date',
  'Warehouse ID',
  'Vendor Code',
  'Cylinder Number',
  'Gas Type',
  'Cylinder Capacity',
  'Unit',
  'Condition',
  'Document Number / Surat Jalan*',
  'Location',
  'Serial Number',
  'Catatan Penerimaan (Notes)',
] as const;

export interface ExcelValidationError {
  rowNumber: number; // 1-based Excel row number (Row 2, 3, etc.)
  cylinderNumber?: string;
  field?: string;
  message: string;
}

export interface ValidatedReceiveRow {
  rowNumber: number;
  isValid: boolean;
  errors: ExcelValidationError[];
  data: {
    receiveDate: string; // YYYY-MM-DD
    warehouse: Warehouse;
    vendorId: string;
    vendorName: string;
    documentNumber: string;
    deliveryNoteNumber?: string;
    cylinderNumber: string;
    gasType: string;
    capacity: string;
    unit: string;
    cylinderSize: string; // capacity + unit formatted
    condition: ReturnCondition;
    initialStatus: 'AVAILABLE';
    location: string;
    serialNumber?: string;
    brand?: string;
    remarks?: string;
    receivedBy?: string;
  };
  rawRow: Record<string, any>;
}

/**
 * Downloads a Blob as a file in the browser
 */
export function downloadExcelBlob(workbook: XLSX.WorkBook, filename: string): void {
  const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads the official Excel template for Bulk Receive
 */
export function generateReceiveExcelTemplate(
  activeVendors: VendorModel[] = [],
  activeWarehouses: string[] = ['IDMG', 'LBCT', 'SPCT']
): void {
  const wb = XLSX.utils.book_new();

  // ==========================================
  // SHEET 1: Petunjuk
  // ==========================================
  const instructionsData: any[][] = [
    ['PANDUAN PENGISIAN TEMPLATE IMPORT RECEIVE CYLINDER (PENERIMAAN DARI VENDOR)'],
    ['Sistem Manajemen Tabung Gas Industri PT Karunia — Format Sederhana v3.0'],
    [''],
    ['A. KETENTUAN PENGISIAN:'],
    ['1', 'Isi data penerimaan tabung pada sheet "Receive Data" mulai dari baris ke-2.'],
    ['2', 'Hanya 12 kolom di bawah ini yang perlu Anda isi; seluruh status operasional (Status: AVAILABLE, Aging: 0 Hari, Audit Log) diproses otomatis oleh sistem.'],
    ['3', 'Setiap baris mewakili 1 (satu) unit tabung fisik yang diterima dari vendor pemasok.'],
    ['4', 'Baris yang benar-benar kosong akan diabaikan secara otomatis oleh sistem.'],
    ['5', 'Nomor Tabung (Cylinder Number) WAJIB UNIK dan tidak boleh duplikat.'],
    ['6', 'Tabung yang pernah berstatus RETURNED_TO_VENDOR diizinkan untuk diterima kembali dari vendor.'],
    ['7', 'Pengguna dengan role STOREMAN hanya berwenang menerima tabung ke warehouse yang ditugaskan kepadanya.'],
    [''],
    ['B. PENJELASAN 12 KOLOM TEMPLATE:'],
    ['No', 'Nama Kolom', 'Wajib/Opsional', 'Format / Nilai', 'Deskripsi & Contoh'],
    ['1', 'Receive Date', 'WAJIB', 'YYYY-MM-DD', 'Tanggal fisik penerimaan barang (Contoh: 2026-10-12)'],
    ['2', 'Warehouse ID', 'WAJIB', 'Kode Gudang', 'Lokasi gudang penerima: IDMG, LBCT, atau SPCT (Lihat sheet Referensi)'],
    ['3', 'Vendor Code', 'WAJIB', 'Kode Vendor', 'Kode unik vendor rekanan pemasok gas (Contoh: VND-SAMATOR, VND-ANEKAGAS)'],
    ['4', 'Cylinder Number', 'WAJIB', 'Teks / Nomor Seri', 'Nomor tabung fisik (Contoh: OX-1001, AR-5020). Harus Unik.'],
    ['5', 'Gas Type', 'WAJIB', 'Teks', 'Jenis gas isi tabung (Contoh: Oxygen (O2), Argon (Ar), Nitrogen (N2))'],
    ['6', 'Cylinder Capacity', 'WAJIB', 'Angka', 'Besaran volume/kapasitas tabung (Contoh: 6 atau 40)'],
    ['7', 'Unit', 'WAJIB', 'Satuan', 'Satuan kapasitas tabung (Contoh: m³, L, kg, dll.)'],
    ['8', 'Condition', 'WAJIB', 'Teks Kondisi', 'Kondisi fisik tabung: GOOD (Baik), DAMAGED (Rusak), atau NEED_INSPECTION'],
    ['9', 'Document Number / Surat Jalan*', 'WAJIB', 'Nomor Dokumen', 'Nomor Surat Jalan dari vendor atau nomor BPB internal (Contoh: SJ-VND-9921)'],
    ['10', 'Location', 'OPSIONAL', 'Teks Rak', 'Lokasi penyimpanan di gudang (Contoh: Main Storage Rack Bay A1)'],
    ['11', 'Serial Number', 'OPSIONAL', 'Nomor Seri Stamping', 'Nomor stamping pabrikan tabung jika ada (Contoh: SN-88219)'],
    ['12', 'Catatan Penerimaan (Notes)', 'OPSIONAL', 'Keterangan Bebas', 'Catatan kondisi penerimaan / PO / keterangan khusus'],
  ];

  const wsInstructions = XLSX.utils.aoa_to_sheet(instructionsData);
  wsInstructions['!cols'] = [
    { wch: 6 },
    { wch: 32 },
    { wch: 18 },
    { wch: 22 },
    { wch: 65 },
  ];
  XLSX.utils.book_append_sheet(wb, wsInstructions, 'Petunjuk');

  // ==========================================
  // SHEET 2: Receive Data
  // ==========================================
  const todayStr = new Date().toISOString().slice(0, 10);
  const sampleVendorId = activeVendors[0]?.vendorId || 'VND-SAMATOR';
  const sampleVendorCode = activeVendors[0]?.vendorCode || 'SAMATOR';

  const receiveDataRows: any[][] = [
    [...RECEIVE_EXCEL_HEADERS],
    // Baris Contoh 1
    [
      todayStr,
      'IDMG',
      sampleVendorCode || sampleVendorId,
      'O2-EXAMPLE-01',
      'Oxygen (O2)',
      6,
      'm³',
      'GOOD',
      'SJ-SAM-9901',
      'Main Storage Rack Bay A1',
      'SN-88201',
      'Penerimaan batch tabung refill Oxygen siap pakai',
    ],
    // Baris Contoh 2
    [
      todayStr,
      'IDMG',
      sampleVendorCode || sampleVendorId,
      'AR-EXAMPLE-02',
      'Argon (Ar)',
      6,
      'm³',
      'GOOD',
      'SJ-SAM-9901',
      'Main Storage Rack Bay A2',
      'SN-88202',
      'Penerimaan batch tabung refill Argon',
    ],
  ];

  const wsReceiveData = XLSX.utils.aoa_to_sheet(receiveDataRows);
  wsReceiveData['!cols'] = [
    { wch: 14 }, // 1. Receive Date
    { wch: 15 }, // 2. Warehouse ID
    { wch: 16 }, // 3. Vendor Code
    { wch: 18 }, // 4. Cylinder Number
    { wch: 18 }, // 5. Gas Type
    { wch: 18 }, // 6. Cylinder Capacity
    { wch: 10 }, // 7. Unit
    { wch: 14 }, // 8. Condition
    { wch: 30 }, // 9. Document Number / Surat Jalan*
    { wch: 26 }, // 10. Location
    { wch: 16 }, // 11. Serial Number
    { wch: 35 }, // 12. Catatan Penerimaan (Notes)
  ];
  XLSX.utils.book_append_sheet(wb, wsReceiveData, 'Receive Data');

  // ==========================================
  // SHEET 3: Referensi
  // ==========================================
  const referenceData: any[][] = [
    ['TABEL REFERENSI MASTER DATA SISTEM'],
    ['Gunakan nilai yang valid di bawah ini untuk mengisi kolom template:'],
    [''],
    ['1. MASTER WAREHOUSE ID'],
    ['Warehouse ID', 'Nama Gudang', 'Lokasi & Area'],
    ['IDMG', 'Central Inventory Warehouse', 'IDMG Plant Main Yard'],
    ['LBCT', 'Offshore Staging Hub', 'LBCT Port Staging'],
    ['SPCT', 'Port Yard & Maintenance', 'SPCT Heavy Plant'],
    [''],
    ['2. MASTER VENDOR REKANAN AKTIF'],
    ['Vendor Code / ID', 'Nama Vendor Rekanan', 'Jenis Vendor', 'Status'],
  ];

  if (activeVendors.length > 0) {
    activeVendors.forEach((v) => {
      referenceData.push([
        v.vendorCode || v.vendorId,
        v.vendorName,
        v.vendorType || 'GAS SUPPLIER',
        v.status || (v.isActive !== false ? 'ACTIVE' : 'INACTIVE'),
      ]);
    });
  } else {
    referenceData.push(
      ['VND-SAMATOR', 'PT Samator Gas Industri Tbk', 'GAS SUPPLIER', 'ACTIVE'],
      ['VND-ANEKAGAS', 'PT Aneka Gas Industri', 'GAS SUPPLIER', 'ACTIVE'],
      ['VND-LINDE', 'PT Linde Indonesia', 'GAS SUPPLIER', 'ACTIVE'],
      ['VND-AIRLIQUIDE', 'PT Air Liquide Indonesia', 'GAS SUPPLIER', 'ACTIVE']
    );
  }

  referenceData.push(
    [''],
    ['3. DAFTAR JENIS GAS STANDAR (Gas Type)'],
    ['Jenis Gas', 'Rumus / Simbol', 'Kategori Gas'],
    ['Oxygen (O2)', 'O2', 'Industrial Gas'],
    ['Argon (Ar)', 'Ar', 'Shielding Gas'],
    ['Nitrogen (N2)', 'N2', 'Inert Gas'],
    ['Acetylene (C2H2)', 'C2H2', 'Fuel Gas'],
    ['CO2 Carbon Dioxide', 'CO2', 'Shielding / Food Grade'],
    ['Helium (He)', 'He', 'Specialty Gas'],
    ['Hydrogen (H2)', 'H2', 'Flammable Gas'],
    ['LPG Industrial', 'LPG', 'Fuel Gas'],
    [''],
    ['4. KONDISI TABUNG (Condition)'],
    ['Condition', 'Keterangan'],
    ['GOOD', 'Tabung dalam kondisi prima, terisi penuh siap pakai'],
    ['DAMAGED', 'Tabung mengalami kerusakan fisik / perlu karantina'],
    ['NEED_INSPECTION', 'Tabung memerlukan inspeksi visual / uji hidrostatik']
  );

  const wsReference = XLSX.utils.aoa_to_sheet(referenceData);
  wsReference['!cols'] = [
    { wch: 22 },
    { wch: 35 },
    { wch: 22 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, wsReference, 'Referensi');

  // Trigger browser download
  const timestamp = new Date().toISOString().slice(0, 10);
  const filename = `Template_Import_Receive_Cylinder_${timestamp}.xlsx`;
  downloadExcelBlob(wb, filename);
}

/**
 * Exports validation errors into an Excel spreadsheet for easy user fixing
 */
export function exportValidationErrorReport(
  errors: ExcelValidationError[],
  fileName: string
): void {
  const wb = XLSX.utils.book_new();

  const reportHeaders = [
    'No',
    'No. Baris Excel',
    'Nomor Tabung',
    'Nama Kolom Bermasalah',
    'Deskripsi Kesalahan & Petunjuk Perbaikan',
  ];

  const reportRows: any[][] = [
    ['LAPORAN HASIL VALIDASI GAGAL IMPORT PENERIMAAN TABUNG'],
    [`File Sumber: ${fileName}`],
    [`Waktu Validasi: ${new Date().toLocaleString('id-ID')}`],
    [`Total Kesalahan: ${errors.length} item`],
    [''],
    reportHeaders,
  ];

  errors.forEach((err, idx) => {
    reportRows.push([
      idx + 1,
      `Baris ${err.rowNumber}`,
      err.cylinderNumber || '-',
      err.field || '-',
      err.message,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(reportRows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 18 },
    { wch: 25 },
    { wch: 60 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Hasil Validasi');

  const timestamp = new Date().toISOString().slice(0, 10);
  downloadExcelBlob(wb, `Laporan_Error_Import_Receive_${timestamp}.xlsx`);
}

/**
 * Exports execution result summary report
 */
export function exportImportResultReport(
  result: {
    totalProcessed: number;
    successCount: number;
    failedCount: number;
    documentNumbers: string[];
    successfulItems: ValidatedReceiveRow[];
    failedItems: { row: ValidatedReceiveRow; reason: string }[];
  },
  filename = `Hasil_Import_Receive_${new Date().toISOString().slice(0, 10)}.xlsx`
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Ringkasan
  const summaryRows = [
    ['LAPORAN EKSEKUSI BULK IMPORT PENERIMAAN TABUNG'],
    [`Tanggal Eksekusi: ${new Date().toLocaleString('id-ID')}`],
    [''],
    ['Metrik', 'Jumlah'],
    ['Total Baris Diproses', result.totalProcessed],
    ['Berhasil Diimpor ke Database', result.successCount],
    ['Gagal Diimpor', result.failedCount],
    ['Daftar Nomor Dokumen', result.documentNumbers.join(', ') || '-'],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 30 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  // Sheet 2: Data Berhasil
  const successHeaders = [
    'No',
    'Cylinder Number',
    'Gas Type',
    'Kapasitas',
    'Warehouse',
    'Vendor',
    'No. Dokumen / Surat Jalan',
    'Kondisi',
    'Status Masuk',
  ];
  const successRows: any[][] = [successHeaders];
  result.successfulItems.forEach((item, idx) => {
    successRows.push([
      idx + 1,
      item.data.cylinderNumber,
      item.data.gasType,
      item.data.cylinderSize,
      item.data.warehouse,
      item.data.vendorName || item.data.vendorId,
      item.data.documentNumber,
      item.data.condition,
      'AVAILABLE (Tersedia)',
    ]);
  });
  const wsSuccess = XLSX.utils.aoa_to_sheet(successRows);
  wsSuccess['!cols'] = [
    { wch: 6 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 25 },
    { wch: 28 },
    { wch: 12 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSuccess, 'Data Berhasil');

  // Sheet 3: Data Gagal (jika ada)
  if (result.failedItems.length > 0) {
    const failHeaders = [
      'No',
      'No. Baris Excel',
      'Cylinder Number',
      'Warehouse',
      'No. Dokumen',
      'Alasan Kegagalan',
    ];
    const failRows: any[][] = [failHeaders];
    result.failedItems.forEach((item, idx) => {
      failRows.push([
        idx + 1,
        item.row.rowNumber,
        item.row.data.cylinderNumber || '-',
        item.row.data.warehouse || '-',
        item.row.data.documentNumber || '-',
        item.reason,
      ]);
    });
    const wsFail = XLSX.utils.aoa_to_sheet(failRows);
    wsFail['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 18 },
      { wch: 14 },
      { wch: 25 },
      { wch: 55 },
    ];
    XLSX.utils.book_append_sheet(wb, wsFail, 'Data Gagal');
  }

  downloadExcelBlob(wb, filename);
}
