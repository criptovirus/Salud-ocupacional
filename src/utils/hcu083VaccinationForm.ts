import type {
  VaccineCatalogItem,
  VaccineWorkerRecord,
  WorkerProfile,
} from '../types/sso';
import { getBrandConfig, sanitizeFilenameToken } from './brandingConfig';
import {
  buildVaccineBreakdown,
  DEFAULT_VACCINE_SCHEME,
  isBoosterDoseConfig,
} from './vaccineScheme';

// =============================================================================
// MEDIDAS EXACTAS EXTRAÍDAS DE: SNS-MSP- Form. HCU. 083 / 2019 (A4 VERTICAL)
// MediaBox original: 595.2 x 841.8 pt  |  Ancho útil de tabla: 561.30 pt (198.01 mm)
// =============================================================================
export const HCU083_PAGE_W_PT = 595.28; // A4 Portrait exacto
export const HCU083_PAGE_H_PT = 841.89;

// 16 micro-columnas alineadas entre Sección A y Sección B (suma = 561.30 pt)
export const HCU083_COL_WIDTHS_PT = [
  95.5, //  0 (Col A)  - 33.69 mm
  25.73, // 1 (Col B)  -  9.08 mm
  38.1, //  2 (Col C)  - 13.44 mm
  20.5, //  3 (Col D)  -  7.23 mm
  23.5, //  4 (Col E)  -  8.29 mm
  26.9, //  5 (Col F)  -  9.49 mm
  30.22, // 6 (Col G)  - 10.66 mm
  20.5, //  7 (Col H)  -  7.23 mm
  20.5, //  8 (Col I)  -  7.23 mm
  24.7, //  9 (Col J)  -  8.71 mm
  47.4, // 10 (Col K)  - 16.72 mm
  23.53, //11 (Col L)  -  8.30 mm
  32.8, // 12 (Col M)  - 11.57 mm
  23.9, // 13 (Col N)  -  8.43 mm
  64.6, // 14 (Col O)  - 22.79 mm
  42.92, //15 (Col P)  - 15.14 mm
] as const;

export const HCU083_TABLE_W_PT = HCU083_COL_WIDTHS_PT.reduce((a, b) => a + b, 0); // 561.30 pt
export const HCU083_LEFT_MARGIN_PT = 18.9; // exacto al PDF adjunto
export const HCU083_TOP_MARGIN_PT = 24.9; // exacto al PDF adjunto

export const HCU083_ROW_HEIGHTS_PT = {
  sectionBar: 11.8, // 4.16 mm
  secAHeader: 23.5, // 8.29 mm
  secAValue: 15.7, // 5.54 mm
  spacer: 5.0, // 1.76 mm
  secBHeader: 29.0, // 10.23 mm
  doseRow: 15.7, // 5.54 mm
  riskSubHeader: 14.0, // 4.94 mm
  yellowFeverNote: 22.2, // 7.83 mm
} as const;

export const HCU083_COLORS = {
  sectionBar: '#CCCCFF',
  headerGreen: '#CCFFCC',
  vaccineCyan: '#CCFFFF',
  white: '#FFFFFF',
  black: '#000000',
  textDark: '#111827',
} as const;

export interface Hcu083DoseRow {
  doseLabel: string;
  fecha: string;
  lote: string;
  esquemaCompleto: string;
  responsable: string;
  establecimiento: string;
  observaciones: string;
}

export interface Hcu083VaccineBlock {
  label: string;
  rows: Hcu083DoseRow[];
}

export interface Hcu083FormData {
  empresa: string;
  ruc: string;
  ciiu: string;
  establecimientoSalud: string;
  historiaClinica: string;
  numeroArchivo: string;
  primerApellido: string;
  segundoApellido: string;
  primerNombre: string;
  segundoNombre: string;
  sexo: string;
  cargo: string;
  mainBlocks: Hcu083VaccineBlock[];
  riskBlocks: Hcu083VaccineBlock[];
  workerName: string;
  cedula: string;
  isRetired: boolean;
  fechaRetiro: string;
}

function splitEcuadorianFullName(rawName: string): {
  apellido1: string;
  apellido2: string;
  nombre1: string;
  nombre2: string;
} {
  const parts = String(rawName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (parts.length === 0) return { apellido1: '', apellido2: '', nombre1: '', nombre2: '' };
  if (parts.length === 1) return { apellido1: parts[0], apellido2: '', nombre1: '', nombre2: '' };
  if (parts.length === 2) return { apellido1: parts[0], apellido2: '', nombre1: parts[1], nombre2: '' };
  if (parts.length === 3) {
    return { apellido1: parts[0], apellido2: parts[1], nombre1: parts[2], nombre2: '' };
  }
  return {
    apellido1: parts[0],
    apellido2: parts[1],
    nombre1: parts[2],
    nombre2: parts.slice(3).join(' '),
  };
}

function formatIsoToYYYYMMDD(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  return iso.replace(/-/g, '/');
}

function getExtraColMatch(
  extraCols: Record<string, unknown> | undefined,
  patterns: RegExp[]
): string {
  if (!extraCols || typeof extraCols !== 'object') return '';
  for (const [k, v] of Object.entries(extraCols)) {
    const cleanKey = k
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    if (patterns.some((re) => re.test(cleanKey))) {
      const val = String(v ?? '').trim();
      if (val) return val;
    }
  }
  return '';
}

function emptyDoseRow(doseLabel: string): Hcu083DoseRow {
  return {
    doseLabel,
    fecha: '',
    lote: '',
    esquemaCompleto: '',
    responsable: '',
    establecimiento: '',
    observaciones: '',
  };
}

function sanitizePdfText(text: string): string {
  return String(text || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, ' ');
}

interface SlotData {
  rawValue: string;
  isoDate: string;
  status: 'applied' | 'scheduled' | 'missing';
  label: string;
  lote?: string;
  aplicadoPor?: string;
  institucion?: string;
}

function mapSlotToRow(
  doseLabel: string,
  slot: SlotData | undefined,
  markComplete: boolean
): Hcu083DoseRow {
  if (!slot) {
    return emptyDoseRow(doseLabel);
  }
  let fecha = '';
  let observaciones = '';

  if (slot.status === 'applied') {
    fecha = slot.isoDate ? formatIsoToYYYYMMDD(slot.isoDate) : slot.rawValue;
  } else if (slot.status === 'scheduled') {
    const progDate = slot.isoDate ? formatIsoToYYYYMMDD(slot.isoDate) : slot.rawValue;
    observaciones = progDate ? `Programada: ${progDate}` : 'Programada';
  } else if (slot.status === 'missing' && slot.rawValue) {
    const up = slot.rawValue.toUpperCase();
    if (up !== 'FALTA' && up !== 'PENDIENTE' && up !== 'SIN DOSIS' && up !== 'N/A' && up !== '-') {
      observaciones = slot.rawValue;
    }
  }

  return {
    doseLabel,
    fecha,
    lote: slot.lote || '',
    esquemaCompleto: markComplete ? 'X' : '',
    responsable: slot.aplicadoPor || '',
    establecimiento: slot.institucion || '',
    observaciones,
  };
}

function appendExtraSlotNote(targetRow: Hcu083DoseRow, label: string, slot: SlotData): void {
  const datePart = slot.isoDate ? formatIsoToYYYYMMDD(slot.isoDate) : slot.rawValue;
  if (!datePart && !slot.lote) return;
  const tag =
    slot.status === 'scheduled'
      ? `${label} prog.: ${datePart}`
      : `${label}: ${datePart}`;
  const extra = slot.lote ? `${tag} (L:${slot.lote})` : tag;
  targetRow.observaciones = targetRow.observaciones
    ? `${targetRow.observaciones} | ${extra}`
    : extra;
}

function buildBlockForFixedLabels(
  displayLabel: string,
  fixedLabels: string[],
  slots: SlotData[],
  vacConfig?: VaccineCatalogItem
): Hcu083VaccineBlock {
  // Determinar si el esquema primario está completo
  const primaryIndices: number[] = [];
  slots.forEach((slot, idx) => {
    const doseCfg = vacConfig?.doses[idx];
    const isBooster = isBoosterDoseConfig(doseCfg || { label: slot.label });
    if (!isBooster) primaryIndices.push(idx);
  });

  const primaryComplete =
    primaryIndices.length > 0 &&
    primaryIndices.every((idx) => slots[idx]?.status === 'applied');
  const rawCompletionIdx = primaryComplete ? primaryIndices[primaryIndices.length - 1] : -1;
  const completionRowIdx =
    rawCompletionIdx >= 0
      ? Math.min(rawCompletionIdx, fixedLabels.length - 1)
      : -1;

  const rows: Hcu083DoseRow[] = fixedLabels.map((lbl, idx) =>
    mapSlotToRow(lbl, slots[idx], idx === completionRowIdx)
  );

  // Si el registro tiene más dosis que las filas del formato oficial, preservarlas en Observaciones
  if (slots.length > fixedLabels.length && rows.length > 0) {
    const lastRow = rows[rows.length - 1];
    for (let i = fixedLabels.length; i < slots.length; i++) {
      const extra = slots[i];
      if (!extra) continue;
      if (extra.status !== 'missing' || extra.rawValue) {
        appendExtraSlotNote(lastRow, extra.label || `Dosis ${i + 1}`, extra);
      }
    }
  }

  return { label: displayLabel, rows };
}

export function buildHcu083FormData(
  workerImm: VaccineWorkerRecord,
  options?: {
    workerProfile?: WorkerProfile | null;
    vaccineScheme?: VaccineCatalogItem[];
  }
): Hcu083FormData {
  const profile = options?.workerProfile || null;
  const brand = getBrandConfig();
  const isRetired = !workerImm.activo || workerImm.empresa === 'RETIRADOS';

  const empresa = (
    (!isRetired ? workerImm.empresa : workerImm.empresaOrigen) ||
    profile?.company ||
    brand.companyName ||
    ''
  ).toUpperCase();

  const ruc = brand.ruc || getExtraColMatch(workerImm.extraCols, [/\bruc\b/]) || '';
  const ciiu = getExtraColMatch(workerImm.extraCols, [/\bciiu\b/]) || '';
  const establecimientoSalud =
    getExtraColMatch(workerImm.extraCols, [/establecimiento.*salud/, /\bestablecimiento\b/]) ||
    'PRIVADO';
  const historiaClinica = (workerImm.cedula || profile?.workerId || '').trim();
  const numeroArchivo =
    getExtraColMatch(workerImm.extraCols, [/numero.*archivo/, /\barchivo\b/, /\bnro.*arch/]) || '';
  const cargo = (workerImm.cargo || profile?.workerRole || '').toUpperCase();
  const sexo = (profile?.sexo || '').toUpperCase();
  const nameParts = splitEcuadorianFullName(workerImm.nombre);

  const scheme =
    options?.vaccineScheme && options.vaccineScheme.length > 0
      ? options.vaccineScheme
      : DEFAULT_VACCINE_SCHEME;
  const breakdown = buildVaccineBreakdown(workerImm, scheme);
  const byKey = new Map(breakdown.map((b) => [b.key, b]));
  const cfgByKey = new Map(scheme.map((v) => [v.key, v]));

  const getSlots = (key: string): SlotData[] => byKey.get(key)?.slots || [];

  // Sección B principal — exacto al orden y número de filas del Form. HCU. 083 / 2019
  const mainBlocks: Hcu083VaccineBlock[] = [
    buildBlockForFixedLabels(
      'Tétanos - Difteria',
      ['1°', '2°', '3°', '4°', '5°', 'refuerzo'],
      getSlots('tet'),
      cfgByKey.get('tet')
    ),
    buildBlockForFixedLabels(
      'Hepatitis A/B',
      ['1°', '2°', '3°', 'refuerzo', 'refuerzo'],
      getSlots('hep'),
      cfgByKey.get('hep')
    ),
    buildBlockForFixedLabels(
      'Fiebre Tifoidea',
      ['1°', 'refuerzo', 'refuerzo'],
      getSlots('tif'),
      cfgByKey.get('tif')
    ),
    buildBlockForFixedLabels(
      'Fiebre Amarilla',
      ['Dosis\núnica'],
      getSlots('fa'),
      cfgByKey.get('fa')
    ),
    buildBlockForFixedLabels(
      'Influenza estacionaria',
      ['Dosis\núnica'],
      getSlots('inf'),
      cfgByKey.get('inf')
    ),
    buildBlockForFixedLabels(
      'Sarampión-Rubéola',
      ['Dosis\núnica', '2°'],
      getSlots('sar'),
      cfgByKey.get('sar')
    ),
  ];

  // Vacunas de acuerdo al tipo de empresa y riesgo (3 bloques de 5 filas exactos)
  const builtInKeys = new Set(['tet', 'hep', 'tif', 'fa', 'inf', 'sar', 'cov']);
  const customVaccines = scheme.filter((v) => !builtInKeys.has(v.key));

  const riskBlocks: Hcu083VaccineBlock[] = [
    buildBlockForFixedLabels(
      'COVID 19',
      ['1°', '2°', '3°', '4°', '5°'],
      getSlots('cov'),
      cfgByKey.get('cov')
    ),
  ];

  for (let i = 0; i < 2; i++) {
    const customVac = customVaccines[i];
    if (customVac) {
      riskBlocks.push(
        buildBlockForFixedLabels(
          customVac.name,
          ['1°', '2°', '3°', '4°', '5°'],
          getSlots(customVac.key),
          customVac
        )
      );
    } else {
      riskBlocks.push({
        label: '',
        rows: ['1°', '2°', '3°', '4°', '5°'].map((lbl) => emptyDoseRow(lbl)),
      });
    }
  }

  return {
    empresa,
    ruc,
    ciiu,
    establecimientoSalud,
    historiaClinica,
    numeroArchivo,
    primerApellido: nameParts.apellido1.toUpperCase(),
    segundoApellido: nameParts.apellido2.toUpperCase(),
    primerNombre: nameParts.nombre1.toUpperCase(),
    segundoNombre: nameParts.nombre2.toUpperCase(),
    sexo,
    cargo,
    mainBlocks,
    riskBlocks,
    workerName: workerImm.nombre || 'Paciente',
    cedula: historiaClinica,
    isRetired,
    fechaRetiro: workerImm.fechaRetiro || '',
  };
}

function buildOutputFilename(data: Hcu083FormData, ext: 'pdf' | 'xlsx'): string {
  const safeName = sanitizeFilenameToken(data.workerName, 'Paciente');
  const safeId = sanitizeFilenameToken(data.cedula || 'SN', 'SN');
  return `Ficha_Vacunacion_HCU083_${safeName}_${safeId}.${ext}`;
}

function colSpanWidthPt(startCol: number, endColInclusive: number): number {
  let sum = 0;
  for (let c = startCol; c <= endColInclusive; c++) {
    sum += HCU083_COL_WIDTHS_PT[c] || 0;
  }
  return sum;
}

function colStartXPt(colIdx: number): number {
  let x = HCU083_LEFT_MARGIN_PT;
  for (let c = 0; c < colIdx; c++) {
    x += HCU083_COL_WIDTHS_PT[c] || 0;
  }
  return x;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// =============================================================================
// EXPORTADOR PDF EXACTO (Coordenadas en pt idénticas al PDF adjunto)
// =============================================================================
export async function generateHcu083VaccinationPdf(
  workerImm: VaccineWorkerRecord,
  options?: {
    workerProfile?: WorkerProfile | null;
    vaccineScheme?: VaccineCatalogItem[];
  }
): Promise<void> {
  const { jsPDF: JsPDF } = await import('jspdf');
  const data = buildHcu083FormData(workerImm, options);

  const doc = new JsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const drawCell = (
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    opts?: {
      fill?: string;
      fontSize?: number;
      bold?: boolean;
      align?: 'left' | 'center' | 'right';
      paddingX?: number;
      lineWidth?: number;
    }
  ) => {
    const fillHex = opts?.fill ?? HCU083_COLORS.white;
    const [r, g, b] = hexToRgbTuple(fillHex);
    doc.setFillColor(r, g, b);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(opts?.lineWidth ?? 0.5);
    doc.rect(x, y, w, h, 'FD');

    const clean = sanitizePdfText(text);
    if (!clean) return;

    const fontSize = opts?.fontSize ?? 6.0;
    const align = opts?.align ?? 'center';
    const padX = opts?.paddingX ?? 2.8;
    const maxTextW = Math.max(4, w - padX * 2);

    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(0, 0, 0);

    // Respetar saltos explícitos \n y ajustar al ancho exacto de la celda
    const paragraphs = clean.split('\n');
    const lines: string[] = [];
    paragraphs.forEach((p) => {
      if (!p.trim()) {
        lines.push('');
        return;
      }
      const wrapped = doc.splitTextToSize(p, maxTextW) as string[];
      lines.push(...wrapped);
    });

    const lineH = fontSize * 1.18;
    const totalH = lines.length * lineH;
    // Centrado vertical compensando la altura visual de mayúsculas/minúsculas (~0.33 * fontSize)
    let startY = y + (h - totalH) / 2 + fontSize * 0.85;
    if (startY < y + fontSize + 1) startY = y + fontSize + 1;

    const anchorX =
      align === 'left'
        ? x + padX
        : align === 'right'
          ? x + w - padX
          : x + w / 2;

    lines.forEach((line, idx) => {
      const ly = startY + idx * lineH;
      if (ly <= y + h - 0.8) {
        doc.text(line, anchorX, ly, { align });
      }
    });
  };

  let curY = HCU083_TOP_MARGIN_PT;
  const x0 = HCU083_LEFT_MARGIN_PT;
  const tableW = HCU083_TABLE_W_PT;

  // =========================================================================
  // SECCIÓN A: DATOS DEL ESTABLECIMIENTO - EMPRESA Y USUARIO
  // =========================================================================
  drawCell(
    x0,
    curY,
    tableW,
    HCU083_ROW_HEIGHTS_PT.sectionBar,
    'A. DATOS DEL ESTABLECIMIENTO - EMPRESA Y USUARIO',
    {
      fill: HCU083_COLORS.sectionBar,
      fontSize: 7.2,
      bold: true,
      align: 'left',
      paddingX: 3,
    }
  );
  curY += HCU083_ROW_HEIGHTS_PT.sectionBar;

  // Fila A1: Encabezados
  const secA1Cols: Array<{ start: number; end: number; header: string; value: string; fs?: number }> = [
    {
      start: 0,
      end: 2,
      header: 'INSTITUCIÓN DEL SISTEMA O NOMBRE DE LA EMPRESA',
      value: data.empresa,
      fs: 6.4,
    },
    { start: 3, end: 6, header: 'RUC', value: data.ruc, fs: 6.6 },
    { start: 7, end: 9, header: 'CIIU', value: data.ciiu, fs: 6.6 },
    {
      start: 10,
      end: 13,
      header: 'ESTABLECIMIENTO DE SALUD',
      value: data.establecimientoSalud,
      fs: 6.6,
    },
    {
      start: 14,
      end: 14,
      header: 'NÚMERO DE HISTORIA\nCLÍNICA',
      value: data.historiaClinica,
      fs: 6.6,
    },
    {
      start: 15,
      end: 15,
      header: 'NÚMERO DE\nARCHIVO',
      value: data.numeroArchivo,
      fs: 6.4,
    },
  ];

  secA1Cols.forEach((col) => {
    const cx = colStartXPt(col.start);
    const cw = colSpanWidthPt(col.start, col.end);
    drawCell(cx, curY, cw, HCU083_ROW_HEIGHTS_PT.secAHeader, col.header, {
      fill: HCU083_COLORS.headerGreen,
      fontSize: 5.4,
    });
    drawCell(
      cx,
      curY + HCU083_ROW_HEIGHTS_PT.secAHeader,
      cw,
      HCU083_ROW_HEIGHTS_PT.secAValue,
      col.value,
      {
        fill: HCU083_COLORS.white,
        fontSize: col.fs ?? 6.5,
      }
    );
  });
  curY += HCU083_ROW_HEIGHTS_PT.secAHeader + HCU083_ROW_HEIGHTS_PT.secAValue;

  // Fila A2: Apellidos, Nombres, Sexo, Cargo
  const secA2Cols: Array<{ start: number; end: number; header: string; value: string; fs?: number }> = [
    { start: 0, end: 0, header: 'PRIMER APELLIDO', value: data.primerApellido, fs: 6.3 },
    { start: 1, end: 4, header: 'SEGUNDO APELLIDO', value: data.segundoApellido, fs: 6.3 },
    { start: 5, end: 8, header: 'PRIMER NOMBRE', value: data.primerNombre, fs: 6.3 },
    { start: 9, end: 11, header: 'SEGUNDO NOMBRE', value: data.segundoNombre, fs: 6.3 },
    { start: 12, end: 12, header: 'SEXO', value: data.sexo, fs: 6.4 },
    { start: 13, end: 15, header: 'CARGO / OCUPACIÓN', value: data.cargo, fs: 6.0 },
  ];

  secA2Cols.forEach((col) => {
    const cx = colStartXPt(col.start);
    const cw = colSpanWidthPt(col.start, col.end);
    drawCell(cx, curY, cw, HCU083_ROW_HEIGHTS_PT.secAHeader, col.header, {
      fill: HCU083_COLORS.headerGreen,
      fontSize: 5.4,
    });
    drawCell(
      cx,
      curY + HCU083_ROW_HEIGHTS_PT.secAHeader,
      cw,
      HCU083_ROW_HEIGHTS_PT.secAValue,
      col.value,
      {
        fill: HCU083_COLORS.white,
        fontSize: col.fs ?? 6.3,
      }
    );
  });
  curY += HCU083_ROW_HEIGHTS_PT.secAHeader + HCU083_ROW_HEIGHTS_PT.secAValue;

  // Espacio exacto entre Sección A y Sección B (5.0 pt)
  curY += HCU083_ROW_HEIGHTS_PT.spacer;

  // =========================================================================
  // SECCIÓN B: INMUNIZACIONES
  // =========================================================================
  drawCell(x0, curY, tableW, HCU083_ROW_HEIGHTS_PT.sectionBar, 'B. INMUNIZACIONES', {
    fill: HCU083_COLORS.sectionBar,
    fontSize: 7.2,
    bold: true,
    align: 'left',
    paddingX: 3,
  });
  curY += HCU083_ROW_HEIGHTS_PT.sectionBar;

  // Encabezado de tabla B (29.0 pt)
  const secBHeaders: Array<{ start: number; end: number; label: string }> = [
    { start: 0, end: 0, label: 'VACUNAS' },
    { start: 1, end: 1, label: 'DOSIS' },
    { start: 2, end: 3, label: 'FECHA\n( aaaa/mm/dd )' },
    { start: 4, end: 5, label: 'LOTE' },
    { start: 6, end: 7, label: 'ESQUEMA\nCOMPLETO\n(marcar X)' },
    { start: 8, end: 10, label: 'NOMBRES COMPLETOS DEL\nRESPONSABLE DE LA\nVACUNACIÓN' },
    { start: 11, end: 13, label: 'ESTABLECIMIENTO DE\nSALUD DONDE SE COLOCÓ\nLA VACUNA.' },
    { start: 14, end: 15, label: 'OBSERVACIONES' },
  ];

  secBHeaders.forEach((h) => {
    drawCell(
      colStartXPt(h.start),
      curY,
      colSpanWidthPt(h.start, h.end),
      HCU083_ROW_HEIGHTS_PT.secBHeader,
      h.label,
      {
        fill: HCU083_COLORS.headerGreen,
        fontSize: 5.4,
      }
    );
  });
  curY += HCU083_ROW_HEIGHTS_PT.secBHeader;

  const drawVaccineBlock = (block: Hcu083VaccineBlock, nameFontSize = 5.4) => {
    const rowH = HCU083_ROW_HEIGHTS_PT.doseRow;
    const blockH = block.rows.length * rowH;

    // Celda combinada vertical de nombre de vacuna (Col 0)
    drawCell(colStartXPt(0), curY, colSpanWidthPt(0, 0), blockH, block.label, {
      fill: HCU083_COLORS.vaccineCyan,
      fontSize: nameFontSize,
    });

    block.rows.forEach((r, idx) => {
      const ry = curY + idx * rowH;
      drawCell(colStartXPt(1), ry, colSpanWidthPt(1, 1), rowH, r.doseLabel, {
        fill: HCU083_COLORS.vaccineCyan,
        fontSize: 5.3,
        paddingX: 1.5,
      });
      drawCell(colStartXPt(2), ry, colSpanWidthPt(2, 3), rowH, r.fecha, {
        fill: HCU083_COLORS.white,
        fontSize: 6.0,
        paddingX: 2,
      });
      drawCell(colStartXPt(4), ry, colSpanWidthPt(4, 5), rowH, r.lote, {
        fill: HCU083_COLORS.white,
        fontSize: 5.8,
        paddingX: 2,
      });
      drawCell(colStartXPt(6), ry, colSpanWidthPt(6, 7), rowH, r.esquemaCompleto, {
        fill: HCU083_COLORS.white,
        fontSize: 7.5,
        bold: true,
        paddingX: 2,
      });
      drawCell(colStartXPt(8), ry, colSpanWidthPt(8, 10), rowH, r.responsable, {
        fill: HCU083_COLORS.white,
        fontSize: 5.6,
        align: 'left',
        paddingX: 2.5,
      });
      drawCell(colStartXPt(11), ry, colSpanWidthPt(11, 13), rowH, r.establecimiento, {
        fill: HCU083_COLORS.white,
        fontSize: 5.6,
        align: 'left',
        paddingX: 2.5,
      });
      drawCell(colStartXPt(14), ry, colSpanWidthPt(14, 15), rowH, r.observaciones, {
        fill: HCU083_COLORS.white,
        fontSize: 5.5,
        align: 'left',
        paddingX: 2.5,
      });
    });

    curY += blockH;
  };

  data.mainBlocks.forEach((b) => drawVaccineBlock(b, 5.4));

  // Sub-encabezado cian: INMUNIZACIONES DE ACUERDO AL TIPO DE EMPRESA Y RIESGO
  drawCell(
    x0,
    curY,
    tableW,
    HCU083_ROW_HEIGHTS_PT.riskSubHeader,
    'INMUNIZACIONES DE ACUERDO AL TIPO DE EMPRESA Y RIESGO',
    {
      fill: HCU083_COLORS.vaccineCyan,
      fontSize: 5.4,
      align: 'left',
      paddingX: 2.5,
    }
  );
  curY += HCU083_ROW_HEIGHTS_PT.riskSubHeader;

  data.riskBlocks.forEach((b, idx) => drawVaccineBlock(b, idx === 0 ? 6.0 : 5.4));

  // Nota final Fiebre Amarilla (22.2 pt, fondo blanco)
  drawCell(
    x0,
    curY,
    tableW,
    HCU083_ROW_HEIGHTS_PT.yellowFeverNote,
    'La vacuna contra la Fiebre Amarilla es obligatorio para quien viva o se desplace en la Región Amazónica, su aplicación es hasta los 59 años de edad.',
    {
      fill: HCU083_COLORS.white,
      fontSize: 6.0,
      align: 'left',
      paddingX: 3,
    }
  );
  curY += HCU083_ROW_HEIGHTS_PT.yellowFeverNote;

  // Doble marco exterior exacto alrededor de toda la ficha
  const outerPad = 1.6;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.9);
  doc.rect(
    x0 - outerPad,
    HCU083_TOP_MARGIN_PT - outerPad,
    tableW + outerPad * 2,
    curY - HCU083_TOP_MARGIN_PT + outerPad * 2,
    'S'
  );

  // Pie de página oficial (exacto a y = 815.6 pt en el PDF adjunto)
  const footerY = 815.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(0, 0, 0);
  doc.text('SNS-MSP- Form. HCU. 083 / 2019', 55.0, footerY);
  doc.text('REGISTRO DE INMUNIZACIONES PARA SALUD EN EL TRABAJO', x0 + tableW - 4, footerY, {
    align: 'right',
  });

  doc.save(buildOutputFilename(data, 'pdf'));
}

// =============================================================================
// EXPORTADOR EXCEL (.xlsx) CON LAS MISMAS MEDIDAS, COLORES Y CELDAS EXACTAS
// =============================================================================
function ptToExcelColWidth(pt: number): number {
  // 1 pt = 96/72 px; en Excel (Arial/Calibri base MDW=7): width = (px - 5) / 7
  const px = (pt * 96) / 72;
  return Math.max(2.2, Math.round(((px - 5) / 7) * 100) / 100);
}

export async function generateHcu083VaccinationExcel(
  workerImm: VaccineWorkerRecord,
  options?: {
    workerProfile?: WorkerProfile | null;
    vaccineScheme?: VaccineCatalogItem[];
  }
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule.default || ExcelJSModule) as typeof import('exceljs');
  const data = buildHcu083FormData(workerImm, options);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistema Documental en SSO';
  wb.created = new Date();

  const ws = wb.addWorksheet('HCU 083', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: {
        left: 0.24, // ~17.3 pt
        right: 0.21, // ~15.1 pt
        top: 0.35, // ~25.2 pt
        bottom: 0.45,
        header: 0.15,
        footer: 0.22,
      },
    },
    headerFooter: {
      oddFooter:
        '&L&"Arial,Bold"&8SNS-MSP- Form. HCU. 083 / 2019&R&"Arial,Bold"&8REGISTRO DE INMUNIZACIONES PARA SALUD EN EL TRABAJO',
    },
  });

  // Aplicar anchos exactos a las 16 columnas (A..P)
  ws.columns = HCU083_COL_WIDTHS_PT.map((wPt, i) => ({
    key: `c${i + 1}`,
    width: ptToExcelColWidth(wPt),
  }));

  const argb = (hex: string) => `FF${hex.replace('#', '').toUpperCase()}`;
  const thinBlack = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const mediumBlack = { style: 'medium' as const, color: { argb: 'FF000000' } };

  const applyRangeStyle = (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    fillHex: string,
    opts?: {
      fontSize?: number;
      bold?: boolean;
      align?: 'left' | 'center' | 'right';
      wrapText?: boolean;
    }
  ) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = ws.getCell(r, c);
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: argb(fillHex) },
        };
        cell.border = {
          top: thinBlack,
          left: thinBlack,
          bottom: thinBlack,
          right: thinBlack,
        };
        cell.font = {
          name: 'Arial',
          size: opts?.fontSize ?? 7,
          bold: Boolean(opts?.bold),
          color: { argb: 'FF000000' },
        };
        cell.alignment = {
          horizontal: opts?.align ?? 'center',
          vertical: 'middle',
          wrapText: opts?.wrapText !== false,
        };
      }
    }
  };

  const mergeAndSet = (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    value: string,
    fillHex: string,
    opts?: {
      fontSize?: number;
      bold?: boolean;
      align?: 'left' | 'center' | 'right';
    }
  ) => {
    if (r1 !== r2 || c1 !== c2) {
      ws.mergeCells(r1, c1, r2, c2);
    }
    const cell = ws.getCell(r1, c1);
    cell.value = value;
    applyRangeStyle(r1, c1, r2, c2, fillHex, opts);
  };

  // Row 1: Barra A
  let row = 1;
  ws.getRow(row).height = HCU083_ROW_HEIGHTS_PT.sectionBar;
  mergeAndSet(
    row,
    1,
    row,
    16,
    'A. DATOS DEL ESTABLECIMIENTO - EMPRESA Y USUARIO',
    HCU083_COLORS.sectionBar,
    { fontSize: 7.5, bold: true, align: 'left' }
  );

  // Row 2-3: Datos Empresa / RUC / CIIU / Establecimiento / HCU / Archivo
  row++;
  ws.getRow(row).height = HCU083_ROW_HEIGHTS_PT.secAHeader;
  ws.getRow(row + 1).height = HCU083_ROW_HEIGHTS_PT.secAValue;

  const secA1: Array<[number, number, string, string]> = [
    [1, 3, 'INSTITUCIÓN DEL SISTEMA O NOMBRE DE LA EMPRESA', data.empresa],
    [4, 7, 'RUC', data.ruc],
    [8, 10, 'CIIU', data.ciiu],
    [11, 14, 'ESTABLECIMIENTO DE SALUD', data.establecimientoSalud],
    [15, 15, 'NÚMERO DE HISTORIA\nCLÍNICA', data.historiaClinica],
    [16, 16, 'NÚMERO DE\nARCHIVO', data.numeroArchivo],
  ];
  secA1.forEach(([c1, c2, hdr, val]) => {
    mergeAndSet(row, c1, row, c2, hdr, HCU083_COLORS.headerGreen, { fontSize: 5.5 });
    mergeAndSet(row + 1, c1, row + 1, c2, val, HCU083_COLORS.white, { fontSize: 6.8 });
  });

  // Row 4-5: Apellidos / Nombres / Sexo / Cargo
  row += 2;
  ws.getRow(row).height = HCU083_ROW_HEIGHTS_PT.secAHeader;
  ws.getRow(row + 1).height = HCU083_ROW_HEIGHTS_PT.secAValue;

  const secA2: Array<[number, number, string, string]> = [
    [1, 1, 'PRIMER APELLIDO', data.primerApellido],
    [2, 5, 'SEGUNDO APELLIDO', data.segundoApellido],
    [6, 9, 'PRIMER NOMBRE', data.primerNombre],
    [10, 12, 'SEGUNDO NOMBRE', data.segundoNombre],
    [13, 13, 'SEXO', data.sexo],
    [14, 16, 'CARGO / OCUPACIÓN', data.cargo],
  ];
  secA2.forEach(([c1, c2, hdr, val]) => {
    mergeAndSet(row, c1, row, c2, hdr, HCU083_COLORS.headerGreen, { fontSize: 5.5 });
    mergeAndSet(row + 1, c1, row + 1, c2, val, HCU083_COLORS.white, { fontSize: 6.5 });
  });

  // Row 6: Spacer exacto (5 pt)
  row += 2;
  ws.getRow(row).height = HCU083_ROW_HEIGHTS_PT.spacer;

  // Row 7: Barra B
  row++;
  ws.getRow(row).height = HCU083_ROW_HEIGHTS_PT.sectionBar;
  mergeAndSet(row, 1, row, 16, 'B. INMUNIZACIONES', HCU083_COLORS.sectionBar, {
    fontSize: 7.5,
    bold: true,
    align: 'left',
  });

  // Row 8: Encabezado de tabla B (29 pt)
  row++;
  ws.getRow(row).height = HCU083_ROW_HEIGHTS_PT.secBHeader;
  const secBHdrs: Array<[number, number, string]> = [
    [1, 1, 'VACUNAS'],
    [2, 2, 'DOSIS'],
    [3, 4, 'FECHA\n( aaaa/mm/dd )'],
    [5, 6, 'LOTE'],
    [7, 8, 'ESQUEMA\nCOMPLETO\n(marcar X)'],
    [9, 11, 'NOMBRES COMPLETOS DEL\nRESPONSABLE DE LA\nVACUNACIÓN'],
    [12, 14, 'ESTABLECIMIENTO DE\nSALUD DONDE SE COLOCÓ\nLA VACUNA.'],
    [15, 16, 'OBSERVACIONES'],
  ];
  secBHdrs.forEach(([c1, c2, label]) => {
    mergeAndSet(row, c1, row, c2, label, HCU083_COLORS.headerGreen, { fontSize: 5.5 });
  });

  const writeExcelVaccineBlock = (block: Hcu083VaccineBlock, nameFontSize = 6) => {
    const startRow = row + 1;
    const endRow = startRow + block.rows.length - 1;

    mergeAndSet(startRow, 1, endRow, 1, block.label, HCU083_COLORS.vaccineCyan, {
      fontSize: nameFontSize,
      align: 'center',
    });

    block.rows.forEach((dRow, idx) => {
      const r = startRow + idx;
      ws.getRow(r).height = HCU083_ROW_HEIGHTS_PT.doseRow;

      mergeAndSet(r, 2, r, 2, dRow.doseLabel, HCU083_COLORS.vaccineCyan, {
        fontSize: 5.5,
        align: 'center',
      });
      mergeAndSet(r, 3, r, 4, dRow.fecha, HCU083_COLORS.white, {
        fontSize: 6.2,
        align: 'center',
      });
      mergeAndSet(r, 5, r, 6, dRow.lote, HCU083_COLORS.white, {
        fontSize: 6.0,
        align: 'center',
      });
      mergeAndSet(r, 7, r, 8, dRow.esquemaCompleto, HCU083_COLORS.white, {
        fontSize: 8.0,
        bold: true,
        align: 'center',
      });
      mergeAndSet(r, 9, r, 11, dRow.responsable, HCU083_COLORS.white, {
        fontSize: 5.8,
        align: 'left',
      });
      mergeAndSet(r, 12, r, 14, dRow.establecimiento, HCU083_COLORS.white, {
        fontSize: 5.8,
        align: 'left',
      });
      mergeAndSet(r, 15, r, 16, dRow.observaciones, HCU083_COLORS.white, {
        fontSize: 5.6,
        align: 'left',
      });
    });

    row = endRow;
  };

  data.mainBlocks.forEach((b) => writeExcelVaccineBlock(b, 5.8));

  // Sub-encabezado cian: INMUNIZACIONES DE ACUERDO AL TIPO DE EMPRESA Y RIESGO
  row++;
  ws.getRow(row).height = HCU083_ROW_HEIGHTS_PT.riskSubHeader;
  mergeAndSet(
    row,
    1,
    row,
    16,
    'INMUNIZACIONES DE ACUERDO AL TIPO DE EMPRESA Y RIESGO',
    HCU083_COLORS.vaccineCyan,
    { fontSize: 5.5, align: 'left' }
  );

  data.riskBlocks.forEach((b, idx) => writeExcelVaccineBlock(b, idx === 0 ? 6.5 : 5.8));

  // Fila final: Nota Fiebre Amarilla (22.2 pt, fondo blanco)
  row++;
  const lastRow = row;
  ws.getRow(lastRow).height = HCU083_ROW_HEIGHTS_PT.yellowFeverNote;
  mergeAndSet(
    lastRow,
    1,
    lastRow,
    16,
    'La vacuna contra la Fiebre Amarilla es obligatorio para quien viva o se desplace en la Región Amazónica, su aplicación es hasta los 59 años de edad.',
    HCU083_COLORS.white,
    { fontSize: 6.2, align: 'left' }
  );

  // Reforzar contorno exterior medio (como el doble borde del PDF)
  for (let c = 1; c <= 16; c++) {
    const topCell = ws.getCell(1, c);
    topCell.border = { ...topCell.border, top: mediumBlack };
    const botCell = ws.getCell(lastRow, c);
    botCell.border = { ...botCell.border, bottom: mediumBlack };
  }
  for (let r = 1; r <= lastRow; r++) {
    const leftCell = ws.getCell(r, 1);
    leftCell.border = { ...leftCell.border, left: mediumBlack };
    const rightCell = ws.getCell(r, 16);
    rightCell.border = { ...rightCell.border, right: mediumBlack };
  }
  for (let c = 1; c <= 16; c++) {
    const secABot = ws.getCell(5, c);
    secABot.border = { ...secABot.border, bottom: thinBlack };
    const secBTop = ws.getCell(7, c);
    secBTop.border = { ...secBTop.border, top: thinBlack };
  }

  // Área de impresión exacta
  ws.pageSetup.printArea = `A1:P${lastRow}`;

  const outBuffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([outBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildOutputFilename(data, 'xlsx');
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
