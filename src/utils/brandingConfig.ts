import { EMBEDDED_LOGO_B64 } from '../data/botiquinesLogo';

export type BrandLogoMode = 'default' | 'custom' | 'none';

export interface BrandCodes {
  certPrefix: string;
  dm18: string;
  dm16: string;
  morbidity: string;
  morbidityRev: string;
  priority: string;
  priorityRev: string;
  botiquines: string;
  botiquinesRev: string;
  inventario: string;
  inventarioRev: string;
  certReport: string;
  certReportRev: string;
}

export interface BrandConfig {
  companyName: string;
  shortName: string;
  ruc: string;
  subtitle: string;
  documentPrefix: string;
  logoMode: BrandLogoMode;
  logoDataUrl: string;
  showLogoInExports: boolean;
  qrEnabled: boolean;
  codes: BrandCodes;
  updatedAt?: string;
}

export const BRANDING_STORAGE_KEY = 'sdso_branding_config_v1';
export const BRANDING_CHANGED_EVENT = 'sdso-branding-changed';

export const DEFAULT_BRAND_CODES: BrandCodes = {
  certPrefix: 'PECS-AR-',
  dm18: 'PECS-SSA-DM-18',
  dm16: 'PECS-SSA-DM-16',
  morbidity: 'PECS-SSA-MD-19',
  morbidityRev: '',
  priority: 'PECS-SSA-DM-07',
  priorityRev: 'REV 01',
  botiquines: 'PECS-RE-SSA-09 A',
  botiquinesRev: 'Rev. 04',
  inventario: '',
  inventarioRev: '',
  certReport: '',
  certReportRev: '',
};

export const DEFAULT_BRAND_CONFIG: BrandConfig = {
  companyName: 'PECKSAMBIENTE S.A.',
  shortName: 'SDSO',
  ruc: '',
  subtitle: 'Salud y Seguridad Ocupacional',
  documentPrefix: 'PECS',
  logoMode: 'default',
  logoDataUrl: '',
  showLogoInExports: true,
  qrEnabled: true,
  codes: { ...DEFAULT_BRAND_CODES },
};

const DEFAULT_LOGO_DATA_URL = EMBEDDED_LOGO_B64
  ? `data:image/png;base64,${EMBEDDED_LOGO_B64}`
  : '';

function cleanStr(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

export function normalizeBrandConfig(raw: unknown): BrandConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_BRAND_CONFIG,
      codes: { ...DEFAULT_BRAND_CODES },
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawCodes =
    obj.codes && typeof obj.codes === 'object'
      ? (obj.codes as Record<string, unknown>)
      : {};

  const logoModeRaw = obj.logoMode;
  const logoMode: BrandLogoMode =
    logoModeRaw === 'custom' || logoModeRaw === 'none' || logoModeRaw === 'default'
      ? logoModeRaw
      : typeof obj.logoDataUrl === 'string' && obj.logoDataUrl.startsWith('data:image/')
        ? 'custom'
        : 'default';

  const logoDataUrl =
    typeof obj.logoDataUrl === 'string' && obj.logoDataUrl.startsWith('data:image/')
      ? obj.logoDataUrl
      : '';

  return {
    companyName: cleanStr(obj.companyName, DEFAULT_BRAND_CONFIG.companyName) || DEFAULT_BRAND_CONFIG.companyName,
    shortName: cleanStr(obj.shortName, DEFAULT_BRAND_CONFIG.shortName) || DEFAULT_BRAND_CONFIG.shortName,
    ruc: cleanStr(obj.ruc, ''),
    subtitle: cleanStr(obj.subtitle, DEFAULT_BRAND_CONFIG.subtitle),
    documentPrefix:
      cleanStr(obj.documentPrefix, DEFAULT_BRAND_CONFIG.documentPrefix) ||
      DEFAULT_BRAND_CONFIG.documentPrefix,
    logoMode: logoMode === 'custom' && !logoDataUrl ? 'default' : logoMode,
    logoDataUrl,
    showLogoInExports:
      typeof obj.showLogoInExports === 'boolean' ? obj.showLogoInExports : true,
    qrEnabled:
      typeof obj.qrEnabled === 'boolean' ? obj.qrEnabled : true,
    codes: {
      certPrefix:
        cleanStr(rawCodes.certPrefix, DEFAULT_BRAND_CODES.certPrefix) ||
        DEFAULT_BRAND_CODES.certPrefix,
      dm18: cleanStr(rawCodes.dm18, DEFAULT_BRAND_CODES.dm18) || DEFAULT_BRAND_CODES.dm18,
      dm16: cleanStr(rawCodes.dm16, DEFAULT_BRAND_CODES.dm16) || DEFAULT_BRAND_CODES.dm16,
      morbidity:
        cleanStr(rawCodes.morbidity, DEFAULT_BRAND_CODES.morbidity) ||
        DEFAULT_BRAND_CODES.morbidity,
      morbidityRev: cleanStr(rawCodes.morbidityRev, DEFAULT_BRAND_CODES.morbidityRev),
      priority:
        cleanStr(rawCodes.priority, DEFAULT_BRAND_CODES.priority) ||
        DEFAULT_BRAND_CODES.priority,
      priorityRev:
        cleanStr(rawCodes.priorityRev, DEFAULT_BRAND_CODES.priorityRev),
      botiquines:
        cleanStr(rawCodes.botiquines, DEFAULT_BRAND_CODES.botiquines) ||
        DEFAULT_BRAND_CODES.botiquines,
      botiquinesRev:
        cleanStr(rawCodes.botiquinesRev, DEFAULT_BRAND_CODES.botiquinesRev),
      inventario: cleanStr(rawCodes.inventario, DEFAULT_BRAND_CODES.inventario),
      inventarioRev: cleanStr(rawCodes.inventarioRev, DEFAULT_BRAND_CODES.inventarioRev),
      certReport: cleanStr(rawCodes.certReport, DEFAULT_BRAND_CODES.certReport),
      certReportRev: cleanStr(rawCodes.certReportRev, DEFAULT_BRAND_CODES.certReportRev),
    },
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

let memoryBrandConfig: BrandConfig | null = null;

export function loadBrandConfig(): BrandConfig {
  if (typeof window === 'undefined') {
    return memoryBrandConfig || normalizeBrandConfig(DEFAULT_BRAND_CONFIG);
  }
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    if (raw) {
      const parsed = normalizeBrandConfig(JSON.parse(raw));
      memoryBrandConfig = parsed;
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  const fallback = normalizeBrandConfig(DEFAULT_BRAND_CONFIG);
  memoryBrandConfig = fallback;
  return fallback;
}

export function getBrandConfig(): BrandConfig {
  if (memoryBrandConfig) return memoryBrandConfig;
  return loadBrandConfig();
}

export function saveBrandConfigLocal(next: BrandConfig): BrandConfig {
  const normalized = normalizeBrandConfig(next);
  memoryBrandConfig = normalized;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage quota errors
    }
    window.dispatchEvent(
      new CustomEvent<BrandConfig>(BRANDING_CHANGED_EVENT, { detail: normalized })
    );
  }
  syncDocumentTitle(normalized);
  return normalized;
}

export function syncDocumentTitle(cfg: BrandConfig = getBrandConfig()): void {
  if (typeof document === 'undefined') return;
  const company = cfg.companyName.trim();
  const base = 'Sistema Documental en SSO';
  document.title = company ? `${base} — ${company}` : base;
}

export function getEffectiveLogoDataUrl(
  cfg: BrandConfig = getBrandConfig(),
  forExport = false
): string {
  if (forExport && !cfg.showLogoInExports) return '';
  if (cfg.logoMode === 'none') return '';
  if (cfg.logoMode === 'custom' && cfg.logoDataUrl) return cfg.logoDataUrl;
  return DEFAULT_LOGO_DATA_URL;
}

export function isQrEnabled(cfg: BrandConfig = getBrandConfig()): boolean {
  return cfg.qrEnabled !== false;
}

export function getBotiquinesCodeWithRev(cfg: BrandConfig = getBrandConfig()): string {
  return cfg.codes.botiquinesRev
    ? `${cfg.codes.botiquines} (${cfg.codes.botiquinesRev})`
    : cfg.codes.botiquines;
}

export function getPriorityCodeWithRev(cfg: BrandConfig = getBrandConfig()): string {
  return cfg.codes.priorityRev
    ? `${cfg.codes.priority} · ${cfg.codes.priorityRev}`
    : cfg.codes.priority;
}

export function getMorbidityCodeWithRev(cfg: BrandConfig = getBrandConfig()): string {
  return cfg.codes.morbidityRev
    ? `${cfg.codes.morbidity} · ${cfg.codes.morbidityRev}`
    : cfg.codes.morbidity;
}

export function getInventarioCodeWithRev(cfg: BrandConfig = getBrandConfig()): string {
  const code = cfg.codes.inventario.trim();
  const rev = cfg.codes.inventarioRev.trim();
  if (code && rev) return `${code} · ${rev}`;
  return code || rev;
}

export function getCertReportCodeWithRev(cfg: BrandConfig = getBrandConfig()): string {
  const code = cfg.codes.certReport.trim();
  const rev = cfg.codes.certReportRev.trim();
  if (code && rev) return `${code} · ${rev}`;
  return code || rev;
}

export function sanitizeFilenameToken(value: string, fallback = 'DOC'): string {
  const clean = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || fallback;
}

export function applyPrefixToCodes(prefix: string, current: BrandCodes): BrandCodes {
  const cleanPrefix = prefix
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/-+$/g, '');
  if (!cleanPrefix) return { ...current };

  const swapPrefix = (code: string, suffixFallback: string): string => {
    const trimmed = code.trim();
    if (!trimmed) return `${cleanPrefix}-${suffixFallback}`;
    const idx = trimmed.indexOf('-');
    if (idx > 0) {
      return `${cleanPrefix}${trimmed.slice(idx)}`;
    }
    return `${cleanPrefix}-${suffixFallback}`;
  };

  return {
    ...current,
    certPrefix: swapPrefix(current.certPrefix, 'AR-'),
    dm18: swapPrefix(current.dm18, 'SSA-DM-18'),
    dm16: swapPrefix(current.dm16, 'SSA-DM-16'),
    morbidity: swapPrefix(current.morbidity, 'SSA-MD-19'),
    priority: swapPrefix(current.priority, 'SSA-DM-07'),
    botiquines: swapPrefix(current.botiquines, 'RE-SSA-09 A'),
    inventario: current.inventario.trim()
      ? swapPrefix(current.inventario, 'SSA-INV-01')
      : '',
    certReport: current.certReport.trim()
      ? swapPrefix(current.certReport, 'SSA-AR-01')
      : '',
  };
}

export function replaceBrandCodes(
  text: string,
  cfg: BrandConfig = getBrandConfig()
): string {
  if (!text) return text;
  let out = text;
  if (cfg.companyName && cfg.companyName !== DEFAULT_BRAND_CONFIG.companyName) {
    out = out.replace(/PECKSAMBIENTE S\.A\./g, cfg.companyName);
  }
  if (cfg.codes.dm18 !== DEFAULT_BRAND_CODES.dm18) {
    out = out.replace(/PECS-SSA-DM-18/g, cfg.codes.dm18);
  }
  if (cfg.codes.dm16 !== DEFAULT_BRAND_CODES.dm16) {
    out = out.replace(/PECS-SSA-DM-16/g, cfg.codes.dm16);
  }
  if (cfg.codes.morbidity !== DEFAULT_BRAND_CODES.morbidity) {
    out = out.replace(/PECS-SSA-MD-19/g, cfg.codes.morbidity);
    out = out.replace(/PECS-SSA-DM-19/g, cfg.codes.morbidity);
  }
  if (cfg.codes.priority !== DEFAULT_BRAND_CODES.priority) {
    out = out.replace(/PECS-SSA-DM-07/g, cfg.codes.priority);
  }
  if (cfg.codes.botiquines !== DEFAULT_BRAND_CODES.botiquines) {
    out = out.replace(/PECS-RE-SSA-09 A/g, cfg.codes.botiquines);
    out = out.replace(/PECS-RE-SSA-09/g, cfg.codes.botiquines);
  }
  if (cfg.codes.botiquinesRev !== DEFAULT_BRAND_CODES.botiquinesRev) {
    out = out.replace(/Rev\. 04/g, cfg.codes.botiquinesRev || '');
  }
  if (cfg.codes.priorityRev !== DEFAULT_BRAND_CODES.priorityRev) {
    out = out.replace(/REV 01/g, cfg.codes.priorityRev || '');
  }
  return out;
}

export function buildSyncedTitleOverrides(
  cfg: BrandConfig,
  currentTitles: Record<string, string>
): Record<string, string> {
  const next = { ...currentTitles };
  next['app.shortName'] = cfg.shortName || DEFAULT_BRAND_CONFIG.shortName;
  next['app.companyName'] = cfg.companyName || DEFAULT_BRAND_CONFIG.companyName;
  next['morbidity.subtitle'] = getMorbidityCodeWithRev(cfg);
  next['immunizations.subtitle'] = cfg.codes.dm16;
  next['priority.subtitle'] = getPriorityCodeWithRev(cfg);
  next['dm18.title'] = cfg.codes.dm18;
  next['dm18.modalCreateTitle'] = `Registrar Nuevo Examen Ocupacional (${cfg.codes.dm18})`;
  next['botiquines.subtitle'] = `${cfg.companyName} · Fijos, Shelter, Proyectos y Vehiculares${
    cfg.codes.botiquinesRev ? ` · ${cfg.codes.botiquinesRev}` : ''
  }`;
  next['totalStats.subtitle'] = `Consolidado global en tiempo real de nómina, EMO ${cfg.codes.dm18}, morbilidad ${cfg.codes.morbidity}, inmunizaciones, grupos prioritarios, certificados, botiquines, inventario y pendientes.`;
  return next;
}

export async function compressLogoImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (PNG, JPG o WebP).');
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('La imagen supera 6 MB. Elige un archivo más liviano.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo procesar la imagen del logotipo.'));
    el.src = dataUrl;
  });

  const maxW = 420;
  const maxH = 160;
  const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
  const targetW = Math.max(1, Math.round(img.width * ratio));
  const targetH = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Preserve transparency for PNG/WebP; fall back to smaller WebP/JPEG if needed
  let out = canvas.toDataURL('image/png');
  if (out.length > 220_000) {
    const webp = canvas.toDataURL('image/webp', 0.85);
    if (webp.startsWith('data:image/webp') && webp.length < out.length) {
      out = webp;
    }
  }
  if (out.length > 260_000) {
    out = canvas.toDataURL('image/jpeg', 0.85);
  }
  if (out.length > 350_000) {
    throw new Error('El logotipo es demasiado pesado incluso optimizado. Usa una imagen más simple.');
  }
  return out;
}
