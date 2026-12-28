import type {
  AptitudCertificadoData,
  CertificateRecord,
  Md19Record,
  OccupationalExamRecord,
  WorkerProfile,
} from '../types/sso';
import { normalizeBirthDateToISO } from '../types/sso';
import { sanitizeFilenameToken } from './brandingConfig';

// =============================================================================
// CERTIFICADO - EVALUACIÓN MÉDICA OCUPACIONAL (1 página A4 vertical)
// Reproducción exacta del formato oficial adjunto (MSP / Salud Ocupacional):
//   - A. Datos del Establecimiento - Datos del Usuario
//   - B. Datos Generales (Fecha emisión aaaa/mm/dd + Evaluación)
//   - C. Aptitud Médica para el Trabajo + Detalle de observaciones
//   - D. Recomendaciones / Observaciones
//   - Declaración de certificación + confidencialidad
//   - E. Datos del Profesional | F. Firma del Usuario
// Generación 100% local en navegador (0 lecturas / escrituras en Firebase).
// =============================================================================

export interface AptitudCertificadoFilenamePrefs {
  baseName: string;
  extraSuffix: string;
  autoSaveToFolder: boolean;
}

export interface AptitudCertificadoFilenameOptions {
  baseName?: string;
  extraSuffix?: string;
}

export interface AptitudCertificadoContextData {
  certificates?: CertificateRecord[];
  morbidityRecords?: Md19Record[];
}

export const DEFAULT_APTITUD_INSTITUCION = 'PECKSAMBIENTE SA';
export const DEFAULT_APTITUD_RUC = '1792286972001';
export const DEFAULT_APTITUD_CIIU = '52303';
export const DEFAULT_APTITUD_ESTABLECIMIENTO = 'PRIVADO';
export const DEFAULT_APTITUD_MEDICO_NOMBRE = 'DR. ANDRÉS JESUS RIVERO NARANJO';
export const DEFAULT_APTITUD_MEDICO_CODIGO = '1758472334';

const KEY_CERT_FILENAME_PREFS = 'pecs_cert_aptitud_filename_prefs_v1';

const COLORS = {
  secBar: '#CCCCFF',
  green: '#CCFFCC',
  white: '#FFFFFF',
  black: '#000000',
  grayOuter: '#808080',
};

export function loadAptitudFilenamePrefs(): AptitudCertificadoFilenamePrefs {
  try {
    const raw = localStorage.getItem(KEY_CERT_FILENAME_PREFS);
    if (raw) {
      const p = JSON.parse(raw) as Partial<AptitudCertificadoFilenamePrefs>;
      return {
        baseName:
          typeof p.baseName === 'string' && p.baseName.trim()
            ? p.baseName.trim()
            : 'CERTIFICADO_APTITUD_MEDICA',
        extraSuffix: typeof p.extraSuffix === 'string' ? p.extraSuffix : '',
        autoSaveToFolder:
          typeof p.autoSaveToFolder === 'boolean' ? p.autoSaveToFolder : true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    baseName: 'CERTIFICADO_APTITUD_MEDICA',
    extraSuffix: '',
    autoSaveToFolder: true,
  };
}

export function saveAptitudFilenamePrefs(
  prefs: AptitudCertificadoFilenamePrefs
): void {
  try {
    localStorage.setItem(KEY_CERT_FILENAME_PREFS, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function splitSpanishFullName(fullName?: string): {
  primerApellido: string;
  segundoApellido: string;
  primerNombre: string;
  segundoNombre: string;
} {
  const parts = String(fullName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (parts.length >= 4) {
    return {
      primerApellido: parts[0],
      segundoApellido: parts[1],
      primerNombre: parts[2],
      segundoNombre: parts.slice(3).join(' '),
    };
  }
  if (parts.length === 3) {
    return {
      primerApellido: parts[0],
      segundoApellido: parts[1],
      primerNombre: parts[2],
      segundoNombre: '',
    };
  }
  if (parts.length === 2) {
    return {
      primerApellido: parts[0],
      segundoApellido: '',
      primerNombre: parts[1],
      segundoNombre: '',
    };
  }
  return {
    primerApellido: parts[0] || '',
    segundoApellido: '',
    primerNombre: '',
    segundoNombre: '',
  };
}

function normalizeStr(s?: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function parseDateParts(raw?: string): {
  yyyy: string;
  mm: string;
  dd: string;
  iso: string;
} {
  const clean = String(raw || '').trim();
  if (!clean) return { yyyy: '', mm: '', dd: '', iso: '' };
  const ymd = clean.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    const yyyy = ymd[1];
    const mm = ymd[2].padStart(2, '0');
    const dd = ymd[3].padStart(2, '0');
    return { yyyy, mm, dd, iso: `${yyyy}-${mm}-${dd}` };
  }
  const dmy = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const yyyy = dmy[3];
    const mm = dmy[2].padStart(2, '0');
    const dd = dmy[1].padStart(2, '0');
    return { yyyy, mm, dd, iso: `${yyyy}-${mm}-${dd}` };
  }
  const iso = normalizeBirthDateToISO(clean);
  if (iso) {
    const [yyyy, mm, dd] = iso.split('-');
    return { yyyy: yyyy || '', mm: mm || '', dd: dd || '', iso };
  }
  return { yyyy: '', mm: '', dd: '', iso: '' };
}

function getLatestEmo(worker: WorkerProfile): OccupationalExamRecord | null {
  const list = [...(worker.emoRecords || [])];
  if (list.length === 0) return null;
  list.sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''));
  return list[0];
}

function getLatestCert(certs: CertificateRecord[]): CertificateRecord | null {
  const list = [...certs];
  if (list.length === 0) return null;
  list.sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
  return list[0];
}

function getLatestMd19(records: Md19Record[]): Md19Record | null {
  const list = [...records];
  if (list.length === 0) return null;
  list.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  return list[0];
}

function resolveAptitudFromText(
  raw?: string
): AptitudCertificadoData['aptitud'] {
  const n = normalizeStr(raw);
  if (!n) return '';
  if (n.includes('no apto')) return 'NO_APTO';
  if (n.includes('limit') || n.includes('restric')) return 'LIMITACIONES';
  if (n.includes('observ')) return 'OBSERVACION';
  if (n.includes('apto')) return 'APTO';
  return '';
}

function resolveEvaluacionFromText(
  raw?: string
): AptitudCertificadoData['evaluacion'] {
  const n = normalizeStr(raw);
  if (!n) return '';
  if (n.includes('pre') || n.includes('ingreso')) return 'INGRESO';
  if (n.includes('period')) return 'PERIODICO';
  if (n.includes('reintegr')) return 'REINTEGRO';
  if (n.includes('retir')) return 'RETIRO';
  return '';
}

/**
 * Construye los datos iniciales/sincronizados del Certificado de Aptitud Médica
 * priorizando el F.E.M.O. guardado del trabajador, y luego su último EMO / Certificado / MD-19.
 */
export function buildInitialAptitudCertificadoData(
  worker: WorkerProfile,
  context?: AptitudCertificadoContextData
): AptitudCertificadoData {
  const eo = worker.formEo2025;
  const latestEmo = getLatestEmo(worker);
  const latestCert = getLatestCert(context?.certificates || []);
  const latestMd19 = getLatestMd19(context?.morbidityRecords || []);
  const dm = latestEmo?.dm18Data || {};

  const nameParts = splitSpanishFullName(worker.workerName);
  const rawSexo = (worker.sexo || '').toUpperCase();
  const sexo: 'M' | 'F' | '' =
    rawSexo === 'M' || rawSexo === 'F'
      ? rawSexo
      : normalizeStr(dm['SEXO']).startsWith('f')
        ? 'F'
        : normalizeStr(dm['SEXO']).startsWith('m')
          ? 'M'
          : '';

  const fechaSource =
    eo?.fechaAtencion ||
    latestEmo?.examDate ||
    dm['FECHA REALIZADA'] ||
    latestCert?.issueDate ||
    latestMd19?.fecha ||
    new Date().toISOString().slice(0, 10);
  const parsedDate = parseDateParts(fechaSource);

  const evaluacion =
    eo?.motivoTipo ||
    resolveEvaluacionFromText(latestEmo?.examType || dm['TIPO DE EXÁMEN']) ||
    '';

  const aptitud =
    eo?.aptitud ||
    resolveAptitudFromText(
      latestEmo?.aptitude || dm['APTITUD'] || latestCert?.aptitude
    ) ||
    '';

  return {
    institucion: (
      eo?.empresa ||
      worker.company ||
      DEFAULT_APTITUD_INSTITUCION
    )
      .trim()
      .toUpperCase(),
    ruc: (eo?.ruc || DEFAULT_APTITUD_RUC).trim(),
    ciiu: (eo?.ciiu || DEFAULT_APTITUD_CIIU).trim(),
    establecimiento: (
      eo?.establecimiento || DEFAULT_APTITUD_ESTABLECIMIENTO
    )
      .trim()
      .toUpperCase(),
    numeroFormulario: (eo?.historiaClinica || worker.workerId || '').trim(),
    numeroArchivo: (eo?.numeroArchivo || '').trim(),
    primerApellido: nameParts.primerApellido.toUpperCase(),
    segundoApellido: nameParts.segundoApellido.toUpperCase(),
    primerNombre: nameParts.primerNombre.toUpperCase(),
    segundoNombre: nameParts.segundoNombre.toUpperCase(),
    sexo,
    puestoCiuo: (
      eo?.puestoCiuo ||
      worker.workerRole ||
      dm['OCUPACIÓN'] ||
      ''
    )
      .trim()
      .toUpperCase(),
    fechaEmision: parsedDate.iso || new Date().toISOString().slice(0, 10),
    evaluacion,
    aptitud,
    detalleObservaciones: (
      eo?.aptitudObs ||
      latestEmo?.restrictions ||
      ''
    ).trim(),
    recomendaciones: (
      eo?.recomendaciones ||
      dm['RECOMENDACIONES'] ||
      latestCert?.medicalNotes ||
      ''
    ).trim(),
    observacion: '',
    medicoNombre: (
      eo?.medicoNombre ||
      latestEmo?.physician ||
      latestCert?.doctorName ||
      DEFAULT_APTITUD_MEDICO_NOMBRE
    )
      .trim()
      .toUpperCase(),
    medicoCodigo: (eo?.medicoCodigo || DEFAULT_APTITUD_MEDICO_CODIGO).trim(),
  };
}

function sanitizeFilenameBase(raw?: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_]+|[_]+$/g, '');
}

export function previewAptitudCertificadoFilename(
  worker: WorkerProfile,
  ext: 'pdf' | 'xlsx',
  opts?: AptitudCertificadoFilenameOptions
): string {
  const baseRaw =
    sanitizeFilenameBase(opts?.baseName || 'CERTIFICADO_APTITUD_MEDICA') ||
    'CERTIFICADO_APTITUD_MEDICA';
  const safeName = sanitizeFilenameToken(worker.workerName || 'Trabajador');
  const safeId = sanitizeFilenameToken(worker.workerId || 'HC');
  const extraRaw = sanitizeFilenameBase(opts?.extraSuffix || '');
  const parts = [baseRaw, safeName, safeId];
  if (extraRaw) parts.push(extraRaw);
  return `${parts.join('_')}.${ext}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function hexToArgb(hex: string): string {
  return `FF${hex.replace('#', '').toUpperCase()}`;
}

function ptToExcelColWidth(pt: number): number {
  const px = (pt * 96) / 72;
  return Math.max(1.8, Number(((px - 5) / 7).toFixed(2)));
}

function resolveData(
  worker: WorkerProfile,
  context?: AptitudCertificadoContextData
): Required<Omit<AptitudCertificadoData, 'updatedAt'>> & {
  updatedAt?: string;
} {
  const defaults = buildInitialAptitudCertificadoData(worker, context);
  const saved = worker.certificadoAptitud || {};
  return {
    institucion: (saved.institucion ?? defaults.institucion ?? '').trim(),
    ruc: (saved.ruc ?? defaults.ruc ?? '').trim(),
    ciiu: (saved.ciiu ?? defaults.ciiu ?? '').trim(),
    establecimiento: (
      saved.establecimiento ??
      defaults.establecimiento ??
      ''
    ).trim(),
    numeroFormulario: (
      saved.numeroFormulario ??
      defaults.numeroFormulario ??
      ''
    ).trim(),
    numeroArchivo: (saved.numeroArchivo ?? defaults.numeroArchivo ?? '').trim(),
    primerApellido: (
      saved.primerApellido ??
      defaults.primerApellido ??
      ''
    ).trim(),
    segundoApellido: (
      saved.segundoApellido ??
      defaults.segundoApellido ??
      ''
    ).trim(),
    primerNombre: (saved.primerNombre ?? defaults.primerNombre ?? '').trim(),
    segundoNombre: (saved.segundoNombre ?? defaults.segundoNombre ?? '').trim(),
    sexo: (saved.sexo ?? defaults.sexo ?? '') as 'M' | 'F' | '',
    puestoCiuo: (saved.puestoCiuo ?? defaults.puestoCiuo ?? '').trim(),
    fechaEmision: (saved.fechaEmision ?? defaults.fechaEmision ?? '').trim(),
    evaluacion: (saved.evaluacion ?? defaults.evaluacion ?? '') as
      | 'INGRESO'
      | 'PERIODICO'
      | 'REINTEGRO'
      | 'RETIRO'
      | '',
    aptitud: (saved.aptitud ?? defaults.aptitud ?? '') as
      | 'APTO'
      | 'OBSERVACION'
      | 'LIMITACIONES'
      | 'NO_APTO'
      | '',
    detalleObservaciones: (
      saved.detalleObservaciones ??
      defaults.detalleObservaciones ??
      ''
    ).trim(),
    recomendaciones: (
      saved.recomendaciones ??
      defaults.recomendaciones ??
      ''
    ).trim(),
    observacion: (saved.observacion ?? defaults.observacion ?? '').trim(),
    medicoNombre: (saved.medicoNombre ?? defaults.medicoNombre ?? '').trim(),
    medicoCodigo: (saved.medicoCodigo ?? defaults.medicoCodigo ?? '').trim(),
    updatedAt: saved.updatedAt,
  };
}

// =============================================================================
// GENERADOR PDF EXACTO — 1 PÁGINA A4 VERTICAL (jsPDF en pt)
// =============================================================================

export async function generateAptitudCertificadoPdf(
  worker: WorkerProfile,
  context?: AptitudCertificadoContextData,
  opts?: AptitudCertificadoFilenameOptions
): Promise<void> {
  const { blob, filename } = await generateAptitudCertificadoPdfBlob(
    worker,
    context,
    opts
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function generateAptitudCertificadoPdfBlob(
  worker: WorkerProfile,
  context?: AptitudCertificadoContextData,
  opts?: AptitudCertificadoFilenameOptions
): Promise<{ blob: Blob; filename: string }> {
  const { default: jsPDF } = await import('jspdf');
  const d = resolveData(worker, context);
  const dateParts = parseDateParts(d.fechaEmision);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const L = 26;
  const W = 543.28;
  const thin = 0.55;
  const med = 1.0;

  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    fillHex?: string,
    lw = thin
  ) => {
    if (fillHex) {
      const [r, g, b] = hexToRgb(fillHex);
      doc.setFillColor(r, g, b);
      doc.rect(x, y, w, h, 'F');
    }
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(lw);
    doc.rect(x, y, w, h);
  };

  /** Marco doble exterior gris + borde negro oficial del certificado */
  const blockFrame = (x: number, y: number, w: number, h: number) => {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.95);
    doc.rect(x, y, w, h);
    doc.setDrawColor(130, 130, 130);
    doc.setLineWidth(1.0);
    doc.rect(x - 1.5, y - 1.5, w + 3.0, h + 3.0);
    doc.setDrawColor(0, 0, 0);
  };

  const txt = (
    value: string,
    x: number,
    y: number,
    w: number,
    h: number,
    textOpts?: {
      size?: number;
      bold?: boolean;
      align?: 'left' | 'center' | 'right';
      valign?: 'top' | 'middle' | 'bottom';
      color?: string;
      padX?: number;
      padY?: number;
      wrap?: boolean;
      lineFactor?: number;
      maxLines?: number;
    }
  ) => {
    if (!value) return;
    const size = textOpts?.size ?? 7.4;
    const align = textOpts?.align ?? 'center';
    const valign = textOpts?.valign ?? 'middle';
    const padX = textOpts?.padX ?? 3;
    const padY = textOpts?.padY ?? 2.2;
    const lineFactor = textOpts?.lineFactor ?? 1.2;
    const [r, g, b] = hexToRgb(textOpts?.color || COLORS.black);
    doc.setTextColor(r, g, b);
    doc.setFont('helvetica', textOpts?.bold ? 'bold' : 'normal');
    doc.setFontSize(size);

    const maxW = Math.max(4, w - padX * 2);
    let lines =
      textOpts?.wrap === false
        ? [String((doc.splitTextToSize(value, maxW) as string[])[0] || '')]
        : (doc.splitTextToSize(value, maxW) as string[]);
    if (textOpts?.maxLines && lines.length > textOpts.maxLines) {
      lines = lines.slice(0, textOpts.maxLines);
    }

    const step = size * lineFactor;
    const capH = size * 0.7;
    const blockH = capH + (lines.length - 1) * step;

    let startY = y + (h - blockH) / 2 + capH;
    if (valign === 'top') startY = y + padY + capH;
    if (valign === 'bottom') startY = y + h - padY - (lines.length - 1) * step;

    lines.forEach((line, idx) => {
      const tx =
        align === 'left'
          ? x + padX
          : align === 'right'
            ? x + w - padX
            : x + w / 2;
      doc.text(line, tx, startY + idx * step, { align });
    });
  };

  const drawLinedTextBox = (
    textValue: string,
    x: number,
    y: number,
    w: number,
    rowCount: number,
    rowH: number,
    size = 7.8
  ) => {
    for (let i = 0; i < rowCount; i++) {
      box(x, y + i * rowH, w, rowH, COLORS.white, thin);
    }
    if (!textValue) return;
    const [r, g, b] = hexToRgb(COLORS.black);
    doc.setTextColor(r, g, b);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(size);
    const lines = (doc.splitTextToSize(textValue, w - 10) as string[]).slice(
      0,
      rowCount
    );
    lines.forEach((line, idx) => {
      doc.text(line, x + 5, y + idx * rowH + rowH * 0.66, { align: 'left' });
    });
  };

  // ---------------------- TÍTULO PRINCIPAL ----------------------
  let y = 24;
  box(L, y, W, 20, COLORS.secBar, med);
  blockFrame(L, y, W, 20);
  txt('CERTIFICADO - EVALUACIÓN MÉDICA OCUPACIONAL', L, y, W, 20, {
    size: 10,
    bold: true,
    align: 'center',
  });
  y += 29;

  // ---------------------- SECCIÓN A ----------------------
  const aTop = y;
  box(L, y, W, 16, COLORS.secBar, med);
  txt('A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO', L, y, W, 16, {
    size: 8.5,
    bold: true,
    align: 'left',
    padX: 4,
  });
  y += 16;

  const aCols1 = [132, 102, 50, 106, 88, W - 478]; // 543.28
  const aHdr1 = [
    'INSTITUCIÓN DEL SISTEMA',
    'RUC',
    'CIIU',
    'ESTABLECIMIENTO /CENTRO DE TRABAJO',
    'NÚMERO DE FORMULARIO',
    'NÚMERO DE ARCHIVO',
  ];
  const aVals1 = [
    d.institucion,
    d.ruc,
    d.ciiu,
    d.establecimiento,
    d.numeroFormulario,
    d.numeroArchivo,
  ];
  let cx = L;
  for (let i = 0; i < aCols1.length; i++) {
    box(cx, y, aCols1[i], 25, COLORS.green, thin);
    txt(aHdr1[i], cx, y, aCols1[i], 25, {
      size: 6.4,
      align: 'center',
      padX: 2.5,
    });
    box(cx, y + 25, aCols1[i], 22, COLORS.white, thin);
    txt(aVals1[i], cx, y + 25, aCols1[i], 22, {
      size: 7.8,
      bold: false,
      align: 'center',
      padX: 2.5,
    });
    cx += aCols1[i];
  }
  y += 47;

  const aCols2 = [108, 108, 104, 104, 38, W - 462]; // 543.28
  const aHdr2 = [
    'PRIMER APELLIDO',
    'SEGUNDO APELLIDO',
    'PRIMER NOMBRE',
    'SEGUNDO NOMBRE',
    'SEXO',
    'PUESTO DE TRABAJO (CIUO)',
  ];
  const aVals2 = [
    d.primerApellido,
    d.segundoApellido,
    d.primerNombre,
    d.segundoNombre,
    d.sexo,
    d.puestoCiuo,
  ];
  cx = L;
  for (let i = 0; i < aCols2.length; i++) {
    box(cx, y, aCols2[i], 22, COLORS.green, thin);
    txt(aHdr2[i], cx, y, aCols2[i], 22, {
      size: 6.4,
      align: 'center',
      padX: 2,
    });
    box(cx, y + 22, aCols2[i], 22, COLORS.white, thin);
    txt(aVals2[i], cx, y + 22, aCols2[i], 22, {
      size: i === 5 ? 7.0 : 7.8,
      align: 'center',
      padX: 2,
    });
    cx += aCols2[i];
  }
  y += 44;
  blockFrame(L, aTop, W, y - aTop);
  y += 14;

  // ---------------------- SECCIÓN B ----------------------
  const bTop = y;
  box(L, y, W, 16, COLORS.secBar, med);
  txt('B. DATOS GENERALES', L, y, W, 16, {
    size: 8.5,
    bold: true,
    align: 'left',
    padX: 4,
  });
  y += 16;

  box(L, y, W, 68, COLORS.white, thin);
  // Fila Fecha de emisión
  txt('FECHA DE EMISIÓN:', L + 8, y + 11, 95, 22, {
    size: 7.2,
    align: 'left',
    padX: 2,
  });
  const dateX = L + 122;
  const dateY = y + 14;
  const dateH = 17;
  // Caja Año
  box(dateX, dateY, 44, dateH, COLORS.white, thin);
  txt(dateParts.yyyy, dateX, dateY, 44, dateH, {
    size: 8.2,
    bold: false,
    align: 'center',
  });
  txt('aaaa', dateX, dateY + dateH + 1, 44, 8, {
    size: 5.5,
    align: 'left',
    padX: 1,
  });
  // Caja Mes
  box(dateX + 44, dateY, 26, dateH, COLORS.white, thin);
  txt(dateParts.mm, dateX + 44, dateY, 26, dateH, {
    size: 8.2,
    align: 'center',
  });
  txt('mm', dateX + 44, dateY + dateH + 1, 26, 8, {
    size: 5.5,
    align: 'left',
    padX: 1,
  });
  // Caja Día
  box(dateX + 70, dateY, 26, dateH, COLORS.white, thin);
  txt(dateParts.dd, dateX + 70, dateY, 26, dateH, {
    size: 8.2,
    align: 'center',
  });
  txt('dd', dateX + 70, dateY + dateH + 1, 26, 8, {
    size: 5.5,
    align: 'left',
    padX: 1,
  });

  // Fila Evaluación
  const evY = y + 43;
  txt('EVALUACIÓN:', L + 8, evY, 72, 16, {
    size: 7.2,
    align: 'left',
    padX: 2,
  });
  const evalItems: Array<{
    key: AptitudCertificadoData['evaluacion'];
    label: string;
    lx: number;
    lw: number;
    bx: number;
  }> = [
    { key: 'INGRESO', label: 'INGRESO', lx: L + 90, lw: 42, bx: L + 136 },
    { key: 'PERIODICO', label: 'PERIÓDICO', lx: L + 216, lw: 48, bx: L + 278 },
    { key: 'REINTEGRO', label: 'REINTEGRO', lx: L + 340, lw: 50, bx: L + 402 },
    { key: 'RETIRO', label: 'RETIRO', lx: L + 458, lw: 36, bx: L + 494 },
  ];
  evalItems.forEach((ev) => {
    txt(ev.label, ev.lx, evY, ev.lw, 16, {
      size: 7.0,
      align: 'left',
      padX: 1,
    });
    box(ev.bx, evY, 30, 16, COLORS.white, thin);
    if (d.evaluacion === ev.key) {
      txt('X', ev.bx, evY, 30, 16, { size: 9.5, bold: true, align: 'center' });
    }
  });
  y += 68;
  blockFrame(L, bTop, W, y - bTop);
  y += 14;

  // ---------------------- SECCIÓN C ----------------------
  const cTop = y;
  box(L, y, W, 16, COLORS.secBar, med);
  txt('C. APTITUD MÉDICA PARA EL TRABAJO', L, y, W, 16, {
    size: 8.5,
    bold: true,
    align: 'left',
    padX: 4,
  });
  y += 16;

  box(L, y, W, 18, COLORS.white, thin);
  txt(
    'Después de la valoración médica ocupacional se certifica que la persona en mención, es calificada como:',
    L,
    y,
    W,
    18,
    { size: 7.4, align: 'left', padX: 4 }
  );
  y += 18;

  const aptCols: Array<{
    key: AptitudCertificadoData['aptitud'];
    label: string;
    lw: number;
    bw: number;
  }> = [
    { key: 'APTO', label: 'APTO', lw: 84, bw: 26 },
    { key: 'OBSERVACION', label: 'APTO EN OBSERVACIÓN', lw: 142, bw: 26 },
    { key: 'LIMITACIONES', label: 'APTO CON LIMITACIONES', lw: 122, bw: 26 },
    { key: 'NO_APTO', label: 'NO APTO', lw: 91.28, bw: 26 },
  ];
  cx = L;
  aptCols.forEach((ap) => {
    box(cx, y, ap.lw, 22, COLORS.green, thin);
    txt(ap.label, cx, y, ap.lw, 22, { size: 6.9, align: 'center', padX: 2 });
    cx += ap.lw;
    box(cx, y, ap.bw, 22, COLORS.white, thin);
    if (d.aptitud === ap.key) {
      txt('X', cx, y, ap.bw, 22, { size: 10.5, bold: true, align: 'center' });
    }
    cx += ap.bw;
  });
  y += 22;

  box(L, y, W, 16, COLORS.white, thin);
  txt('DETALLE DE OBSERVACIONES:', L, y, W, 16, {
    size: 7.2,
    align: 'left',
    padX: 3,
  });
  y += 16;

  drawLinedTextBox(d.detalleObservaciones, L, y, W, 4, 21, 7.8);
  y += 4 * 21;
  blockFrame(L, cTop, W, y - cTop);
  y += 14;

  // ---------------------- SECCIÓN D ----------------------
  const dTop = y;
  box(L, y, W, 16, COLORS.secBar, med);
  txt('D. RECOMENDACIONES/OBSERVACIONES', L, y, W, 16, {
    size: 8.5,
    bold: true,
    align: 'left',
    padX: 4,
  });
  y += 16;

  drawLinedTextBox(d.recomendaciones, L, y, W, 5, 22, 7.8);
  y += 5 * 22;

  box(L, y, W, 17, COLORS.white, thin);
  txt('Observación:', L, y, W, 17, {
    size: 7.4,
    bold: true,
    align: 'left',
    padX: 4,
  });
  y += 17;

  drawLinedTextBox(d.observacion, L, y, W, 2, 22, 7.8);
  y += 2 * 22;
  blockFrame(L, dTop, W, y - dTop);
  y += 14;

  // ---------------------- DECLARACIÓN DE CERTIFICACIÓN ----------------------
  const certTop = y;
  box(L, y, W, 33, COLORS.green, thin);
  txt(
    'Con este documento certifico que el trabajador se ha sometido a la evaluación médica requerida para (el ingreso /la ejecución/ el reingreso y retiro) al puesto laboral y se le ha informado sobre los riesgos relacionados con el trabajo emitiendo recomendaciones relacionadas con su estado de salud.',
    L,
    y,
    W,
    33,
    { size: 7.3, bold: true, align: 'left', padX: 4, lineFactor: 1.25 }
  );
  y += 33;

  box(L, y, W, 20, COLORS.white, thin);
  txt(
    'La presente certificación se expide con base en el formulario de Evaluación Ocupacional , el cual tiene carácter de confidencial.',
    L,
    y,
    W,
    20,
    { size: 7.0, bold: false, align: 'left', padX: 4 }
  );
  y += 20;
  blockFrame(L, certTop, W, y - certTop);
  y += 15;

  // ---------------------- SECCIÓN E Y SECCIÓN F ----------------------
  const efTop = y;
  const eW = 398;
  const gapEF = 14;
  const fX = L + eW + gapEF;
  const fW = W - eW - gapEF;

  // Bloque E
  box(L, efTop, eW, 16, COLORS.secBar, med);
  txt('E. DATOS DEL PROFESIONAL', L, efTop, eW, 16, {
    size: 8.5,
    bold: true,
    align: 'left',
    padX: 4,
  });

  const eCols = [48, 108, 42, 68, 38, eW - 304]; // 398
  let ex = L;
  const ey = efTop + 16;
  const eh = 46;

  box(ex, ey, eCols[0], eh, COLORS.green, thin);
  txt('NOMBRE Y APELLIDO', ex, ey, eCols[0], eh, {
    size: 6.2,
    align: 'center',
    padX: 2,
  });
  ex += eCols[0];

  box(ex, ey, eCols[1], eh, COLORS.white, thin);
  txt(d.medicoNombre, ex, ey, eCols[1], eh, {
    size: 7.8,
    align: 'center',
    padX: 3,
    lineFactor: 1.25,
  });
  ex += eCols[1];

  box(ex, ey, eCols[2], eh, COLORS.green, thin);
  txt('CÓDIGO MEDICO', ex, ey, eCols[2], eh, {
    size: 6.2,
    align: 'center',
    padX: 2,
  });
  ex += eCols[2];

  box(ex, ey, eCols[3], eh, COLORS.white, thin);
  txt(d.medicoCodigo, ex, ey, eCols[3], eh, {
    size: 8.0,
    align: 'center',
    padX: 2,
  });
  ex += eCols[3];

  box(ex, ey, eCols[4], eh, COLORS.green, thin);
  txt('FIRMA Y SELLO', ex, ey, eCols[4], eh, {
    size: 6.2,
    align: 'center',
    padX: 2,
  });
  ex += eCols[4];

  box(ex, ey, eCols[5], eh, COLORS.white, thin);
  blockFrame(L, efTop, eW, 16 + eh);

  // Bloque F
  box(fX, efTop, fW, 16, COLORS.secBar, med);
  txt('F. FIRMA DEL USUARIO', fX, efTop, fW, 16, {
    size: 8.5,
    bold: true,
    align: 'left',
    padX: 4,
  });
  box(fX, ey, fW, eh, COLORS.white, thin);
  blockFrame(fX, efTop, fW, 16 + eh);

  const filename = previewAptitudCertificadoFilename(worker, 'pdf', opts);
  const blob = doc.output('blob');
  return { blob, filename };
}

// =============================================================================
// GENERADOR EXCEL EXACTO — 1 HOJA A4 VERTICAL (.xlsx con exceljs)
// =============================================================================

export async function generateAptitudCertificadoExcel(
  worker: WorkerProfile,
  context?: AptitudCertificadoContextData,
  opts?: AptitudCertificadoFilenameOptions
): Promise<void> {
  const { blob, filename } = await generateAptitudCertificadoExcelBlob(
    worker,
    context,
    opts
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function generateAptitudCertificadoExcelBlob(
  worker: WorkerProfile,
  context?: AptitudCertificadoContextData,
  opts?: AptitudCertificadoFilenameOptions
): Promise<{ blob: Blob; filename: string }> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const d = resolveData(worker, context);
  const dateParts = parseDateParts(d.fechaEmision);

  const wb = new ExcelJS.Workbook();
  wb.creator = d.institucion || DEFAULT_APTITUD_INSTITUCION;
  wb.created = new Date();

  const thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const med = { style: 'medium' as const, color: { argb: 'FF000000' } };
  const fontName = 'Arial';

  const makeFill = (hex: string) => ({
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: hexToArgb(hex) },
  });

  // 24 columnas precisas (~543 pt total) para replicar exactamente A-F en 1 hoja A4
  const colWidthsPt = [
    22, 22, 22, 22, 22, 22, // 1-6 (132)
    24, 24, 24, 24, 24, 24, // 7-12 (144)
    24, 24, 22, 22, 22, 22, // 13-18 (136)
    16, 22, 22, 22, 24, 25, // 19-24 (131)
  ]; // total: 543 pt

  const ws = wb.addWorksheet('Certificado Aptitud Médica', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
      margins: {
        left: 0.28,
        right: 0.28,
        top: 0.3,
        bottom: 0.3,
        header: 0.1,
        footer: 0.1,
      },
    },
  });
  ws.columns = colWidthsPt.map((pt) => ({ width: ptToExcelColWidth(pt) }));

  const paintBox = (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    cellOpts: {
      value?: string;
      fill?: string;
      size?: number;
      bold?: boolean;
      align?: 'left' | 'center' | 'right';
      valign?: 'top' | 'middle' | 'bottom';
      wrap?: boolean;
      border?: typeof thin | typeof med;
    } = {}
  ) => {
    if (r1 !== r2 || c1 !== c2) {
      ws.mergeCells(r1, c1, r2, c2);
    }
    const b = cellOpts.border || thin;
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = ws.getCell(r, c);
        if (cellOpts.fill) {
          cell.fill = makeFill(cellOpts.fill);
        }
        cell.border = {
          top: r === r1 ? b : undefined,
          bottom: r === r2 ? b : undefined,
          left: c === c1 ? b : undefined,
          right: c === c2 ? b : undefined,
        };
      }
    }
    const topLeft = ws.getCell(r1, c1);
    if (cellOpts.value !== undefined) topLeft.value = cellOpts.value;
    topLeft.font = {
      name: fontName,
      size: cellOpts.size ?? 8,
      bold: Boolean(cellOpts.bold),
      color: { argb: 'FF000000' },
    };
    topLeft.alignment = {
      horizontal: cellOpts.align ?? 'center',
      vertical: cellOpts.valign ?? 'middle',
      wrapText: cellOpts.wrap ?? true,
    };
  };

  const applyOuterMedium = (r1: number, c1: number, r2: number, c2: number) => {
    for (let c = c1; c <= c2; c++) {
      const top = ws.getCell(r1, c);
      top.border = { ...top.border, top: med };
      const bot = ws.getCell(r2, c);
      bot.border = { ...bot.border, bottom: med };
    }
    for (let r = r1; r <= r2; r++) {
      const lf = ws.getCell(r, c1);
      lf.border = { ...lf.border, left: med };
      const rt = ws.getCell(r, c2);
      rt.border = { ...rt.border, right: med };
    }
  };

  const setRowH = (row: number, h: number) => {
    ws.getRow(row).height = h;
  };

  // Título
  setRowH(1, 22);
  paintBox(1, 1, 1, 24, {
    value: 'CERTIFICADO - EVALUACIÓN MÉDICA OCUPACIONAL',
    fill: COLORS.secBar,
    size: 10.5,
    bold: true,
    border: med,
  });

  setRowH(2, 9);

  // A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO
  setRowH(3, 17);
  paintBox(3, 1, 3, 24, {
    value: 'A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO',
    fill: COLORS.secBar,
    size: 8.5,
    bold: true,
    align: 'left',
  });
  setRowH(4, 26);
  paintBox(4, 1, 4, 6, {
    value: 'INSTITUCIÓN DEL SISTEMA',
    fill: COLORS.green,
    size: 6.8,
  });
  paintBox(4, 7, 4, 10, { value: 'RUC', fill: COLORS.green, size: 6.8 });
  paintBox(4, 11, 4, 12, { value: 'CIIU', fill: COLORS.green, size: 6.8 });
  paintBox(4, 13, 4, 17, {
    value: 'ESTABLECIMIENTO /CENTRO DE TRABAJO',
    fill: COLORS.green,
    size: 6.8,
  });
  paintBox(4, 18, 4, 21, {
    value: 'NÚMERO DE FORMULARIO',
    fill: COLORS.green,
    size: 6.8,
  });
  paintBox(4, 22, 4, 24, {
    value: 'NÚMERO DE ARCHIVO',
    fill: COLORS.green,
    size: 6.8,
  });

  setRowH(5, 22);
  paintBox(5, 1, 5, 6, { value: d.institucion, size: 8 });
  paintBox(5, 7, 5, 10, { value: d.ruc, size: 8 });
  paintBox(5, 11, 5, 12, { value: d.ciiu, size: 8 });
  paintBox(5, 13, 5, 17, { value: d.establecimiento, size: 8 });
  paintBox(5, 18, 5, 21, { value: d.numeroFormulario, size: 8 });
  paintBox(5, 22, 5, 24, { value: d.numeroArchivo, size: 8 });

  setRowH(6, 22);
  paintBox(6, 1, 6, 5, {
    value: 'PRIMER APELLIDO',
    fill: COLORS.green,
    size: 6.8,
  });
  paintBox(6, 6, 6, 10, {
    value: 'SEGUNDO APELLIDO',
    fill: COLORS.green,
    size: 6.8,
  });
  paintBox(6, 11, 6, 14, {
    value: 'PRIMER NOMBRE',
    fill: COLORS.green,
    size: 6.8,
  });
  paintBox(6, 15, 6, 18, {
    value: 'SEGUNDO NOMBRE',
    fill: COLORS.green,
    size: 6.8,
  });
  paintBox(6, 19, 6, 20, { value: 'SEXO', fill: COLORS.green, size: 6.8 });
  paintBox(6, 21, 6, 24, {
    value: 'PUESTO DE TRABAJO (CIUO)',
    fill: COLORS.green,
    size: 6.8,
  });

  setRowH(7, 22);
  paintBox(7, 1, 7, 5, { value: d.primerApellido, size: 8 });
  paintBox(7, 6, 7, 10, { value: d.segundoApellido, size: 8 });
  paintBox(7, 11, 7, 14, { value: d.primerNombre, size: 8 });
  paintBox(7, 15, 7, 18, { value: d.segundoNombre, size: 8 });
  paintBox(7, 19, 7, 20, { value: d.sexo, size: 8 });
  paintBox(7, 21, 7, 24, { value: d.puestoCiuo, size: 7.4 });
  applyOuterMedium(3, 1, 7, 24);

  setRowH(8, 12);

  // B. DATOS GENERALES
  setRowH(9, 17);
  paintBox(9, 1, 9, 24, {
    value: 'B. DATOS GENERALES',
    fill: COLORS.secBar,
    size: 8.5,
    bold: true,
    align: 'left',
  });
  setRowH(10, 12);
  setRowH(11, 18);
  setRowH(12, 10);
  setRowH(13, 18);
  setRowH(14, 10);

  // Fondo blanco continuo para B
  for (let r = 10; r <= 14; r++) {
    for (let c = 1; c <= 24; c++) {
      ws.getCell(r, c).fill = makeFill(COLORS.white);
    }
  }
  ws.mergeCells(11, 1, 11, 5);
  const bDateLbl = ws.getCell(11, 1);
  bDateLbl.value = 'FECHA DE EMISIÓN:';
  bDateLbl.font = { name: fontName, size: 7.5 };
  bDateLbl.alignment = { horizontal: 'left', vertical: 'middle' };

  paintBox(11, 6, 11, 7, { value: dateParts.yyyy, size: 8.5 });
  paintBox(11, 8, 11, 8, { value: dateParts.mm, size: 8.5 });
  paintBox(11, 9, 11, 9, { value: dateParts.dd, size: 8.5 });

  const subLbl = (c1: number, c2: number, text: string) => {
    if (c1 !== c2) ws.mergeCells(12, c1, 12, c2);
    const cell = ws.getCell(12, c1);
    cell.value = text;
    cell.font = { name: fontName, size: 6 };
    cell.alignment = { horizontal: 'center', vertical: 'top' };
  };
  subLbl(6, 7, 'aaaa');
  subLbl(8, 8, 'mm');
  subLbl(9, 9, 'dd');

  ws.mergeCells(13, 1, 13, 3);
  const bEvLbl = ws.getCell(13, 1);
  bEvLbl.value = 'EVALUACIÓN:';
  bEvLbl.font = { name: fontName, size: 7.5 };
  bEvLbl.alignment = { horizontal: 'left', vertical: 'middle' };

  const placeEval = (
    lc1: number,
    lc2: number,
    bc1: number,
    bc2: number,
    label: string,
    active: boolean
  ) => {
    ws.mergeCells(13, lc1, 13, lc2);
    const lCell = ws.getCell(13, lc1);
    lCell.value = label;
    lCell.font = { name: fontName, size: 7.5 };
    lCell.alignment = { horizontal: 'right', vertical: 'middle' };
    paintBox(13, bc1, 13, bc2, {
      value: active ? 'X' : '',
      size: 9.5,
      bold: true,
    });
  };
  placeEval(4, 5, 6, 7, 'INGRESO', d.evaluacion === 'INGRESO');
  placeEval(9, 11, 12, 13, 'PERIÓDICO', d.evaluacion === 'PERIODICO');
  placeEval(15, 17, 18, 19, 'REINTEGRO', d.evaluacion === 'REINTEGRO');
  placeEval(20, 21, 22, 23, 'RETIRO', d.evaluacion === 'RETIRO');
  applyOuterMedium(9, 1, 14, 24);

  setRowH(15, 12);

  // C. APTITUD MÉDICA PARA EL TRABAJO
  setRowH(16, 17);
  paintBox(16, 1, 16, 24, {
    value: 'C. APTITUD MÉDICA PARA EL TRABAJO',
    fill: COLORS.secBar,
    size: 8.5,
    bold: true,
    align: 'left',
  });
  setRowH(17, 18);
  paintBox(17, 1, 17, 24, {
    value:
      'Después de la valoración médica ocupacional se certifica que la persona en mención, es calificada como:',
    size: 7.5,
    align: 'left',
  });
  setRowH(18, 22);
  paintBox(18, 1, 18, 4, { value: 'APTO', fill: COLORS.green, size: 7.2 });
  paintBox(18, 5, 18, 5, {
    value: d.aptitud === 'APTO' ? 'X' : '',
    size: 10.5,
    bold: true,
  });
  paintBox(18, 6, 18, 11, {
    value: 'APTO EN OBSERVACIÓN',
    fill: COLORS.green,
    size: 7.2,
  });
  paintBox(18, 12, 18, 12, {
    value: d.aptitud === 'OBSERVACION' ? 'X' : '',
    size: 10.5,
    bold: true,
  });
  paintBox(18, 13, 18, 18, {
    value: 'APTO CON LIMITACIONES',
    fill: COLORS.green,
    size: 7.2,
  });
  paintBox(18, 19, 18, 19, {
    value: d.aptitud === 'LIMITACIONES' ? 'X' : '',
    size: 10.5,
    bold: true,
  });
  paintBox(18, 20, 18, 23, {
    value: 'NO APTO',
    fill: COLORS.green,
    size: 7.2,
  });
  paintBox(18, 24, 18, 24, {
    value: d.aptitud === 'NO_APTO' ? 'X' : '',
    size: 10.5,
    bold: true,
  });

  setRowH(19, 17);
  paintBox(19, 1, 19, 24, {
    value: 'DETALLE DE OBSERVACIONES:',
    size: 7.5,
    align: 'left',
  });
  for (let r = 20; r <= 23; r++) {
    setRowH(r, 21);
    paintBox(r, 1, r, 24, {
      value: r === 20 ? d.detalleObservaciones : '',
      size: 8,
      align: 'left',
      valign: 'top',
    });
  }
  if (d.detalleObservaciones) {
    ws.unMergeCells(20, 1, 20, 24);
    ws.unMergeCells(21, 1, 21, 24);
    ws.unMergeCells(22, 1, 22, 24);
    ws.unMergeCells(23, 1, 23, 24);
    paintBox(20, 1, 23, 24, {
      value: d.detalleObservaciones,
      size: 8,
      align: 'left',
      valign: 'top',
    });
  }
  applyOuterMedium(16, 1, 23, 24);

  setRowH(24, 12);

  // D. RECOMENDACIONES / OBSERVACIONES
  setRowH(25, 17);
  paintBox(25, 1, 25, 24, {
    value: 'D. RECOMENDACIONES/OBSERVACIONES',
    fill: COLORS.secBar,
    size: 8.5,
    bold: true,
    align: 'left',
  });
  for (let r = 26; r <= 30; r++) setRowH(r, 22);
  paintBox(26, 1, 30, 24, {
    value: d.recomendaciones,
    size: 8,
    align: 'left',
    valign: 'top',
  });
  setRowH(31, 18);
  paintBox(31, 1, 31, 24, {
    value: 'Observación:',
    size: 7.5,
    bold: true,
    align: 'left',
  });
  setRowH(32, 22);
  setRowH(33, 22);
  paintBox(32, 1, 33, 24, {
    value: d.observacion,
    size: 8,
    align: 'left',
    valign: 'top',
  });
  applyOuterMedium(25, 1, 33, 24);

  setRowH(34, 12);

  // Declaración de certificación
  setRowH(35, 34);
  paintBox(35, 1, 35, 24, {
    value:
      'Con este documento certifico que el trabajador se ha sometido a la evaluación médica requerida para (el ingreso /la ejecución/ el reingreso y retiro) al puesto laboral y se le ha informado sobre los riesgos relacionados con el trabajo emitiendo recomendaciones relacionadas con su estado de salud.',
    fill: COLORS.green,
    size: 7.5,
    bold: true,
    align: 'left',
  });
  setRowH(36, 20);
  paintBox(36, 1, 36, 24, {
    value:
      'La presente certificación se expide con base en el formulario de Evaluación Ocupacional , el cual tiene carácter de confidencial.',
    size: 7.2,
    align: 'left',
  });
  applyOuterMedium(35, 1, 36, 24);

  setRowH(37, 13);

  // E. DATOS DEL PROFESIONAL y F. FIRMA DEL USUARIO
  setRowH(38, 17);
  setRowH(39, 46);
  paintBox(38, 1, 38, 18, {
    value: 'E. DATOS DEL PROFESIONAL',
    fill: COLORS.secBar,
    size: 8.5,
    bold: true,
    align: 'left',
  });
  paintBox(39, 1, 39, 2, {
    value: 'NOMBRE Y APELLIDO',
    fill: COLORS.green,
    size: 6.5,
  });
  paintBox(39, 3, 39, 7, { value: d.medicoNombre, size: 8 });
  paintBox(39, 8, 39, 9, {
    value: 'CÓDIGO MEDICO',
    fill: COLORS.green,
    size: 6.5,
  });
  paintBox(39, 10, 39, 12, { value: d.medicoCodigo, size: 8.2 });
  paintBox(39, 13, 39, 14, {
    value: 'FIRMA Y SELLO',
    fill: COLORS.green,
    size: 6.5,
  });
  paintBox(39, 15, 39, 18, { value: '', size: 8 });
  applyOuterMedium(38, 1, 39, 18);

  paintBox(38, 20, 38, 24, {
    value: 'F. FIRMA DEL USUARIO',
    fill: COLORS.secBar,
    size: 8.5,
    bold: true,
    align: 'left',
  });
  paintBox(39, 20, 39, 24, { value: '', size: 8 });
  applyOuterMedium(38, 20, 39, 24);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = previewAptitudCertificadoFilename(worker, 'xlsx', opts);
  return { blob, filename };
}
