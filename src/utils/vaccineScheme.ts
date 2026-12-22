import {
  normalizeBirthDateToISO,
  type VaccineCatalogItem,
  type VaccineDoseConfig,
  type VaccineDoseDetail,
  type VaccineWorkerRecord,
} from '../types/sso';

export type DoseSlotStatus = 'applied' | 'scheduled' | 'missing';

export function isBoosterDoseLabel(label?: string): boolean {
  const norm = String(label || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm) return false;
  return /\brefuerz|\bbooster|\bref\.?\s*\d*\b/i.test(norm);
}

export function isBoosterDoseConfig(dose?: Pick<VaccineDoseConfig, 'label' | 'isBooster'>): boolean {
  if (!dose) return false;
  if (typeof dose.isBooster === 'boolean') return dose.isBooster;
  return isBoosterDoseLabel(dose.label);
}

export interface VaccineDoseSlot {
  label: string;
  rawValue: string;
  isoDate: string;
  displayDate: string;
  status: DoseSlotStatus;
  lote?: string;
  aplicadoPor?: string;
  institucion?: string;
}

export interface VaccineBreakdownItem {
  key: string;
  name: string;
  slots: VaccineDoseSlot[];
  appliedCount: number;
  scheduledCount: number;
  missingCount: number;
}

export const DEFAULT_VACCINE_SCHEME: VaccineCatalogItem[] = [
  {
    key: 'hep',
    name: 'Hepatitis A y B',
    shortName: 'Hepatitis A/B',
    isBuiltIn: true,
    includeInAlerts: true,
    doses: [
      { label: '1ra Dosis', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' },
      { label: '2da Dosis (+1 mes)', offsetAmount: 1, offsetUnit: 'months', fixedDate: '' },
      { label: '3ra Dosis (+6 meses)', offsetAmount: 5, offsetUnit: 'months', fixedDate: '' },
      { label: 'Refuerzo 1 (5 años)', offsetAmount: 5, offsetUnit: 'years', fixedDate: '' },
      { label: 'Refuerzo 2 (5 años)', offsetAmount: 5, offsetUnit: 'years', fixedDate: '' },
      { label: 'Refuerzo 3 (5 años)', offsetAmount: 5, offsetUnit: 'years', fixedDate: '' },
    ],
  },
  {
    key: 'tet',
    name: 'Tétanos / Difteria',
    shortName: 'Tétanos/Dift.',
    isBuiltIn: true,
    includeInAlerts: true,
    doses: [
      { label: '1ra Dosis', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' },
      { label: '2da Dosis (+1 mes)', offsetAmount: 1, offsetUnit: 'months', fixedDate: '' },
      { label: '3ra Dosis (+6 meses)', offsetAmount: 5, offsetUnit: 'months', fixedDate: '' },
      { label: '4ta Dosis (+1 año)', offsetAmount: 1, offsetUnit: 'years', fixedDate: '' },
      { label: '5ta Dosis (+1 año)', offsetAmount: 1, offsetUnit: 'years', fixedDate: '' },
      { label: 'Refuerzo 1 (10 años)', offsetAmount: 10, offsetUnit: 'years', fixedDate: '' },
      { label: 'Refuerzo 2 (10 años)', offsetAmount: 10, offsetUnit: 'years', fixedDate: '' },
    ],
  },
  {
    key: 'tif',
    name: 'Fiebre Tifoidea',
    shortName: 'Tifoidea',
    isBuiltIn: true,
    includeInAlerts: true,
    doses: [
      { label: 'Dosis Única', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' },
      { label: 'Refuerzo (3 años)', offsetAmount: 3, offsetUnit: 'years', fixedDate: '' },
    ],
  },
  {
    key: 'fa',
    name: 'Fiebre Amarilla',
    shortName: 'F. Amarilla',
    isBuiltIn: true,
    includeInAlerts: true,
    doses: [
      { label: 'Dosis Única', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' },
      { label: 'Refuerzo (10 años)', offsetAmount: 10, offsetUnit: 'years', fixedDate: '' },
    ],
  },
  {
    key: 'cov',
    name: 'COVID-19',
    shortName: 'COVID-19',
    isBuiltIn: true,
    includeInAlerts: false,
    doses: [
      { label: '1ra Dosis', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' },
      { label: '2da Dosis', offsetAmount: 1, offsetUnit: 'months', fixedDate: '' },
      { label: 'Refuerzo 1', offsetAmount: 6, offsetUnit: 'months', fixedDate: '' },
      { label: 'Refuerzo 2', offsetAmount: 1, offsetUnit: 'years', fixedDate: '' },
    ],
  },
  {
    key: 'inf',
    name: 'Influenza Estacional',
    shortName: 'Influenza',
    isBuiltIn: true,
    includeInAlerts: false,
    doses: [
      { label: 'Dosis Anual', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' },
    ],
  },
  {
    key: 'sar',
    name: 'SAR / Otros',
    shortName: 'SAR / Otros',
    isBuiltIn: true,
    includeInAlerts: false,
    doses: [
      { label: 'Dosis Única / Control', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' },
    ],
  },
];

export function cloneDefaultVaccineScheme(): VaccineCatalogItem[] {
  return DEFAULT_VACCINE_SCHEME.map((item) => ({
    ...item,
    doses: item.doses.map((d) => ({ ...d })),
  }));
}

function normalizeDoseConfig(raw: unknown, idx: number): VaccineDoseConfig {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<VaccineDoseConfig>;
  const unit: VaccineDoseConfig['offsetUnit'] =
    d.offsetUnit === 'days' || d.offsetUnit === 'months' || d.offsetUnit === 'years'
      ? d.offsetUnit
      : 'months';
  const amount =
    typeof d.offsetAmount === 'number' && !Number.isNaN(d.offsetAmount) && d.offsetAmount >= 0
      ? Math.floor(d.offsetAmount)
      : idx === 0
        ? 0
        : 1;
  const label = String(d.label || (idx === 0 ? '1ra Dosis' : `Dosis ${idx + 1}`)).trim();
  return {
    label,
    offsetAmount: amount,
    offsetUnit: unit,
    fixedDate: normalizeBirthDateToISO(d.fixedDate || ''),
    isBooster: typeof d.isBooster === 'boolean' ? d.isBooster : isBoosterDoseLabel(label),
  };
}

export function normalizeVaccineScheme(raw: unknown): VaccineCatalogItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return cloneDefaultVaccineScheme();
  }

  const result: VaccineCatalogItem[] = [];
  const seen = new Set<string>();

  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const v = item as Partial<VaccineCatalogItem>;
    const key = String(v.key || `vac_${idx}`).trim();
    if (!key || seen.has(key)) return;
    seen.add(key);

    const builtInMatch = DEFAULT_VACCINE_SCHEME.find((def) => def.key === key);
    const name = String(v.name || builtInMatch?.name || 'Vacuna').trim();
    const shortName = String(v.shortName || builtInMatch?.shortName || name).trim();
    const doses: VaccineDoseConfig[] =
      Array.isArray(v.doses) && v.doses.length > 0
        ? v.doses.map((d, dIdx) => normalizeDoseConfig(d, dIdx))
        : builtInMatch
          ? builtInMatch.doses.map((d) => ({ ...d }))
          : [{ label: '1ra Dosis', offsetAmount: 0, offsetUnit: 'days', fixedDate: '' }];

    result.push({
      key,
      name,
      shortName,
      isBuiltIn: Boolean(builtInMatch || v.isBuiltIn),
      includeInAlerts:
        v.includeInAlerts !== undefined
          ? Boolean(v.includeInAlerts)
          : builtInMatch
            ? builtInMatch.includeInAlerts
            : true,
      doses,
    });
  });

  // Garantizar que las vacunas base del formato siempre existan
  DEFAULT_VACCINE_SCHEME.forEach((def) => {
    if (!seen.has(def.key)) {
      result.push({
        ...def,
        doses: def.doses.map((d) => ({ ...d })),
      });
    }
  });

  return result;
}

export function getWorkerVaccineDoses(
  worker: VaccineWorkerRecord,
  vac: VaccineCatalogItem
): string[] {
  const len = Math.max(1, vac.doses.length);
  let raw: string[] = [];

  if (
    vac.key === 'fa' ||
    vac.key === 'tif' ||
    vac.key === 'hep' ||
    vac.key === 'tet' ||
    vac.key === 'cov'
  ) {
    const baseArr = Array.isArray(worker[vac.key]) ? worker[vac.key] : [];
    const customExt = worker.customVaccines?.[vac.key] || [];
    raw = baseArr.length >= customExt.length ? [...baseArr] : [...customExt];
  } else if (vac.key === 'inf' || vac.key === 'sar') {
    const customExt = worker.customVaccines?.[vac.key] || [];
    const firstVal = worker[vac.key] || customExt[0] || '';
    raw = customExt.length > 0 ? [firstVal, ...customExt.slice(1)] : [firstVal];
  } else {
    raw = [...(worker.customVaccines?.[vac.key] || [])];
  }

  const out: string[] = [];
  const totalSlots = Math.max(len, raw.length);
  for (let i = 0; i < totalSlots; i++) {
    out.push(String(raw[i] || '').trim());
  }
  return out;
}

export function setWorkerVaccineDoses(
  worker: VaccineWorkerRecord,
  key: string,
  doses: string[]
): VaccineWorkerRecord {
  const clean = doses.map((v) => String(v || '').trim());
  const nextCustom = { ...(worker.customVaccines || {}) };

  if (key === 'fa' || key === 'tif' || key === 'hep' || key === 'tet' || key === 'cov') {
    return {
      ...worker,
      [key]: clean,
      customVaccines: nextCustom,
    };
  }

  if (key === 'inf' || key === 'sar') {
    if (clean.length > 1) {
      nextCustom[key] = clean;
    } else {
      delete nextCustom[key];
    }
    return {
      ...worker,
      [key]: clean[0] || '',
      customVaccines: nextCustom,
    };
  }

  nextCustom[key] = clean;
  return {
    ...worker,
    customVaccines: nextCustom,
  };
}

export function getWorkerVaccineDoseDetails(
  worker: VaccineWorkerRecord,
  vac: VaccineCatalogItem
): VaccineDoseDetail[] {
  const len = Math.max(1, vac.doses.length, getWorkerVaccineDoses(worker, vac).length);
  const raw = worker.doseDetails?.[vac.key] || [];
  const out: VaccineDoseDetail[] = [];
  for (let i = 0; i < len; i++) {
    const item = raw[i] || {};
    out.push({
      lote: String(item.lote || '').trim(),
      aplicadoPor: String(item.aplicadoPor || '').trim(),
      institucion: String(item.institucion || '').trim(),
    });
  }
  return out;
}

export function setWorkerVaccineDoseDetails(
  worker: VaccineWorkerRecord,
  key: string,
  details: VaccineDoseDetail[]
): VaccineWorkerRecord {
  const clean = details.map((item) => ({
    lote: String(item?.lote || '').trim(),
    aplicadoPor: String(item?.aplicadoPor || '').trim(),
    institucion: String(item?.institucion || '').trim(),
  }));
  const hasAny = clean.some((d) => d.lote || d.aplicadoPor || d.institucion);
  const nextDetails = { ...(worker.doseDetails || {}) };
  if (hasAny) {
    nextDetails[key] = clean;
  } else {
    delete nextDetails[key];
  }
  return {
    ...worker,
    doseDetails: nextDetails,
  };
}

function getTodayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIsoToShort(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function buildVaccineBreakdown(
  imm: VaccineWorkerRecord,
  scheme: VaccineCatalogItem[] = DEFAULT_VACCINE_SCHEME,
  todayISO: string = getTodayLocalISO()
): VaccineBreakdownItem[] {
  const activeScheme = scheme.length > 0 ? scheme : DEFAULT_VACCINE_SCHEME;

  return activeScheme.map((vac) => {
    const rawValues = getWorkerVaccineDoses(imm, vac);
    const details = getWorkerVaccineDoseDetails(imm, vac);
    const slotCount = Math.max(vac.doses.length, rawValues.length);
    const slots: VaccineDoseSlot[] = [];

    for (let i = 0; i < slotCount; i++) {
      const label = vac.doses[i]?.label || `Dosis ${i + 1}`;
      const rawValue = String(rawValues[i] || '').trim();
      const det = details[i] || {};
      const lote = String(det.lote || '').trim();
      const aplicadoPor = String(det.aplicadoPor || '').trim();
      const institucion = String(det.institucion || '').trim();

      if (!rawValue) {
        slots.push({
          label,
          rawValue: '',
          isoDate: '',
          displayDate: '',
          status: 'missing',
          lote,
          aplicadoPor,
          institucion,
        });
        continue;
      }

      const isoDate = normalizeBirthDateToISO(rawValue);
      const upperRaw = rawValue.toUpperCase();
      let status: DoseSlotStatus = 'applied';

      if (
        upperRaw === 'FALTA' ||
        upperRaw === 'PENDIENTE' ||
        upperRaw === 'SIN DOSIS' ||
        upperRaw === 'N/A' ||
        upperRaw === '-'
      ) {
        status = 'missing';
      } else if (isoDate && isoDate > todayISO) {
        status = 'scheduled';
      }

      slots.push({
        label,
        rawValue,
        isoDate,
        displayDate: isoDate ? formatIsoToShort(isoDate) : rawValue,
        status,
        lote,
        aplicadoPor,
        institucion,
      });
    }

    return {
      key: vac.key,
      name: vac.name,
      slots,
      appliedCount: slots.filter((s) => s.status === 'applied').length,
      scheduledCount: slots.filter((s) => s.status === 'scheduled').length,
      missingCount: slots.filter((s) => s.status === 'missing').length,
    };
  });
}
