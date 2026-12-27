import { EMBEDDED_LOGO_B64 } from '../data/botiquinesLogo';
import type {
  ComplianceChecklistItem,
  ComplianceChoice,
  ComplianceInspectionRecord,
} from '../types/sso';
import {
  getEffectiveLogoDataUrl,
  sanitizeFilenameToken,
} from './brandingConfig';

// =============================================================================
// FORMATOS OFICIALES EXACTOS (ambos con color de banda #B4C6E7):
//   1) PECS-RE-SSA-28 — Inspección de cocina y comedor (Rev. 02 · 16-jul-24)
//      A4 portrait 595.32 x 841.92 pt | 2 páginas | 52 ítems (1–7, 9–53)
//   2) PECS-RE-SSA-27 — Inspección de Campamento (Rev. 04 · 27-abr-26)
//      Letter portrait 612 x 792 pt | 1 página | 44 ítems (1–44)
// Generación 100% local en navegador (0 lecturas / escrituras en Firebase).
// =============================================================================

export const COMPLIANCE_BANNER_HEX = '#B4C6E7';
export const COMPLIANCE_BANNER_ARGB = 'FFB4C6E7';

export interface ComplianceTemplateItem {
  item: number;
  aspect: string;
  section: string;
  subsection?: string;
  page?: 1 | 2;
}

// ---------- PECS-RE-SSA-28: INSPECCIÓN DE COCINA Y COMEDOR (EXACTO PDF) ----------
export const KITCHEN_TEMPLATE_ITEMS: readonly ComplianceTemplateItem[] = [
  // Página 1 — Higiene del personal (1–7)
  { item: 1, page: 1, section: 'Higiene del personal', aspect: 'El uniforme se encuentra completo y limpio, además de calzado cerrado' },
  { item: 2, page: 1, section: 'Higiene del personal', aspect: 'El cabello se encuentra recogido y usa correctamente el gorro' },
  { item: 3, page: 1, section: 'Higiene del personal', aspect: 'Las manos estan libres de anillos, relojes y pulseras, con uñas cortas, limpias y sin esmalte' },
  { item: 4, page: 1, section: 'Higiene del personal', aspect: 'Las manos del personal que manipula los alimentos, estan sin heridas, cortes y hongos' },
  { item: 5, page: 1, section: 'Higiene del personal', aspect: 'Usa delantal y guantes para tareas específicas' },
  { item: 6, page: 1, section: 'Higiene del personal', aspect: 'El personal cuenta con carnet de vacunación actualizada' },
  { item: 7, page: 1, section: 'Higiene del personal', aspect: 'El personal presenta algún síntoma de enfermedad contagiosa' },
  // Página 1 — Área de cocina / Instalaciones y servicios (9–24, conserva numeración oficial)
  { item: 9, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'El área de cocina se encuentra limpia y organizada' },
  { item: 10, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'El dispensador de jabón y papel toalla se encuentran en buenas condiciones' },
  { item: 11, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Mesones limpios y desinfectados' },
  { item: 12, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Las paredes, pisos y techo se encuentran limpios y en buen estado' },
  { item: 13, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'El sistema de iluminación es suficiente y está en buenas condiciones' },
  { item: 14, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Los ventiladores se encuentran funcionales y limpios' },
  { item: 15, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Las instalaciones eléctricas (tomas, interruptores y cableado) se encuentran en buen estado' },
  { item: 16, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Las conexiones de gas no presentan fugas y están en buen estado' },
  { item: 17, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Cuenta con abundante agua potable para la preparación de alimentos' },
  { item: 18, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Los basureros se encuentran debidamente rotulados y en buen estado, alejados de la preparación de los alimentos' },
  { item: 19, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'El sistema de tuberías y drenajes se encuentran limpios y en buen estado' },
  { item: 20, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'La señalética de seguridad se encuentra visible y en buen estado' },
  { item: 21, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Los medios de extinción de incendios están visibles, accesibles y operativos' },
  { item: 22, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'El botiquín de primeros auxilios se encuentra visible y con los insumos necesarios para atender una emergencia' },
  { item: 23, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'El almacenamiento de utensilios de aseo y productos químicos esta limpio, ordenado y etiquetado' },
  { item: 24, page: 1, section: 'Área de cocina', subsection: 'Instalaciones y servicios', aspect: 'Cuenta con un registro de limpieza y control de plagas' },
  // Página 1 — Área de cocina / Equipos y Enseres (25–27)
  { item: 25, page: 1, section: 'Área de cocina', subsection: 'Equipos y Enseres', aspect: 'La cocina y horno industrial se encuentran limpios, funcionando y en buen estado' },
  { item: 26, page: 1, section: 'Área de cocina', subsection: 'Equipos y Enseres', aspect: 'Los refrigeradores y congeladores se encuentran limpios, organizados, funcionando y en buen estado' },
  { item: 27, page: 1, section: 'Área de cocina', subsection: 'Equipos y Enseres', aspect: 'Los utensilios para preparar y cocinar los alimentos se encuentran en buen estado' },
  // Página 1 — Área de cocina / Almacenamiento y conservación de los alimentos (28–31)
  { item: 28, page: 1, section: 'Área de cocina', subsection: 'Almacenamiento y conservación de los alimentos', aspect: 'Los alimentos se encuentran en condiciones de conservación requeridas (refrigeración, congelación y medio ambiente)' },
  { item: 29, page: 1, section: 'Área de cocina', subsection: 'Almacenamiento y conservación de los alimentos', aspect: 'Los alimentos crudos y cocinados se encuentran separados en el área de refrigeración' },
  { item: 30, page: 1, section: 'Área de cocina', subsection: 'Almacenamiento y conservación de los alimentos', aspect: 'Los productos alimenticios se encuentran fechados y debidamente etiquetados' },
  { item: 31, page: 1, section: 'Área de cocina', subsection: 'Almacenamiento y conservación de los alimentos', aspect: 'Las estanterías y anaqueles para el almacenamiento de los productos estan identificados, ventilados, limpios y organizados, separados 15 cm del suelo' },
  // Página 2 — Área de comedor campamento (32–41)
  { item: 32, page: 2, section: 'Área de comedor campamento', aspect: 'El área del comedor se encuentra limpia y organizada' },
  { item: 33, page: 2, section: 'Área de comedor campamento', aspect: 'El sistema de iluminación es suficiente y está en buenas condiciones' },
  { item: 34, page: 2, section: 'Área de comedor campamento', aspect: 'Los ventiladores se encuentran funcionales y limpios' },
  { item: 35, page: 2, section: 'Área de comedor campamento', aspect: 'Los basureros se encuentran debidamente rotulados y en buen estado' },
  { item: 36, page: 2, section: 'Área de comedor campamento', aspect: 'Los lavamanos se encuentran limpios y en buen estado' },
  { item: 37, page: 2, section: 'Área de comedor campamento', aspect: 'El dispensador de jabón se encuentra en buenas condiciones' },
  { item: 38, page: 2, section: 'Área de comedor campamento', aspect: 'Las mesas y sillas se encuentran en buen estado' },
  { item: 39, page: 2, section: 'Área de comedor campamento', aspect: 'Las paredes, pisos y techo se encuentran en buen estado' },
  { item: 40, page: 2, section: 'Área de comedor campamento', aspect: 'El dispensador y botellón de agua se encuentra limpio y en buen estado' },
  { item: 41, page: 2, section: 'Área de comedor campamento', aspect: 'Las áreas aledañas al comedor se encuentran limpias sin desechos y maleza' },
  // Página 2 — Área de comedor CSI-LP (42–53)
  { item: 42, page: 2, section: 'Área de comedor CSI-LP', aspect: 'El área de comedor se encuentra limpia y organizada' },
  { item: 43, page: 2, section: 'Área de comedor CSI-LP', aspect: 'La iluminación es adecuada' },
  { item: 44, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Los ventiladores se encuentran funcionales y limpios' },
  { item: 45, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Los enseres de cocina se encuentran limpios y en buen estado' },
  { item: 46, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Los basureros se encuentran debidamente rotulados y en buen estado' },
  { item: 47, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Los lavamanos se encuentran limpios y en buen estado' },
  { item: 48, page: 2, section: 'Área de comedor CSI-LP', aspect: 'El dispensador de jabón y gel se encuentran en buenas condiciones' },
  { item: 49, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Las mesas y sillas se encuentran en buen estado' },
  { item: 50, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Las paredes, piso y techo se encuentran en buen estado' },
  { item: 51, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Las puertas y ventanas se encuentran en buen estado' },
  { item: 52, page: 2, section: 'Área de comedor CSI-LP', aspect: 'El dispensador y botellón de agua se encuentra limpio y en buen estado' },
  { item: 53, page: 2, section: 'Área de comedor CSI-LP', aspect: 'Las áreas aledañas al comedor se encuentran limpias sin desechos y maleza' },
];

// ---------- PECS-RE-SSA-27: INSPECCIÓN DE CAMPAMENTO (EXACTO PDF) ----------
export const CAMP_TEMPLATE_ITEMS: readonly ComplianceTemplateItem[] = [
  // Área del campamento (1–7)
  { item: 1, page: 1, section: 'Área del campamento', aspect: 'Orden y limpieza de áreas aledañas al campamento' },
  { item: 2, page: 1, section: 'Área del campamento', aspect: 'Reflectores y lámparas funcionales' },
  { item: 3, page: 1, section: 'Área del campamento', aspect: 'Contenedores de desechos identificados, cubiertos, con cubeto y en buen estado' },
  { item: 4, page: 1, section: 'Área del campamento', aspect: 'Áreas recreativas ordenadas, limpias y en buen estado' },
  { item: 5, page: 1, section: 'Área del campamento', aspect: 'Registro de fumigación actualizado y control de plagas vigente' },
  { item: 6, page: 1, section: 'Área del campamento', aspect: 'Cumple con todas las señaléticas de seguridad y se encuentran en buen estado' },
  { item: 7, page: 1, section: 'Área del campamento', aspect: 'Garita de seguridad ordenada, iluminada, ventilada y limpia' },
  // Dormitorios (8–22)
  { item: 8, page: 1, section: 'Dormitorios', aspect: 'Orden y limpieza en los dormitorios' },
  { item: 9, page: 1, section: 'Dormitorios', aspect: 'Inmobiliario (camas, colchón y armarios) en buen estado' },
  { item: 10, page: 1, section: 'Dormitorios', aspect: 'Sábanas, cobijas y toallas se encuentran limpias y en buen estado' },
  { item: 11, page: 1, section: 'Dormitorios', aspect: 'Cortinas o persianas limpias y funcionales' },
  { item: 12, page: 1, section: 'Dormitorios', aspect: 'Los medios de extinción de incendios están visibles, accesibles y operativos' },
  { item: 13, page: 1, section: 'Dormitorios', aspect: 'Instalaciones eléctricas en buen estado' },
  { item: 14, page: 1, section: 'Dormitorios', aspect: 'Orden, limpieza y desinfección del área del baño' },
  { item: 15, page: 1, section: 'Dormitorios', aspect: 'Baños, duchas y lavabos en buen estado' },
  { item: 16, page: 1, section: 'Dormitorios', aspect: 'Fuente abundante de agua potable' },
  { item: 17, page: 1, section: 'Dormitorios', aspect: 'Los sistemas de iluminación son suficientes y se encuentran en buen estado' },
  { item: 18, page: 1, section: 'Dormitorios', aspect: 'Ventilación adecuada y aires acondicionados en buen estado y funcionando' },
  { item: 19, page: 1, section: 'Dormitorios', aspect: 'Puertas y ventanas en buen estado' },
  { item: 20, page: 1, section: 'Dormitorios', aspect: 'La pared de los dormitorios se encuentran en buen estado (sin humedad, hongos, etc.)' },
  { item: 21, page: 1, section: 'Dormitorios', aspect: 'El techo de los dormitorios se encuentran en buen estado' },
  { item: 22, page: 1, section: 'Dormitorios', aspect: 'El piso de los dormitorios se encuentran limpios y en buen estado' },
  // Área de lavandería (23–33)
  { item: 23, page: 1, section: 'Área de lavandería', aspect: 'Orden y Limpieza del área' },
  { item: 24, page: 1, section: 'Área de lavandería', aspect: 'Reservorio de agua limpio y en buen estado' },
  { item: 25, page: 1, section: 'Área de lavandería', aspect: 'Lavadoras y secadoras funcionales y en buen estado' },
  { item: 26, page: 1, section: 'Área de lavandería', aspect: 'Uniformes limpios y uso correcto de EPP' },
  { item: 27, page: 1, section: 'Área de lavandería', aspect: 'Registro de mantenimiento preventivo al día' },
  { item: 28, page: 1, section: 'Área de lavandería', aspect: 'Llaves y conexiones de agua en buen estado' },
  { item: 29, page: 1, section: 'Área de lavandería', aspect: 'Las conexiones de gas no presentan fuga y están en buen estado' },
  { item: 30, page: 1, section: 'Área de lavandería', aspect: 'El área de almacenamiento de productos químicos, esta limpio, ordenado, identificado y etiquetado' },
  { item: 31, page: 1, section: 'Área de lavandería', aspect: 'Tableros eléctricos señalizados y sin cables expuestos' },
  { item: 32, page: 1, section: 'Área de lavandería', aspect: 'Cumple con señalética de seguridad' },
  { item: 33, page: 1, section: 'Área de lavandería', aspect: 'Los medios de extinción de incendios están visibles, accesibles y operativos' },
  // Planta envasadora de agua (34–44)
  { item: 34, page: 1, section: 'Planta envasadora de agua', aspect: 'Orden y limpieza del área' },
  { item: 35, page: 1, section: 'Planta envasadora de agua', aspect: 'Iluminación y ventilación adecuada' },
  { item: 36, page: 1, section: 'Planta envasadora de agua', aspect: 'Conexiones eléctricas en buen estado' },
  { item: 37, page: 1, section: 'Planta envasadora de agua', aspect: 'Certificado de calidad de agua vigente' },
  { item: 38, page: 1, section: 'Planta envasadora de agua', aspect: 'Tanques almacenadores de agua limpios y en buen estado' },
  { item: 39, page: 1, section: 'Planta envasadora de agua', aspect: 'Botellones de agua en buen estado' },
  { item: 40, page: 1, section: 'Planta envasadora de agua', aspect: 'Utensilios de limpieza de bidones en buen estado' },
  { item: 41, page: 1, section: 'Planta envasadora de agua', aspect: 'Personal cuenta con EPP adecuado para el proceso de envasado de agua' },
  { item: 42, page: 1, section: 'Planta envasadora de agua', aspect: 'Equipos de tratamiento de agua, funcionales y en buen estado' },
  { item: 43, page: 1, section: 'Planta envasadora de agua', aspect: 'Condiciones estructurales en buen estado' },
  { item: 44, page: 1, section: 'Planta envasadora de agua', aspect: 'Cumple con señalética de seguridad' },
];

export interface ComplianceFormMeta {
  code: 'PECS-RE-SSA-28' | 'PECS-RE-SSA-27';
  title: string;
  shortTitle: string;
  revision: string;
  lastUpdated: string;
  docLabel: string;
  sigLabels: [string, string, string]; // [Medico, SSA, Area]
  template: readonly ComplianceTemplateItem[];
}

export const COMPLIANCE_FORM_META: Record<
  'PECS-RE-SSA-28' | 'PECS-RE-SSA-27',
  ComplianceFormMeta
> = {
  'PECS-RE-SSA-28': {
    code: 'PECS-RE-SSA-28',
    title: 'Inspección de cocina y comedor',
    shortTitle: 'Cocina y Comedor',
    revision: '02',
    lastUpdated: '16-jul-24',
    docLabel: 'Documentos No.',
    sigLabels: [
      'Responsable Médico',
      'Responsable SSA',
      'Responsable Cocina-Comedor',
    ],
    template: KITCHEN_TEMPLATE_ITEMS,
  },
  'PECS-RE-SSA-27': {
    code: 'PECS-RE-SSA-27',
    title: 'Inspección de Campamento',
    shortTitle: 'Campamento',
    revision: '04',
    lastUpdated: '27-abr-26',
    docLabel: 'Documentos No.',
    sigLabels: [
      'DEPARTAMENTO MÉDICO',
      'DEPARTAMENTO SSA',
      'RESPONSABLE CAMPAMENTO',
    ],
    template: CAMP_TEMPLATE_ITEMS,
  },
};

export function createEmptyComplianceItems(
  code: 'PECS-RE-SSA-28' | 'PECS-RE-SSA-27'
): ComplianceChecklistItem[] {
  return COMPLIANCE_FORM_META[code].template.map((t) => ({
    item: t.item,
    aspect: t.aspect,
    section: t.section,
    subsection: t.subsection,
    status: '' as ComplianceChoice,
    observation: '',
  }));
}

export function computeComplianceStats(items: ComplianceChecklistItem[]): {
  c: number;
  nc: number;
  na: number;
  pending: number;
  applicable: number;
  pct: number;
} {
  let c = 0;
  let nc = 0;
  let na = 0;
  let pending = 0;
  items.forEach((it) => {
    if (it.status === 'C') c++;
    else if (it.status === 'NC') nc++;
    else if (it.status === 'NA') na++;
    else pending++;
  });
  const applicable = c + nc;
  const pct = applicable > 0 ? Math.round((c / applicable) * 100) : 0;
  return { c, nc, na, pending, applicable, pct };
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

function formatDateDisplay(raw?: string): string {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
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
// PDF EXACTO: PECS-RE-SSA-28 (COCINA Y COMEDOR — 2 PÁGINAS A4 PORTRAIT)
// =============================================================================
export async function generateKitchenInspectionPdf(
  rec: ComplianceInspectionRecord
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const meta = COMPLIANCE_FORM_META['PECS-RE-SSA-28'];

  const L = 28.0;
  const W = 541.2;
  const R = L + W;
  const colW = [21.6, 229.2, 24.5, 24.5, 24.5, 216.9];
  const colX = [L];
  for (let i = 0; i < colW.length; i++) colX.push(colX[i] + colW[i]);

  const thick = 1.4;
  const thin = 0.65;
  const bannerRgb: [number, number, number] = [180, 198, 231]; // #B4C6E7

  const drawBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    lw = thin,
    fill?: [number, number, number]
  ) => {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(lw);
    if (fill) {
      doc.setFillColor(fill[0], fill[1], fill[2]);
      doc.rect(x, y, w, h, 'FD');
    } else {
      doc.rect(x, y, w, h, 'S');
    }
  };

  // ---------------- PÁGINA 1: ENCABEZADO + META + ÍTEMS 1–31 ----------------
  let y = 26.2;
  const hdrH = 49.3;
  const logoW = 136.2;
  const docNoW = 114.6;
  const rightW = W - logoW - docNoW; // 290.4
  const rMetaHalf = rightW / 2;

  drawBox(L, y, W, hdrH, thick);
  drawBox(L, y, logoW, hdrH, thick);
  try {
    const logo = getLogoDataUrl();
    doc.addImage(
      logo,
      logo.includes('image/jpeg') ? 'JPEG' : 'PNG',
      L + 10,
      y + 7.5,
      logoW - 20,
      34,
      undefined,
      'FAST'
    );
  } catch {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('PECS', L + logoW / 2, y + 28, { align: 'center' });
  }

  // Title bar
  drawBox(L + logoW, y, W - logoW, 20.0, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.0);
  doc.text(meta.title, L + logoW + (W - logoW) / 2, y + 13.8, { align: 'center' });

  // Doc No
  drawBox(L + logoW, y + 20.0, docNoW, hdrH - 20.0, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text(meta.docLabel, L + logoW + docNoW / 2, y + 31.0, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(meta.code, L + logoW + docNoW / 2, y + 41.5, { align: 'center' });

  // Meta right grid
  const rmX = L + logoW + docNoW;
  const rmH = (hdrH - 20.0) / 2;
  drawBox(rmX, y + 20.0, rMetaHalf, rmH, thick);
  drawBox(rmX + rMetaHalf, y + 20.0, rMetaHalf, rmH, thick);
  drawBox(rmX, y + 20.0 + rmH, rMetaHalf, rmH, thick);
  drawBox(rmX + rMetaHalf, y + 20.0 + rmH, rMetaHalf, rmH, thick);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.text('Última Actualización:', rmX + rMetaHalf / 2, y + 20.0 + rmH / 2 + 2.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(meta.lastUpdated, rmX + rMetaHalf + rMetaHalf / 2, y + 20.0 + rmH / 2 + 2.5, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(`Revisión: ${meta.revision}`, rmX + rMetaHalf / 2, y + 20.0 + rmH + rmH / 2 + 2.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text('Página 1 de 1', rmX + rMetaHalf + rMetaHalf / 2, y + 20.0 + rmH + rmH / 2 + 2.5, { align: 'center' });

  // Meta rows
  y += hdrH;
  drawBox(L, y, W, 18.4, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text(`Responsable:`, L + 4, y + 12.0);
  doc.setFont('helvetica', 'normal');
  doc.text(rec.responsable || '', L + 58, y + 12.0);
  y += 18.4;

  const m1W = 250.8;
  const m2W = 131.1;
  const m3W = W - m1W - m2W;
  drawBox(L, y, m1W, 13.8, thick);
  drawBox(L + m1W, y, m2W, 13.8, thick);
  drawBox(L + m1W + m2W, y, m3W, 13.8, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Lugar:', L + 4, y + 9.6);
  doc.setFont('helvetica', 'normal');
  doc.text(rec.lugar || '', L + 31, y + 9.6);
  doc.setFont('helvetica', 'bold');
  doc.text('Hora:', L + m1W + 4, y + 9.6);
  doc.setFont('helvetica', 'normal');
  doc.text(rec.hora || '', L + m1W + 27, y + 9.6);
  doc.setFont('helvetica', 'bold');
  doc.text('Fecha:', L + m1W + m2W + 4, y + 9.6);
  doc.setFont('helvetica', 'normal');
  doc.text(formatDateDisplay(rec.fecha), L + m1W + m2W + 31, y + 9.6);
  y += 13.8 + 11.0;

  // Table header
  const thH = 18.4;
  ['Ítem', 'Aspectos', 'C', 'NC', 'NA', 'Observaciones'].forEach((label, ci) => {
    drawBox(colX[ci], y, colW[ci], thH, thick);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.text(label, colX[ci] + colW[ci] / 2, y + 11.8, { align: 'center' });
  });
  y += thH;

  const itemMap = new Map(rec.items.map((it) => [it.item, it]));

  const renderSectionItems = (targetPage: 1 | 2) => {
    let lastSec = '';
    let lastSub = '';
    const subset = KITCHEN_TEMPLATE_ITEMS.filter((t) => t.page === targetPage);
    subset.forEach((tmpl) => {
      if (tmpl.section !== lastSec) {
        drawBox(L, y, W, 11.6, thin, bannerRgb);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.0);
        doc.text(tmpl.section, L + W / 2, y + 8.1, { align: 'center' });
        y += 11.6;
        lastSec = tmpl.section;
        lastSub = '';
      }
      if (tmpl.subsection && tmpl.subsection !== lastSub) {
        drawBox(L, y, W, 11.0, thin, bannerRgb);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.text(tmpl.subsection, L + W / 2, y + 7.8, { align: 'center' });
        y += 11.0;
        lastSub = tmpl.subsection;
      }

      const data = itemMap.get(tmpl.item);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      const aLines = doc.splitTextToSize(tmpl.aspect, colW[1] - 7) as string[];
      const oLines = data?.observation
        ? (doc.splitTextToSize(data.observation.trim(), colW[5] - 6) as string[])
        : [];
      const lineCount = Math.max(1, aLines.length, oLines.length);
      const rowH = Math.max(targetPage === 1 ? 18.2 : 16.5, lineCount * 8.2 + 5.0);

      for (let ci = 0; ci < 6; ci++) {
        drawBox(colX[ci], y, colW[ci], rowH, thin);
      }

      doc.setTextColor(0, 0, 0);
      doc.setFontSize(6.6);
      doc.text(String(tmpl.item), colX[0] + colW[0] / 2, y + rowH / 2 + 2.2, {
        align: 'center',
      });
      doc.text(aLines, colX[1] + 3.5, y + (rowH - aLines.length * 7.6) / 2 + 5.8, {
        lineHeightFactor: 1.15,
      });

      const status = data?.status || '';
      if (status === 'C') {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(22, 101, 52);
        doc.text('X', colX[2] + colW[2] / 2, y + rowH / 2 + 2.3, { align: 'center' });
      } else if (status === 'NC') {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(185, 28, 28);
        doc.text('X', colX[3] + colW[3] / 2, y + rowH / 2 + 2.3, { align: 'center' });
      } else if (status === 'NA') {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(71, 85, 105);
        doc.text('X', colX[4] + colW[4] / 2, y + rowH / 2 + 2.3, { align: 'center' });
      }
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'normal');

      if (oLines.length > 0) {
        doc.setFontSize(6.2);
        doc.text(oLines.slice(0, 3), colX[5] + 3.2, y + (rowH - Math.min(3, oLines.length) * 7.2) / 2 + 5.4, {
          lineHeightFactor: 1.12,
        });
      }

      y += rowH;
    });
  };

  renderSectionItems(1);
  // Outer thick border around page 1 table body
  drawBox(L, 118.7, W, y - 118.7, thick);

  // ---------------- PÁGINA 2: ÍTEMS 32–53 + OBS + 3 FIRMAS + LEYENDA ----------------
  doc.addPage('a4', 'portrait');
  y = 26.2;
  const p2Top = y;
  renderSectionItems(2);

  // Observaciones Generales banner + 4 ruled rows
  drawBox(L, y, W, 12.2, thin, bannerRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('Observaciones Generales', L + W / 2, y + 8.6, { align: 'center' });
  y += 12.2;

  const obsLines = rec.obsGenerales?.trim()
    ? (doc.splitTextToSize(rec.obsGenerales.trim(), W - 10) as string[])
    : [];
  for (let i = 0; i < 4; i++) {
    drawBox(L, y, W, 12.8, thin);
    if (obsLines[i]) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.0);
      doc.text(obsLines[i], L + 4, y + 9.0);
    }
    y += 12.8;
  }
  drawBox(L, p2Top, W, y - p2Top, thick);

  // 3 Firmas exactas como el PDF (2 arriba, 1 abajo izquierda)
  const drawSig = (
    x1: number,
    x2: number,
    lineY: number,
    label: string,
    imgData?: string
  ) => {
    if (imgData?.startsWith('data:image/')) {
      try {
        doc.addImage(
          imgData,
          imgData.includes('image/jpeg') ? 'JPEG' : 'PNG',
          x1 + (x2 - x1 - 115) / 2,
          lineY - 40,
          115,
          37,
          undefined,
          'FAST'
        );
      } catch {
        // ignore invalid sig
      }
    }
    doc.setLineWidth(thick);
    doc.line(x1, lineY, x2, lineY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.text(label, (x1 + x2) / 2, lineY + 11.5, { align: 'center' });
  };

  drawSig(49.6, 278.8, y + 48, meta.sigLabels[0], rec.firmaMedicoDataUrl);
  drawSig(352.3, R - 20, y + 48, meta.sigLabels[2], rec.firmaAreaDataUrl);
  drawSig(49.6, 278.8, y + 105, meta.sigLabels[1], rec.firmaSsaDataUrl);

  // Leyenda
  let ly = y + 132;
  doc.setFontSize(7.2);
  [
    ['C:', ' Cumple'],
    ['NC:', ' No Cumple'],
    ['N/A:', ' No Aplica'],
  ].forEach(([b, rest]) => {
    doc.setFont('helvetica', 'bold');
    doc.text(b, L + 2, ly);
    doc.setFont('helvetica', 'normal');
    doc.text(rest, L + 2 + doc.getTextWidth(b), ly);
    ly += 11.5;
  });

  doc.save(
    `PECS-RE-SSA-28_${sanitizeFilenameToken(rec.lugar || 'COCINA')}_${sanitizeFilenameToken(rec.fecha || 'SIN_FECHA')}.pdf`
  );
}

// =============================================================================
// PDF EXACTO: PECS-RE-SSA-27 (CAMPAMENTO — 1 PÁGINA LETTER PORTRAIT)
// =============================================================================
export async function generateCampInspectionPdf(
  rec: ComplianceInspectionRecord
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const meta = COMPLIANCE_FORM_META['PECS-RE-SSA-27'];

  const L = 49.9;
  const W = 513.8;
  const R = L + W;
  const colW = [15.9, 308.0, 19.8, 19.8, 19.9, 130.4];
  const colX = [L];
  for (let i = 0; i < colW.length; i++) colX.push(colX[i] + colW[i]);

  const thick = 1.2;
  const thin = 0.55;
  const bannerRgb: [number, number, number] = [180, 198, 231];

  const drawBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    lw = thin,
    fill?: [number, number, number]
  ) => {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(lw);
    if (fill) {
      doc.setFillColor(fill[0], fill[1], fill[2]);
      doc.rect(x, y, w, h, 'FD');
    } else {
      doc.rect(x, y, w, h, 'S');
    }
  };

  // ---------------- ENCABEZADO (y=26.2..62.4) ----------------
  let y = 26.2;
  const hdrH = 36.2;
  const logoW = 110.7;
  const docNoW = 152.0;
  const rightW = W - logoW - docNoW;
  const rHalf = rightW / 2;

  drawBox(L, y, W, hdrH, thick);
  drawBox(L, y, logoW, hdrH, thick);
  try {
    const logo = getLogoDataUrl();
    doc.addImage(
      logo,
      logo.includes('image/jpeg') ? 'JPEG' : 'PNG',
      L + 8,
      y + 4.5,
      logoW - 16,
      27,
      undefined,
      'FAST'
    );
  } catch {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('PECS', L + logoW / 2, y + 21, { align: 'center' });
  }

  drawBox(L + logoW, y, W - logoW, 14.6, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(meta.title, L + logoW + (W - logoW) / 2, y + 10.2, { align: 'center' });

  drawBox(L + logoW, y + 14.6, docNoW, hdrH - 14.6, thick);
  doc.setFontSize(6.4);
  doc.text(meta.docLabel, L + logoW + docNoW / 2, y + 23.0, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(meta.code, L + logoW + docNoW / 2, y + 31.2, { align: 'center' });

  const rmX = L + logoW + docNoW;
  const rmH = (hdrH - 14.6) / 2;
  drawBox(rmX, y + 14.6, rHalf, rmH, thick);
  drawBox(rmX + rHalf, y + 14.6, rHalf, rmH, thick);
  drawBox(rmX, y + 14.6 + rmH, rHalf, rmH, thick);
  drawBox(rmX + rHalf, y + 14.6 + rmH, rHalf, rmH, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.text('Última Actualización:', rmX + rHalf / 2, y + 14.6 + rmH / 2 + 2.0, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(meta.lastUpdated, rmX + rHalf + rHalf / 2, y + 14.6 + rmH / 2 + 2.0, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(`Revisión: ${meta.revision}`, rmX + rHalf / 2, y + 14.6 + rmH + rmH / 2 + 2.0, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text('Página 1 de 1', rmX + rHalf + rHalf / 2, y + 14.6 + rmH + rmH / 2 + 2.0, { align: 'center' });

  // Meta rows
  y += hdrH;
  drawBox(L, y, W, 13.6, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('Responsable:', L + 3, y + 9.2);
  doc.setFont('helvetica', 'normal');
  doc.text(rec.responsable || '', L + 49, y + 9.2);
  y += 13.6;

  const m1W = 323.9;
  const m2W = 73.0;
  const m3W = W - m1W - m2W;
  drawBox(L, y, m1W, 11.4, thick);
  drawBox(L + m1W, y, m2W, 11.4, thick);
  drawBox(L + m1W + m2W, y, m3W, 11.4, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.3);
  doc.text('Lugar:', L + 3, y + 7.9);
  doc.setFont('helvetica', 'normal');
  doc.text(rec.lugar || '', L + 25, y + 7.9);
  doc.setFont('helvetica', 'bold');
  doc.text('Hora:', L + m1W + 3, y + 7.9);
  doc.setFont('helvetica', 'normal');
  doc.text(rec.hora || '', L + m1W + 22, y + 7.9);
  doc.setFont('helvetica', 'bold');
  doc.text('Fecha:', L + m1W + m2W + 3, y + 7.9);
  doc.setFont('helvetica', 'normal');
  doc.text(formatDateDisplay(rec.fecha), L + m1W + m2W + 26, y + 7.9);
  y += 11.4 + 6.9;

  // Table header
  const tableTop = y;
  const thH = 13.6;
  ['Ítem', 'Aspectos', 'C', 'NC', 'NA', 'Observaciones'].forEach((label, ci) => {
    drawBox(colX[ci], y, colW[ci], thH, thick);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.text(label, colX[ci] + colW[ci] / 2, y + 9.1, { align: 'center' });
  });
  y += thH;

  const itemMap = new Map(rec.items.map((it) => [it.item, it]));
  let lastSec = '';
  CAMP_TEMPLATE_ITEMS.forEach((tmpl) => {
    if (tmpl.section !== lastSec) {
      drawBox(L, y, W, 10.6, thin, bannerRgb);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.text(tmpl.section, L + W / 2, y + 7.4, { align: 'center' });
      y += 10.6;
      lastSec = tmpl.section;
    }

    const data = itemMap.get(tmpl.item);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    const aLines = doc.splitTextToSize(tmpl.aspect, colW[1] - 5) as string[];
    const rowH = aLines.length > 1 ? 16.0 : 10.6;

    for (let ci = 0; ci < 6; ci++) {
      drawBox(colX[ci], y, colW[ci], rowH, thin);
    }

    doc.setTextColor(0, 0, 0);
    doc.text(String(tmpl.item), colX[0] + colW[0] / 2, y + rowH / 2 + 2.0, {
      align: 'center',
    });
    doc.text(aLines, colX[1] + 2.8, y + (rowH - aLines.length * 6.4) / 2 + 4.8, {
      lineHeightFactor: 1.08,
    });

    const status = data?.status || '';
    if (status === 'C') {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(22, 101, 52);
      doc.text('X', colX[2] + colW[2] / 2, y + rowH / 2 + 2.0, { align: 'center' });
    } else if (status === 'NC') {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(185, 28, 28);
      doc.text('X', colX[3] + colW[3] / 2, y + rowH / 2 + 2.0, { align: 'center' });
    } else if (status === 'NA') {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text('X', colX[4] + colW[4] / 2, y + rowH / 2 + 2.0, { align: 'center' });
    }
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');

    if (data?.observation?.trim()) {
      doc.setFontSize(5.3);
      const ol = (doc.splitTextToSize(data.observation.trim(), colW[5] - 4) as string[])[0] || '';
      doc.text(ol, colX[5] + 2.4, y + rowH / 2 + 1.8);
    }
    y += rowH;
  });

  // Fila PUNTUACIÓN
  const stats = computeComplianceStats(rec.items);
  const totH = 12.6;
  drawBox(L, y, colW[0] + colW[1], totH, thick);
  drawBox(colX[2], y, colW[2] + colW[3] + colW[4], totH, thick);
  drawBox(colX[5], y, colW[5], totH, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('PUNTUACIÓN', L + (colW[0] + colW[1]) / 2, y + 8.6, { align: 'center' });
  doc.text(
    stats.applicable > 0 ? `${stats.pct}%` : '—',
    colX[2] + (colW[2] + colW[3] + colW[4]) / 2,
    y + 8.6,
    { align: 'center' }
  );
  doc.setFontSize(5.8);
  doc.text(
    `C: ${stats.c} | NC: ${stats.nc} | NA: ${stats.na}`,
    colX[5] + colW[5] / 2,
    y + 8.4,
    { align: 'center' }
  );
  y += totH;
  drawBox(L, tableTop, W, y - tableTop, thick);

  // 3 Firmas horizontales exactas (y=696.6)
  const sigY = 696.6;
  const sigSpecs: Array<[number, number, string, string | undefined]> = [
    [49.4, 160.7, meta.sigLabels[0], rec.firmaMedicoDataUrl],
    [248.2, 373.9, meta.sigLabels[1], rec.firmaSsaDataUrl],
    [433.3, 563.8, meta.sigLabels[2], rec.firmaAreaDataUrl],
  ];
  sigSpecs.forEach(([x1, x2, label, imgData]) => {
    if (imgData?.startsWith('data:image/')) {
      try {
        doc.addImage(
          imgData,
          imgData.includes('image/jpeg') ? 'JPEG' : 'PNG',
          x1 + 8,
          sigY - 38,
          x2 - x1 - 16,
          35,
          undefined,
          'FAST'
        );
      } catch {
        // ignore
      }
    }
    doc.setLineWidth(thick);
    doc.line(x1, sigY, x2, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.text(label, (x1 + x2) / 2, sigY + 9.0, { align: 'center' });
  });

  // Leyenda
  let ly = sigY + 20.0;
  doc.setFontSize(6.0);
  [
    ['C:', ' Cumple'],
    ['NC:', ' No Cumple'],
    ['N/A:', ' No Aplica'],
  ].forEach(([b, rest]) => {
    doc.setFont('helvetica', 'bold');
    doc.text(b, L + 1, ly);
    doc.setFont('helvetica', 'normal');
    doc.text(rest, L + 1 + doc.getTextWidth(b), ly);
    ly += 7.8;
  });

  // OBSERVACIONES GENERALES
  const obsY = 740.0;
  drawBox(L, obsY, W, 38.0, thick);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.text('OBSERVACIONES GENERALES:', L + 3, obsY + 8.5);
  doc.setLineWidth(0.5);
  [obsY + 18, obsY + 28].forEach((rl) => doc.line(L, rl, R, rl));
  if (rec.obsGenerales?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    const lines = (doc.splitTextToSize(rec.obsGenerales.trim(), W - 8) as string[]).slice(0, 3);
    lines.forEach((ln, idx) => doc.text(ln, L + 3, obsY + 16.5 + idx * 10));
  }

  doc.save(
    `PECS-RE-SSA-27_${sanitizeFilenameToken(rec.lugar || 'CAMPAMENTO')}_${sanitizeFilenameToken(rec.fecha || 'SIN_FECHA')}.pdf`
  );
}

// =============================================================================
// EXCEL EXACTO COMPARTIDO: PECS-RE-SSA-28 & PECS-RE-SSA-27
// =============================================================================
export async function generateComplianceInspectionExcel(
  rec: ComplianceInspectionRecord
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const meta = COMPLIANCE_FORM_META[rec.formCode];
  const isKitchen = rec.formCode === 'PECS-RE-SSA-28';

  const wb = new ExcelJS.Workbook();
  wb.creator = 'PECKSAMBIENTE S.A.';
  const ws = wb.addWorksheet(meta.code, {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: (isKitchen ? 9 : 1) as import('exceljs').PaperSize, // A4 vs Letter
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: isKitchen ? 2 : 1,
      horizontalCentered: true,
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.3,
        bottom: 0.3,
        header: 0.15,
        footer: 0.15,
      },
    },
  });

  // 6 columnas exactas
  ws.columns = isKitchen
    ? [
        { width: 4.5 },
        { width: 46 },
        { width: 5.2 },
        { width: 5.2 },
        { width: 5.2 },
        { width: 40 },
      ]
    : [
        { width: 4.0 },
        { width: 60 },
        { width: 4.5 },
        { width: 4.5 },
        { width: 4.5 },
        { width: 28 },
      ];

  type BorderEdge = { style: 'thin' | 'medium'; color: { argb: string } };
  const thin: BorderEdge = { style: 'thin', color: { argb: 'FF000000' } };
  const med: BorderEdge = { style: 'medium', color: { argb: 'FF000000' } };
  const applyBox = (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    outer: BorderEdge = thin,
    inner: BorderEdge = thin
  ) => {
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        ws.getCell(r, c).border = {
          top: r === r1 ? outer : inner,
          bottom: r === r2 ? outer : inner,
          left: c === c1 ? outer : inner,
          right: c === c2 ? outer : inner,
        };
      }
    }
  };

  // Header (filas 1–3)
  ws.getRow(1).height = 20;
  ws.getRow(2).height = 15;
  ws.getRow(3).height = 15;
  ws.mergeCells('A1:B3');
  ws.mergeCells('C1:F1');
  ws.mergeCells('C2:E3');
  ws.getCell('C1').value = meta.title;
  ws.getCell('C1').font = { name: 'Arial', size: 11, bold: true };
  ws.getCell('C1').alignment = { horizontal: 'center', vertical: 'middle' };

  ws.getCell('C2').value = `${meta.docLabel}\n${meta.code}`;
  ws.getCell('C2').font = { name: 'Arial', size: 8.5, bold: true };
  ws.getCell('C2').alignment = {
    horizontal: 'center',
    vertical: 'middle',
    wrapText: true,
  };

  ws.getCell('F2').value = `Última Actualización: ${meta.lastUpdated}`;
  ws.getCell('F2').font = { name: 'Arial', size: 8 };
  ws.getCell('F2').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('F3').value = `Revisión: ${meta.revision}   |   Página 1 de 1`;
  ws.getCell('F3').font = { name: 'Arial', size: 8 };
  ws.getCell('F3').alignment = { horizontal: 'center', vertical: 'middle' };
  applyBox(1, 1, 3, 6, med, med);

  const logoParsed = dataUrlToBase64AndExt(getLogoDataUrl());
  if (logoParsed) {
    try {
      const id = wb.addImage({ base64: logoParsed.base64, extension: logoParsed.ext });
      ws.addImage(id, { tl: { col: 0.4, row: 0.35 }, ext: { width: 130, height: 38 } });
    } catch {
      // ignore
    }
  }

  // Meta rows (4–5)
  ws.getRow(4).height = 17;
  ws.getRow(5).height = 16;
  ws.mergeCells('A4:F4');
  ws.mergeCells('A5:B5');
  ws.mergeCells('C5:E5');
  ws.getCell('A4').value = `Responsable:  ${rec.responsable || ''}`;
  ws.getCell('A5').value = `Lugar:  ${rec.lugar || ''}`;
  ws.getCell('C5').value = `Hora: ${rec.hora || ''}`;
  ws.getCell('F5').value = `Fecha:  ${formatDateDisplay(rec.fecha)}`;
  ['A4', 'A5', 'C5', 'F5'].forEach((a) => {
    ws.getCell(a).font = { name: 'Arial', size: 8.5, bold: true };
    ws.getCell(a).alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  });
  applyBox(4, 1, 5, 6, med, med);

  // Table header (row 7)
  ws.getRow(6).height = 8;
  let r = 7;
  ws.getRow(r).height = 16;
  ['Ítem', 'Aspectos', 'C', 'NC', 'NA', 'Observaciones'].forEach((lbl, i) => {
    const cell = ws.getCell(r, i + 1);
    cell.value = lbl;
    cell.font = { name: 'Arial', size: 8, bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  applyBox(r, 1, r, 6, med, thin);
  r++;

  const firstDataRow = r;
  const itemMap = new Map(rec.items.map((it) => [it.item, it]));
  let lastSec = '';
  let lastSub = '';
  meta.template.forEach((tmpl) => {
    if (tmpl.section !== lastSec) {
      ws.mergeCells(r, 1, r, 6);
      const cell = ws.getCell(r, 1);
      cell.value = tmpl.section;
      cell.font = { name: 'Arial', size: 7.5, bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COMPLIANCE_BANNER_ARGB } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(r).height = 13;
      applyBox(r, 1, r, 6, thin, thin);
      r++;
      lastSec = tmpl.section;
      lastSub = '';
    }
    if (tmpl.subsection && tmpl.subsection !== lastSub) {
      ws.mergeCells(r, 1, r, 6);
      const cell = ws.getCell(r, 1);
      cell.value = tmpl.subsection;
      cell.font = { name: 'Arial', size: 7.2, bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COMPLIANCE_BANNER_ARGB } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getRow(r).height = 12;
      applyBox(r, 1, r, 6, thin, thin);
      r++;
      lastSub = tmpl.subsection;
    }

    const data = itemMap.get(tmpl.item);
    ws.getRow(r).height = isKitchen ? 17 : 13.5;

    ws.getCell(r, 1).value = tmpl.item;
    ws.getCell(r, 1).font = { name: 'Arial', size: 7.5 };
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 2).value = tmpl.aspect;
    ws.getCell(r, 2).font = { name: 'Arial', size: 7.4 };
    ws.getCell(r, 2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    const status = data?.status || '';
    ws.getCell(r, 3).value = status === 'C' ? 'X' : '';
    ws.getCell(r, 3).font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FF166534' } };
    ws.getCell(r, 3).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 4).value = status === 'NC' ? 'X' : '';
    ws.getCell(r, 4).font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFB91C1C' } };
    ws.getCell(r, 4).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 5).value = status === 'NA' ? 'X' : '';
    ws.getCell(r, 5).font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FF475569' } };
    ws.getCell(r, 5).alignment = { horizontal: 'center', vertical: 'middle' };

    ws.getCell(r, 6).value = data?.observation || '';
    ws.getCell(r, 6).font = { name: 'Arial', size: 7.0 };
    ws.getCell(r, 6).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    applyBox(r, 1, r, 6, thin, thin);
    r++;
  });
  const lastDataRow = r - 1;

  // Fila PUNTUACIÓN con fórmula viva Excel
  const stats = computeComplianceStats(rec.items);
  ws.mergeCells(r, 1, r, 2);
  ws.mergeCells(r, 3, r, 5);
  ws.getCell(r, 1).value = 'PUNTUACIÓN';
  ws.getCell(r, 1).font = { name: 'Arial', size: 8, bold: true };
  ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(r, 3).value = {
    formula: `IF((COUNTIF(C${firstDataRow}:C${lastDataRow},"X")+COUNTIF(D${firstDataRow}:D${lastDataRow},"X"))>0,ROUND(COUNTIF(C${firstDataRow}:C${lastDataRow},"X")/(COUNTIF(C${firstDataRow}:C${lastDataRow},"X")+COUNTIF(D${firstDataRow}:D${lastDataRow},"X"))*100,0)&"%","—")`,
    result: stats.applicable > 0 ? `${stats.pct}%` : '—',
  };
  ws.getCell(r, 3).font = { name: 'Arial', size: 9, bold: true };
  ws.getCell(r, 3).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(r, 6).value = `C: ${stats.c} | NC: ${stats.nc} | NA: ${stats.na}`;
  ws.getCell(r, 6).font = { name: 'Arial', size: 7.5, bold: true };
  ws.getCell(r, 6).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(r).height = 17;
  applyBox(r, 1, r, 6, med, med);
  r++;

  // Observaciones Generales
  ws.getRow(r).height = 8;
  r++;
  ws.mergeCells(r, 1, r, 6);
  ws.getCell(r, 1).value = 'OBSERVACIONES GENERALES';
  ws.getCell(r, 1).font = { name: 'Arial', size: 8, bold: true };
  ws.getCell(r, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COMPLIANCE_BANNER_ARGB } };
  ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
  applyBox(r, 1, r, 6, thin, thin);
  r++;

  const obsLines = (rec.obsGenerales || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < 3; i++) {
    ws.mergeCells(r, 1, r, 6);
    ws.getCell(r, 1).value = obsLines[i] || '';
    ws.getCell(r, 1).font = { name: 'Arial', size: 8 };
    ws.getCell(r, 1).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    ws.getRow(r).height = 16;
    applyBox(r, 1, r, 6, thin, thin);
    r++;
  }

  // Firmas (3 columnas)
  r += 3;
  ws.mergeCells(r, 1, r, 2);
  ws.mergeCells(r, 3, r, 5);
  ws.getCell(r, 1).value = meta.sigLabels[0];
  ws.getCell(r, 3).value = meta.sigLabels[1];
  ws.getCell(r, 6).value = meta.sigLabels[2];
  [1, 3, 6].forEach((col) => {
    const c = ws.getCell(r, col);
    c.font = { name: 'Arial', size: 7.5, bold: true };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  for (let c = 1; c <= 2; c++) ws.getCell(r, c).border = { top: med };
  for (let c = 3; c <= 5; c++) ws.getCell(r, c).border = { top: med };
  ws.getCell(r, 6).border = { top: med };
  r += 2;

  ['C: Cumple', 'NC: No Cumple', 'N/A: No Aplica'].forEach((leg) => {
    ws.mergeCells(r, 1, r, 6);
    ws.getCell(r, 1).value = leg;
    ws.getCell(r, 1).font = { name: 'Arial', size: 7.5 };
    ws.getRow(r).height = 12;
    r++;
  });

  ws.pageSetup.printArea = `A1:F${r - 1}`;

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${meta.code}_${sanitizeFilenameToken(rec.lugar || meta.shortTitle)}_${sanitizeFilenameToken(rec.fecha || 'SIN_FECHA')}.xlsx`
  );
}
