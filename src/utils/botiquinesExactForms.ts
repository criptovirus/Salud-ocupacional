import { BOTIQUINES_DEFAULT_ITEMS } from '../data/botiquinesLogo';
import type {
  BotiquinClass,
  BotiquinInspection,
  BotiquinItemEntry,
} from '../types/sso';
import {
  getBrandConfig,
  getEffectiveLogoDataUrl,
  sanitizeFilenameToken,
} from './brandingConfig';

// =============================================================================
// FORMATOS OFICIALES EXACTOS:
//   - PECS-RE-SSA-09 A (Inspección mensual de botiquín fijo)
//     Aplica a: BOTIQUINES FIJOS, SHELTER
//   - PECS-RE-SSA-09 B (Inspección mensual de botiquín proyectos)
//     Aplica a: PROYECTOS y todos los MÓVILES/VEHICULARES
//               (CABEZALES, CAMIONETAS, CAMIONES, M. PESADA, VEHICULARES ENAP)
// =============================================================================

export type BotiquinFormVariant = '09A' | '09B';

export interface BotiquinTemplateItem {
  row: number;
  minQty: number;
  name: string;
}

export const BOTIQUIN_09A_ITEMS: readonly BotiquinTemplateItem[] =
  BOTIQUINES_DEFAULT_ITEMS;

export const BOTIQUIN_09B_ITEMS: readonly BotiquinTemplateItem[] = [
  { row: 1, minQty: 1, name: 'Alcohol Antiséptico 120 ml' },
  { row: 2, minQty: 1, name: 'Solución Salina al 0,9% 250 ml' },
  { row: 3, minQty: 1, name: 'Agua oxigenada 120 ml' },
  { row: 4, minQty: 10, name: 'Gasas Estériles' },
  { row: 5, minQty: 10, name: 'Curitas' },
  { row: 6, minQty: 2, name: 'Parches Oculares' },
  { row: 7, minQty: 1, name: 'Esparadrapo' },
  { row: 8, minQty: 5, name: 'Guantes de Manejo (pares)' },
  { row: 9, minQty: 5, name: 'Toallas Sanitarias' },
  { row: 10, minQty: 1, name: 'Venda Gasa 2"' },
  { row: 11, minQty: 1, name: 'Venda Gasa 4"' },
  { row: 12, minQty: 1, name: 'Venda Gasa 6"' },
  { row: 13, minQty: 1, name: 'Venda Elástica 4"' },
  { row: 14, minQty: 1, name: 'Venda Elástica 6"' },
  { row: 15, minQty: 2, name: 'Vendas Triangulares' },
  { row: 16, minQty: 10, name: 'Cotonetes' },
  { row: 17, minQty: 10, name: 'Baja Lenguas' },
  { row: 18, minQty: 1, name: 'Tijera de Trauma' },
  { row: 19, minQty: 1, name: 'Mascarilla/Protector de RCP' },
  { row: 20, minQty: 3, name: 'Sales de Rehidratación Oral' },
  { row: 21, minQty: 1, name: 'Termómetro infrarrojo' },
  { row: 22, minQty: 1, name: 'Oxímetro de Pulso' },
  { row: 23, minQty: 1, name: 'Estetoscopio' },
  { row: 24, minQty: 1, name: 'Tensiómetro' },
  { row: 25, minQty: 1, name: 'Tabla Espinal + araña + inmov. de cabeza' },
  { row: 26, minQty: 1, name: 'Collarín Cervical Rígido' },
  { row: 27, minQty: 1, name: 'Fundas Rojas (paquete)' },
  { row: 28, minQty: 1, name: 'Guía de Primeros Auxilios' },
];

const PROYECTOS_OR_MOVIL_CLASSES = new Set<string>([
  'PROYECTOS',
  'CABEZALES',
  'CAMIONETAS',
  'CAMIONES',
  'M. PESADA',
  'VEHICULARES ENAP',
]);

export function isBotiquinProyectosOrMovilClass(cls?: string): boolean {
  const norm = String(cls || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm) return false;
  if (PROYECTOS_OR_MOVIL_CLASSES.has(norm)) return true;
  // Tolerancia ante variaciones como "PROYECTO", "MOVIL", "VEHICULAR", "MAQUINARIA"
  return /PROYECT|MOVIL|CABEZAL|CAMION|PESAD|VEHICUL/.test(norm);
}

export interface BotiquinFormSpec {
  variant: BotiquinFormVariant;
  docCode: string;
  revision: string;
  lastUpdated: string;
  title: string;
  sheetName: string;
  shortLabel: string;
  pageWPt: number;
  pageHPt: number;
  leftMarginPt: number;
  topMarginPt: number;
  /**
   * 8 micro-columnas para 09 A (división exacta de C1 en C1a+C1b para alinear
   * la línea de metadatos igual que el PDF original) o 9 micro-columnas para
   * 09 B (también divide C5 en C5a+C5b para "N° Registro/Placa:").
   * Las columnas lógicas del formato (Cantidad, Contenido, Revisión, Fecha,
   * Observación) conservan exactamente el ancho del PDF adjunto.
   */
  colWidthsPt: number[];
  /** Índices de inicio/fin (exclusivo) en colWidthsPt para cada columna lógica */
  cols: {
    cantidad: [number, number];
    contenido: [number, number];
    revision: [number, number];
    vencimiento: [number, number];
    observacion: [number, number];
    logo: [number, number];
    title: [number, number];
    docNo: [number, number];
    metaLeftLabel: [number, number];
    metaLeftVal: [number, number];
    metaRightLabel: [number, number];
    metaRightVal: [number, number];
    footerLeft: [number, number];
    footerRight: [number, number];
    lastUpdateLabel: [number, number];
    lastUpdateVal: [number, number];
  };
  totalWidthPt: number;
  rowHeightsPt: {
    hdr1: number;
    hdr2: number;
    hdr3: number;
    meta1: number;
    meta2: number;
    meta3: number;
    spacer: number;
    tblHdr: number;
    item: number;
    footnote: number;
    footerTotal: number;
    sigBar: number;
  };
  headerFillHex: string;
  totalItemRows: number;
  templateItems: readonly BotiquinTemplateItem[];
  footnoteText: string;
}

export const BOTIQUIN_FORM_SPEC_09A: BotiquinFormSpec = {
  variant: '09A',
  docCode: 'PECS-RE-SSA-09 A',
  revision: '04',
  lastUpdated: '25-ene-22',
  title: 'Inspección mensual de botiquín fijo',
  sheetName: 'Fijo',
  shortLabel: 'Fijo',
  pageWPt: 595.28,
  pageHPt: 841.89,
  leftMarginPt: 22.55,
  topMarginPt: 28.94,
  // Suma = 550.20 pt (194.10 mm) exacto al PDF PECS-RE-SSA-09 A
  // C0=46.00 | C1a=48.00 + C1b=85.23 (=133.23) | C2=58.50 | C3=61.22 | C4=61.70 | C5=101.83 | C6=87.72
  colWidthsPt: [46.0, 48.0, 85.23, 58.5, 61.22, 61.7, 101.83, 87.72],
  cols: {
    cantidad: [0, 1],
    contenido: [1, 4], // 48 + 85.23 + 58.50 = 191.73 pt
    revision: [4, 5], // 61.22 pt
    vencimiento: [5, 6], // 61.70 pt
    observacion: [6, 8], // 101.83 + 87.72 = 189.55 pt
    logo: [0, 3], // 46 + 48 + 85.23 = 179.23 pt
    title: [3, 8], // 370.97 pt
    docNo: [3, 6], // 181.42 pt
    metaLeftLabel: [0, 2], // 94.00 pt
    metaLeftVal: [2, 5], // 204.95 pt
    metaRightLabel: [5, 6],
    metaRightVal: [6, 8],
    footerLeft: [0, 5], // 298.95 pt
    footerRight: [5, 8], // 251.25 pt
    lastUpdateLabel: [6, 7], // 101.83 pt
    lastUpdateVal: [7, 8], // 87.72 pt
  },
  totalWidthPt: 550.2,
  rowHeightsPt: {
    hdr1: 17.6,
    hdr2: 17.6,
    hdr3: 17.6,
    meta1: 26.7,
    meta2: 17.6,
    meta3: 17.6,
    spacer: 10.4,
    tblHdr: 25.63,
    item: 15.7,
    footnote: 38.13,
    footerTotal: 78.59,
    sigBar: 13.1,
  },
  headerFillHex: '#B4C6E7',
  totalItemRows: 25,
  templateItems: BOTIQUIN_09A_ITEMS,
  footnoteText:
    '* Marcar "OK" si la cantidad disponible es igual o mayor al inventario mínimo requerido, que no estén caducados y se encuentren en buen estado (limpieza, sellado).',
};

export const BOTIQUIN_FORM_SPEC_09B: BotiquinFormSpec = {
  variant: '09B',
  docCode: 'PECS-RE-SSA-09 B',
  revision: '01',
  lastUpdated: '25-ene-22',
  title: 'Inspección mensual de botiquín proyectos',
  sheetName: 'Proyectos',
  shortLabel: 'Proyectos / Móviles',
  pageWPt: 595.28,
  pageHPt: 841.89,
  leftMarginPt: 13.55,
  topMarginPt: 28.94,
  // Suma = 568.20 pt (200.45 mm) exacto al PDF PECS-RE-SSA-09 B
  // C0=45.50 | C1a=48.50 + C1b=84.73 (=133.23) | C2=67.70 | C3=60.72 | C4=61.70 | C5a=24.00 + C5b=82.72 (=106.72) | C6=92.63
  colWidthsPt: [45.5, 48.5, 84.73, 67.7, 60.72, 61.7, 24.0, 82.72, 92.63],
  cols: {
    cantidad: [0, 1],
    contenido: [1, 4], // 48.50 + 84.73 + 67.70 = 200.93 pt
    revision: [4, 5], // 60.72 pt
    vencimiento: [5, 6], // 61.70 pt
    observacion: [6, 9], // 24 + 82.72 + 92.63 = 199.35 pt
    logo: [0, 3], // 45.50 + 48.50 + 84.73 = 178.73 pt
    title: [3, 9], // 389.47 pt
    docNo: [3, 6], // 190.12 pt
    metaLeftLabel: [0, 2], // 94.00 pt
    metaLeftVal: [2, 5], // 213.15 pt
    metaRightLabel: [5, 7], // 61.70 + 24.00 = 85.70 pt (cabe "N° Registro/Placa:")
    metaRightVal: [7, 9], // 82.72 + 92.63 = 175.35 pt
    footerLeft: [0, 5], // 307.15 pt
    footerRight: [5, 9], // 261.05 pt
    lastUpdateLabel: [6, 8], // 24.00 + 82.72 = 106.72 pt
    lastUpdateVal: [8, 9], // 92.63 pt
  },
  totalWidthPt: 568.2,
  rowHeightsPt: {
    hdr1: 35.2,
    hdr2: 17.6,
    hdr3: 17.6,
    meta1: 30.8,
    meta2: 17.1,
    meta3: 0,
    spacer: 19.7,
    tblHdr: 25.63,
    item: 15.7,
    footnote: 38.11,
    footerTotal: 78.62,
    sigBar: 13.13,
  },
  headerFillHex: '#B8CCE4',
  totalItemRows: 31,
  templateItems: BOTIQUIN_09B_ITEMS,
  footnoteText:
    '* Marcar "OK" si la cantidad disponible es igual o mayor al inventario mínimo requerido, que no estén caducados y se encuentren en buen estado (limpieza, sellado).',
};

export function getBotiquinFormVariant(
  recordOrClass?: BotiquinInspection | BotiquinClass | string
): BotiquinFormVariant {
  const cls =
    typeof recordOrClass === 'string'
      ? recordOrClass
      : recordOrClass?.clasificacion;
  return isBotiquinProyectosOrMovilClass(cls) ? '09B' : '09A';
}

export function getBotiquinFormSpec(
  recordOrClass?: BotiquinInspection | BotiquinClass | string
): BotiquinFormSpec {
  return getBotiquinFormVariant(recordOrClass) === '09B'
    ? BOTIQUIN_FORM_SPEC_09B
    : BOTIQUIN_FORM_SPEC_09A;
}

export function getTemplateItemsForClass(
  cls?: BotiquinClass | string
): readonly BotiquinTemplateItem[] {
  return isBotiquinProyectosOrMovilClass(cls)
    ? BOTIQUIN_09B_ITEMS
    : BOTIQUIN_09A_ITEMS;
}

export function createDefaultItemsForClass(
  cls?: BotiquinClass | string
): BotiquinItemEntry[] {
  return getTemplateItemsForClass(cls).map((item) => ({
    row: item.row,
    minQty: item.minQty,
    name: item.name,
    actualQty: item.minQty,
    status: 'OK',
    expiryDate: '',
    observation: '',
    isExtra: false,
  }));
}

/**
 * Reasigna los ítems al cambiar entre 09 A (22 ítems) y 09 B (28 ítems) en una
 * inspección nueva, preservando estado/cantidad/vencimiento/observación de los
 * ítems coincidentes y conservando los ítems marcados como extra.
 */
export function adaptItemsToClass(
  currentItems: BotiquinItemEntry[],
  targetClass: BotiquinClass | string
): BotiquinItemEntry[] {
  const template = getTemplateItemsForClass(targetClass);
  const used = new Set<number>();

  const mapped: BotiquinItemEntry[] = template.map((tpl) => {
    const matchIdx = findMatchingItemIndex(currentItems, tpl.name, used);
    if (matchIdx >= 0) {
      used.add(matchIdx);
      const prev = currentItems[matchIdx];
      return {
        ...prev,
        row: tpl.row,
        minQty: tpl.minQty,
        name: tpl.name,
        isExtra: false,
      };
    }
    return {
      row: tpl.row,
      minQty: tpl.minQty,
      name: tpl.name,
      actualQty: tpl.minQty,
      status: 'OK',
      expiryDate: '',
      observation: '',
      isExtra: false,
    };
  });

  // Mantener únicamente los ítems que el usuario agregó explícitamente como extra
  let nextRow = template.length + 1;
  currentItems.forEach((it, idx) => {
    if (!used.has(idx) && it.isExtra && (it.name || '').trim()) {
      mapped.push({ ...it, row: nextRow++, isExtra: true });
    }
  });

  return mapped;
}

// =============================================================================
// UTILIDADES DE FORMATO Y EMPAREJAMIENTO
// =============================================================================

function normalizeText(value?: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isSameItemConcept(aNorm: string, bNorm: string): boolean {
  if (!aNorm || !bNorm) return false;
  if (aNorm === bNorm) return true;
  // Sinónimo exacto entre 09 A ("Suero Fisiológico 120 ml") y 09 B ("Solución Salina al 0,9% 250 ml")
  const isSaline = (s: string) =>
    s.startsWith('suero fisiologico') || s.startsWith('solucion salina');
  if (isSaline(aNorm) && isSaline(bNorm)) return true;
  // "Fundas Rojas" <-> "Fundas Rojas (paquete)"
  if (aNorm.startsWith('fundas rojas') && bNorm.startsWith('fundas rojas')) {
    return true;
  }
  return false;
}

function findMatchingItemIndex(
  items: BotiquinItemEntry[],
  templateName: string,
  used: Set<number>
): number {
  const tplNorm = normalizeText(templateName);
  // 1) Coincidencia exacta normalizada
  for (let i = 0; i < items.length; i++) {
    if (used.has(i)) continue;
    if (normalizeText(items[i].name) === tplNorm) return i;
  }
  // 2) Sinónimos / prefijos seguros
  for (let i = 0; i < items.length; i++) {
    if (used.has(i)) continue;
    if (isSameItemConcept(normalizeText(items[i].name), tplNorm)) return i;
  }
  return -1;
}

function formatDateDMY(dateStr?: string): string {
  const clean = String(dateStr || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return clean;
}

function evaluateExpiryLocal(
  expiryDate?: string,
  refDateStr?: string
): 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' {
  if (!expiryDate) return 'VALID';
  const ref = refDateStr ? new Date(`${refDateStr}T00:00:00`) : new Date();
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(ref.getTime())) return 'VALID';
  const diffDays = Math.ceil(
    (exp.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays < 0) return 'EXPIRED';
  if (diffDays <= 30) return 'EXPIRING_SOON';
  return 'VALID';
}

function detectImageExt(dataUrl: string): {
  ext: 'png' | 'jpeg';
  jsPdfFmt: 'PNG' | 'JPEG';
} {
  if (
    dataUrl.startsWith('data:image/jpeg') ||
    dataUrl.startsWith('data:image/jpg')
  ) {
    return { ext: 'jpeg', jsPdfFmt: 'JPEG' };
  }
  return { ext: 'png', jsPdfFmt: 'PNG' };
}

function ptToExcelColWidth(pt: number): number {
  const px = (pt * 96) / 72;
  return Math.max(2, Number(((px - 5) / 7).toFixed(2)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function hexToArgb(hex: string): string {
  return `FF${hex.replace('#', '').toUpperCase()}`;
}

function buildObservationText(item: BotiquinItemEntry): string {
  const hasPhysicalNote = /f[ií]sico:/i.test(item.observation || '');
  const qtyNote =
    item.actualQty !== item.minQty && !hasPhysicalNote
      ? `[Físico: ${item.actualQty}] `
      : '';
  return `${qtyNote}${item.observation || ''}`.trim();
}

export interface MatchedBotiquinRow {
  minQty: string | number;
  name: string;
  status: string;
  expiryDate: string;
  observation: string;
  isHighlight: boolean;
  isEmpty: boolean;
}

export function buildMatchedBotiquinRows(
  record: BotiquinInspection,
  spec: BotiquinFormSpec = getBotiquinFormSpec(record)
): MatchedBotiquinRow[] {
  const items = Array.isArray(record.items) ? record.items : [];
  const used = new Set<number>();
  const rows: MatchedBotiquinRow[] = [];

  // 1) Ítems fijos de la plantilla en su orden oficial exacto
  for (const tpl of spec.templateItems) {
    const matchIdx = findMatchingItemIndex(items, tpl.name, used);
    if (matchIdx >= 0) {
      used.add(matchIdx);
      const it = items[matchIdx];
      const expState = evaluateExpiryLocal(it.expiryDate, record.fecha);
      const isHighlight = it.status === 'NO OK' || expState === 'EXPIRED';
      rows.push({
        minQty: tpl.minQty,
        name: tpl.name,
        status: it.status || '',
        expiryDate: formatDateDMY(it.expiryDate),
        observation: buildObservationText(it),
        isHighlight,
        isEmpty: false,
      });
    } else {
      rows.push({
        minQty: tpl.minQty,
        name: tpl.name,
        status: '',
        expiryDate: '',
        observation: '',
        isHighlight: false,
        isEmpty: false,
      });
    }
  }

  // 2) Ítems adicionales/extras que no coinciden con la plantilla
  items.forEach((it, idx) => {
    if (used.has(idx)) return;
    if (!it || (!String(it.name || '').trim() && !String(it.observation || '').trim())) {
      return;
    }
    const expState = evaluateExpiryLocal(it.expiryDate, record.fecha);
    const isHighlight = it.status === 'NO OK' || expState === 'EXPIRED';
    rows.push({
      minQty: it.minQty ?? '',
      name: it.name || '',
      status: it.status || '',
      expiryDate: formatDateDMY(it.expiryDate),
      observation: buildObservationText(it),
      isHighlight,
      isEmpty: false,
    });
  });

  // 3) Completar filas en blanco hasta al menos totalItemRows (25 en 09 A, 31 en 09 B)
  while (rows.length < spec.totalItemRows) {
    rows.push({
      minQty: '',
      name: '',
      status: '',
      expiryDate: '',
      observation: '',
      isHighlight: false,
      isEmpty: true,
    });
  }

  return rows;
}

function buildOutputFilename(
  record: BotiquinInspection,
  spec: BotiquinFormSpec,
  ext: 'pdf' | 'xlsx'
): string {
  const safeCode = sanitizeFilenameToken(spec.docCode);
  const safePlaca = record.registroPlaca
    ? `${sanitizeFilenameToken(record.registroPlaca)}_`
    : '';
  const safeLoc = sanitizeFilenameToken(record.ubicacion || 'Botiquin');
  const safeDate = record.fecha || 'sin_fecha';
  return `${safeCode}_${safePlaca}${safeLoc}_${safeDate}.${ext}`;
}

function formatLocationFor09A(record: BotiquinInspection): string {
  const loc = (record.ubicacion || '').trim();
  const placa = (record.registroPlaca || '').trim();
  if (!placa) return loc;
  if (!loc) return placa;
  if (loc.toLowerCase().includes(placa.toLowerCase())) return loc;
  return `${loc} (${placa})`;
}

// =============================================================================
// COMPUTADOR DE COORDENADAS X PARA CADA COLUMNA
// =============================================================================

function computeColX(spec: BotiquinFormSpec): number[] {
  const xs: number[] = [spec.leftMarginPt];
  for (let i = 0; i < spec.colWidthsPt.length; i++) {
    xs.push(xs[i] + spec.colWidthsPt[i]);
  }
  return xs;
}

// =============================================================================
// GENERADOR PDF EXACTO (jsPDF en pt, A4 Vertical)
// =============================================================================

export async function generateBotiquinExactPdf(
  record: BotiquinInspection
): Promise<void> {
  const { default: jsPDF } = await import('jspdf');
  const spec = getBotiquinFormSpec(record);
  const rows = buildMatchedBotiquinRows(record, spec);
  const pdfBrand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(pdfBrand, true);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const colX = computeColX(spec);
  const cLeft = colX[0];
  const cRight = colX[colX.length - 1];
  const spanX = ([s, e]: [number, number]): [number, number] => [
    colX[s],
    colX[e],
  ];

  // Si hay más filas extra que las 3 en blanco, ajustar altura de fila para caber en 1 hoja A4
  const extraOverflow = Math.max(0, rows.length - spec.totalItemRows);
  const effectiveItemH =
    extraOverflow === 0
      ? spec.rowHeightsPt.item
      : Math.max(
          11.2,
          (spec.totalItemRows * spec.rowHeightsPt.item) / rows.length
        );

  const { hdr1, hdr2, hdr3, meta1, meta2, meta3, spacer, tblHdr, footnote, footerTotal, sigBar } =
    spec.rowHeightsPt;
  const totalHdrH = hdr1 + hdr2 + hdr3;

  const medW = 1.25;
  const thinW = 0.5;
  const [fillR, fillG, fillB] = hexToRgb(spec.headerFillHex);

  let y = spec.topMarginPt;

  // ---------------- BLOQUE 1: ENCABEZADO INSTITUCIONAL (3 FILAS) ----------------
  const [logoL, logoR] = spanX(spec.cols.logo);
  const [titleL, titleR] = spanX(spec.cols.title);
  const [docL, docR] = spanX(spec.cols.docNo);
  const [updLblL, updLblR] = spanX(spec.cols.lastUpdateLabel);
  const [updValL, updValR] = spanX(spec.cols.lastUpdateVal);

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(medW);
  // Caja exterior encabezado
  doc.rect(cLeft, y, spec.totalWidthPt, totalHdrH);
  // División vertical logo | resto
  doc.line(logoR, y, logoR, y + totalHdrH);
  // División horizontal título | filas 2-3
  doc.line(titleL, y + hdr1, titleR, y + hdr1);
  // División vertical Doc No | Actualización / Revisión
  doc.line(docR, y + hdr1, docR, y + totalHdrH);
  // División horizontal fila 2 | fila 3 (solo en columnas derecha)
  doc.line(updLblL, y + hdr1 + hdr2, cRight, y + hdr1 + hdr2);
  // División vertical Última Actualización | Fecha
  doc.line(updValL, y + hdr1, updValL, y + totalHdrH);

  // Logo PECS preservando proporción dentro de la caja
  if (logoUrl) {
    try {
      const { jsPdfFmt } = detectImageExt(logoUrl);
      const boxW = logoR - logoL - 12;
      const boxH = totalHdrH - 8;
      // Proporción aproximada del logo PECS (ancho / alto ≈ 3.15)
      let imgW = boxW;
      let imgH = imgW / 3.15;
      if (imgH > boxH) {
        imgH = boxH;
        imgW = imgH * 3.15;
      }
      const imgX = logoL + (logoR - logoL - imgW) / 2;
      const imgY = y + (totalHdrH - imgH) / 2;
      doc.addImage(logoUrl, jsPdfFmt, imgX, imgY, imgW, imgH);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(pdfBrand.companyName || 'PECS', (logoL + logoR) / 2, y + totalHdrH / 2 + 4, {
        align: 'center',
      });
    }
  }

  // Título
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.2);
  doc.text(spec.title, (titleL + titleR) / 2, y + hdr1 / 2 + 4.2, {
    align: 'center',
  });

  // Documento No. + código exacto (09 A o 09 B)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  doc.text('Documento No.', (docL + docR) / 2, y + hdr1 + hdr2 / 2 + 3, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.7);
  doc.text(
    spec.docCode,
    (docL + docR) / 2,
    y + hdr1 + hdr2 + hdr3 / 2 + 3,
    { align: 'center' }
  );

  // Última Actualización / fecha
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    'Última Actualización:',
    (updLblL + updLblR) / 2,
    y + hdr1 + hdr2 / 2 + 3,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    spec.lastUpdated,
    (updValL + updValR) / 2,
    y + hdr1 + hdr2 / 2 + 3,
    { align: 'center' }
  );

  // Revisión / Página
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(
    `Revisión:    ${spec.revision}`,
    (updLblL + updLblR) / 2,
    y + hdr1 + hdr2 + hdr3 / 2 + 3,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'Página: 1 de 1',
    (updValL + updValR) / 2,
    y + hdr1 + hdr2 + hdr3 / 2 + 3,
    { align: 'center' }
  );

  y += totalHdrH;

  // ---------------- BLOQUE 2: METADATOS ----------------
  const [mLL, mLR] = spanX(spec.cols.metaLeftLabel);
  const [mVL, mVR] = spanX(spec.cols.metaLeftVal);
  const [mRL, mRR] = spanX(spec.cols.metaRightLabel);
  const [mRVL, mRVR] = spanX(spec.cols.metaRightVal);

  const drawMetaLine = (
    label: string,
    val: string,
    lblX: number,
    valL: number,
    valR: number,
    bottomY: number
  ) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.7);
    doc.setTextColor(0, 0, 0);
    doc.text(label, lblX + 1.5, bottomY - 2.6);
    if (val) {
      doc.setFont('helvetica', 'normal');
      const maxW = valR - valL - 6;
      const clipped = (doc.splitTextToSize(val, maxW) as string[])[0] || '';
      doc.text(clipped, (valL + valR) / 2, bottomY - 2.6, { align: 'center' });
    }
    doc.setLineWidth(thinW);
    doc.line(valL, bottomY, valR, bottomY);
  };

  if (spec.variant === '09A') {
    // 3 líneas izquierdas exactas al PDF 09 A
    y += meta1;
    drawMetaLine('Responsable:', record.responsable || '', mLL, mVL, mVR, y);
    y += meta2;
    drawMetaLine(
      'Ubicación botiquín:',
      formatLocationFor09A(record),
      mLL,
      mVL,
      mVR,
      y
    );
    y += meta3;
    drawMetaLine(
      'Fecha inspección:',
      formatDateDMY(record.fecha),
      mLL,
      mVL,
      mVR,
      y
    );
  } else {
    // Grid 2x2 exacto al PDF 09 B
    y += meta1;
    drawMetaLine('Responsable:', record.responsable || '', mLL, mVL, mVR, y);
    drawMetaLine(
      'Fecha inspección:',
      formatDateDMY(record.fecha),
      mRL,
      mRVL,
      mRVR,
      y
    );
    y += meta2;
    drawMetaLine(
      'Ubicación botiquín:',
      record.ubicacion || '',
      mLL,
      mVL,
      mVR,
      y
    );
    drawMetaLine(
      'N° Registro/Placa:',
      (record.registroPlaca || '').trim(),
      mRL,
      mRVL,
      mRVR,
      y
    );
  }

  y += spacer;

  // ---------------- BLOQUE 3: CABECERA DE TABLA ----------------
  const [cantL, cantR] = spanX(spec.cols.cantidad);
  const [contL, contR] = spanX(spec.cols.contenido);
  const [revL, revR] = spanX(spec.cols.revision);
  const [venL, venR] = spanX(spec.cols.vencimiento);
  const [obsL, obsR] = spanX(spec.cols.observacion);

  doc.setFillColor(fillR, fillG, fillB);
  doc.rect(cLeft, y, spec.totalWidthPt, tblHdr, 'F');

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(medW);
  doc.rect(cLeft, y, spec.totalWidthPt, tblHdr);
  doc.line(cantR, y, cantR, y + tblHdr);
  doc.line(contR, y, contR, y + tblHdr);
  doc.line(revR, y, revR, y + tblHdr);
  doc.line(venR, y, venR, y + tblHdr);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.7);
  doc.setTextColor(0, 0, 0);
  const midHdrY = y + tblHdr / 2 + 3.0;
  doc.text('Cantidad', (cantL + cantR) / 2, midHdrY, { align: 'center' });
  doc.text('Contenido', (contL + contR) / 2, midHdrY, { align: 'center' });
  doc.text(['Revisión', 'Mensual *'], (revL + revR) / 2, y + 10.6, {
    align: 'center',
    lineHeightFactor: 1.18,
  });
  doc.text(['Fecha', 'Vencimiento'], (venL + venR) / 2, y + 10.6, {
    align: 'center',
    lineHeightFactor: 1.18,
  });
  doc.text('Observación', (obsL + obsR) / 2, midHdrY, { align: 'center' });

  y += tblHdr;

  // ---------------- BLOQUE 4: FILAS DE ÍTEMS ----------------
  const itemsStartY = y;
  rows.forEach((row) => {
    if (row.isHighlight) {
      doc.setFillColor(254, 226, 226);
      doc.rect(revL, y, obsR - revL, effectiveItemH, 'F');
    }

    // Bordes finos internos
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(thinW);
    doc.line(cLeft, y + effectiveItemH, cRight, y + effectiveItemH);
    doc.line(cantR, y, cantR, y + effectiveItemH);
    doc.line(contR, y, contR, y + effectiveItemH);
    doc.line(revR, y, revR, y + effectiveItemH);
    doc.line(venR, y, venR, y + effectiveItemH);

    // Bordes medios exteriores
    doc.setLineWidth(medW);
    doc.line(cLeft, y, cLeft, y + effectiveItemH);
    doc.line(cRight, y, cRight, y + effectiveItemH);

    if (!row.isEmpty) {
      const textY = y + effectiveItemH / 2 + 2.8;
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.text(String(row.minQty), (cantL + cantR) / 2, textY, {
        align: 'center',
      });

      const nameLines = doc.splitTextToSize(row.name, contR - contL - 6) as string[];
      doc.text(nameLines[0] || '', contL + 3.2, textY);

      if (row.isHighlight) {
        doc.setTextColor(153, 27, 27);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setTextColor(0, 0, 0);
        doc.setFont('helvetica', 'normal');
      }

      doc.setFontSize(7.9);
      doc.text(row.status, (revL + revR) / 2, textY, { align: 'center' });
      doc.setFontSize(7.6);
      doc.text(row.expiryDate, (venL + venR) / 2, textY, { align: 'center' });

      if (row.observation) {
        doc.setFontSize(7.1);
        const obsLines = doc.splitTextToSize(
          row.observation,
          obsR - obsL - 6
        ) as string[];
        doc.text(obsLines[0] || '', obsL + 3.2, textY);
      }
      doc.setTextColor(0, 0, 0);
    }

    y += effectiveItemH;
  });

  // Reforzar borde superior e inferior de la tabla
  doc.setLineWidth(medW);
  doc.line(cLeft, itemsStartY, cRight, itemsStartY);
  doc.line(cLeft, y, cRight, y);

  // ---------------- BLOQUE 5: NOTA NORMATIVA ----------------
  doc.setLineWidth(medW);
  doc.rect(cLeft, y, spec.totalWidthPt, footnote);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(0, 0, 0);
  const noteLines = doc.splitTextToSize(
    spec.footnoteText,
    spec.totalWidthPt - 6
  ) as string[];
  const noteStep = 10.6;
  const noteBlockH = noteLines.length * noteStep;
  doc.text(noteLines, cLeft + 2.5, y + (footnote - noteBlockH) / 2 + 8.0, {
    lineHeightFactor: 1.29,
  });
  y += footnote;

  // ---------------- BLOQUE 6: ESTADO GENERAL Y FIRMA ----------------
  const [fLL, fLR] = spanX(spec.cols.footerLeft);
  const [fRL, fRR] = spanX(spec.cols.footerRight);

  doc.setLineWidth(medW);
  doc.rect(fLL, y, fLR - fLL, footerTotal);
  doc.rect(fRL, y, fRR - fRL, footerTotal);

  // Izquierda: Estado general del botiquín (requiere mantenimiento):
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  const leadBold = 'Estado general del botiquín';
  doc.text(leadBold, fLL + 2.5, y + 10.8);
  const leadW = doc.getTextWidth(leadBold);
  doc.setFont('helvetica', 'normal');
  doc.text(' (requiere mantenimiento):', fLL + 2.5 + leadW, y + 10.8);

  const mantVal = (record.mantenimiento || 'NO').trim();
  const mantX = fLL + 2.5 + leadW + doc.getTextWidth(' (requiere mantenimiento): ');
  if (mantX + 18 < fLR) {
    doc.setFont('helvetica', 'bold');
    doc.text(mantVal, mantX, y + 10.8);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.text(`Mantenimiento: ${mantVal}`, fLL + 2.5, y + 21.5);
  }

  if (record.obsGenerales && record.obsGenerales.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.0);
    const obsGenLines = doc.splitTextToSize(
      record.obsGenerales.trim(),
      fLR - fLL - 6
    ) as string[];
    doc.text(obsGenLines.slice(0, 5), fLL + 2.5, y + 27.5, {
      lineHeightFactor: 1.25,
    });
  }

  // Derecha: Revisado por + firma + barra "Firma"
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.text('Revisado por:', fRL + 2.5, y + 10.8);
  if (record.revisadoPor && record.revisadoPor.trim()) {
    const revLblW = doc.getTextWidth('Revisado por: ');
    doc.setFont('helvetica', 'normal');
    const maxRevW = fRR - (fRL + 2.5 + revLblW) - 4;
    const revLines = doc.splitTextToSize(
      record.revisadoPor.trim(),
      maxRevW
    ) as string[];
    doc.text(revLines[0] || '', fRL + 2.5 + revLblW, y + 10.8);
  }

  const sigLineY = y + footerTotal - sigBar;
  doc.setLineWidth(medW);
  doc.line(fRL, sigLineY, fRR, sigLineY);

  if (record.firmaDataUrl) {
    try {
      const { jsPdfFmt } = detectImageExt(record.firmaDataUrl);
      const sigAreaW = fRR - fRL - 26;
      const sigAreaH = sigLineY - (y + 18) - 4;
      doc.addImage(
        record.firmaDataUrl,
        jsPdfFmt,
        fRL + 13,
        y + 18,
        sigAreaW,
        sigAreaH
      );
    } catch {
      // ignorar firma inválida
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Firma', (fRL + fRR) / 2, sigLineY + sigBar / 2 + 2.8, {
    align: 'center',
  });

  doc.save(buildOutputFilename(record, spec, 'pdf'));
}

// =============================================================================
// GENERADOR EXCEL EXACTO (ExcelJS, medidas exactas en pt, A4 Vertical)
// =============================================================================

export async function generateBotiquinExactExcel(
  record: BotiquinInspection
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;

  const spec = getBotiquinFormSpec(record);
  const rows = buildMatchedBotiquinRows(record, spec);
  const brand = getBrandConfig();
  const logoUrl = getEffectiveLogoDataUrl(brand, true);

  const wb = new ExcelJS.Workbook();
  wb.creator = brand.companyName || 'PECS Ambiente & Sostenibilidad';
  wb.created = new Date();

  const ws = wb.addWorksheet(spec.sheetName, {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      verticalCentered: false,
      margins: {
        left: spec.leftMarginPt / 72,
        right: spec.leftMarginPt / 72,
        top: spec.topMarginPt / 72,
        bottom: 0.28,
        header: 0.15,
        footer: 0.15,
      },
    },
  });

  // Anchos exactos de micro-columnas (ExcelJS 1-indexed)
  ws.columns = spec.colWidthsPt.map((pt) => ({
    width: ptToExcelColWidth(pt),
  }));

  const colCount = spec.colWidthsPt.length;
  const colLetter = (oneBased: number): string =>
    ws.getColumn(oneBased).letter || String.fromCharCode(64 + oneBased);
  const spanRef = (r1: number, r2: number, [s, e]: [number, number]): string =>
    `${colLetter(s + 1)}${r1}:${colLetter(e)}${r2}`;

  const med = { style: 'medium' as const, color: { argb: 'FF000000' } };
  const thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const fontName = 'Century Gothic';
  const hdrFill = {
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: hexToArgb(spec.headerFillHex) },
  };
  const hlFill = {
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: 'FFFEE2E2' },
  };

  // Helper para pintar bordes alrededor de un rectángulo de celdas
  const boxBorders = (
    r1: number,
    r2: number,
    cStart0: number,
    cEnd0: number,
    style: typeof med | typeof thin
  ) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = cStart0 + 1; c <= cEnd0; c++) {
        const cell = ws.getCell(r, c);
        const cur = { ...(cell.border || {}) };
        if (r === r1) cur.top = style;
        if (r === r2) cur.bottom = style;
        if (c === cStart0 + 1) cur.left = style;
        if (c === cEnd0) cur.right = style;
        cell.border = cur;
      }
    }
  };

  // ---------------- FILAS 1..3: ENCABEZADO INSTITUCIONAL ----------------
  ws.getRow(1).height = spec.rowHeightsPt.hdr1;
  ws.getRow(2).height = spec.rowHeightsPt.hdr2;
  ws.getRow(3).height = spec.rowHeightsPt.hdr3;

  ws.mergeCells(spanRef(1, 3, spec.cols.logo));
  ws.mergeCells(spanRef(1, 1, spec.cols.title));
  ws.mergeCells(spanRef(2, 3, spec.cols.docNo));
  ws.mergeCells(spanRef(2, 2, spec.cols.lastUpdateLabel));
  ws.mergeCells(spanRef(2, 2, spec.cols.lastUpdateVal));
  ws.mergeCells(spanRef(3, 3, spec.cols.lastUpdateLabel));
  ws.mergeCells(spanRef(3, 3, spec.cols.lastUpdateVal));

  // Título
  const titleCell = ws.getCell(1, spec.cols.title[0] + 1);
  titleCell.value = spec.title;
  titleCell.font = { name: fontName, size: 12, bold: true };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // Documento No. + código en 2 líneas centradas dentro de la misma celda combinada
  const docCell = ws.getCell(2, spec.cols.docNo[0] + 1);
  docCell.value = {
    richText: [
      { text: 'Documento No.\n', font: { name: fontName, size: 8.5, bold: true } },
      { text: spec.docCode, font: { name: fontName, size: 8.5, bold: false } },
    ],
  };
  docCell.alignment = {
    vertical: 'middle',
    horizontal: 'center',
    wrapText: true,
  };

  // Última Actualización / fecha
  const updLblCell = ws.getCell(2, spec.cols.lastUpdateLabel[0] + 1);
  updLblCell.value = 'Última Actualización:';
  updLblCell.font = { name: fontName, size: 8, bold: true };
  updLblCell.alignment = { vertical: 'middle', horizontal: 'center' };

  const updValCell = ws.getCell(2, spec.cols.lastUpdateVal[0] + 1);
  updValCell.value = spec.lastUpdated;
  updValCell.font = { name: fontName, size: 8.5 };
  updValCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // Revisión / Página
  const revLblCell = ws.getCell(3, spec.cols.lastUpdateLabel[0] + 1);
  revLblCell.value = `Revisión:    ${spec.revision}`;
  revLblCell.font = { name: fontName, size: 8.5, bold: true };
  revLblCell.alignment = { vertical: 'middle', horizontal: 'center' };

  const pagCell = ws.getCell(3, spec.cols.lastUpdateVal[0] + 1);
  pagCell.value = 'Página: 1 de 1';
  pagCell.font = { name: fontName, size: 8.5 };
  pagCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // Bordes del encabezado
  boxBorders(1, 3, spec.cols.logo[0], spec.cols.logo[1], med);
  boxBorders(1, 1, spec.cols.title[0], spec.cols.title[1], med);
  boxBorders(2, 3, spec.cols.docNo[0], spec.cols.docNo[1], med);
  boxBorders(2, 2, spec.cols.lastUpdateLabel[0], spec.cols.lastUpdateLabel[1], med);
  boxBorders(2, 2, spec.cols.lastUpdateVal[0], spec.cols.lastUpdateVal[1], med);
  boxBorders(3, 3, spec.cols.lastUpdateLabel[0], spec.cols.lastUpdateLabel[1], med);
  boxBorders(3, 3, spec.cols.lastUpdateVal[0], spec.cols.lastUpdateVal[1], med);

  // Logo PECS
  if (logoUrl) {
    try {
      const { ext } = detectImageExt(logoUrl);
      const logoId = wb.addImage({ base64: logoUrl, extension: ext });
      const totalHdrPt =
        spec.rowHeightsPt.hdr1 + spec.rowHeightsPt.hdr2 + spec.rowHeightsPt.hdr3;
      const logoBoxPtW = spec.colWidthsPt
        .slice(spec.cols.logo[0], spec.cols.logo[1])
        .reduce((a, b) => a + b, 0);
      const maxPxW = ((logoBoxPtW - 14) * 96) / 72;
      const maxPxH = ((totalHdrPt - 8) * 96) / 72;
      let pxW = maxPxW;
      let pxH = pxW / 3.15;
      if (pxH > maxPxH) {
        pxH = maxPxH;
        pxW = pxH * 3.15;
      }
      ws.addImage(logoId, {
        tl: { col: 0.16, row: spec.variant === '09B' ? 0.25 : 0.22 },
        ext: { width: Math.round(pxW), height: Math.round(pxH) },
      });
    } catch {
      // ignorar si el logo no es compatible
    }
  }

  // ---------------- BLOQUE DE METADATOS ----------------
  let rCursor = 4;

  const setMetaPair = (
    rowIdx: number,
    heightPt: number,
    lblSpan: [number, number],
    valSpan: [number, number],
    label: string,
    val: string
  ) => {
    ws.getRow(rowIdx).height = heightPt;
    ws.mergeCells(spanRef(rowIdx, rowIdx, lblSpan));
    ws.mergeCells(spanRef(rowIdx, rowIdx, valSpan));

    const lCell = ws.getCell(rowIdx, lblSpan[0] + 1);
    lCell.value = label;
    lCell.font = { name: fontName, size: 8.5 };
    lCell.alignment = { vertical: 'bottom', horizontal: 'left' };

    const vCell = ws.getCell(rowIdx, valSpan[0] + 1);
    vCell.value = val;
    vCell.font = { name: fontName, size: 8.5 };
    vCell.alignment = {
      vertical: 'bottom',
      horizontal: 'center',
      shrinkToFit: true,
    };

    for (let c = valSpan[0] + 1; c <= valSpan[1]; c++) {
      ws.getCell(rowIdx, c).border = { bottom: thin };
    }
  };

  if (spec.variant === '09A') {
    setMetaPair(
      rCursor++,
      spec.rowHeightsPt.meta1,
      spec.cols.metaLeftLabel,
      spec.cols.metaLeftVal,
      'Responsable:',
      record.responsable || ''
    );
    setMetaPair(
      rCursor++,
      spec.rowHeightsPt.meta2,
      spec.cols.metaLeftLabel,
      spec.cols.metaLeftVal,
      'Ubicación botiquín:',
      formatLocationFor09A(record)
    );
    setMetaPair(
      rCursor++,
      spec.rowHeightsPt.meta3,
      spec.cols.metaLeftLabel,
      spec.cols.metaLeftVal,
      'Fecha inspección:',
      formatDateDMY(record.fecha)
    );
  } else {
    setMetaPair(
      rCursor,
      spec.rowHeightsPt.meta1,
      spec.cols.metaLeftLabel,
      spec.cols.metaLeftVal,
      'Responsable:',
      record.responsable || ''
    );
    setMetaPair(
      rCursor,
      spec.rowHeightsPt.meta1,
      spec.cols.metaRightLabel,
      spec.cols.metaRightVal,
      'Fecha inspección:',
      formatDateDMY(record.fecha)
    );
    rCursor++;
    setMetaPair(
      rCursor,
      spec.rowHeightsPt.meta2,
      spec.cols.metaLeftLabel,
      spec.cols.metaLeftVal,
      'Ubicación botiquín:',
      record.ubicacion || ''
    );
    setMetaPair(
      rCursor,
      spec.rowHeightsPt.meta2,
      spec.cols.metaRightLabel,
      spec.cols.metaRightVal,
      'N° Registro/Placa:',
      (record.registroPlaca || '').trim()
    );
    rCursor++;
  }

  // Fila separadora exacta
  ws.getRow(rCursor).height = spec.rowHeightsPt.spacer;
  rCursor++;

  // ---------------- CABECERA DE TABLA ----------------
  const tblHdrRow = rCursor;
  ws.getRow(tblHdrRow).height = spec.rowHeightsPt.tblHdr;

  const colDefs: Array<{
    span: [number, number];
    label: string;
    wrap?: boolean;
  }> = [
    { span: spec.cols.cantidad, label: 'Cantidad' },
    { span: spec.cols.contenido, label: 'Contenido' },
    { span: spec.cols.revision, label: 'Revisión\nMensual *', wrap: true },
    { span: spec.cols.vencimiento, label: 'Fecha\nVencimiento', wrap: true },
    { span: spec.cols.observacion, label: 'Observación' },
  ];

  for (const def of colDefs) {
    if (def.span[1] - def.span[0] > 1) {
      ws.mergeCells(spanRef(tblHdrRow, tblHdrRow, def.span));
    }
    const cell = ws.getCell(tblHdrRow, def.span[0] + 1);
    cell.value = def.label;
    cell.font = { name: fontName, size: 8.5, bold: true };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: Boolean(def.wrap),
    };
    for (let c = def.span[0] + 1; c <= def.span[1]; c++) {
      ws.getCell(tblHdrRow, c).fill = hdrFill;
    }
    boxBorders(tblHdrRow, tblHdrRow, def.span[0], def.span[1], med);
  }
  rCursor++;

  // ---------------- FILAS DE ÍTEMS ----------------
  const firstItemRow = rCursor;
  rows.forEach((row, idx) => {
    const r = rCursor + idx;
    const isFirst = idx === 0;
    const isLast = idx === rows.length - 1;
    ws.getRow(r).height = spec.rowHeightsPt.item;

    ws.mergeCells(spanRef(r, r, spec.cols.contenido));
    ws.mergeCells(spanRef(r, r, spec.cols.observacion));

    const cCant = ws.getCell(r, spec.cols.cantidad[0] + 1);
    cCant.value = row.isEmpty ? '' : row.minQty;
    cCant.font = { name: fontName, size: 8.5 };
    cCant.alignment = { vertical: 'middle', horizontal: 'center' };

    const cCont = ws.getCell(r, spec.cols.contenido[0] + 1);
    cCont.value = row.name;
    cCont.font = { name: fontName, size: 8.5 };
    cCont.alignment = {
      vertical: 'middle',
      horizontal: 'left',
      shrinkToFit: true,
    };

    const cRev = ws.getCell(r, spec.cols.revision[0] + 1);
    cRev.value = row.status;
    cRev.font = {
      name: fontName,
      size: 8,
      bold: row.isHighlight,
      color: row.isHighlight ? { argb: 'FF991B1B' } : { argb: 'FF000000' },
    };
    cRev.alignment = { vertical: 'middle', horizontal: 'center' };

    const cVen = ws.getCell(r, spec.cols.vencimiento[0] + 1);
    cVen.value = row.expiryDate;
    cVen.font = {
      name: fontName,
      size: 7.5,
      bold: row.isHighlight,
      color: row.isHighlight ? { argb: 'FF991B1B' } : { argb: 'FF000000' },
    };
    cVen.alignment = { vertical: 'middle', horizontal: 'center' };

    const cObs = ws.getCell(r, spec.cols.observacion[0] + 1);
    cObs.value = row.observation;
    cObs.font = {
      name: fontName,
      size: 7.5,
      bold: row.isHighlight,
      color: row.isHighlight ? { argb: 'FF991B1B' } : { argb: 'FF000000' },
    };
    cObs.alignment = {
      vertical: 'middle',
      horizontal: 'left',
      shrinkToFit: true,
    };

    if (row.isHighlight) {
      for (let c = spec.cols.revision[0] + 1; c <= colCount; c++) {
        ws.getCell(r, c).fill = hlFill;
      }
    }

    // Bordes finos internos, medios exteriores y borde superior/inferior de tabla
    const topStyle = isFirst ? med : thin;
    const botStyle = isLast ? med : thin;
    for (let c = 1; c <= colCount; c++) {
      const cell = ws.getCell(r, c);
      cell.border = {
        top: topStyle,
        bottom: botStyle,
        left: c === 1 ? med : thin,
        right: c === colCount ? med : thin,
      };
    }
    // Restablecer bordes internos limpios dentro de celdas combinadas
    for (let c = spec.cols.contenido[0] + 1; c <= spec.cols.contenido[1]; c++) {
      const cell = ws.getCell(r, c);
      cell.border = {
        top: topStyle,
        bottom: botStyle,
        left: c === spec.cols.contenido[0] + 1 ? thin : undefined,
        right: c === spec.cols.contenido[1] ? thin : undefined,
      };
    }
    for (let c = spec.cols.observacion[0] + 1; c <= spec.cols.observacion[1]; c++) {
      const cell = ws.getCell(r, c);
      cell.border = {
        top: topStyle,
        bottom: botStyle,
        left: c === spec.cols.observacion[0] + 1 ? thin : undefined,
        right: c === spec.cols.observacion[1] ? med : undefined,
      };
    }
  });
  rCursor = firstItemRow + rows.length;

  // ---------------- FILA NOTA NORMATIVA ----------------
  const noteRow = rCursor;
  ws.getRow(noteRow).height = spec.rowHeightsPt.footnote;
  ws.mergeCells(spanRef(noteRow, noteRow, [0, colCount]));
  const noteCell = ws.getCell(noteRow, 1);
  noteCell.value = spec.footnoteText;
  noteCell.font = { name: fontName, size: 8 };
  noteCell.alignment = {
    vertical: 'middle',
    horizontal: 'left',
    wrapText: true,
  };
  boxBorders(noteRow, noteRow, 0, colCount, med);
  rCursor++;

  // ---------------- BLOQUE FINAL: ESTADO GENERAL Y FIRMA ----------------
  const footTop = rCursor;
  const footBot = rCursor + 1;
  ws.getRow(footTop).height =
    spec.rowHeightsPt.footerTotal - spec.rowHeightsPt.sigBar;
  ws.getRow(footBot).height = spec.rowHeightsPt.sigBar;

  ws.mergeCells(spanRef(footTop, footBot, spec.cols.footerLeft));
  ws.mergeCells(spanRef(footTop, footTop, spec.cols.footerRight));
  ws.mergeCells(spanRef(footBot, footBot, spec.cols.footerRight));

  const mantVal = (record.mantenimiento || 'NO').trim();
  const obsGen = (record.obsGenerales || '').trim();
  const leftFootCell = ws.getCell(footTop, spec.cols.footerLeft[0] + 1);
  leftFootCell.value = {
    richText: [
      {
        text: 'Estado general del botiquín',
        font: { name: fontName, size: 8.5, bold: true },
      },
      {
        text: ` (requiere mantenimiento): `,
        font: { name: fontName, size: 8.5 },
      },
      {
        text: mantVal,
        font: { name: fontName, size: 8.5, bold: true },
      },
      ...(obsGen
        ? [{ text: `\n\n${obsGen}`, font: { name: fontName, size: 8.2 } }]
        : []),
    ],
  };
  leftFootCell.alignment = {
    vertical: 'top',
    horizontal: 'left',
    wrapText: true,
  };

  const rightFootCell = ws.getCell(footTop, spec.cols.footerRight[0] + 1);
  rightFootCell.value = {
    richText: [
      { text: 'Revisado por: ', font: { name: fontName, size: 8.5, bold: true } },
      {
        text: (record.revisadoPor || '').trim(),
        font: { name: fontName, size: 8.5 },
      },
    ],
  };
  rightFootCell.alignment = {
    vertical: 'top',
    horizontal: 'left',
    wrapText: true,
  };

  const sigCell = ws.getCell(footBot, spec.cols.footerRight[0] + 1);
  sigCell.value = 'Firma';
  sigCell.font = { name: fontName, size: 8.5, bold: true };
  sigCell.alignment = { vertical: 'middle', horizontal: 'center' };

  boxBorders(footTop, footBot, spec.cols.footerLeft[0], spec.cols.footerLeft[1], med);
  boxBorders(footTop, footTop, spec.cols.footerRight[0], spec.cols.footerRight[1], med);
  boxBorders(footBot, footBot, spec.cols.footerRight[0], spec.cols.footerRight[1], med);

  if (record.firmaDataUrl) {
    try {
      const { ext } = detectImageExt(record.firmaDataUrl);
      const sigId = wb.addImage({ base64: record.firmaDataUrl, extension: ext });
      const rightStartCol = spec.cols.footerRight[0];
      ws.addImage(sigId, {
        tl: { col: rightStartCol + 0.35, row: footTop - 1 + 0.25 },
        ext: { width: 175, height: 54 },
      });
    } catch {
      // ignorar firma inválida
    }
  }

  ws.pageSetup.printArea = `A1:${colLetter(colCount)}${footBot}`;

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildOutputFilename(record, spec, 'xlsx');
  a.click();
  URL.revokeObjectURL(url);
}
