import type { Border, Borders, Cell, Fill, Workbook, Worksheet } from 'exceljs';
import type { InventoryItem, InventoryMovement } from '../types/sso';
import {
  getBrandConfig,
  getEffectiveLogoDataUrl,
  getInventarioCodeWithRev,
} from './brandingConfig';
import {
  formatDateToDDMMYYYY,
  getNowHHMM,
  getTodayISO,
} from './morbidityHelpers';
import type {
  GenerateInventoryPdfPayload,
  InventoryPdfSection,
} from './pdfGenerators';

interface BannerLogoConfig {
  imageId: number;
  natW: number;
  natH: number;
}

function getFractionalAnchor(
  sizes: number[],
  offsetPx: number
): number {
  let acc = 0;
  for (let i = 0; i < sizes.length; i++) {
    const s = Math.max(1, sizes[i]);
    if (offsetPx <= acc + s) {
      return i + Math.max(0, (offsetPx - acc) / s);
    }
    acc += s;
  }
  return sizes.length;
}

// Palette mirroring generateInventoryPdf in src/utils/pdfGenerators.ts
const COLORS = {
  navy: 'FF0B2545', // #0B2545 (Banner + Existencias header + section headings)
  teal: 'FF0F766E', // #0F766E (Entradas y Salidas header)
  amberHeader: 'FFB45309', // #B45309 (Salidas por Lugar header)
  white: 'FFFFFFFF',
  mintText: 'FFA7F3D0', // #A7F3D0 (Meta line inside banner)
  filterText: 'FFE2E8F0', // #E2E8F0 (Filter note inside banner)
  kpiLabelBg: 'FFF1F5F9', // #F1F5F9 (KPI labels & destination group header)
  kpiLabelText: 'FF334155', // #334155
  bodyText: 'FF0F172A', // #0F172A
  mutedText: 'FF64748B', // #64748B
  gridBorder: 'FFCBD5E1', // #CBD5E1
  outBg: 'FFFEF2F2', // #FEF2F2 (Agotado)
  outText: 'FFB91C1C', // #B91C1C
  lowBg: 'FFFFFBEB', // #FFFBEB (Stock bajo / SALIDA)
  lowText: 'FFB45309', // #B45309
  okBg: 'FFECFDF5', // #ECFDF5 (Disponible / ENTRADA)
  okText: 'FF065F46', // #065F46
  zebraBg: 'FFF8FAFC', // #F8FAFC subtle alternating rows for readability
} as const;

const FONT_NAME = 'Calibri';

const THIN_GRID_SIDE: Partial<Border> = {
  style: 'thin',
  color: { argb: COLORS.gridBorder },
};

const THIN_NAVY_SIDE: Partial<Border> = {
  style: 'thin',
  color: { argb: COLORS.navy },
};

const GRID_BORDERS: Partial<Borders> = {
  top: THIN_GRID_SIDE,
  left: THIN_GRID_SIDE,
  bottom: THIN_GRID_SIDE,
  right: THIN_GRID_SIDE,
};

function solidFill(argb: string): Fill {
  return {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb },
  };
}

function getInventoryExpiryState(
  expiryDate?: string,
  refDate = getTodayISO()
): 'none' | 'ok' | 'soon' | 'expired' {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return 'none';
  const exp = new Date(`${expiryDate}T00:00:00`);
  const ref = new Date(`${refDate}T00:00:00`);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(ref.getTime())) return 'none';
  const diffDays = Math.ceil((exp.getTime() - ref.getTime()) / 86400000);
  if (diffDays < 0) return 'expired';
  if (diffDays <= 45) return 'soon';
  return 'ok';
}

function colLetter(colIdx1: number): string {
  let n = colIdx1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function applyRangeStyle(
  ws: Worksheet,
  row: number,
  cStart: number,
  cEnd: number,
  opts: {
    fill?: Fill;
    border?: Partial<Borders>;
  }
): void {
  for (let c = cStart; c <= cEnd; c++) {
    const cell = ws.getCell(row, c);
    if (opts.fill) cell.fill = opts.fill;
    if (opts.border) cell.border = opts.border;
  }
}

function styleCell(
  cell: Cell,
  opts: {
    fontSize?: number;
    bold?: boolean;
    italic?: boolean;
    color?: string;
    fill?: string;
    halign?: 'left' | 'center' | 'right';
    valign?: 'top' | 'middle' | 'bottom';
    wrapText?: boolean;
    border?: Partial<Borders>;
    numFmt?: string;
  }
): void {
  cell.font = {
    name: FONT_NAME,
    size: opts.fontSize ?? 9,
    bold: opts.bold ?? false,
    italic: opts.italic ?? false,
    color: { argb: opts.color ?? COLORS.bodyText },
  };
  if (opts.fill) cell.fill = solidFill(opts.fill);
  cell.alignment = {
    horizontal: opts.halign ?? 'left',
    vertical: opts.valign ?? 'middle',
    wrapText: opts.wrapText ?? true,
  };
  if (opts.border) cell.border = opts.border;
  if (opts.numFmt) cell.numFmt = opts.numFmt;
}

function estimateRowHeight(
  texts: string[],
  colWidths: number[],
  minHeight = 20,
  lineHeight = 13.5
): number {
  let maxLines = 1;
  texts.forEach((raw, idx) => {
    const text = String(raw || '');
    if (!text) return;
    const width = Math.max(8, colWidths[idx] ?? 14);
    const charsPerLine = Math.max(6, Math.floor(width * 1.08));
    const lines = text.split('\n').reduce((acc, part) => {
      return acc + Math.max(1, Math.ceil(part.length / charsPerLine));
    }, 0);
    if (lines > maxLines) maxLines = lines;
  });
  return Math.max(minHeight, maxLines * lineHeight + 6);
}

function configureLandscapePrint(
  ws: Worksheet,
  titleText: string,
  lastCol: number,
  lastRow: number
): void {
  ws.views = [{ showGridLines: true }];
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: {
      left: 0.3,
      right: 0.3,
      top: 0.35,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  };
  ws.pageSetup.printArea = `A1:${colLetter(lastCol)}${lastRow}`;
  ws.headerFooter = {
    oddFooter: `&L&8&"Calibri,Regular"Sistema Documental SSO · ${titleText}&R&8&"Calibri,Regular"Página &P de &N`,
  };
}

function writeBanner(
  ws: Worksheet,
  totalCols: number,
  titleText: string,
  todayIso: string,
  generatedBy?: string,
  filterNote?: string,
  logo?: BannerLogoConfig | null,
  colWidths?: number[],
  logoCols = 2,
  docCode = '',
  codeCols = 2
): number {
  const hasFilter = Boolean(filterNote && filterNote.trim());
  const metaParts = [
    'Sistema Documental SSO',
    `Emisión: ${formatDateToDDMMYYYY(todayIso)} ${getNowHHMM()}`,
    generatedBy ? `Responsable: ${generatedBy}` : '',
  ].filter(Boolean);

  const hasLogo = Boolean(logo && colWidths && logoCols >= 1);
  const cleanCode = docCode.trim();
  const hasCode = Boolean(cleanCode && codeCols >= 1);
  const textStartCol = hasLogo ? logoCols + 1 : 1;
  const textEndCol = hasCode ? totalCols - codeCols : totalCols;
  const bannerEndRow = hasFilter ? 3 : 2;
  const rowHeights = hasFilter ? [27, 19, 18] : [30, 22];

  // White left logo box merged across rows 1..bannerEndRow
  if (hasLogo && logo && colWidths) {
    ws.mergeCells(1, 1, bannerEndRow, logoCols);
    const logoCell = ws.getCell(1, 1);
    logoCell.fill = solidFill(COLORS.white);
    for (let r = 1; r <= bannerEndRow; r++) {
      applyRangeStyle(ws, r, 1, logoCols, {
        fill: solidFill(COLORS.white),
        border: {
          top: r === 1 ? THIN_NAVY_SIDE : undefined,
          bottom: r === bannerEndRow ? THIN_NAVY_SIDE : undefined,
          left: THIN_NAVY_SIDE,
          right: THIN_NAVY_SIDE,
        },
      });
    }
  }

  // Row 1: Title
  ws.mergeCells(1, textStartCol, 1, textEndCol);
  const titleCell = ws.getCell(1, textStartCol);
  titleCell.value = titleText;
  styleCell(titleCell, {
    fontSize: hasCode ? 12.5 : 13.5,
    bold: true,
    color: COLORS.white,
    fill: COLORS.navy,
    halign: 'left',
    valign: 'middle',
    wrapText: true,
  });
  titleCell.alignment = {
    horizontal: 'left',
    vertical: 'middle',
    indent: 1,
    wrapText: true,
  };
  applyRangeStyle(ws, 1, textStartCol, textEndCol, {
    fill: solidFill(COLORS.navy),
    border: {
      top: THIN_NAVY_SIDE,
      left: THIN_NAVY_SIDE,
      right: THIN_NAVY_SIDE,
    },
  });
  ws.getRow(1).height = rowHeights[0];

  // Row 2: Meta line
  ws.mergeCells(2, textStartCol, 2, textEndCol);
  const metaCell = ws.getCell(2, textStartCol);
  metaCell.value = metaParts.join('  |  ');
  styleCell(metaCell, {
    fontSize: 9.2,
    bold: false,
    color: COLORS.mintText,
    fill: COLORS.navy,
    halign: 'left',
    valign: 'middle',
    wrapText: true,
  });
  metaCell.alignment = {
    horizontal: 'left',
    vertical: 'middle',
    indent: 1,
    wrapText: true,
  };
  applyRangeStyle(ws, 2, textStartCol, textEndCol, {
    fill: solidFill(COLORS.navy),
    border: hasFilter
      ? { left: THIN_NAVY_SIDE, right: THIN_NAVY_SIDE }
      : { left: THIN_NAVY_SIDE, right: THIN_NAVY_SIDE, bottom: THIN_NAVY_SIDE },
  });
  ws.getRow(2).height = rowHeights[1];

  let nextRow = 3;
  if (hasFilter) {
    ws.mergeCells(3, textStartCol, 3, textEndCol);
    const filterCell = ws.getCell(3, textStartCol);
    filterCell.value = `Filtros aplicados: ${filterNote!.trim()}`;
    styleCell(filterCell, {
      fontSize: 8.5,
      color: COLORS.filterText,
      fill: COLORS.navy,
      halign: 'left',
      valign: 'middle',
      wrapText: true,
    });
    filterCell.alignment = {
      horizontal: 'left',
      vertical: 'middle',
      indent: 1,
      wrapText: true,
    };
    applyRangeStyle(ws, 3, textStartCol, textEndCol, {
      fill: solidFill(COLORS.navy),
      border: {
        left: THIN_NAVY_SIDE,
        right: THIN_NAVY_SIDE,
        bottom: THIN_NAVY_SIDE,
      },
    });
    ws.getRow(3).height = rowHeights[2];
    nextRow = 4;
  }

  // White right document code box merged across rows 1..bannerEndRow
  if (hasCode) {
    const codeStartCol = textEndCol + 1;
    ws.mergeCells(1, codeStartCol, bannerEndRow, totalCols);
    const codeCell = ws.getCell(1, codeStartCol);
    const parts = cleanCode
      .split('·')
      .map((p) => p.trim())
      .filter(Boolean);
    codeCell.value = {
      richText: [
        {
          text: 'CÓDIGO\n',
          font: { name: FONT_NAME, size: 7.5, bold: true, color: { argb: COLORS.mutedText } },
        },
        {
          text: parts.join('\n'),
          font: { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLORS.navy } },
        },
      ],
    };
    codeCell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    for (let r = 1; r <= bannerEndRow; r++) {
      applyRangeStyle(ws, r, codeStartCol, totalCols, {
        fill: solidFill(COLORS.white),
        border: {
          top: r === 1 ? THIN_NAVY_SIDE : undefined,
          bottom: r === bannerEndRow ? THIN_NAVY_SIDE : undefined,
          left: THIN_NAVY_SIDE,
          right: THIN_NAVY_SIDE,
        },
      });
    }
  }

  // Embed centered, aspect-ratio-preserved logo image inside the left white panel
  if (hasLogo && logo && colWidths) {
    const colPx = colWidths.slice(0, logoCols).map((w) => Math.round(w * 7 + 5));
    const rowPx = rowHeights.map((pt) => Math.round((pt * 96) / 72));
    const boxW = colPx.reduce((a, b) => a + b, 0);
    const boxH = rowPx.reduce((a, b) => a + b, 0);
    const padX = 12;
    const padY = 8;
    const maxW = Math.max(40, boxW - padX * 2);
    const maxH = Math.max(24, boxH - padY * 2);
    const ratio = logo.natW / Math.max(1, logo.natH);
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    const leftPx = Math.max(2, (boxW - drawW) / 2);
    const topPx = Math.max(2, (boxH - drawH) / 2);

    ws.addImage(logo.imageId, {
      tl: {
        col: getFractionalAnchor(colPx, leftPx),
        row: getFractionalAnchor(rowPx, topPx),
      },
      ext: { width: Math.round(drawW), height: Math.round(drawH) },
      editAs: 'oneCell',
    });
  }

  // Blank spacer row matching PDF gap
  ws.getRow(nextRow).height = 10;
  return nextRow + 1;
}

interface KpiSpanItem {
  label: string;
  value: string | number;
  cStart: number;
  cEnd: number;
  numFmt?: string;
}

function writeKpiStrip(ws: Worksheet, startRow: number, kpis: KpiSpanItem[]): number {
  const labelRow = startRow;
  const valRow = startRow + 1;

  kpis.forEach((k) => {
    if (k.cEnd > k.cStart) {
      ws.mergeCells(labelRow, k.cStart, labelRow, k.cEnd);
      ws.mergeCells(valRow, k.cStart, valRow, k.cEnd);
    }
    const lc = ws.getCell(labelRow, k.cStart);
    lc.value = k.label;
    styleCell(lc, {
      fontSize: 8.2,
      bold: true,
      color: COLORS.kpiLabelText,
      fill: COLORS.kpiLabelBg,
      halign: 'center',
      valign: 'middle',
      wrapText: true,
    });
    applyRangeStyle(ws, labelRow, k.cStart, k.cEnd, {
      fill: solidFill(COLORS.kpiLabelBg),
      border: GRID_BORDERS,
    });

    const vc = ws.getCell(valRow, k.cStart);
    vc.value = k.value;
    styleCell(vc, {
      fontSize: 10.5,
      bold: true,
      color: COLORS.bodyText,
      fill: COLORS.white,
      halign: 'center',
      valign: 'middle',
      wrapText: false,
      numFmt: k.numFmt,
    });
    applyRangeStyle(ws, valRow, k.cStart, k.cEnd, {
      fill: solidFill(COLORS.white),
      border: GRID_BORDERS,
    });
  });

  ws.getRow(labelRow).height = 24;
  ws.getRow(valRow).height = 22;
  ws.getRow(valRow + 1).height = 11;
  return valRow + 2;
}

function writeSectionTitle(
  ws: Worksheet,
  row: number,
  totalCols: number,
  text: string
): number {
  ws.mergeCells(row, 1, row, totalCols);
  const cell = ws.getCell(row, 1);
  cell.value = text;
  styleCell(cell, {
    fontSize: 10.5,
    bold: true,
    color: COLORS.navy,
    halign: 'left',
    valign: 'middle',
    wrapText: false,
  });
  ws.getRow(row).height = 20;
  return row + 1;
}

function writeEmptyNote(
  ws: Worksheet,
  row: number,
  totalCols: number,
  message: string
): number {
  ws.mergeCells(row, 1, row, totalCols);
  const cell = ws.getCell(row, 1);
  cell.value = message;
  styleCell(cell, {
    fontSize: 9,
    italic: true,
    color: COLORS.mutedText,
    halign: 'left',
    valign: 'middle',
    wrapText: true,
  });
  ws.getRow(row).height = 20;
  return row + 2;
}

function writeFooterRow(
  ws: Worksheet,
  row: number,
  totalCols: number,
  titleText: string,
  docCode = ''
): number {
  ws.getRow(row).height = 10;
  const fRow = row + 1;
  ws.mergeCells(fRow, 1, fRow, totalCols);
  const cell = ws.getCell(fRow, 1);
  cell.value = ['Sistema Documental SSO', docCode.trim(), titleText]
    .filter(Boolean)
    .join(' · ');
  styleCell(cell, {
    fontSize: 8.2,
    italic: true,
    color: COLORS.mutedText,
    halign: 'left',
    valign: 'middle',
    wrapText: false,
  });
  applyRangeStyle(ws, fRow, 1, totalCols, {
    border: { top: THIN_GRID_SIDE },
  });
  ws.getRow(fRow).height = 18;
  return fRow;
}

function getStockDisplay(it: InventoryItem, todayIso: string) {
  const isOut = it.stock <= 0;
  const isLow = !isOut && it.minStock > 0 && it.stock <= it.minStock;
  const statusText = isOut ? 'Agotado' : isLow ? 'Stock bajo' : 'Disponible';
  const statusFill = isOut ? COLORS.outBg : isLow ? COLORS.lowBg : COLORS.okBg;
  const statusColor = isOut ? COLORS.outText : isLow ? COLORS.lowText : COLORS.okText;

  const expState = getInventoryExpiryState(it.expiryDate, todayIso);
  const expText = it.expiryDate
    ? `${formatDateToDDMMYYYY(it.expiryDate)}${
        expState === 'expired'
          ? ' (Caducado)'
          : expState === 'soon'
            ? ' (Por vencer)'
            : ''
      }`
    : 'Sin fecha';

  return { statusText, statusFill, statusColor, expText, expState };
}

function getMovementDisplay(mv: InventoryMovement) {
  const isEntry = mv.type === 'entrada';
  const dateTime = `${formatDateToDDMMYYYY(mv.fecha)}${mv.hora ? ` ${mv.hora}` : ''}`;
  const place = isEntry
    ? mv.originOrSupplier || 'Ingreso a bodega'
    : mv.destination || 'Destino no indicado';
  const respRef = [mv.responsible, mv.reference ? `Ref: ${mv.reference}` : '']
    .filter(Boolean)
    .join(' | ');
  return {
    isEntry,
    typeLabel: isEntry ? 'ENTRADA' : 'SALIDA',
    qtyLabel: `${isEntry ? '+' : '-'}${mv.quantity} ${mv.unit}`,
    beforeAfter: `${mv.stockBefore} -> ${mv.stockAfter}`,
    dateTime,
    place,
    respRef: respRef || '—',
    badgeFill: isEntry ? COLORS.okBg : COLORS.lowBg,
    badgeColor: isEntry ? COLORS.okText : COLORS.lowText,
  };
}

interface SpanColumnDef {
  header: string;
  cStart: number;
  cEnd: number;
  halign?: 'left' | 'center' | 'right';
}

function writeSpannedTableHeader(
  ws: Worksheet,
  row: number,
  cols: SpanColumnDef[],
  fillColor: string
): number {
  cols.forEach((col) => {
    if (col.cEnd > col.cStart) {
      ws.mergeCells(row, col.cStart, row, col.cEnd);
    }
    const cell = ws.getCell(row, col.cStart);
    cell.value = col.header;
    styleCell(cell, {
      fontSize: 9,
      bold: true,
      color: COLORS.white,
      fill: fillColor,
      halign: col.halign ?? 'left',
      valign: 'middle',
      wrapText: true,
    });
    applyRangeStyle(ws, row, col.cStart, col.cEnd, {
      fill: solidFill(fillColor),
      border: GRID_BORDERS,
    });
  });
  ws.getRow(row).height = 24;
  return row + 1;
}

function buildCompleteSheet(
  wb: Workbook,
  payload: GenerateInventoryPdfPayload,
  todayIso: string,
  logo: BannerLogoConfig | null,
  docCode: string
): void {
  const ws = wb.addWorksheet('Informe Completo');
  // 12-column unified grid aligned with PDF Landscape proportions (total ~162 chars)
  const colWidths = [14, 14, 15, 13, 12, 11, 11, 13, 13, 14, 16, 16];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
  const totalCols = 12;
  const titleText = 'INFORME INTEGRAL DE INVENTARIO DE INSUMOS';

  let row = writeBanner(
    ws,
    totalCols,
    titleText,
    todayIso,
    payload.generatedBy,
    payload.filterNote,
    logo,
    colWidths,
    2,
    docCode,
    2
  );

  // KPIs (same 9 metrics as generateInventoryPdf 'all')
  const totalUnitsStock = payload.items.reduce((acc, it) => acc + it.stock, 0);
  const criticalItemsCount = payload.items.filter(
    (it) => it.stock <= 0 || (it.minStock > 0 && it.stock <= it.minStock)
  ).length;
  const totalEntryUnits = payload.movements
    .filter((mv) => mv.type === 'entrada')
    .reduce((acc, mv) => acc + mv.quantity, 0);
  const totalExitUnits = payload.movements
    .filter((mv) => mv.type === 'salida')
    .reduce((acc, mv) => acc + mv.quantity, 0);
  const totalDestUnits = payload.exitsByDestination.reduce(
    (acc, d) => acc + d.totalUnits,
    0
  );
  const totalDestDispatches = payload.exitsByDestination.reduce(
    (acc, d) => acc + d.dispatchCount,
    0
  );

  row = writeKpiStrip(ws, row, [
    { label: 'Insumos Listados', value: payload.items.length, cStart: 1, cEnd: 1 },
    { label: 'Unidades en Stock', value: totalUnitsStock, cStart: 2, cEnd: 2 },
    { label: 'Stock Crítico / Agotado', value: criticalItemsCount, cStart: 3, cEnd: 4 },
    { label: 'Movimientos', value: payload.movements.length, cStart: 5, cEnd: 5 },
    { label: 'Total Entradas', value: `+${totalEntryUnits}`, cStart: 6, cEnd: 7 },
    { label: 'Total Salidas', value: `-${totalExitUnits}`, cStart: 8, cEnd: 8 },
    { label: 'Lugares Atendidos', value: payload.exitsByDestination.length, cStart: 9, cEnd: 9 },
    { label: 'Despachos Realizados', value: totalDestDispatches, cStart: 10, cEnd: 11 },
    { label: 'Unidades Entregadas', value: totalDestUnits, cStart: 12, cEnd: 12 },
  ]);

  const widthOfSpan = (cStart: number, cEnd: number) =>
    colWidths.slice(cStart - 1, cEnd).reduce((a, b) => a + b, 0);

  // SECTION 1: EXISTENCIAS
  row = writeSectionTitle(
    ws,
    row,
    totalCols,
    `1. Existencias Actuales de Insumos (${payload.items.length})`
  );

  if (payload.items.length === 0) {
    row = writeEmptyNote(
      ws,
      row,
      totalCols,
      'No hay insumos registrados con los criterios seleccionados.'
    );
  } else {
    const stockCols: SpanColumnDef[] = [
      { header: 'Código', cStart: 1, cEnd: 1 },
      { header: 'Insumo', cStart: 2, cEnd: 3 },
      { header: 'Categoría', cStart: 4, cEnd: 5 },
      { header: 'Unidad', cStart: 6, cEnd: 6 },
      { header: 'Stock', cStart: 7, cEnd: 7, halign: 'right' },
      { header: 'Mínimo', cStart: 8, cEnd: 8, halign: 'right' },
      { header: 'Estado', cStart: 9, cEnd: 9, halign: 'center' },
      { header: 'Lote', cStart: 10, cEnd: 10 },
      { header: 'Caducidad', cStart: 11, cEnd: 11 },
      { header: 'Ubicación', cStart: 12, cEnd: 12 },
    ];
    row = writeSpannedTableHeader(ws, row, stockCols, COLORS.navy);
    const stockSpanWidths = stockCols.map((c) => widthOfSpan(c.cStart, c.cEnd));

    payload.items.forEach((it, idx) => {
      const disp = getStockDisplay(it, todayIso);
      const baseBg = idx % 2 === 1 ? COLORS.zebraBg : COLORS.white;
      const values: Array<string | number> = [
        it.code || '—',
        it.name,
        it.category,
        it.unit,
        it.stock,
        it.minStock,
        disp.statusText,
        it.lote || '—',
        disp.expText,
        it.location || 'Almacén principal',
      ];
      stockCols.forEach((col, ci) => {
        if (col.cEnd > col.cStart) {
          ws.mergeCells(row, col.cStart, row, col.cEnd);
        }
        const cell = ws.getCell(row, col.cStart);
        cell.value = values[ci];
        const isStatus = ci === 6;
        const isBold = ci === 1 || ci === 4 || isStatus;
        const fill = isStatus ? disp.statusFill : baseBg;
        const color = isStatus
          ? disp.statusColor
          : ci === 8 && disp.expState === 'expired'
            ? COLORS.outText
            : COLORS.bodyText;
        styleCell(cell, {
          fontSize: 8.6,
          bold: isBold,
          color,
          fill,
          halign: isStatus
            ? 'center'
            : ci === 4 || ci === 5
              ? 'right'
              : 'left',
          valign: 'middle',
          wrapText: true,
          numFmt: ci === 4 || ci === 5 ? '#,##0' : undefined,
        });
        applyRangeStyle(ws, row, col.cStart, col.cEnd, {
          fill: solidFill(fill),
          border: GRID_BORDERS,
        });
      });
      ws.getRow(row).height = estimateRowHeight(
        values.map(String),
        stockSpanWidths,
        19,
        12.5
      );
      row += 1;
    });
    ws.getRow(row).height = 12;
    row += 1;
  }

  // SECTION 2: ENTRADAS Y SALIDAS
  row = writeSectionTitle(
    ws,
    row,
    totalCols,
    `2. Registro Cronológico de Entradas y Salidas (${payload.movements.length})`
  );

  if (payload.movements.length === 0) {
    row = writeEmptyNote(
      ws,
      row,
      totalCols,
      'No hay entradas ni salidas registradas con los criterios seleccionados.'
    );
  } else {
    const movCols: SpanColumnDef[] = [
      { header: 'Fecha / Hora', cStart: 1, cEnd: 1 },
      { header: 'Tipo', cStart: 2, cEnd: 2, halign: 'center' },
      { header: 'Insumo', cStart: 3, cEnd: 4 },
      { header: 'Cantidad', cStart: 5, cEnd: 5, halign: 'right' },
      { header: 'Antes -> Desp.', cStart: 6, cEnd: 7, halign: 'right' },
      { header: 'Lugar de Destino / Origen', cStart: 8, cEnd: 9 },
      { header: 'Responsable / Ref.', cStart: 10, cEnd: 11 },
      { header: 'Observaciones', cStart: 12, cEnd: 12 },
    ];
    row = writeSpannedTableHeader(ws, row, movCols, COLORS.teal);
    const movSpanWidths = movCols.map((c) => widthOfSpan(c.cStart, c.cEnd));

    payload.movements.forEach((mv, idx) => {
      const disp = getMovementDisplay(mv);
      const baseBg = idx % 2 === 1 ? COLORS.zebraBg : COLORS.white;
      const values = [
        disp.dateTime,
        disp.typeLabel,
        mv.itemName,
        disp.qtyLabel,
        disp.beforeAfter,
        disp.place,
        disp.respRef,
        mv.notes || '—',
      ];
      movCols.forEach((col, ci) => {
        if (col.cEnd > col.cStart) {
          ws.mergeCells(row, col.cStart, row, col.cEnd);
        }
        const cell = ws.getCell(row, col.cStart);
        cell.value = values[ci];
        const isBadge = ci === 1 || ci === 3;
        const fill = isBadge ? disp.badgeFill : baseBg;
        const color = isBadge ? disp.badgeColor : COLORS.bodyText;
        styleCell(cell, {
          fontSize: 8.5,
          bold: isBadge || ci === 2,
          color,
          fill,
          halign: ci === 1 ? 'center' : ci === 3 || ci === 4 ? 'right' : 'left',
          valign: 'middle',
          wrapText: true,
        });
        applyRangeStyle(ws, row, col.cStart, col.cEnd, {
          fill: solidFill(fill),
          border: GRID_BORDERS,
        });
      });
      ws.getRow(row).height = estimateRowHeight(values, movSpanWidths, 19, 12.5);
      row += 1;
    });
    ws.getRow(row).height = 12;
    row += 1;
  }

  // SECTION 3: SALIDAS POR LUGAR DE DESTINO
  row = writeSectionTitle(
    ws,
    row,
    totalCols,
    `3. Consolidado de Salidas por Lugar de Destino (${payload.exitsByDestination.length})`
  );

  if (payload.exitsByDestination.length === 0) {
    row = writeEmptyNote(
      ws,
      row,
      totalCols,
      'Aún no se han registrado salidas de insumos hacia lugares de destino.'
    );
  } else {
    const destCols: SpanColumnDef[] = [
      { header: 'Lugar de Destino', cStart: 1, cEnd: 3 },
      { header: 'Insumo Entregado', cStart: 4, cEnd: 8 },
      { header: 'Total Enviado', cStart: 9, cEnd: 10, halign: 'right' },
      { header: 'Unidad', cStart: 11, cEnd: 11 },
      { header: 'Última Salida', cStart: 12, cEnd: 12, halign: 'center' },
    ];
    row = writeSpannedTableHeader(ws, row, destCols, COLORS.amberHeader);
    const destSpanWidths = destCols.map((c) => widthOfSpan(c.cStart, c.cEnd));

    payload.exitsByDestination.forEach((dest) => {
      // Group banner row matching PDF
      ws.mergeCells(row, 1, row, totalCols);
      const grpCell = ws.getCell(row, 1);
      grpCell.value = `DESTINO: ${dest.destination}  (${dest.dispatchCount} despacho(s) · ${dest.totalUnits} unidad(es) entregadas · Última salida: ${formatDateToDDMMYYYY(dest.lastDate)})`;
      styleCell(grpCell, {
        fontSize: 8.8,
        bold: true,
        color: COLORS.navy,
        fill: COLORS.kpiLabelBg,
        halign: 'left',
        valign: 'middle',
        wrapText: true,
      });
      applyRangeStyle(ws, row, 1, totalCols, {
        fill: solidFill(COLORS.kpiLabelBg),
        border: GRID_BORDERS,
      });
      ws.getRow(row).height = 20;
      row += 1;

      dest.items.forEach((it, idx) => {
        const baseBg = idx % 2 === 1 ? COLORS.zebraBg : COLORS.white;
        const values: Array<string | number> = [
          dest.destination,
          it.itemName,
          it.totalQty,
          it.unit,
          formatDateToDDMMYYYY(it.lastDate),
        ];
        destCols.forEach((col, ci) => {
          if (col.cEnd > col.cStart) {
            ws.mergeCells(row, col.cStart, row, col.cEnd);
          }
          const cell = ws.getCell(row, col.cStart);
          cell.value = values[ci];
          styleCell(cell, {
            fontSize: 8.6,
            bold: ci === 1 || ci === 2,
            color: COLORS.bodyText,
            fill: baseBg,
            halign: ci === 2 ? 'right' : ci === 4 ? 'center' : 'left',
            valign: 'middle',
            wrapText: true,
            numFmt: ci === 2 ? '#,##0' : undefined,
          });
          applyRangeStyle(ws, row, col.cStart, col.cEnd, {
            fill: solidFill(baseBg),
            border: GRID_BORDERS,
          });
        });
        ws.getRow(row).height = estimateRowHeight(
          values.map(String),
          destSpanWidths,
          19,
          12.5
        );
        row += 1;
      });
    });
  }

  const lastRow = writeFooterRow(ws, row, totalCols, titleText, docCode);
  configureLandscapePrint(ws, titleText, totalCols, lastRow);
}

function buildStockSheet(
  wb: Workbook,
  payload: GenerateInventoryPdfPayload,
  todayIso: string,
  logo: BannerLogoConfig | null,
  docCode: string
): void {
  const ws = wb.addWorksheet('Existencias');
  const colWidths = [13, 30, 20, 12, 10, 10, 14, 15, 20, 22, 24];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
  const totalCols = 11;
  const titleText = 'INFORME DE EXISTENCIAS DE INVENTARIO';

  let row = writeBanner(
    ws,
    totalCols,
    titleText,
    todayIso,
    payload.generatedBy,
    payload.filterNote,
    logo,
    colWidths,
    2,
    docCode,
    1
  );

  const totalUnitsStock = payload.items.reduce((acc, it) => acc + it.stock, 0);
  const criticalItemsCount = payload.items.filter(
    (it) => it.stock <= 0 || (it.minStock > 0 && it.stock <= it.minStock)
  ).length;

  row = writeKpiStrip(ws, row, [
    { label: 'Insumos Listados', value: payload.items.length, cStart: 1, cEnd: 3 },
    { label: 'Unidades en Stock', value: totalUnitsStock, cStart: 4, cEnd: 7, numFmt: '#,##0' },
    { label: 'Stock Crítico / Agotado', value: criticalItemsCount, cStart: 8, cEnd: 11 },
  ]);

  row = writeSectionTitle(
    ws,
    row,
    totalCols,
    `1. Existencias Actuales de Insumos (${payload.items.length})`
  );

  if (payload.items.length === 0) {
    row = writeEmptyNote(
      ws,
      row,
      totalCols,
      'No hay insumos registrados con los criterios seleccionados.'
    );
  } else {
    const headers = [
      'Código',
      'Insumo',
      'Categoría',
      'Unidad',
      'Stock',
      'Mínimo',
      'Estado',
      'Lote',
      'Caducidad',
      'Ubicación',
      'Observaciones',
    ];
    const headerRowIdx = row;
    headers.forEach((h, i) => {
      const cell = ws.getCell(headerRowIdx, i + 1);
      cell.value = h;
      styleCell(cell, {
        fontSize: 9,
        bold: true,
        color: COLORS.white,
        fill: COLORS.navy,
        halign: i === 4 || i === 5 ? 'right' : i === 6 ? 'center' : 'left',
        valign: 'middle',
        border: GRID_BORDERS,
      });
    });
    ws.getRow(headerRowIdx).height = 24;
    row += 1;

    payload.items.forEach((it, idx) => {
      const disp = getStockDisplay(it, todayIso);
      const baseBg = idx % 2 === 1 ? COLORS.zebraBg : COLORS.white;
      const values: Array<string | number> = [
        it.code || '—',
        it.name,
        it.category,
        it.unit,
        it.stock,
        it.minStock,
        disp.statusText,
        it.lote || '—',
        disp.expText,
        it.location || 'Almacén principal',
        it.notes || '—',
      ];
      values.forEach((val, ci) => {
        const cell = ws.getCell(row, ci + 1);
        cell.value = val;
        const isStatus = ci === 6;
        styleCell(cell, {
          fontSize: 8.8,
          bold: ci === 1 || ci === 4 || isStatus,
          color: isStatus
            ? disp.statusColor
            : ci === 8 && disp.expState === 'expired'
              ? COLORS.outText
              : COLORS.bodyText,
          fill: isStatus ? disp.statusFill : baseBg,
          halign: isStatus ? 'center' : ci === 4 || ci === 5 ? 'right' : 'left',
          valign: 'middle',
          border: GRID_BORDERS,
          numFmt: ci === 4 || ci === 5 ? '#,##0' : undefined,
        });
      });
      ws.getRow(row).height = estimateRowHeight(values.map(String), colWidths, 20, 13);
      row += 1;
    });

    ws.autoFilter = `A${headerRowIdx}:${colLetter(totalCols)}${row - 1}`;
  }

  const lastRow = writeFooterRow(ws, row, totalCols, titleText, docCode);
  configureLandscapePrint(ws, titleText, totalCols, lastRow);
}

function buildMovementsSheet(
  wb: Workbook,
  payload: GenerateInventoryPdfPayload,
  todayIso: string,
  logo: BannerLogoConfig | null,
  docCode: string
): void {
  const ws = wb.addWorksheet('Entradas y Salidas');
  const colWidths = [18, 13, 30, 15, 16, 30, 26, 24];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
  const totalCols = 8;
  const titleText = 'INFORME DE ENTRADAS Y SALIDAS DE INVENTARIO';

  let row = writeBanner(
    ws,
    totalCols,
    titleText,
    todayIso,
    payload.generatedBy,
    payload.filterNote,
    logo,
    colWidths,
    2,
    docCode,
    1
  );

  const totalEntryUnits = payload.movements
    .filter((mv) => mv.type === 'entrada')
    .reduce((acc, mv) => acc + mv.quantity, 0);
  const totalExitUnits = payload.movements
    .filter((mv) => mv.type === 'salida')
    .reduce((acc, mv) => acc + mv.quantity, 0);

  row = writeKpiStrip(ws, row, [
    { label: 'Movimientos', value: payload.movements.length, cStart: 1, cEnd: 2 },
    { label: 'Total Entradas', value: `+${totalEntryUnits}`, cStart: 3, cEnd: 5 },
    { label: 'Total Salidas', value: `-${totalExitUnits}`, cStart: 6, cEnd: 8 },
  ]);

  row = writeSectionTitle(
    ws,
    row,
    totalCols,
    `1. Registro Cronológico de Entradas y Salidas (${payload.movements.length})`
  );

  if (payload.movements.length === 0) {
    row = writeEmptyNote(
      ws,
      row,
      totalCols,
      'No hay entradas ni salidas registradas con los criterios seleccionados.'
    );
  } else {
    const headers = [
      'Fecha / Hora',
      'Tipo',
      'Insumo',
      'Cantidad',
      'Antes -> Desp.',
      'Lugar de Destino / Origen',
      'Responsable / Ref.',
      'Observaciones',
    ];
    const headerRowIdx = row;
    headers.forEach((h, i) => {
      const cell = ws.getCell(headerRowIdx, i + 1);
      cell.value = h;
      styleCell(cell, {
        fontSize: 9,
        bold: true,
        color: COLORS.white,
        fill: COLORS.teal,
        halign: i === 1 ? 'center' : i === 3 || i === 4 ? 'right' : 'left',
        valign: 'middle',
        border: GRID_BORDERS,
      });
    });
    ws.getRow(headerRowIdx).height = 24;
    row += 1;

    payload.movements.forEach((mv, idx) => {
      const disp = getMovementDisplay(mv);
      const baseBg = idx % 2 === 1 ? COLORS.zebraBg : COLORS.white;
      const values = [
        disp.dateTime,
        disp.typeLabel,
        mv.itemName,
        disp.qtyLabel,
        disp.beforeAfter,
        disp.place,
        disp.respRef,
        mv.notes || '—',
      ];
      values.forEach((val, ci) => {
        const cell = ws.getCell(row, ci + 1);
        cell.value = val;
        const isBadge = ci === 1 || ci === 3;
        styleCell(cell, {
          fontSize: 8.8,
          bold: isBadge || ci === 2,
          color: isBadge ? disp.badgeColor : COLORS.bodyText,
          fill: isBadge ? disp.badgeFill : baseBg,
          halign: ci === 1 ? 'center' : ci === 3 || ci === 4 ? 'right' : 'left',
          valign: 'middle',
          border: GRID_BORDERS,
        });
      });
      ws.getRow(row).height = estimateRowHeight(values, colWidths, 20, 13);
      row += 1;
    });

    ws.autoFilter = `A${headerRowIdx}:${colLetter(totalCols)}${row - 1}`;
  }

  const lastRow = writeFooterRow(ws, row, totalCols, titleText, docCode);
  configureLandscapePrint(ws, titleText, totalCols, lastRow);
}

function buildDestinationsSheet(
  wb: Workbook,
  payload: GenerateInventoryPdfPayload,
  todayIso: string,
  logo: BannerLogoConfig | null,
  docCode: string
): void {
  const ws = wb.addWorksheet('Salidas por Lugar');
  const colWidths = [36, 48, 18, 16, 18];
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
  const totalCols = 5;
  const titleText = 'INFORME DE SALIDAS POR LUGAR DE DESTINO';

  let row = writeBanner(
    ws,
    totalCols,
    titleText,
    todayIso,
    payload.generatedBy,
    payload.filterNote,
    logo,
    colWidths,
    1,
    docCode,
    2
  );

  const totalDestUnits = payload.exitsByDestination.reduce(
    (acc, d) => acc + d.totalUnits,
    0
  );
  const totalDestDispatches = payload.exitsByDestination.reduce(
    (acc, d) => acc + d.dispatchCount,
    0
  );

  row = writeKpiStrip(ws, row, [
    { label: 'Lugares Atendidos', value: payload.exitsByDestination.length, cStart: 1, cEnd: 1 },
    { label: 'Despachos Realizados', value: totalDestDispatches, cStart: 2, cEnd: 3, numFmt: '#,##0' },
    { label: 'Unidades Entregadas', value: totalDestUnits, cStart: 4, cEnd: 5, numFmt: '#,##0' },
  ]);

  row = writeSectionTitle(
    ws,
    row,
    totalCols,
    `1. Consolidado de Salidas por Lugar de Destino (${payload.exitsByDestination.length})`
  );

  if (payload.exitsByDestination.length === 0) {
    row = writeEmptyNote(
      ws,
      row,
      totalCols,
      'Aún no se han registrado salidas de insumos hacia lugares de destino.'
    );
  } else {
    const headers = [
      'Lugar de Destino',
      'Insumo Entregado',
      'Total Enviado',
      'Unidad',
      'Última Salida',
    ];
    headers.forEach((h, i) => {
      const cell = ws.getCell(row, i + 1);
      cell.value = h;
      styleCell(cell, {
        fontSize: 9,
        bold: true,
        color: COLORS.white,
        fill: COLORS.amberHeader,
        halign: i === 2 ? 'right' : i === 4 ? 'center' : 'left',
        valign: 'middle',
        border: GRID_BORDERS,
      });
    });
    ws.getRow(row).height = 24;
    row += 1;

    payload.exitsByDestination.forEach((dest) => {
      ws.mergeCells(row, 1, row, totalCols);
      const grpCell = ws.getCell(row, 1);
      grpCell.value = `DESTINO: ${dest.destination}  (${dest.dispatchCount} despacho(s) · ${dest.totalUnits} unidad(es) entregadas · Última salida: ${formatDateToDDMMYYYY(dest.lastDate)})`;
      styleCell(grpCell, {
        fontSize: 9,
        bold: true,
        color: COLORS.navy,
        fill: COLORS.kpiLabelBg,
        halign: 'left',
        valign: 'middle',
        wrapText: true,
      });
      applyRangeStyle(ws, row, 1, totalCols, {
        fill: solidFill(COLORS.kpiLabelBg),
        border: GRID_BORDERS,
      });
      ws.getRow(row).height = 21;
      row += 1;

      dest.items.forEach((it, idx) => {
        const baseBg = idx % 2 === 1 ? COLORS.zebraBg : COLORS.white;
        const values: Array<string | number> = [
          dest.destination,
          it.itemName,
          it.totalQty,
          it.unit,
          formatDateToDDMMYYYY(it.lastDate),
        ];
        values.forEach((val, ci) => {
          const cell = ws.getCell(row, ci + 1);
          cell.value = val;
          styleCell(cell, {
            fontSize: 8.8,
            bold: ci === 1 || ci === 2,
            color: COLORS.bodyText,
            fill: baseBg,
            halign: ci === 2 ? 'right' : ci === 4 ? 'center' : 'left',
            valign: 'middle',
            border: GRID_BORDERS,
            numFmt: ci === 2 ? '#,##0' : undefined,
          });
        });
        ws.getRow(row).height = estimateRowHeight(values.map(String), colWidths, 20, 13);
        row += 1;
      });
    });
  }

  const lastRow = writeFooterRow(ws, row, totalCols, titleText, docCode);
  configureLandscapePrint(ws, titleText, totalCols, lastRow);
}

export async function generateInventoryExcel(
  payload: GenerateInventoryPdfPayload
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS =
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ??
    ExcelJSModule;
  const wb = new ExcelJS.Workbook();
  const todayIso = getTodayISO();

  wb.creator = payload.generatedBy || 'Sistema Documental SSO';
  wb.created = new Date();
  wb.modified = new Date();

  const brand = getBrandConfig();
  const docCode = (payload.documentCode ?? getInventarioCodeWithRev(brand)).trim();

  let logo: BannerLogoConfig | null = null;
  const logoUrl = getEffectiveLogoDataUrl(brand, true);
  if (logoUrl) {
    try {
      const ext: 'png' | 'jpeg' =
        logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg')
          ? 'jpeg'
          : 'png';
      let natW = 320;
      let natH = 94;
      await new Promise<void>((resolve) => {
        const probe = new Image();
        probe.onload = () => {
          if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
            natW = probe.naturalWidth;
            natH = probe.naturalHeight;
          }
          resolve();
        };
        probe.onerror = () => resolve();
        probe.src = logoUrl;
      });
      const imageId = wb.addImage({
        base64: logoUrl,
        extension: ext,
      });
      logo = { imageId, natW, natH };
    } catch {
      logo = null;
    }
  }

  if (payload.section === 'all') {
    buildCompleteSheet(wb, payload, todayIso, logo, docCode);
    buildStockSheet(wb, payload, todayIso, logo, docCode);
    buildMovementsSheet(wb, payload, todayIso, logo, docCode);
    buildDestinationsSheet(wb, payload, todayIso, logo, docCode);
  } else if (payload.section === 'stock') {
    buildStockSheet(wb, payload, todayIso, logo, docCode);
  } else if (payload.section === 'movements') {
    buildMovementsSheet(wb, payload, todayIso, logo, docCode);
  } else {
    buildDestinationsSheet(wb, payload, todayIso, logo, docCode);
  }

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const filePrefix: Record<InventoryPdfSection, string> = {
    stock: 'Inventario_Existencias_SSO',
    movements: 'Inventario_Entradas_Salidas_SSO',
    destinations: 'Inventario_Salidas_por_Lugar_SSO',
    all: 'Inventario_Insumos_SSO',
  };
  a.href = url;
  a.download = `${filePrefix[payload.section]}_${todayIso}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
