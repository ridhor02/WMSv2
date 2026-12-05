import * as XLSX from 'xlsx';

export interface ExcelReportOptions {
  title: string;
  subtitle?: string;
  filename: string;
  sheetName?: string;
  headers: string[];
  data: (string | number | boolean | null | undefined)[][];
  summaryRows?: (string | number | boolean | null | undefined)[][];
}

export interface MasterWorkbookSheet {
  sheetName: string;
  title: string;
  headers: string[];
  data: (string | number | boolean | null | undefined)[][];
}

export interface MasterWorkbookOptions {
  filename: string;
  sheets: MasterWorkbookSheet[];
}

export function exportUnifiedExcel(options: ExcelReportOptions) {
  const {
    title,
    subtitle,
    filename,
    sheetName = 'Laporan',
    headers,
    data,
    summaryRows = [],
  } = options;

  const aoa: any[][] = [];

  // Title & Metadata block
  aoa.push([title]);
  if (subtitle) {
    aoa.push([subtitle]);
  }
  aoa.push([`Tanggal Cetak: ${new Date().toLocaleString('id-ID')}`]);
  aoa.push([]); // Blank row

  // Summary rows if any
  if (summaryRows && summaryRows.length > 0) {
    aoa.push(['RINGKASAN INFORMASI / STATISTIK']);
    summaryRows.forEach((row) => aoa.push(row));
    aoa.push([]); // Blank row
  }

  // Headers
  aoa.push(headers);

  // Data rows
  data.forEach((row) => {
    aoa.push(row);
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Auto-fit column widths
  const colWidths: { wch: number }[] = [];
  aoa.forEach((row) => {
    row.forEach((cell, colIdx) => {
      const cellLen = cell !== null && cell !== undefined ? String(cell).length : 10;
      if (!colWidths[colIdx] || colWidths[colIdx].wch < cellLen) {
        colWidths[colIdx] = { wch: Math.min(Math.max(cellLen + 4, 14), 50) };
      }
    });
  });
  ws['!cols'] = colWidths;

  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  const cleanFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, cleanFilename);
}

export function exportMasterWorkbook(options: MasterWorkbookOptions) {
  const wb = XLSX.utils.book_new();

  options.sheets.forEach(sheet => {
    const aoa: any[][] = [];
    aoa.push([sheet.title]);
    aoa.push([`Tanggal Export: ${new Date().toLocaleString('id-ID')}`]);
    aoa.push([]);
    aoa.push(sheet.headers);
    sheet.data.forEach(row => aoa.push(row));

    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Auto-fit column widths
    const colWidths: { wch: number }[] = [];
    aoa.forEach((row) => {
      row.forEach((cell, colIdx) => {
        const cellLen = cell !== null && cell !== undefined ? String(cell).length : 10;
        if (!colWidths[colIdx] || colWidths[colIdx].wch < cellLen) {
          colWidths[colIdx] = { wch: Math.min(Math.max(cellLen + 4, 14), 50) };
        }
      });
    });
    ws['!cols'] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, sheet.sheetName);
  });

  const cleanFilename = options.filename.endsWith('.xlsx') ? options.filename : `${options.filename}.xlsx`;
  XLSX.writeFile(wb, cleanFilename);
}

