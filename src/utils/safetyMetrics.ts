import { COLLECTIONS, saveDocToCloud } from '../services/firebase';
import { SAFETY_DATA_DOC_ID } from './clinicalCloudSync';

export type SafetyEventType =
  | 'accidente_trabajo'
  | 'incidente'
  | 'enfermedad_profesional';

export type SafetySeverity = 'leve' | 'moderado' | 'grave' | 'mortal';

export interface SafetyAccidentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  company: string;
  area: string;
  workerName: string;
  workerId: string;
  type: SafetyEventType;
  severity: SafetySeverity;
  lostDays: number;
  withTimeLoss: boolean;
  description: string;
  rootCause: string;
  correctiveAction: string;
  status: 'abierto' | 'cerrado';
  createdAt: string;
}

export type AbsenceCause =
  | 'enfermedad_comun'
  | 'accidente_trabajo'
  | 'enfermedad_profesional'
  | 'permiso_medico'
  | 'maternidad_paternidad'
  | 'otro';

export interface SafetyAbsenceRecord {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  days: number;
  company: string;
  area: string;
  workerName: string;
  workerId: string;
  cause: AbsenceCause;
  notes: string;
  createdAt: string;
}

export interface SafetyIndicatorsData {
  accidents: SafetyAccidentRecord[];
  absences: SafetyAbsenceRecord[];
  monthlyHoursWorked: Record<string, number>; // key: YYYY-MM
  workDaysPerMonth: number;
  updatedAt?: string;
}

export const SAFETY_STORAGE_KEY = 'pecs_seguridad_indicadores_v1';

export const EMPTY_SAFETY_DATA: SafetyIndicatorsData = {
  accidents: [],
  absences: [],
  monthlyHoursWorked: {},
  workDaysPerMonth: 22,
};

export const SAFETY_EVENT_LABELS: Record<SafetyEventType, string> = {
  accidente_trabajo: 'Accidente de Trabajo',
  incidente: 'Incidente / Cuasi-accidente',
  enfermedad_profesional: 'Enfermedad Profesional',
};

export const SAFETY_SEVERITY_LABELS: Record<SafetySeverity, string> = {
  leve: 'Leve',
  moderado: 'Moderado',
  grave: 'Grave',
  mortal: 'Mortal',
};

export const ABSENCE_CAUSE_LABELS: Record<AbsenceCause, string> = {
  enfermedad_comun: 'Enfermedad común',
  accidente_trabajo: 'Accidente de trabajo',
  enfermedad_profesional: 'Enfermedad profesional',
  permiso_medico: 'Permiso / cita médica',
  maternidad_paternidad: 'Maternidad / Paternidad',
  otro: 'Otra causa',
};

export function normalizeSafetyData(raw: unknown): SafetyIndicatorsData {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_SAFETY_DATA, accidents: [], absences: [], monthlyHoursWorked: {} };
  }
  const obj = raw as Partial<SafetyIndicatorsData>;
  return {
    accidents: Array.isArray(obj.accidents)
      ? obj.accidents.filter((a) => a && typeof a === 'object' && typeof a.id === 'string')
      : [],
    absences: Array.isArray(obj.absences)
      ? obj.absences.filter((a) => a && typeof a === 'object' && typeof a.id === 'string')
      : [],
    monthlyHoursWorked:
      obj.monthlyHoursWorked && typeof obj.monthlyHoursWorked === 'object'
        ? { ...obj.monthlyHoursWorked }
        : {},
    workDaysPerMonth:
      Number(obj.workDaysPerMonth) > 0 && Number(obj.workDaysPerMonth) <= 31
        ? Number(obj.workDaysPerMonth)
        : 22,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function loadSafetyDataLocal(): SafetyIndicatorsData {
  if (typeof window === 'undefined') return { ...EMPTY_SAFETY_DATA };
  try {
    const raw = window.localStorage.getItem(SAFETY_STORAGE_KEY);
    if (!raw) return { ...EMPTY_SAFETY_DATA };
    return normalizeSafetyData(JSON.parse(raw));
  } catch {
    return { ...EMPTY_SAFETY_DATA };
  }
}

export function saveSafetyDataLocal(data: SafetyIndicatorsData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAFETY_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function extractSafetyDataFromMorbidityDocs(
  docs: Array<{ id: string } & Record<string, unknown>>
): SafetyIndicatorsData | null {
  const found = docs.find((d) => d.id === SAFETY_DATA_DOC_ID);
  if (!found) return null;
  return normalizeSafetyData(found);
}

export async function saveSafetyDataCloud(
  data: SafetyIndicatorsData
): Promise<{ ok: boolean; error?: string }> {
  const payload = {
    ...normalizeSafetyData(data),
    updatedAt: new Date().toISOString(),
  };
  saveSafetyDataLocal(payload);
  return saveDocToCloud(
    COLLECTIONS.MORBIDITY,
    SAFETY_DATA_DOC_ID,
    payload as unknown as Record<string, unknown>
  );
}

export interface ComputedSafetyKpis {
  periodLabel: string;
  totalEvents: number;
  accidentsWithLoss: number;
  incidents: number;
  lostDaysAccidents: number;
  totalAbsenceDays: number;
  totalAbsenceCases: number;
  hoursWorked: number;
  frequencyIndex: number; // IF = (accidentsWithLoss * 1,000,000) / hoursWorked
  severityIndex: number; // IG = (lostDays * 1,000,000) / hoursWorked
  absenteeismRate: number; // % = (absenceDays / (activeWorkers * workDays)) * 100
  daysWithoutAccidents: number | null; // null if no accidents registered ever
}

export function computeSafetyKpis(
  data: SafetyIndicatorsData,
  activeWorkersCount: number,
  monthKey?: string // YYYY-MM or undefined for all-time / current year
): ComputedSafetyKpis {
  const isAll = !monthKey || monthKey === 'ALL';
  const periodAccidents = isAll
    ? data.accidents
    : data.accidents.filter((a) => (a.date || '').startsWith(monthKey));
  const periodAbsences = isAll
    ? data.absences
    : data.absences.filter((a) => (a.startDate || '').startsWith(monthKey));

  const accidentsWithLoss = periodAccidents.filter(
    (a) => a.type === 'accidente_trabajo' && (a.withTimeLoss || Number(a.lostDays) > 0)
  ).length;
  const incidents = periodAccidents.filter((a) => a.type === 'incidente').length;
  const lostDaysAccidents = periodAccidents.reduce(
    (sum, a) => sum + Math.max(0, Number(a.lostDays) || 0),
    0
  );
  const totalAbsenceDays = periodAbsences.reduce(
    (sum, a) => sum + Math.max(0, Number(a.days) || 0),
    0
  );

  // Hours worked: use explicit value if configured, otherwise estimate activeWorkers * 160h/month
  const workDaysPerMonth = data.workDaysPerMonth || 22;
  let hoursWorked = 0;
  let periodWorkDays = workDaysPerMonth;

  if (isAll) {
    const monthsSet = new Set<string>(Object.keys(data.monthlyHoursWorked));
    data.accidents.forEach((a) => {
      if (a.date && a.date.length >= 7) monthsSet.add(a.date.slice(0, 7));
    });
    data.absences.forEach((a) => {
      if (a.startDate && a.startDate.length >= 7) monthsSet.add(a.startDate.slice(0, 7));
    });
    const monthsCount = Math.max(1, monthsSet.size);
    monthsSet.forEach((mk) => {
      hoursWorked += Number(data.monthlyHoursWorked[mk]) || 0;
    });
    if (hoursWorked <= 0 && activeWorkersCount > 0) {
      hoursWorked = activeWorkersCount * 8 * workDaysPerMonth * monthsCount;
    }
    periodWorkDays = workDaysPerMonth * monthsCount;
  } else {
    hoursWorked = Number(data.monthlyHoursWorked[monthKey]) || 0;
    if (hoursWorked <= 0 && activeWorkersCount > 0) {
      hoursWorked = activeWorkersCount * 8 * workDaysPerMonth;
    }
  }

  const frequencyIndex =
    hoursWorked > 0 ? (accidentsWithLoss * 1_000_000) / hoursWorked : 0;
  const severityIndex =
    hoursWorked > 0 ? (lostDaysAccidents * 1_000_000) / hoursWorked : 0;
  const possibleDays = Math.max(0, activeWorkersCount) * periodWorkDays;
  const absenteeismRate = possibleDays > 0 ? (totalAbsenceDays / possibleDays) * 100 : 0;

  // Days without lost-time accident
  const lastAccidentDates = data.accidents
    .filter((a) => a.type === 'accidente_trabajo' && (a.withTimeLoss || Number(a.lostDays) > 0))
    .map((a) => a.date)
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a));

  let daysWithoutAccidents: number | null = null;
  if (lastAccidentDates.length > 0) {
    const last = new Date(`${lastAccidentDates[0]}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (!Number.isNaN(last.getTime())) {
      daysWithoutAccidents = Math.max(0, Math.floor((today.getTime() - last.getTime()) / 86400000));
    }
  }

  return {
    periodLabel: isAll ? 'Acumulado General' : monthKey,
    totalEvents: periodAccidents.length,
    accidentsWithLoss,
    incidents,
    lostDaysAccidents,
    totalAbsenceDays,
    totalAbsenceCases: periodAbsences.length,
    hoursWorked,
    frequencyIndex: Number(frequencyIndex.toFixed(2)),
    severityIndex: Number(severityIndex.toFixed(2)),
    absenteeismRate: Number(absenteeismRate.toFixed(2)),
    daysWithoutAccidents,
  };
}
