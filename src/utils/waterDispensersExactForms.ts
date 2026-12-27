import { EMBEDDED_LOGO_B64 } from '../data/botiquinesLogo';
import {
  WATER_DISPENSER_ASPECTS,
  type WaterDispenserInspection,
  type WaterDispenserItemEntry,
} from '../types/sso';
import {
  getEffectiveLogoDataUrl,
  sanitizeFilenameToken,
} from './brandingConfig';

// =============================================================================
// FORMATO OFICIAL EXACTO: PECS-SSA-DM-10
// "Inspección mensual de dispensadores de agua"
// Última actualización: 1-ene-2024 | Revisión: 02 | Página: 1 de 1
// Medidas exactas extraídas del PDF adjunto (A4 portrait 595.2 x 841.8 pt):
//   left = 51.5 pt | ancho total = 468.8 pt
//   cols = [21.9, 191.7, 34.3, 34.3, 186.6] (suma = 468.8 pt)
// Generación 100% local en navegador (0 lecturas / escrituras en Firebase).
// =============================================================================

export interface WaterDispenserRatingInfo {
  label: string;
  shortLabel: string;
  range: string;
  badgeClass: string;
  hexBg: string;
  hexText: string;
}

export function createEmptyWaterDispenserItems(): WaterDispenserItemEntry[] {
  return WATER_DISPENSER_ASPECTS.map((aspect, idx) => ({
    item: idx + 1,
    aspect,
    score: '',
    observation: '',
  }));
}

export function computeWaterDispenserScore(
  items: WaterDispenserItemEntry[]
): number {
  return items.reduce((acc, row) => acc + (row.score === 'SI' ? 1 : 0), 0);
}

export function getWaterDispenserRating(score: number): WaterDispenserRatingInfo {
  if (score >= 9) {
    return {
      label: 'Resultado satisfactorio',
      shortLabel: 'Satisfactorio',
      range: '9-10',
      badgeClass:
        'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
      hexBg: 'DCFCE7',
      hexText: '166534',
    };
  }
  if (score >= 7) {
    return {
      label: 'Resultado bueno',
      shortLabel: 'Bueno',
      range: '7-8',
      badgeClass:
        'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-700',
      hexBg: 'E0F2FE',
      hexText: '075985',
    };
  }
  if (score >= 5) {
    return {
      label: 'Resultado regular',
      shortLabel: 'Regular',
      range: '5-6',
      badgeClass:
        'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
      hexBg: 'FEF3C7',
      hexText: '92400E',
    };
  }
  return {
    label: 'Resultado malo o insatisfactorio',
    shortLabel: 'Insatisfactorio',
    range: '0-4',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700',
    hexBg: 'FEE2E2',
    hexText: '991B1B',
  };
}

function getLogoDataUrl(): string {
  try {
    const custom = getEffectiveLogoDataUrl?.();
    if (custom && custom.startsWith('data:image/')) return custom;
  } catch {
    // fallback
  }
  return `data:image/png;base64,${EMBEDDED_LOGO_B64}`;
}

function dataUrlToBase64AndExt(dataUrl: string): {
  base64: string;
  ext: 'png' | 'jpeg';
} | null {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(dataUrl || '');
  if (!m) return null;
  return {
    ext: m[1].toLowerCase().startsWith('jp') ? 'jpeg' : 'png',
    base64: m[2],
  };
}

function formatDisplayDate(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

// =============================================================================
// PDF EXACTO: PECS-SSA-DM-10 (1 página A4 vertical)
// =============================================================================
export async function generateWaterDispenserPdf(
  inspection: WaterDispenserInspection
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  const L = 51.5;
  const W = 468.8;
  const R = L + W; // 520.3

  const thick = 1.5;
  const thin = 0.75;

  const drawRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    lw = thin
  ) => {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(lw);
    doc.rect(x, y, w, h, 'S');
  };

  // ---------------- ENCABEZADO (y=54.3..109.2) ----------------
  const hdrY = 54.3;
  const hdrH = 54.9;
  const logoW = 103.5; // x: 51.5..155.0
  const metaX = 299.9;
  const docNoW = metaX - (L + logoW); // 144.9
  const metaLeftW = 108.4; // 299.9..408.3
  const metaRightW = R - (metaX + metaLeftW); // 112.0

  // Outer header border
  drawRect(L, hdrY, W, hdrH, thick);
  // Logo column divider
  doc.setLineWidth(thick);
  doc.line(L + logoW, hdrY, L + logoW, hdrY + hdrH);

  // Logo image (exact box from PDF: x=52.5, y=65.9, w=99.4, h=29.0)
  const logoData = getLogoDataUrl();
  try {
    doc.addImage(
      logoData,
      logoData.includes('image/jpeg') ? 'JPEG' : 'PNG',
      L + 2.0,
      hdrY + 11.6,
      logoW - 4.5,
      29.0,
      undefined,
      'FAST'
    );
  } catch {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('PECS', L + logoW / 2, hdrY + hdrH / 2 + 4, { align: 'center' });
  }

  // Title bar (h=22.0)
  const titleH = 22.0;
  doc.setLineWidth(thick);
  doc.line(L + logoW, hdrY + titleH, R, hdrY + titleH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(0, 0, 0);
  doc.text(
    'Inspección mensual de dispensadores de agua',
    L + logoW + (W - logoW) / 2,
    hdrY + 14.5,
    { align: 'center' }
  );

  // Doc No box
  doc.line(metaX, hdrY + titleH, metaX, hdrY + hdrH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Documento No.', L + logoW + docNoW / 2, hdrY + titleH + 12.5, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('PECS-SSA-DM-10', L + logoW + docNoW / 2, hdrY + titleH + 24.5, {
    align: 'center',
  });

  // Right meta grid (2 rows x 16.45 pt)
  const subH = (hdrH - titleH) / 2;
  doc.line(metaX, hdrY + titleH + subH, R, hdrY + titleH + subH);
  doc.line(metaX + metaLeftW, hdrY + titleH, metaX + metaLeftW, hdrY + hdrH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(
    'Última actualización:',
    metaX + metaLeftW / 2,
    hdrY + titleH + subH / 2 + 2.8,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  doc.text(
    '1-ene-2024',
    metaX + metaLeftW + metaRightW / 2,
    hdrY + titleH + subH / 2 + 2.8,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(
    'Revisión:  02',
    metaX + metaLeftW / 2,
    hdrY + titleH + subH + subH / 2 + 2.8,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  doc.text(
    'Página: 1 de 1',
    metaX + metaLeftW + metaRightW / 2,
    hdrY + titleH + subH + subH / 2 + 2.8,
    { align: 'center' }
  );

  // ---------------- METADATOS 2x2 (y=109.2..149.2) ----------------
  const mY = 109.2;
  const mRowH = 20.0;
  const mCol1W = 248.4; // 51.5..299.9
  const mCol2W = W - mCol1W; // 220.4

  drawRect(L, mY, W, mRowH * 2, thick);
  doc.setLineWidth(thick);
  doc.line(L, mY + mRowH, R, mY + mRowH);
  doc.line(L + mCol1W, mY, L + mCol1W, mY + mRowH * 2);

  const drawMetaCell = (
    x: number,
    y: number,
    w: number,
    label: string,
    val: string
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(label, x + 4.5, y + 13.0);
    const lw = doc.getTextWidth(label);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    const maxW = Math.max(20, w - lw - 12);
    const clipped = (doc.splitTextToSize(val || '', maxW) as string[])[0] || '';
    doc.text(clipped, x + 4.5 + lw + 5, y + 13.0);
  };

  drawMetaCell(L, mY, mCol1W, 'Responsable:', inspection.responsable);
  drawMetaCell(L + mCol1W, mY, mCol2W, 'Ubicación:', inspection.ubicacion);
  drawMetaCell(
    L,
    mY + mRowH,
    mCol1W,
    'Fecha:',
    formatDisplayDate(inspection.fecha)
  );
  drawMetaCell(L + mCol1W, mY + mRowH, mCol2W, 'Hora:', inspection.hora);

  // ---------------- TABLA CHECKLIST (y=160.6..413.5) ----------------
  const tY = 160.6;
  const cW = [21.9, 191.7, 34.3, 34.3, 186.6]; // suma = 468.8
  const cX = [L];
  for (let i = 0; i < cW.length; i++) cX.push(cX[i] + cW[i]);

  const hTopH = 17.5;
  const hSubH = 13.8;
  const hTotalH = hTopH + hSubH; // 31.3

  // Header cells
  drawRect(cX[0], tY, cW[0], hTotalH, thin);
  drawRect(cX[1], tY, cW[1], hTotalH, thin);
  drawRect(cX[2], tY, cW[2] + cW[3], hTopH, thin);
  drawRect(cX[2], tY + hTopH, cW[2], hSubH, thin);
  drawRect(cX[3], tY + hTopH, cW[3], hSubH, thin);
  drawRect(cX[4], tY, cW[4], hTotalH, thin);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.text('Ítem', cX[0] + cW[0] / 2, tY + hTotalH / 2 + 2.8, { align: 'center' });
  doc.text('Aspectos', cX[1] + cW[1] / 2, tY + hTotalH / 2 + 2.8, { align: 'center' });
  doc.text(
    'Puntuación',
    cX[2] + (cW[2] + cW[3]) / 2,
    tY + hTopH / 2 + 2.8,
    { align: 'center' }
  );
  doc.setFontSize(7.8);
  doc.text('SI', cX[2] + cW[2] / 2, tY + hTopH + hSubH / 2 + 2.6, { align: 'center' });
  doc.text('NO', cX[3] + cW[3] / 2, tY + hTopH + hSubH / 2 + 2.6, { align: 'center' });
  doc.setFontSize(8.0);
  doc.text('Observaciones', cX[4] + cW[4] / 2, tY + hTotalH / 2 + 2.8, {
    align: 'center',
  });

  // 10 rows
  const rowH = 20.0;
  let curY = tY + hTotalH;
  const items =
    inspection.items && inspection.items.length === 10
      ? inspection.items
      : createEmptyWaterDispenserItems();

  items.forEach((row, idx) => {
    for (let ci = 0; ci < 5; ci++) {
      drawRect(cX[ci], curY, cW[ci], rowH, thin);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.0);
    doc.setTextColor(0, 0, 0);
    doc.text(String(row.item || idx + 1), cX[0] + cW[0] / 2, curY + 12.8, {
      align: 'center',
    });

    const aspectLabel = row.aspect || WATER_DISPENSER_ASPECTS[idx] || '';
    doc.setFontSize(8.0);
    doc.text(aspectLabel, cX[1] + 5.0, curY + 12.8);

    if (row.score === 'SI') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(22, 101, 52);
      doc.text('X', cX[2] + cW[2] / 2, curY + 13.2, { align: 'center' });
    } else if (row.score === 'NO') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(185, 28, 28);
      doc.text('X', cX[3] + cW[3] / 2, curY + 13.2, { align: 'center' });
    }
    doc.setTextColor(0, 0, 0);

    if (row.observation?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      const obsLines = doc.splitTextToSize(row.observation.trim(), cW[4] - 8) as string[];
      if (obsLines.length === 1) {
        doc.text(obsLines[0], cX[4] + 4.0, curY + 12.5);
      } else {
        doc.text(obsLines.slice(0, 2), cX[4] + 4.0, curY + 8.5, {
          lineHeightFactor: 1.15,
        });
      }
    }

    curY += rowH;
  });

  // Total row: PUNTUACIÓN (h=21.8, thick border)
  const totH = 21.8;
  drawRect(L, curY, cW[0] + cW[1], totH, thick);
  drawRect(cX[2], curY, cW[2] + cW[3], totH, thick);
  drawRect(cX[4], curY, cW[4], totH, thick);

  const score = computeWaterDispenserScore(items);
  const rating = getWaterDispenserRating(score);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('PUNTUACIÓN', L + (cW[0] + cW[1]) / 2, curY + 14.0, {
    align: 'center',
  });
  doc.setFontSize(10.0);
  doc.text(`${score} / 10`, cX[2] + (cW[2] + cW[3]) / 2, curY + 14.4, {
    align: 'center',
  });
  doc.setFontSize(7.8);
  doc.text(rating.label, cX[4] + cW[4] / 2, curY + 13.8, { align: 'center' });

  // Outer frame around checklist body
  drawRect(L, tY, W, curY + totH - tY, thick);

  // ---------------- FIRMAS (y=499.3) ----------------
  const sigY = 499.3;
  const sig1X1 = 73.9;
  const sig1X2 = 265.7;
  const sig2X1 = 299.9;
  const sig2X2 = 456.2;

  if (inspection.firmaMedicoDataUrl?.startsWith('data:image/')) {
    try {
      doc.addImage(
        inspection.firmaMedicoDataUrl,
        inspection.firmaMedicoDataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG',
        sig1X1 + 35,
        sigY - 52,
        120,
        48,
        undefined,
        'FAST'
      );
    } catch {
      // ignore invalid sig
    }
  }
  if (inspection.firmaAreaDataUrl?.startsWith('data:image/')) {
    try {
      doc.addImage(
        inspection.firmaAreaDataUrl,
        inspection.firmaAreaDataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG',
        sig2X1 + 18,
        sigY - 52,
        120,
        48,
        undefined,
        'FAST'
      );
    } catch {
      // ignore invalid sig
    }
  }

  doc.setLineWidth(thick);
  doc.line(sig1X1, sigY, sig1X2, sigY);
  doc.line(sig2X1, sigY, sig2X2, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('DEPARTAMENTO MÉDICO', (sig1X1 + sig1X2) / 2, sigY + 13.5, {
    align: 'center',
  });
  doc.text('RESPONSABLE ÁREA DE TRABAJO', (sig2X1 + sig2X2) / 2, sigY + 13.5, {
    align: 'center',
  });

  // ---------------- CRITERIOS DE EVALUACIÓN (y=566..653) ----------------
  let cy = 562.0;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.text('Criterios de Evaluación:', L + 1.0, cy);
  cy += 15.0;

  const criteriaLines: Array<[string, string]> = [
    ['Si:', ' 1 punto'],
    ['No:', ' 0 puntos'],
    ['Puntuación total:', ' 10 puntos'],
    ['Puntuación de 0 - 4:', ' resultado malo o insatisfactorio'],
    ['Puntuación de 5-6:', ' resultado regular'],
    ['Puntuación de 7-8:', ' resultado bueno'],
    ['Puntuación de 9-10:', ' resultado satisfactorio'],
  ];
  criteriaLines.forEach(([bPart, rPart]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    doc.text(bPart, L + 1.0, cy);
    const bw = doc.getTextWidth(bPart);
    doc.setFont('helvetica', 'normal');
    doc.text(rPart, L + 1.0 + bw, cy);
    cy += 12.4;
  });

  // ---------------- OBSERVACIONES GENERALES (y=673..748) ----------------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('OBSERVACIONES GENERALES:', L + 1.0, 673.0);

  const lineYs = [699.6, 723.8, 748.0];
  doc.setLineWidth(thin);
  lineYs.forEach((ly) => {
    doc.line(L, ly, R, ly);
  });

  if (inspection.obsGenerales?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.0);
    const obsLines = doc.splitTextToSize(
      inspection.obsGenerales.trim(),
      W - 8
    ) as string[];
    obsLines.slice(0, 3).forEach((ln, idx) => {
      doc.text(ln, L + 3, lineYs[idx] - 4.5);
    });
  }

  const safeLoc = sanitizeFilenameToken(inspection.ubicacion || 'DISPENSADOR');
  const safeDate = sanitizeFilenameToken(inspection.fecha || 'SIN_FECHA');
  doc.save(`PECS-SSA-DM-10_${safeLoc}_${safeDate}.pdf`);
}

// =============================================================================
// EXCEL EXACTO: PECS-SSA-DM-10 (1 hoja con medidas proporcionales y fórmula)
// =============================================================================
export async function generateWaterDispenserExcel(
  inspection: WaterDispenserInspection
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PECKSAMBIENTE S.A.';
  const ws = wb.addWorksheet('PECS-SSA-DM-10', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: {
        left: 0.45,
        right: 0.45,
        top: 0.5,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  // 6 columnas exactas para alinear logo, metadatos y tabla:
  // Total pt = 468.8 -> px factor ~1/5.2 en ancho de columna Excel
  // A: Ítem (21.9) | B: Aspectos parte 1 (81.6) | C: Aspectos parte 2 (110.1)
  // D: SI (34.3) | E: NO (34.3) | F: Observaciones (186.6)
  // Nota: Logo ocupa A:B (103.5 pt exacta!) y Responsable/Fecha ocupa A:D (248.1 pt!)
  const ptToChar = (pt: number) => Number((pt / 5.15).toFixed(2));
  ws.columns = [
    { width: ptToChar(21.9) },
    { width: ptToChar(81.6) },
    { width: ptToChar(110.1) },
    { width: ptToChar(34.3) },
    { width: ptToChar(34.3) },
    { width: ptToChar(186.6) },
  ];

  type BorderEdge = { style: 'thin' | 'medium'; color: { argb: string } };
  const thin: BorderEdge = { style: 'thin', color: { argb: 'FF000000' } };
  const med: BorderEdge = { style: 'medium', color: { argb: 'FF000000' } };
  const applyBoxBorder = (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    outer: BorderEdge = med,
    inner: BorderEdge = thin
  ) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = ws.getCell(r, c);
        cell.border = {
          top: r === r1 ? outer : inner,
          bottom: r === r2 ? outer : inner,
          left: c === c1 ? outer : inner,
          right: c === c2 ? outer : inner,
        };
      }
    }
  };

  // ---------------- ENCABEZADO (Filas 1–3) ----------------
  ws.getRow(1).height = 22.0;
  ws.getRow(2).height = 16.5;
  ws.getRow(3).height = 16.5;

  ws.mergeCells('A1:B3'); // Logo
  ws.mergeCells('C1:F1'); // Título
  ws.mergeCells('C2:D3'); // Doc No
  // E2 label | F2 val | E3 label | F3 val — wait: use E2:E2? Split F? Let's put label+value neatly:
  // Actually D=34.3, E=34.3, F=186.6 -> Better: C2:E3 Doc No = 178.7? No, keep E2 & F2 cleanly.
  ws.getCell('C1').value = 'Inspección mensual de dispensadores de agua';
  ws.getCell('C1').font = { name: 'Arial', size: 11, bold: true };
  ws.getCell('C1').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('C2').value = 'Documento No.\nPECS-SSA-DM-10';
  ws.getCell('C2').font = { name: 'Arial', size: 8.5, bold: true };
  ws.getCell('C2').alignment = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: true,
  };

  ws.getCell('E2').value = 'Act.:';
  ws.getCell('E2').font = { name: 'Arial', size: 7.5, bold: true };
  ws.getCell('E2').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('F2').value = 'Última actualización: 1-ene-2024';
  ws.getCell('F2').font = { name: 'Arial', size: 8.0 };
  ws.getCell('F2').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('E3').value = 'Rev.:';
  ws.getCell('E3').font = { name: 'Arial', size: 7.5, bold: true };
  ws.getCell('E3').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('F3').value = '02   |   Página: 1 de 1';
  ws.getCell('F3').font = { name: 'Arial', size: 8.0 };
  ws.getCell('F3').alignment = { horizontal: 'center', vertical: 'middle' };

  applyBoxBorder(1, 1, 3, 6, med, med);

  const logoParsed = dataUrlToBase64AndExt(getLogoDataUrl());
  if (logoParsed) {
    try {
      const imgId = wb.addImage({
        base64: logoParsed.base64,
        extension: logoParsed.ext,
      });
      ws.addImage(imgId, {
        tl: { col: 0.08, row: 0.35 },
        ext: { width: 128, height: 38 },
      });
    } catch {
      // ignore image error
    }
  }

  // ---------------- METADATOS (Filas 4–5) ----------------
  ws.getRow(4).height = 20.0;
  ws.getRow(5).height = 20.0;
  ws.mergeCells('A4:D4');
  ws.mergeCells('E4:F4');
  ws.mergeCells('A5:D5');
  ws.mergeCells('E5:F5');

  ws.getCell('A4').value = `Responsable:  ${inspection.responsable || ''}`;
  ws.getCell('E4').value = `Ubicación:  ${inspection.ubicacion || ''}`;
  ws.getCell('A5').value = `Fecha:  ${formatDisplayDate(inspection.fecha)}`;
  ws.getCell('E5').value = `Hora:  ${inspection.hora || ''}`;
  ['A4', 'E4', 'A5', 'E5'].forEach((addr) => {
    const c = ws.getCell(addr);
    c.font = { name: 'Arial', size: 8.5, bold: true };
    c.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  });
  applyBoxBorder(4, 1, 5, 6, med, med);

  // Separador pequeño
  ws.getRow(6).height = 10.0;

  // ---------------- TABLA CHECKLIST (Filas 7–19) ----------------
  ws.getRow(7).height = 17.5;
  ws.getRow(8).height = 13.8;
  ws.mergeCells('A7:A8');
  ws.mergeCells('B7:C8');
  ws.mergeCells('D7:E7');
  ws.mergeCells('F7:F8');

  const headers: Array<[string, string]> = [
    ['A7', 'Ítem'],
    ['B7', 'Aspectos'],
    ['D7', 'Puntuación'],
    ['D8', 'SI'],
    ['E8', 'NO'],
    ['F7', 'Observaciones'],
  ];
  headers.forEach(([addr, text]) => {
    const c = ws.getCell(addr);
    c.value = text;
    c.font = { name: 'Arial', size: 8.2, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  applyBoxBorder(7, 1, 8, 6, thin, thin);

  const items =
    inspection.items && inspection.items.length === 10
      ? inspection.items
      : createEmptyWaterDispenserItems();

  items.forEach((row, idx) => {
    const r = 9 + idx;
    ws.getRow(r).height = 20.0;
    ws.mergeCells(`B${r}:C${r}`);

    ws.getCell(r, 1).value = row.item || idx + 1;
    ws.getCell(r, 1).font = { name: 'Arial', size: 8.2 };
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 2).value = row.aspect || WATER_DISPENSER_ASPECTS[idx] || '';
    ws.getCell(r, 2).font = { name: 'Arial', size: 8.2 };
    ws.getCell(r, 2).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      indent: 1,
      wrapText: true,
    };

    ws.getCell(r, 4).value = row.score === 'SI' ? 'X' : '';
    ws.getCell(r, 4).font = {
      name: 'Arial',
      size: 9.5,
      bold: true,
      color: { argb: 'FF166534' },
    };
    ws.getCell(r, 4).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 5).value = row.score === 'NO' ? 'X' : '';
    ws.getCell(r, 5).font = {
      name: 'Arial',
      size: 9.5,
      bold: true,
      color: { argb: 'FFB91C1C' },
    };
    ws.getCell(r, 5).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 6).value = row.observation || '';
    ws.getCell(r, 6).font = { name: 'Arial', size: 7.5 };
    ws.getCell(r, 6).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };

    applyBoxBorder(r, 1, r, 6, thin, thin);
  });

  // Fila PUNTUACIÓN (Row 19) con fórmula viva COUNTIF
  const score = computeWaterDispenserScore(items);
  const rating = getWaterDispenserRating(score);
  ws.getRow(19).height = 22.0;
  ws.mergeCells('A19:C19');
  ws.mergeCells('D19:E19');
  ws.getCell('A19').value = 'PUNTUACIÓN';
  ws.getCell('A19').font = { name: 'Arial', size: 8.8, bold: true };
  ws.getCell('A19').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('D19').value = {
    formula: 'COUNTIF(D9:D18,"X")',
    result: score,
  };
  ws.getCell('D19').font = { name: 'Arial', size: 10.5, bold: true };
  ws.getCell('D19').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('F19').value = rating.label;
  ws.getCell('F19').font = {
    name: 'Arial',
    size: 8.2,
    bold: true,
    color: { argb: `FF${rating.hexText}` },
  };
  ws.getCell('F19').fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: `FF${rating.hexBg}` },
  };
  ws.getCell('F19').alignment = { horizontal: 'center', vertical: 'middle' };
  applyBoxBorder(19, 1, 19, 6, med, med);

  // ---------------- FIRMAS (Filas 20–24) ----------------
  ws.getRow(20).height = 22;
  ws.getRow(21).height = 22;
  ws.getRow(22).height = 22;
  ws.mergeCells('A23:C23');
  ws.mergeCells('E23:F23');
  ws.getRow(23).height = 16;

  ws.getCell('A23').value = 'DEPARTAMENTO MÉDICO';
  ws.getCell('A23').font = { name: 'Arial', size: 8.2, bold: true };
  ws.getCell('A23').alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = 1; c <= 3; c++) ws.getCell(23, c).border = { top: med };

  ws.getCell('E23').value = 'RESPONSABLE ÁREA DE TRABAJO';
  ws.getCell('E23').font = { name: 'Arial', size: 8.2, bold: true };
  ws.getCell('E23').alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = 5; c <= 6; c++) ws.getCell(23, c).border = { top: med };

  const medSig = dataUrlToBase64AndExt(inspection.firmaMedicoDataUrl || '');
  if (medSig) {
    try {
      const id = wb.addImage({ base64: medSig.base64, extension: medSig.ext });
      ws.addImage(id, { tl: { col: 0.7, row: 20.1 }, ext: { width: 140, height: 42 } });
    } catch {
      // ignore
    }
  }
  const areaSig = dataUrlToBase64AndExt(inspection.firmaAreaDataUrl || '');
  if (areaSig) {
    try {
      const id = wb.addImage({ base64: areaSig.base64, extension: areaSig.ext });
      ws.addImage(id, { tl: { col: 4.2, row: 20.1 }, ext: { width: 140, height: 42 } });
    } catch {
      // ignore
    }
  }

  // ---------------- CRITERIOS DE EVALUACIÓN (Filas 25–32) ----------------
  ws.getRow(24).height = 16;
  const criteria: string[] = [
    'Criterios de Evaluación:',
    'Si: 1 punto',
    'No: 0 puntos',
    'Puntuación total: 10 puntos',
    'Puntuación de 0 - 4: resultado malo o insatisfactorio',
    'Puntuación de 5-6: resultado regular',
    'Puntuación de 7-8: resultado bueno',
    'Puntuación de 9-10: resultado satisfactorio',
  ];
  criteria.forEach((line, i) => {
    const r = 25 + i;
    ws.getRow(r).height = 13.0;
    ws.mergeCells(`A${r}:F${r}`);
    const c = ws.getCell(r, 1);
    c.value = line;
    c.font = { name: 'Arial', size: i === 0 ? 8.3 : 7.9, bold: i === 0 };
    c.alignment = { horizontal: 'left', vertical: 'middle' };
  });

  // ---------------- OBSERVACIONES GENERALES (Filas 34–37) ----------------
  ws.getRow(33).height = 10;
  ws.getRow(34).height = 16;
  ws.mergeCells('A34:F34');
  ws.getCell('A34').value = 'OBSERVACIONES GENERALES:';
  ws.getCell('A34').font = { name: 'Arial', size: 8.2, bold: true };
  ws.getCell('A34').alignment = { horizontal: 'left', vertical: 'middle' };

  const obsChunks = (inspection.obsGenerales || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (let i = 0; i < 3; i++) {
    const r = 35 + i;
    ws.getRow(r).height = 22;
    ws.mergeCells(`A${r}:F${r}`);
    const cell = ws.getCell(r, 1);
    cell.value = obsChunks[i] || (i === 0 ? inspection.obsGenerales || '' : '');
    cell.font = { name: 'Arial', size: 8.2 };
    cell.alignment = { horizontal: 'left', vertical: 'bottom', wrapText: true };
    for (let c = 1; c <= 6; c++) ws.getCell(r, c).border = { bottom: thin };
  }

  ws.pageSetup.printArea = 'A1:F37';

  const buffer = await wb.xlsx.writeBuffer();
  const safeLoc = sanitizeFilenameToken(inspection.ubicacion || 'DISPENSADOR');
  const safeDate = sanitizeFilenameToken(inspection.fecha || 'SIN_FECHA');
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `PECS-SSA-DM-10_${safeLoc}_${safeDate}.xlsx`
  );
}
