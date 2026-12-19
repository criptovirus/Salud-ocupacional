import type { Worksheet } from 'exceljs';
import { BOTIQUINES_DEFAULT_ITEMS } from '../data/botiquinesLogo';
import type { BotiquinInspection } from '../types/sso';
import { BOTIQUINES_TEMPLATE_KEY } from './clinicalCloudSync';
import {
  getBrandConfig,
  getEffectiveLogoDataUrl,
  sanitizeFilenameToken,
} from './brandingConfig';

function detectImageExt(dataUrl: string): { ext: 'png' | 'jpeg'; jsPdfFmt: 'PNG' | 'JPEG' } {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return { ext: 'jpeg', jsPdfFmt: 'JPEG' };
  }
  return { ext: 'png', jsPdfFmt: 'PNG' };
}

export type ExpiryStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

export function formatBotiquinDateDMY(dateStr?: string): string {
  const clean = String(dateStr || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return clean;
}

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
      const hasPhysicalNote = /f[ií]sico:/i.test(item.observation || '');
      const qtyNote =
        item.actualQty !== item.minQty && !hasPhysicalNote
          ? `[Físico:${item.actualQty}] `
          : '';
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
      { width: 18.0 },
      { width: 20.0 },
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

    const brand = getBrandConfig();
    const logoUrl = getEffectiveLogoDataUrl(brand, true);
    ws.getCell('D3').value = brand.codes.botiquines;
    ws.getCell('D3').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getCell('D3').font = { name: 'Century Gothic', size: 10, bold: true };

    ws.getCell('G3').value = brand.codes.botiquinesRev
      ? `Revisión:      ${brand.codes.botiquinesRev.replace(/^rev\.?\s*/i, '')}`
      : 'Revisión: —';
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

    if (logoUrl) {
      try {
        const { ext } = detectImageExt(logoUrl);
        const logoId = workbook.addImage({
          base64: logoUrl,
          extension: ext,
        });
        ws.addImage(logoId, {
          tl: { col: 0.15, row: 0.15 },
          ext: { width: 225, height: 66 },
        });
      } catch {
        // ignore unsupported image format
      }
    }

    ws.getRow(5).height = 20.1;
    ws.getRow(6).height = 20.1;
    ws.getRow(7).height = 5;
    ws.getRow(8).height = 5;

    const metaPairs: Array<[number, string, string]> = [
      [5, 'Responsable:', 'Fecha inspección:'],
      [6, 'Ubicación botiquín:', 'N° Registro/Placa:'],
    ];

    for (const [r, leftLabel, rightLabel] of metaPairs) {
      ws.mergeCells(`A${r}:B${r}`);
      ws.mergeCells(`C${r}:E${r}`);
      ws.mergeCells(`G${r}:H${r}`);

      const leftLblCell = ws.getCell(`A${r}`);
      leftLblCell.value = leftLabel;
      leftLblCell.font = { name: 'Century Gothic', size: 10, bold: true };
      leftLblCell.alignment = { vertical: 'middle', horizontal: 'left' };

      const rightLblCell = ws.getCell(`F${r}`);
      rightLblCell.value = rightLabel;
      rightLblCell.font = { name: 'Century Gothic', size: 10, bold: true };
      rightLblCell.alignment = {
        vertical: 'middle',
        horizontal: 'left',
        shrinkToFit: true,
      };

      for (let c = 3; c <= 5; c++) {
        const cell = ws.getCell(r, c);
        cell.font = baseFont;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = r === 5 ? { bottom: thin } : { top: thin, bottom: thin };
      }

      for (let c = 7; c <= 8; c++) {
        const cell = ws.getCell(r, c);
        cell.font = baseFont;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = r === 5 ? { bottom: thin } : { top: thin, bottom: thin };
      }
    }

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
  const formattedDate = formatBotiquinDateDMY(record.fecha);
  sheet.getCell('C5').value = record.responsable;
  sheet.getCell('C6').value = record.ubicacion;

  const f5Text = String(sheet.getCell('F5').value || '').toLowerCase();
  const a7Text = String(sheet.getCell('A7').value || '').toLowerCase();

  const plateValue = (record.registroPlaca || '').trim();

  if (f5Text.includes('fecha') || !a7Text.includes('fecha')) {
    if (!f5Text) {
      sheet.getCell('F5').value = 'Fecha inspección:';
      sheet.getCell('F5').font = { name: 'Century Gothic', size: 10, bold: true };
    }
    sheet.getCell('G5').value = formattedDate;
    if (!String(sheet.getCell('F6').value || '').trim()) {
      sheet.getCell('F6').value = 'N° Registro/Placa:';
      sheet.getCell('F6').font = { name: 'Century Gothic', size: 10, bold: true };
    }
    sheet.getCell('G6').value = plateValue;
  } else {
    sheet.getCell('C7').value = formattedDate;
    const f6Text = String(sheet.getCell('F6').value || '').toLowerCase();
    const f7Text = String(sheet.getCell('F7').value || '').toLowerCase();
    if (f7Text.includes('registro') || f7Text.includes('placa')) {
      sheet.getCell('G7').value = plateValue;
    } else {
      if (!f6Text) {
        sheet.getCell('F6').value = 'N° Registro/Placa:';
        sheet.getCell('F6').font = { name: 'Century Gothic', size: 10, bold: true };
      }
      sheet.getCell('G6').value = plateValue;
    }
  }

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
    const hasPhysicalNote = /f[ií]sico:/i.test(item.observation || '');
    const qtyNote =
      item.actualQty !== item.minQty && !hasPhysicalNote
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

  sheet.getCell('A36').value =
    `Estado general del botiquín (requiere mantenimiento): ${record.mantenimiento}`;
  sheet.getCell('A37').value =
    record.obsGenerales || 'Sin novedades físicas en el gabinete.';
  sheet.getCell('F36').value = `Revisado por: ${record.revisadoPor || ''}`;

  if (record.firmaDataUrl) {
    const imageId = workbook.addImage({
      base64: record.firmaDataUrl,
      extension: 'png',
    });
    sheet.addImage(imageId, {
      tl: { col: 5.2, row: 36.2 },
      ext: { width: 150, height: 55 },
    });
  }

  const outBuffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([outBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safePlaca = record.registroPlaca
    ? `${record.registroPlaca.replace(/[^a-zA-Z0-9_-]/g, '_')}_`
    : '';
  const safeLoc = (record.ubicacion || 'Botiquin').replace(/[^a-zA-Z0-9_-]/g, '_');
  const codeToken = sanitizeFilenameToken(getBrandConfig().codes.botiquines);
  triggerDownload(
    blob,
    `${codeToken}_${safePlaca}${safeLoc}_${record.fecha || 'sin_fecha'}.xlsx`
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
    { header: 'Clasificación', key: 'clasificacion', width: 20 },
    { header: 'N° Registro/Placa', key: 'registroPlaca', width: 20 },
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
      clasificacion: ins.clasificacion || 'BOTIQUINES FIJOS',
      registroPlaca: ins.registroPlaca || '-',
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

  const pdfBrand = getBrandConfig();
  const pdfLogoUrl = getEffectiveLogoDataUrl(pdfBrand, true);
  if (pdfLogoUrl) {
    try {
      const { jsPdfFmt } = detectImageExt(pdfLogoUrl);
      doc.addImage(
        pdfLogoUrl,
        jsPdfFmt,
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
  doc.text(pdfBrand.codes.botiquines, (colX[3] + colX[6]) / 2, y + h1 + h2 + 4.5, {
    align: 'center',
  });

  const fitSingleOrWrap = (
    text: string,
    cellX: number,
    cellY: number,
    cellW: number,
    cellH: number,
    fontSize: number,
    lineHeightFactor = 1.15
  ) => {
    doc.setFontSize(fontSize);
    const maxW = cellW - 2;
    const lines = doc.splitTextToSize(text, maxW) as string[];
    const ptToMm = 0.352778;
    const capH = fontSize * ptToMm * 0.72;
    const step = fontSize * ptToMm * lineHeightFactor;
    const blockH = capH + (lines.length - 1) * step;
    const firstBaselineY = cellY + (cellH - blockH) / 2 + capH;
    doc.text(lines, cellX + cellW / 2, firstBaselineY, {
      align: 'center',
      lineHeightFactor,
      maxWidth: maxW,
    });
  };

  // G2: Última Actualización: (wrapped onto 2 clean centered lines inside cell)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  {
    const g2Lines = ['Última', 'Actualización:'];
    const ptToMm = 0.352778;
    const fontSize = 5.8;
    const lineHeightFactor = 1.15;
    const capH = fontSize * ptToMm * 0.72;
    const step = fontSize * ptToMm * lineHeightFactor;
    const blockH = capH + (g2Lines.length - 1) * step;
    const firstBaselineY = y + h1 + (h2 - blockH) / 2 + capH;
    doc.text(g2Lines, colX[6] + colW[6] / 2, firstBaselineY, {
      align: 'center',
      lineHeightFactor,
      maxWidth: colW[6] - 1.6,
    });
  }

  // H2: Fecha de última actualización
  doc.setFont('helvetica', 'normal');
  fitSingleOrWrap('25/01/2022', colX[7], y + h1, colW[7], h2, 6.4);

  // G3: Revisión
  doc.setFont('helvetica', 'bold');
  fitSingleOrWrap(
    pdfBrand.codes.botiquinesRev || 'Revisión: —',
    colX[6],
    y + h1 + h2,
    colW[6],
    h3,
    6.8
  );

  // H3: Página: 1 de 1 (wrapped onto 2 clean centered lines inside cell)
  doc.setFont('helvetica', 'normal');
  {
    const h3Lines = ['Página:', '1 de 1'];
    const ptToMm = 0.352778;
    const fontSize = 6;
    const lineHeightFactor = 1.15;
    const capH = fontSize * ptToMm * 0.72;
    const step = fontSize * ptToMm * lineHeightFactor;
    const blockH = capH + (h3Lines.length - 1) * step;
    const firstBaselineY = y + h1 + h2 + (h3 - blockH) / 2 + capH;
    doc.setFontSize(fontSize);
    doc.text(h3Lines, colX[7] + colW[7] / 2, firstBaselineY, {
      align: 'center',
      lineHeightFactor,
      maxWidth: colW[7] - 1.6,
    });
  }

  y += totalHdrH + 3;

  // Meta Rows (2-column layout: Responsable / Fecha inspección ; Ubicación botiquín / N° Registro/Placa)
  const metaRowH = 6.5;
  const leftValStart = colX[2];
  const leftValEnd = colX[5] - 4;
  const rightLblX = colX[5];
  const rightValStart = colX[5] + 28;
  const rightValEnd = colX[8];

  const metaPairs: Array<[string, string, string, string, boolean]> = [
    [
      'Responsable:',
      record.responsable || '',
      'Fecha inspección:',
      formatBotiquinDateDMY(record.fecha),
      false,
    ],
    [
      'Ubicación botiquín:',
      record.ubicacion || '',
      'N° Registro/Placa:',
      (record.registroPlaca || '').trim(),
      true,
    ],
  ];

  metaPairs.forEach(([lLabel, lVal, rLabel, rVal, topLine]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(lLabel, colX[0] + 1, y + 4.4);
    doc.setFont('helvetica', 'normal');
    doc.text(lVal, (leftValStart + leftValEnd) / 2, y + 4.4, {
      align: 'center',
    });

    doc.setFont('helvetica', 'bold');
    doc.text(rLabel, rightLblX, y + 4.4);
    doc.setFont('helvetica', 'normal');
    doc.text(rVal, (rightValStart + rightValEnd) / 2, y + 4.4, {
      align: 'center',
    });

    doc.setLineWidth(0.2);
    if (topLine) {
      doc.line(leftValStart, y, leftValEnd, y);
      doc.line(rightValStart, y, rightValEnd, y);
    }
    doc.line(leftValStart, y + metaRowH, leftValEnd, y + metaRowH);
    doc.line(rightValStart, y + metaRowH, rightValEnd, y + metaRowH);
    y += metaRowH;
  });

  y += 3.5;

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

      const hasPhysicalNote = /f[ií]sico:/i.test(item.observation || '');
      const qtyNote =
        item.actualQty !== item.minQty && !hasPhysicalNote
          ? `[Físico: ${item.actualQty}] `
          : '';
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

  const safePlaca = record.registroPlaca
    ? `${record.registroPlaca.replace(/[^a-zA-Z0-9_-]/g, '_')}_`
    : '';
  const safeLoc = (record.ubicacion || 'Botiquin').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(
    `${sanitizeFilenameToken(pdfBrand.codes.botiquines)}_${safePlaca}${safeLoc}_${record.fecha || 'sin_fecha'}.pdf`
  );
}

export interface BotiquinAlertRecord {
  type: 'CADUCADO' | 'PRÓXIMO A VENCER' | 'REPOSICIÓN' | 'SIN NOVEDAD';
  clasificacion?: string;
  placa: string;
  ubicacion: string;
  responsable: string;
  fechaInspeccion: string;
  item: string;
  minQty: number;
  actualQty: number;
  missingQty: number;
  expiryDate: string;
  detail: string;
  observation: string;
}

export interface BotiquinAlertGroup {
  kitKey: string;
  clasificacion: string;
  placa: string;
  ubicacion: string;
  responsable: string;
  fechaInspeccion: string;
  alerts: BotiquinAlertRecord[];
  expiredCount: number;
  expiringCount: number;
  restockCount: number;
  totalMissingUnits: number;
}

const ALERT_TYPE_ORDER: Record<BotiquinAlertRecord['type'], number> = {
  CADUCADO: 0,
  REPOSICIÓN: 1,
  'PRÓXIMO A VENCER': 2,
  'SIN NOVEDAD': 3,
};

export function groupAlertsByBotiquin(
  alerts: BotiquinAlertRecord[]
): BotiquinAlertGroup[] {
  const map = new Map<string, BotiquinAlertGroup>();

  alerts.forEach((a) => {
    const clasificacion = (a.clasificacion || '').trim();
    const placa = (a.placa || '').trim();
    const ubicacion = (a.ubicacion || '').trim();
    const kitKey = `${clasificacion.toLowerCase()}__${placa.toLowerCase()}__${ubicacion.toLowerCase()}`;
    const existing = map.get(kitKey) || {
      kitKey,
      clasificacion: clasificacion || 'BOTIQUINES FIJOS',
      placa: placa || 'Sin placa',
      ubicacion: ubicacion || '-',
      responsable: a.responsable || '-',
      fechaInspeccion: a.fechaInspeccion || '',
      alerts: [],
      expiredCount: 0,
      expiringCount: 0,
      restockCount: 0,
      totalMissingUnits: 0,
    };

    existing.alerts.push(a);
    if (a.type === 'CADUCADO') existing.expiredCount += 1;
    if (a.type === 'PRÓXIMO A VENCER') existing.expiringCount += 1;
    if (a.type === 'REPOSICIÓN') {
      existing.restockCount += 1;
      existing.totalMissingUnits += Math.max(0, a.missingQty);
    }
    if (!existing.responsable || existing.responsable === '-') {
      existing.responsable = a.responsable || '-';
    }
    if (!existing.fechaInspeccion && a.fechaInspeccion) {
      existing.fechaInspeccion = a.fechaInspeccion;
    }

    map.set(kitKey, existing);
  });

  return Array.from(map.values())
    .map((g) => ({
      ...g,
      alerts: [...g.alerts].sort(
        (a, b) =>
          ALERT_TYPE_ORDER[a.type] - ALERT_TYPE_ORDER[b.type] ||
          a.item.localeCompare(b.item, undefined, {
            numeric: true,
            sensitivity: 'base',
          })
      ),
    }))
    .sort((a, b) => {
      const aHasIssues =
        a.expiredCount + a.expiringCount + a.restockCount > 0 ? 0 : 1;
      const bHasIssues =
        b.expiredCount + b.expiringCount + b.restockCount > 0 ? 0 : 1;
      if (aHasIssues !== bHasIssues) return aHasIssues - bHasIssues;
      return `${a.placa} ${a.ubicacion}`.localeCompare(
        `${b.placa} ${b.ubicacion}`,
        undefined,
        { numeric: true, sensitivity: 'base' }
      );
    });
}

interface ConsolidatedRestockRow {
  item: string;
  totalMissing: number;
  expiredCount: number;
  expiringCount: number;
  restockCount: number;
  kits: string;
}

function buildConsolidatedRestockSummary(
  alerts: BotiquinAlertRecord[]
): ConsolidatedRestockRow[] {
  const map = new Map<
    string,
    {
      item: string;
      totalMissing: number;
      expiredCount: number;
      expiringCount: number;
      restockCount: number;
      kits: Set<string>;
    }
  >();

  alerts.forEach((a) => {
    if (a.type === 'SIN NOVEDAD') return;
    const key = a.item.trim().toLowerCase();
    const cur = map.get(key) || {
      item: a.item,
      totalMissing: 0,
      expiredCount: 0,
      expiringCount: 0,
      restockCount: 0,
      kits: new Set<string>(),
    };
    if (a.type === 'CADUCADO') cur.expiredCount += 1;
    if (a.type === 'PRÓXIMO A VENCER') cur.expiringCount += 1;
    if (a.type === 'REPOSICIÓN') {
      cur.restockCount += 1;
      cur.totalMissing += Math.max(0, a.missingQty);
    }
    const kitLabel = a.placa ? `${a.placa} (${a.ubicacion})` : a.ubicacion;
    if (kitLabel) cur.kits.add(kitLabel);
    map.set(key, cur);
  });

  return Array.from(map.values())
    .map((entry) => ({
      item: entry.item,
      totalMissing: entry.totalMissing,
      expiredCount: entry.expiredCount,
      expiringCount: entry.expiringCount,
      restockCount: entry.restockCount,
      kits: Array.from(entry.kits).join(', '),
    }))
    .sort(
      (a, b) =>
        b.expiredCount +
        b.restockCount +
        b.expiringCount -
        (a.expiredCount + a.restockCount + a.expiringCount)
    );
}

export async function exportBotiquinAlertsExcel(
  alerts: BotiquinAlertRecord[],
  meta?: { filterLabel?: string }
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const wb = new ExcelJS.Workbook();

  const grouped = groupAlertsByBotiquin(alerts);
  const thin = { style: 'thin' as const, color: { argb: 'FFCBD5E1' } };
  const todayStr = formatBotiquinDateDMY(new Date().toISOString().split('T')[0]);
  const issueAlerts = alerts.filter((a) => a.type !== 'SIN NOVEDAD');
  const expiredTotal = issueAlerts.filter((a) => a.type === 'CADUCADO').length;
  const expiringTotal = issueAlerts.filter((a) => a.type === 'PRÓXIMO A VENCER').length;
  const restockTotal = issueAlerts.filter((a) => a.type === 'REPOSICIÓN').length;
  const kitsWithAlertsCount = grouped.filter(
    (g) => g.expiredCount + g.expiringCount + g.restockCount > 0
  ).length;
  const cleanKitsCount = grouped.length - kitsWithAlertsCount;

  // Sheet 1: Detalle Agrupado por Botiquín
  const ws = wb.addWorksheet('Alertas por Botiquín', {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1 },
  });

  ws.mergeCells('A1:I1');
  ws.getRow(1).height = 26;
  ws.getCell('A1').value =
    `${getBrandConfig().companyName} · REPOSICIONES, CADUCIDADES Y ESTADO GENERAL POR BOTIQUÍN`;
  ws.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };

  ws.mergeCells('A2:I2');
  ws.getRow(2).height = 20;
  ws.getCell('A2').value = `Fecha reporte: ${todayStr}   |   Filtro: ${meta?.filterLabel || 'Todos los botiquines'}   |   Con novedad: ${kitsWithAlertsCount}   |   Sin novedad: ${cleanKitsCount}   |   Total alertas: ${issueAlerts.length} (Caducados: ${expiredTotal}, Reposición: ${restockTotal}, Próx. vencer ≤30d: ${expiringTotal})`;
  ws.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  ws.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
  ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left' };

  ws.columns = [
    { width: 6 },
    { width: 20 },
    { width: 34 },
    { width: 11 },
    { width: 11 },
    { width: 12 },
    { width: 16 },
    { width: 36 },
    { width: 28 },
  ];

  let curRow = 4;
  const itemHeaders = [
    '#',
    'Tipo de Alerta',
    'Insumo / Medicamento',
    'Cant. Mín.',
    'Cant. Física',
    'A Reponer',
    'Fecha Venc.',
    'Detalle / Acción Requerida',
    'Observación',
  ];

  grouped.forEach((g) => {
    const isCleanKit =
      g.expiredCount + g.expiringCount + g.restockCount === 0;
    ws.mergeCells(`A${curRow}:I${curRow}`);
    const grpRow = ws.getRow(curRow);
    grpRow.height = 22;
    const grpCell = ws.getCell(`A${curRow}`);
    grpCell.value = isCleanKit
      ? `[${g.clasificacion}] BOTIQUÍN: ${g.placa}   |   Ubicación: ${g.ubicacion}   |   Responsable: ${g.responsable}   |   F. Insp.: ${formatBotiquinDateDMY(g.fechaInspeccion) || '-'}   |   Estado: SIN NOVEDAD`
      : `[${g.clasificacion}] BOTIQUÍN: ${g.placa}   |   Ubicación: ${g.ubicacion}   |   Responsable: ${g.responsable}   |   F. Insp.: ${formatBotiquinDateDMY(g.fechaInspeccion) || '-'}   |   Novedades: ${g.alerts.length} (Faltan ${g.totalMissingUnits} unid.)`;
    grpCell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    grpCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isCleanKit ? 'FF065F46' : 'FF1E293B' },
    };
    grpCell.alignment = { vertical: 'middle', horizontal: 'left' };
    curRow += 1;

    const hdrRow = ws.getRow(curRow);
    hdrRow.height = 20;
    itemHeaders.forEach((h, i) => {
      const c = hdrRow.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      c.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
    curRow += 1;

    g.alerts.forEach((a, idx) => {
      const row = ws.getRow(curRow);
      row.height = 20;
      const isCleanRow = a.type === 'SIN NOVEDAD';
      const toRestock =
        isCleanRow
          ? 0
          : a.missingQty > 0
            ? a.missingQty
            : a.type === 'CADUCADO'
              ? a.minQty
              : 0;
      const vals = [
        idx + 1,
        a.type,
        isCleanRow ? 'Revisión general completa' : a.item,
        isCleanRow ? '-' : a.minQty,
        isCleanRow ? '-' : a.actualQty,
        toRestock,
        formatBotiquinDateDMY(a.expiryDate) || '-',
        a.detail,
        a.observation || '-',
      ];
      const typeFill =
        a.type === 'CADUCADO'
          ? 'FFFEE2E2'
          : a.type === 'REPOSICIÓN'
            ? 'FFFFEDD5'
            : a.type === 'SIN NOVEDAD'
              ? 'FFD1FAE5'
              : 'FFFEF3C7';
      const typeTextColor =
        a.type === 'CADUCADO'
          ? 'FF991B1B'
          : a.type === 'REPOSICIÓN'
            ? 'FF9A3412'
            : a.type === 'SIN NOVEDAD'
              ? 'FF065F46'
              : 'FF92400E';

      vals.forEach((v, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = v;
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: cIdx === 1 || cIdx === 2 || cIdx === 5,
          color: { argb: cIdx === 1 ? typeTextColor : 'FF0F172A' },
        };
        if (cIdx === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: typeFill } };
        }
        cell.alignment = {
          vertical: 'middle',
          horizontal:
            cIdx === 0 || cIdx === 1 || (cIdx >= 3 && cIdx <= 6)
              ? 'center'
              : 'left',
          wrapText: true,
        };
        cell.border = { top: thin, bottom: thin, left: thin, right: thin };
      });
      curRow += 1;
    });

    ws.getRow(curRow).height = 8;
    curRow += 1;
  });

  // Sheet 2: Resumen Conjunto por Botiquín (1 fila por botiquín con todo lo que le falta)
  const wsByKit = wb.addWorksheet('Resumen por Botiquín');
  wsByKit.mergeCells('A1:G1');
  wsByKit.getRow(1).height = 24;
  wsByKit.getCell('A1').value =
    'RESUMEN EN CONJUNTO POR BOTIQUÍN: QUÉ LE FALTA Y DETALLES';
  wsByKit.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  wsByKit.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  wsByKit.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };

  wsByKit.columns = [
    { width: 22 },
    { width: 26 },
    { width: 22 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 62 },
  ];
  const kitHdr = wsByKit.getRow(3);
  kitHdr.height = 22;
  [
    'Botiquín / Placa',
    'Ubicación',
    'Responsable',
    'F. Inspección',
    'Novedades',
    'Unid. Faltantes',
    'Todo lo que le falta y detalles',
  ].forEach((h, i) => {
    const c = kitHdr.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { top: thin, bottom: thin, left: thin, right: thin };
  });

  grouped.forEach((g, idx) => {
    const r = wsByKit.getRow(4 + idx);
    const issueRows = g.alerts.filter((a) => a.type !== 'SIN NOVEDAD');
    const isCleanKit = issueRows.length === 0;
    const detailsList = isCleanKit
      ? `Sin novedad · ${g.alerts[0]?.detail || 'Botiquín completo y vigente'}${g.alerts[0]?.observation ? ` (Obs: ${g.alerts[0].observation})` : ''}`
      : issueRows
          .map(
            (a) =>
              `• [${a.type}] ${a.item}: ${a.detail}${a.observation ? ` (Obs: ${a.observation})` : ''}`
          )
          .join('\n');
    r.height = Math.max(24, Math.max(1, issueRows.length) * 15);
    [
      g.placa,
      g.ubicacion,
      g.responsable,
      formatBotiquinDateDMY(g.fechaInspeccion) || '-',
      issueRows.length,
      g.totalMissingUnits,
      detailsList,
    ].forEach((val, i) => {
      const cell = r.getCell(i + 1);
      cell.value = val;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: i === 0 || i === 5,
        color: { argb: isCleanKit && i === 6 ? 'FF065F46' : 'FF0F172A' },
      };
      if (isCleanKit && (i === 4 || i === 6)) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      }
      cell.alignment = {
        vertical: 'top',
        horizontal: i >= 3 && i <= 5 ? 'center' : 'left',
        wrapText: true,
      };
      cell.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
  });

  // Sheet 3: Consolidated Purchasing / Restock Summary
  const wsSum = wb.addWorksheet('Resumen Compra Total');
  wsSum.mergeCells('A1:F1');
  wsSum.getRow(1).height = 24;
  wsSum.getCell('A1').value = 'RESUMEN CONSOLIDADO PARA REPOSICIÓN Y COMPRA DE INSUMOS';
  wsSum.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
  wsSum.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  wsSum.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };

  wsSum.columns = [
    { width: 34 },
    { width: 20 },
    { width: 18 },
    { width: 20 },
    { width: 20 },
    { width: 44 },
  ];
  const sumHdr = wsSum.getRow(3);
  sumHdr.height = 22;
  [
    'Insumo / Medicamento',
    'Unidades Faltantes',
    'Alertas Caducado',
    'Alertas Próx. Vencer',
    'Alertas Reposición',
    'Botiquines Afectados (Placa / Ubicación)',
  ].forEach((h, i) => {
    const c = sumHdr.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { top: thin, bottom: thin, left: thin, right: thin };
  });

  const summaryRows = buildConsolidatedRestockSummary(alerts);
  summaryRows.forEach((s, idx) => {
    const r = wsSum.getRow(4 + idx);
    r.height = 20;
    [
      s.item,
      s.totalMissing,
      s.expiredCount,
      s.expiringCount,
      s.restockCount,
      s.kits,
    ].forEach((val, i) => {
      const cell = r.getCell(i + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, bold: i === 0 || i === 1 };
      cell.alignment = {
        vertical: 'middle',
        horizontal: i >= 1 && i <= 4 ? 'center' : 'left',
        wrapText: true,
      };
      cell.border = { top: thin, bottom: thin, left: thin, right: thin };
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(
    blob,
    `Alertas_Botiquines_PECS_${new Date().toISOString().split('T')[0]}.xlsx`
  );
}

export async function generateBotiquinAlertsPdf(
  alerts: BotiquinAlertRecord[],
  meta?: { filterLabel?: string }
): Promise<void> {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 297;
  const pageH = 210;
  const margin = 10;
  const usableW = pageW - margin * 2; // 277mm

  const grouped = groupAlertsByBotiquin(alerts);
  const todayStr = formatBotiquinDateDMY(new Date().toISOString().split('T')[0]);
  const issueAlerts = alerts.filter((a) => a.type !== 'SIN NOVEDAD');
  const expiredTotal = issueAlerts.filter((a) => a.type === 'CADUCADO').length;
  const expiringTotal = issueAlerts.filter((a) => a.type === 'PRÓXIMO A VENCER').length;
  const restockTotal = issueAlerts.filter((a) => a.type === 'REPOSICIÓN').length;
  const kitsWithAlertsCount = grouped.filter(
    (g) => g.expiredCount + g.expiringCount + g.restockCount > 0
  ).length;
  const cleanKitsCount = grouped.length - kitsWithAlertsCount;

  const drawHeader = () => {
    doc.setDrawColor(15, 118, 110);
    doc.setFillColor(15, 118, 110);
    doc.rect(margin, 10, usableW, 16, 'F');

    const alertBrand = getBrandConfig();
    const alertLogoUrl = getEffectiveLogoDataUrl(alertBrand, true);
    if (alertLogoUrl) {
      try {
        const { jsPdfFmt } = detectImageExt(alertLogoUrl);
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin + 2, 11.5, 36, 13, 1.5, 1.5, 'F');
        doc.addImage(
          alertLogoUrl,
          jsPdfFmt,
          margin + 3.5,
          12.3,
          33,
          11.4
        );
      } catch {
        // ignore logo failure
      }
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(
      'CENTRO DE ALERTAS: REPOSICIONES, CADUCIDADES Y ESTADO POR BOTIQUÍN',
      margin + (alertLogoUrl ? 44 : 4),
      17
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(
      `${alertBrand.companyName} · ${alertBrand.codes.botiquines}   |   Generado: ${todayStr}   |   Filtro: ${meta?.filterLabel || 'Todos'}`,
      margin + (alertLogoUrl ? 44 : 4),
      22.5
    );

    // KPI Summary strip
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, 28, usableW, 9, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.1);
    doc.text(`Con novedad: ${kitsWithAlertsCount}`, margin + 4, 33.8);
    doc.setTextColor(6, 95, 70);
    doc.text(`Sin novedad: ${cleanKitsCount}`, margin + 44, 33.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`Alertas: ${issueAlerts.length}`, margin + 84, 33.8);
    doc.setTextColor(185, 28, 28);
    doc.text(`Caducados: ${expiredTotal}`, margin + 118, 33.8);
    doc.setTextColor(194, 65, 12);
    doc.text(`Reposición: ${restockTotal}`, margin + 160, 33.8);
    doc.setTextColor(180, 83, 9);
    doc.text(`Próx. a Vencer (≤30d): ${expiringTotal}`, margin + 206, 33.8);
    doc.setTextColor(15, 23, 42);
  };

  // Columns sum to 277mm (grouped under each Botiquín header)
  const colWidths = [9, 32, 74, 18, 18, 22, 24, 80];
  const colHeaders = [
    '#',
    'Tipo Alerta',
    'Insumo / Medicamento',
    'Mín.',
    'Físico',
    'A Reponer',
    'Vencimiento',
    'Detalle / Observación',
  ];
  const colX: number[] = [margin];
  for (let i = 0; i < colWidths.length; i++) {
    colX.push(colX[i] + colWidths[i]);
  }

  const drawGroupTableHeader = (yPos: number) => {
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, yPos, usableW, 6.4, 'FD');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    colHeaders.forEach((h, i) => {
      const alignCenter = i === 0 || i === 1 || (i >= 3 && i <= 6);
      doc.text(
        h,
        alignCenter ? colX[i] + colWidths[i] / 2 : colX[i] + 1.5,
        yPos + 4.4,
        alignCenter ? { align: 'center' } : undefined
      );
    });
    return yPos + 6.4;
  };

  const drawKitBanner = (g: BotiquinAlertGroup, yPos: number) => {
    const isCleanKit =
      g.expiredCount + g.expiringCount + g.restockCount === 0;
    if (isCleanKit) {
      doc.setFillColor(6, 95, 70);
      doc.setDrawColor(6, 95, 70);
    } else {
      doc.setFillColor(30, 41, 59);
      doc.setDrawColor(30, 41, 59);
    }
    doc.rect(margin, yPos, usableW, 7.6, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    const leftText = `[${g.clasificacion}] ${g.placa}   |   Ubicación: ${g.ubicacion}   |   Resp.: ${g.responsable}   |   Insp.: ${formatBotiquinDateDMY(g.fechaInspeccion) || '-'}`;
    doc.text(leftText, margin + 2.5, yPos + 5.1);

    doc.setFontSize(7.6);
    const rightSummary = isCleanKit
      ? 'Sin novedad · Operativo'
      : `${g.alerts.length} novedad(es) · Faltan ${g.totalMissingUnits} unid.`;
    doc.text(rightSummary, margin + usableW - 2.5, yPos + 5.1, { align: 'right' });
    doc.setTextColor(15, 23, 42);
    return yPos + 7.6;
  };

  drawHeader();
  let y = 40;

  grouped.forEach((g) => {
    // Ensure banner + header + at least 1 row fits cleanly
    if (y + 22 > pageH - 12) {
      doc.addPage();
      drawHeader();
      y = 40;
    }

    y = drawKitBanner(g, y);
    y = drawGroupTableHeader(y);

    g.alerts.forEach((a, idx) => {
      const isCleanRow = a.type === 'SIN NOVEDAD';
      const itemText = isCleanRow ? 'Revisión general completa' : (a.item || '');
      const itemLines = doc.splitTextToSize(itemText, colWidths[2] - 3);
      const detailText = [
        a.detail,
        a.observation ? `Obs: ${a.observation}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const detailLines = doc.splitTextToSize(detailText, colWidths[7] - 3);
      const lineCount = Math.max(1, itemLines.length, detailLines.length);
      const rowH = Math.max(6.4, lineCount * 3.6 + 2.4);

      if (y + rowH > pageH - 12) {
        doc.addPage();
        drawHeader();
        y = drawKitBanner(g, 40);
        y = drawGroupTableHeader(y);
      }

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, usableW, rowH, 'FD');
      } else {
        doc.rect(margin, y, usableW, rowH);
      }

      if (a.type === 'CADUCADO') {
        doc.setFillColor(254, 226, 226);
        doc.setTextColor(153, 27, 27);
      } else if (a.type === 'REPOSICIÓN') {
        doc.setFillColor(255, 237, 213);
        doc.setTextColor(154, 52, 18);
      } else if (isCleanRow) {
        doc.setFillColor(209, 250, 229);
        doc.setTextColor(6, 95, 70);
      } else {
        doc.setFillColor(254, 243, 199);
        doc.setTextColor(146, 64, 14);
      }
      doc.rect(colX[1], y, colWidths[1], rowH, 'FD');

      for (let c = 1; c < colWidths.length; c++) {
        doc.line(colX[c], y, colX[c], y + rowH);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.text(a.type, colX[1] + colWidths[1] / 2, y + 4.2, { align: 'center' });

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.text(String(idx + 1), colX[0] + colWidths[0] / 2, y + 4.2, {
        align: 'center',
      });

      doc.setFont('helvetica', 'bold');
      doc.text(itemLines.slice(0, 2), colX[2] + 1.5, y + 4.2);

      doc.setFont('helvetica', 'normal');
      doc.text(isCleanRow ? '-' : String(a.minQty), colX[3] + colWidths[3] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(isCleanRow ? '-' : String(a.actualQty), colX[4] + colWidths[4] / 2, y + 4.2, {
        align: 'center',
      });
      const toRestock =
        isCleanRow
          ? 0
          : a.missingQty > 0
            ? a.missingQty
            : a.type === 'CADUCADO'
              ? a.minQty
              : 0;
      doc.setFont('helvetica', 'bold');
      doc.text(String(toRestock), colX[5] + colWidths[5] / 2, y + 4.2, {
        align: 'center',
      });

      doc.setFont('helvetica', 'normal');
      doc.text(
        formatBotiquinDateDMY(a.expiryDate) || '-',
        colX[6] + colWidths[6] / 2,
        y + 4.2,
        { align: 'center' }
      );
      doc.text(detailLines.slice(0, 3), colX[7] + 1.5, y + 4.2);

      y += rowH;
    });

    y += 4;
  });

  // Consolidated Summary block
  const summaryRows = buildConsolidatedRestockSummary(alerts);
  if (summaryRows.length > 0) {
    y += 3;
    if (y + 24 > pageH - 12) {
      doc.addPage();
      drawHeader();
      y = 40;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 118, 110);
    doc.text('RESUMEN CONSOLIDADO PARA COMPRA Y REPOSICIÓN', margin, y + 4);
    y += 7;

    const sumWidths = [70, 28, 26, 28, 28, 97];
    const sumX: number[] = [margin];
    for (let i = 0; i < sumWidths.length; i++) {
      sumX.push(sumX[i] + sumWidths[i]);
    }

    const drawSumHdr = (sy: number) => {
      doc.setFillColor(15, 118, 110);
      doc.rect(margin, sy, usableW, 7, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      [
        'Insumo / Medicamento',
        'Unid. Faltantes',
        'Caducados',
        'Próx. Vencer',
        'Reposiciones',
        'Botiquines Afectados',
      ].forEach((h, i) => {
        const center = i >= 1 && i <= 4;
        doc.text(
          h,
          center ? sumX[i] + sumWidths[i] / 2 : sumX[i] + 1.5,
          sy + 4.8,
          center ? { align: 'center' } : undefined
        );
      });
      doc.setTextColor(15, 23, 42);
      return sy + 7;
    };

    y = drawSumHdr(y);
    summaryRows.forEach((s) => {
      const kitLines = doc.splitTextToSize(s.kits, sumWidths[5] - 3);
      const itemLines = doc.splitTextToSize(s.item, sumWidths[0] - 3);
      const rh = Math.max(6.4, Math.max(kitLines.length, itemLines.length) * 3.6 + 2.4);
      if (y + rh > pageH - 12) {
        doc.addPage();
        drawHeader();
        y = drawSumHdr(40);
      }
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin, y, usableW, rh);
      for (let c = 1; c < sumWidths.length; c++) {
        doc.line(sumX[c], y, sumX[c], y + rh);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.text(itemLines.slice(0, 2), sumX[0] + 1.5, y + 4.2);
      doc.text(String(s.totalMissing), sumX[1] + sumWidths[1] / 2, y + 4.2, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.text(String(s.expiredCount), sumX[2] + sumWidths[2] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(String(s.expiringCount), sumX[3] + sumWidths[3] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(String(s.restockCount), sumX[4] + sumWidths[4] / 2, y + 4.2, {
        align: 'center',
      });
      doc.text(kitLines.slice(0, 2), sumX[5] + 1.5, y + 4.2);
      y += rh;
    });
  }

  doc.save(
    `Alertas_Botiquines_PECS_${new Date().toISOString().split('T')[0]}.pdf`
  );
}
