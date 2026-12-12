import type { Worksheet } from 'exceljs';
import {
  BOTIQUINES_DEFAULT_ITEMS,
  EMBEDDED_LOGO_B64,
} from '../data/botiquinesLogo';
import type { BotiquinInspection } from '../types/sso';
import { BOTIQUINES_TEMPLATE_KEY } from './clinicalCloudSync';

export type ExpiryStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

export function evaluateBotiquinExpiry(
  expiryDate?: string,
  refDateStr?: string
): ExpiryStatus {
  if (!expiryDate) return 'VALID';
  const ref = refDateStr
    ? new Date(`${refDateStr}T00:00:00`)
    : new Date();
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(ref.getTime())) return 'VALID';
  const diffDays = Math.ceil((exp.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'EXPIRED';
  if (diffDays <= 30) return 'EXPIRING_SOON';
  return 'VALID';
}

export function buildBotiquinTSV(record: BotiquinInspection): string {
  return record.items
    .slice(0, 22)
    .map((item) => {
      const qtyNote =
        item.actualQty !== item.minQty ? `[Físico:${item.actualQty}] ` : '';
      const cleanObs = `${qtyNote}${item.observation || ''}`
        .replace(/[\r\n\t]+/g, ' ')
        .trim();
      return [
        item.minQty,
        item.name,
        item.status,
        item.expiryDate || '',
        cleanObs,
      ].join('\t');
    })
    .join('\n');
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = window.atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportBotiquinInspectionExcel(
  record: BotiquinInspection
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();

  let storedB64: string | null = null;
  try {
    storedB64 = localStorage.getItem(BOTIQUINES_TEMPLATE_KEY);
  } catch {
    storedB64 = null;
  }

  let ws: Worksheet | undefined;
  if (storedB64) {
    const buffer = base64ToArrayBuffer(storedB64);
    await workbook.xlsx.load(buffer);
    ws = workbook.getWorksheet('Fijo') || workbook.worksheets[0];
  }
  if (!ws) {
    ws = workbook.addWorksheet('Fijo', {
      pageSetup: {
        paperSize: 9,
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
      },
    });

    ws.columns = [
      { width: 9.43 },
      { width: 9.86 },
      { width: 17.43 },
      { width: 12.0 },
      { width: 12.57 },
      { width: 12.71 },
      { width: 20.86 },
      { width: 18.0 },
    ];

    const thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
    const med = { style: 'medium' as const, color: { argb: 'FF000000' } };
    const baseFont = {
      name: 'Century Gothic',
      size: 10,
      color: { argb: 'FF000000' },
    };

    ws.getRow(1).height = 20.1;
    ws.getRow(2).height = 20.1;
    ws.getRow(3).height = 20.1;
    ws.getRow(4).height = 10;

    ws.mergeCells('A1:C3');
    ws.mergeCells('D1:H1');
    ws.mergeCells('D2:F2');
    ws.mergeCells('D3:F3');

    ws.getCell('D1').value = 'Inspección mensual de botiquín fijo';
    ws.getCell('D1').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell('D1').font = { name: 'Century Gothic', size: 14, bold: true };

    ws.getCell('D2').value = 'Documento No.';
    ws.getCell('D2').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell('D2').font = { name: 'Century Gothic', size: 10, bold: true };

    ws.getCell('G2').value = 'Última Actualización: ';
    ws.getCell('G2').alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    ws.getCell('G2').font = { name: 'Century Gothic', size: 9, bold: true };

    ws.getCell('H2').value = '25/01/2022';
    ws.getCell('H2').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell('H2').font = { name: 'Century Gothic', size: 10 };

    ws.getCell('D3').value = 'PECS-RE-SSA-09 A';
    ws.getCell('D3').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell('D3').font = { name: 'Century Gothic', size: 10, bold: true };

    ws.getCell('G3').value = 'Revisión:      04';
    ws.getCell('G3').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell('G3').font = { name: 'Century Gothic', size: 9, bold: true };

    ws.getCell('H3').value = 'Página: 1 de 1';
    ws.getCell('H3').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell('H3').font = { name: 'Century Gothic', size: 9 };

    for (let r = 1; r <= 3; r++) {
      for (let c = 1; c <= 8; c++) {
        const b: {
          top?: typeof med;
          bottom?: typeof med;
          left?: typeof med;
          right?: typeof med;
        } = {};
        if (r === 1) b.top = med;
        if (r === 3) b.bottom = med;
        if (c === 1 || c === 4 || c === 7) b.left = med;
        if (c === 3 || c === 6 || c === 8) b.right = med;
        if (r === 1 && c >= 4) b.bottom = med;
        if (r === 2 && c >= 4) b.top = med;
        if (r === 2 && c >= 7) b.bottom = med;
        if (r === 3 && c >= 7) b.top = med;
        ws.getCell(r, c).border = b;
      }
    }

    if (EMBEDDED_LOGO_B64) {
      const logoId = workbook.addImage({
        base64: `data:image/png;base64,${EMBEDDED_LOGO_B64}`,
        extension: 'png',
      });
      ws.addImage(logoId, {
        tl: { col: 0.15, row: 0.15 },
        ext: { width: 225, height: 66 },
      });
    }

    const metaRows: Array<[number, string]> = [
      [5, 'Responsable:'],
      [6, 'Ubicación botiquín:'],
      [7, 'Fecha inspección:'],
    ];
    for (const [r, label] of metaRows) {
      ws.getRow(r).height = 20.1;
      ws.mergeCells(`C${r}:E${r}`);
      ws.getCell(`A${r}`).value = label;
      ws.getCell(`A${r}`).font = { name: 'Century Gothic', size: 10, bold: true };
      ws.getCell(`A${r}`).alignment = {
        vertical: 'middle',
        horizontal: 'left',
      };
      for (let c = 3; c <= 5; c++) {
        const cell = ws.getCell(r, c);
        cell.font = baseFont;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = r === 5 ? { bottom: thin } : { top: thin, bottom: thin };
      }
    }
    ws.getRow(8).height = 10;

    ws.getRow(9).height = 29.25;
    ws.mergeCells('B9:D9');
    ws.mergeCells('G9:H9');
    ws.getCell('A9').value = 'Cantidad';
    ws.getCell('B9').value = 'Contenido ';
    ws.getCell('E9').value = 'Revisión Mensual *';
    ws.getCell('F9').value = 'Fecha Vencimiento';
    ws.getCell('G9').value = 'Observación';

    for (let c = 1; c <= 8; c++) {
      const cell = ws.getCell(9, c);
      cell.font = { name: 'Century Gothic', size: 10, bold: true };
      cell.alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };
      cell.border = {
        top: med,
        bottom: med,
        left: c === 1 || c === 2 || c === 5 || c === 6 || c === 7 ? med : undefined,
        right: c === 1 || c === 4 || c === 5 || c === 6 || c === 8 ? med : undefined,
      };
    }

    for (let idx = 0; idx < 25; idx++) {
      const r = 10 + idx;
      ws.getRow(r).height = 18;
      ws.mergeCells(`B${r}:D${r}`);
      ws.mergeCells(`G${r}:H${r}`);
      if (idx < BOTIQUINES_DEFAULT_ITEMS.length) {
        ws.getCell(`A${r}`).value = BOTIQUINES_DEFAULT_ITEMS[idx].minQty;
        ws.getCell(`B${r}`).value = BOTIQUINES_DEFAULT_ITEMS[idx].name;
      }
      ws.getCell(`A${r}`).alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };
      ws.getCell(`B${r}`).alignment = {
        vertical: 'middle',
        horizontal: 'left',
      };
      ws.getCell(`E${r}`).alignment = {
        vertical: 'middle',
        horizontal: 'center',
      };
      ws.getCell(`F${r}`).alignment = {
        vertical: 'middle',
        horizontal: 'center',
      };
      ws.getCell(`G${r}`).alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };

      for (let c = 1; c <= 8; c++) {
        const cell = ws.getCell(r, c);
        cell.font = cell.font || baseFont;
        cell.border = {
          top: r === 10 ? med : thin,
          bottom: thin,
          left: c === 1 ? med : c === 2 || c === 5 || c === 6 || c === 7 ? thin : undefined,
          right: c === 8 ? med : c === 1 || c === 4 || c === 5 || c === 6 ? thin : undefined,
        };
      }
    }

    ws.mergeCells('A35:H35');
    ws.getRow(35).height = 43.5;
    ws.getCell('A35').value =
      '* Marcar "OK" si la cantidad disponible es igual o mayor al inventario mínimo requerido, que no estén caducados y se encuentren en buen estado (limpieza, sellado).';
    ws.getCell('A35').font = { name: 'Century Gothic', size: 10, italic: true };
    ws.getCell('A35').alignment = {
      vertical: 'middle',
      horizontal: 'left',
      wrapText: true,
    };
    for (let c = 1; c <= 8; c++) {
      ws.getCell(35, c).border = {
        top: thin,
        bottom: med,
        left: c === 1 ? med : undefined,
        right: c === 8 ? med : undefined,
      };
    }

    ws.mergeCells('F36:H36');
    ws.mergeCells('A37:E41');
    ws.mergeCells('F37:H40');

    ws.getCell('A36').value =
      'Estado general del botiquín (requiere mantenimiento):';
    ws.getCell('A36').font = { name: 'Century Gothic', size: 10, bold: true };
    ws.getCell('A36').alignment = { vertical: 'middle', horizontal: 'left' };

    ws.getCell('F36').value = 'Revisado por:';
    ws.getCell('F36').font = { name: 'Century Gothic', size: 10, bold: true };
    ws.getCell('F36').alignment = { vertical: 'middle', horizontal: 'left' };

    ws.getCell('A37').alignment = {
      vertical: 'top',
      horizontal: 'left',
      wrapText: true,
    };
    ws.getCell('A37').font = baseFont;

    ws.getCell('G41').value = 'Firma';
    ws.getCell('G41').alignment = {
      vertical: 'top',
      horizontal: 'center',
      wrapText: true,
    };
    ws.getCell('G41').font = { name: 'Century Gothic', size: 10, bold: true };

    for (let r = 36; r <= 41; r++) {
      ws.getRow(r).height = 15;
      for (let c = 1; c <= 8; c++) {
        ws.getCell(r, c).border = {
          top: r === 36 || (r === 41 && c >= 6) ? (r === 36 ? med : thin) : undefined,
          bottom: r === 41 || (r === 40 && c >= 6) ? (r === 41 ? med : thin) : undefined,
          left: c === 1 || c === 6 ? med : undefined,
          right: c === 5 || c === 8 ? med : undefined,
        };
      }
    }
  }

  const sheet: Worksheet = ws;
  sheet.getCell('C5').value = record.responsable;
  sheet.getCell('C6').value = record.ubicacion;
  sheet.getCell('C7').value = record.fecha;

  record.items.slice(0, 25).forEach((item, idx) => {
    const r = 10 + idx;
    if (item.isExtra) {
      sheet.getCell(`A${r}`).value = item.minQty;
      sheet.getCell(`B${r}`).value = item.name;
    }
    const statusCell = sheet.getCell(`E${r}`);
    const expCell = sheet.getCell(`F${r}`);
    const obsCell = sheet.getCell(`G${r}`);

    statusCell.value = item.status;
    expCell.value = item.expiryDate || '';
    const qtyNote =
      item.actualQty !== item.minQty
        ? `[Stock físico: ${item.actualQty}/${item.minQty}] `
        : '';
    obsCell.value = `${qtyNote}${item.observation || ''}`.trim();

    const expState = evaluateBotiquinExpiry(item.expiryDate, record.fecha);
    if (item.status === 'NO OK' || expState === 'EXPIRED') {
      [statusCell, expCell, obsCell].forEach((c) => {
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFD6D6' },
        };
        c.font = {
          name: 'Century Gothic',
          size: 9,
          bold: true,
          color: { argb: 'FF991B1B' },
        };
      });
    } else if (expState === 'EXPIRING_SOON') {
      expCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFEF3C7' },
      };
    }
  });

  ws.getCell('A36').value =
    `Estado general del botiquín (requiere mantenimiento): ${record.mantenimiento}`;
  ws.getCell('A37').value =
    record.obsGenerales || 'Sin novedades físicas en el gabinete.';
  ws.getCell('F36').value = `Revisado por: ${record.revisadoPor || ''}`;

  if (record.firmaDataUrl) {
    const imageId = workbook.addImage({
      base64: record.firmaDataUrl,
      extension: 'png',
    });
    ws.addImage(imageId, {
      tl: { col: 5.2, row: 36.2 },
      ext: { width: 150, height: 55 },
    });
  }

  const outBuffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([outBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safeLoc = (record.ubicacion || 'Botiquin').replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerDownload(
    blob,
    `PECS-RE-SSA-09_A_${safeLoc}_${record.fecha || 'sin_fecha'}.xlsx`
  );
}

export async function exportAllConsolidatedBotiquinesExcel(
  inspections: BotiquinInspection[]
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Consolidado Botiquines');

  ws.columns = [
    { header: 'Fecha', key: 'fecha', width: 14 },
    { header: 'Ubicación Botiquín', key: 'ubicacion', width: 28 },
    { header: 'Responsable', key: 'responsable', width: 24 },
    { header: 'Ítems OK', key: 'ok', width: 12 },
    { header: 'Total Ítems', key: 'total', width: 12 },
    { header: '% Cumplimiento', key: 'pct', width: 16 },
    { header: 'Requiere Mantenimiento', key: 'mant', width: 22 },
    { header: 'Revisado Por', key: 'rev', width: 24 },
    { header: 'Observaciones Generales', key: 'obs', width: 36 },
  ];
  ws.getRow(1).font = { bold: true };

  inspections.forEach((ins) => {
    const ok = ins.items.filter((i) => i.status === 'OK').length;
    const total = ins.items.length || 1;
    ws.addRow({
      fecha: ins.fecha,
      ubicacion: ins.ubicacion,
      responsable: ins.responsable,
      ok,
      total: ins.items.length,
      pct: `${Math.round((ok / total) * 100)}%`,
      mant: ins.mantenimiento,
      rev: ins.revisadoPor,
      obs: (ins.obsGenerales || '').replace(/\n/g, ' '),
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(
    blob,
    `Consolidado_Botiquines_PECS_${new Date().toISOString().split('T')[0]}.xlsx`
  );
}

export async function generateBotiquinOfficialPdf(
  record: BotiquinInspection
): Promise<void> {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const left = 10;
  const totalW = 190;
  // Proportional column widths matching A..H (10.5, 11.0, 19.5, 13.5, 14.0, 14.0, 9.5, 8.0)%
  const colPcts = [0.105, 0.11, 0.195, 0.135, 0.14, 0.14, 0.095, 0.08];
  const colW = colPcts.map((p) => p * totalW);
  const colX: number[] = [left];
  for (let i = 0; i < colW.length; i++) {
    colX.push(colX[i] + colW[i]);
  }

  let y = 10;

  // Header Rows 1..3 (Height: 3 * 7 = 21mm)
  const h1 = 7.5;
  const h2 = 6.75;
  const h3 = 6.75;
  const totalHdrH = h1 + h2 + h3;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.45);
  // Outer box
  doc.rect(colX[0], y, totalW, totalHdrH);
  // Logo box A1:C3
  doc.rect(colX[0], y, colX[3] - colX[0], totalHdrH);
  // Title box D1:H1
  doc.rect(colX[3], y, colX[8] - colX[3], h1);
  // D2:F2 & D3:F3
  doc.rect(colX[3], y + h1, colX[6] - colX[3], h2 + h3);
  // G2, H2, G3, H3
  doc.rect(colX[6], y + h1, colW[6], h2);
  doc.rect(colX[7], y + h1, colW[7], h2);
  doc.rect(colX[6], y + h1 + h2, colW[6], h3);
  doc.rect(colX[7], y + h1 + h2, colW[7], h3);

  if (EMBEDDED_LOGO_B64) {
    try {
      doc.addImage(
        `data:image/png;base64,${EMBEDDED_LOGO_B64}`,
        'PNG',
        colX[0] + 4,
        y + 2,
        colX[3] - colX[0] - 8,
        totalHdrH - 4
      );
    } catch {
      // fallback text if needed
    }
  }

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    'Inspección mensual de botiquín fijo',
    (colX[3] + colX[8]) / 2,
    y + h1 / 2 + 1.5,
    { align: 'center' }
  );

  doc.setFontSize(8);
  doc.text('Documento No.', (colX[3] + colX[6]) / 2, y + h1 + 4.5, {
    align: 'center',
  });
  doc.setFontSize(9);
  doc.text('PECS-RE-SSA-09 A', (colX[3] + colX[6]) / 2, y + h1 + h2 + 4.5, {
    align: 'center',
  });

  doc.setFontSize(6.5);
  doc.text('Última Actualización:', colX[6] + colW[6] / 2, y + h1 + 4.2, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('25/01/2022', colX[7] + colW[7] / 2, y + h1 + 4.3, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Revisión: 04', colX[6] + colW[6] / 2, y + h1 + h2 + 4.3, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Página: 1 de 1', colX[7] + colW[7] / 2, y + h1 + h2 + 4.3, {
    align: 'center',
  });

  y += totalHdrH + 3;

  // Meta Rows 5..7 (Responsable, Ubicación botiquín, Fecha inspección)
  const metaRowH = 6;
  const metaItems: Array<[string, string, boolean]> = [
    ['Responsable:', record.responsable || '', false],
    ['Ubicación botiquín:', record.ubicacion || '', true],
    ['Fecha inspección:', record.fecha || '', true],
  ];

  metaItems.forEach(([label, val, topLine]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(label, colX[0] + 1, y + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.text(val, (colX[2] + colX[5]) / 2, y + 4.2, { align: 'center' });

    doc.setLineWidth(0.2);
    if (topLine) doc.line(colX[2], y, colX[5], y);
    doc.line(colX[2], y + metaRowH, colX[5], y + metaRowH);
    y += metaRowH;
  });

  y += 3;

  // Table header row 9
  const tblHdrH = 9;
  doc.setLineWidth(0.45);
  doc.rect(colX[0], y, totalW, tblHdrH);
  doc.line(colX[1], y, colX[1], y + tblHdrH);
  doc.line(colX[4], y, colX[4], y + tblHdrH);
  doc.line(colX[5], y, colX[5], y + tblHdrH);
  doc.line(colX[6], y, colX[6], y + tblHdrH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Cantidad', (colX[0] + colX[1]) / 2, y + 5.5, { align: 'center' });
  doc.text('Contenido', (colX[1] + colX[4]) / 2, y + 5.5, { align: 'center' });
  doc.text('Revisión\nMensual *', (colX[4] + colX[5]) / 2, y + 3.8, {
    align: 'center',
  });
  doc.text('Fecha\nVencimiento', (colX[5] + colX[6]) / 2, y + 3.8, {
    align: 'center',
  });
  doc.text('Observación', (colX[6] + colX[8]) / 2, y + 5.5, {
    align: 'center',
  });

  y += tblHdrH;

  // 25 rows (rows 10..34)
  const itemRowH = 6.2;
  for (let idx = 0; idx < 25; idx++) {
    const item = record.items[idx];
    const statusVal = item ? item.status : '';
    const expState = item
      ? evaluateBotiquinExpiry(item.expiryDate, record.fecha)
      : 'VALID';
    const isHighlight = statusVal === 'NO OK' || expState === 'EXPIRED';

    if (isHighlight) {
      doc.setFillColor(254, 226, 226);
      doc.rect(colX[4], y, colX[8] - colX[4], itemRowH, 'F');
    }

    // Borders
    doc.setLineWidth(0.2);
    doc.rect(colX[0], y, totalW, itemRowH);
    doc.line(colX[1], y, colX[1], y + itemRowH);
    doc.line(colX[4], y, colX[4], y + itemRowH);
    doc.line(colX[5], y, colX[5], y + itemRowH);
    doc.line(colX[6], y, colX[6], y + itemRowH);

    // Medium outer borders
    doc.setLineWidth(0.45);
    doc.line(colX[0], y, colX[0], y + itemRowH);
    doc.line(colX[8], y, colX[8], y + itemRowH);

    if (item) {
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.text(String(item.minQty), (colX[0] + colX[1]) / 2, y + 4.2, {
        align: 'center',
      });

      doc.setFont('helvetica', 'normal');
      const nameStr = doc.splitTextToSize(item.name || '', colX[4] - colX[1] - 2)[0] || '';
      doc.text(nameStr, colX[1] + 1.5, y + 4.2);

      if (isHighlight) {
        doc.setTextColor(153, 27, 27);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'normal');
      }
      doc.text(statusVal, (colX[4] + colX[5]) / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(item.expiryDate || '', (colX[5] + colX[6]) / 2, y + 4.2, {
        align: 'center',
      });

      const qtyNote =
        item.actualQty !== item.minQty ? `[Físico: ${item.actualQty}] ` : '';
      const obsFull = `${qtyNote}${item.observation || ''}`.trim();
      const obsLines = doc.splitTextToSize(obsFull, colX[8] - colX[6] - 2);
      doc.setFontSize(6.8);
      doc.text(obsLines[0] || '', colX[6] + 1.2, y + 4.2);
      doc.setTextColor(0, 0, 0);
    }

    y += itemRowH;
  }

  // Row 35: Regulatory note
  const noteH = 11;
  doc.setLineWidth(0.45);
  doc.rect(colX[0], y, totalW, noteH);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.2);
  const noteLines = doc.splitTextToSize(
    '* Marcar "OK" si la cantidad disponible es igual o mayor al inventario mínimo requerido, que no estén caducados y se encuentren en buen estado (limpieza, sellado).',
    totalW - 4
  );
  doc.text(noteLines, colX[0] + 2, y + 4.2);
  y += noteH;

  // Rows 36..41: Maintenance & Observations (A..E) + Revisado por & Firma (F..H)
  const footerH = 30;
  const splitX = colX[5];
  doc.setLineWidth(0.45);
  doc.rect(colX[0], y, splitX - colX[0], footerH);
  doc.rect(splitX, y, colX[8] - splitX, footerH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text(
    `Estado general del botiquín (requiere mantenimiento): ${record.mantenimiento || 'NO'}`,
    colX[0] + 1.5,
    y + 4.5
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  const obsGenLines = doc.splitTextToSize(
    record.obsGenerales || 'Sin novedades físicas en el gabinete.',
    splitX - colX[0] - 3
  );
  doc.text(obsGenLines.slice(0, 5), colX[0] + 1.5, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text(
    `Revisado por: ${record.revisadoPor || ''}`,
    splitX + 1.5,
    y + 4.5
  );

  // Signature area + bottom label
  const sigBottomY = y + footerH - 5.5;
  doc.setLineWidth(0.2);
  doc.line(splitX, sigBottomY, colX[8], sigBottomY);

  if (record.firmaDataUrl) {
    try {
      doc.addImage(
        record.firmaDataUrl,
        'PNG',
        splitX + 8,
        y + 6.5,
        colX[8] - splitX - 16,
        sigBottomY - (y + 7.5)
      );
    } catch {
      // ignore bad image data url
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Firma', (splitX + colX[8]) / 2, sigBottomY + 3.8, {
    align: 'center',
  });

  const safeLoc = (record.ubicacion || 'Botiquin').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`PECS-RE-SSA-09_A_${safeLoc}_${record.fecha || 'sin_fecha'}.pdf`);
}
