import {
  normalizeBirthDateToISO,
  type VaccineCatalogItem,
  type VaccineDoseConfig,
  type VaccineWorkerRecord,
} from '../types/sso';
import { getWorkerVaccineDoses, isBoosterDoseConfig } from './vaccineScheme';

export const IMM_LAST_DEFAULTS_KEY = 'pecs_imm_last_defaults_v1';

export interface ImmunizationLastDefaults {
  lote: string;
  aplicadoPor: string;
  institucion: string;
}

export function loadLastImmDefaults(): ImmunizationLastDefaults {
  try {
    const raw = localStorage.getItem(IMM_LAST_DEFAULTS_KEY);
    if (!raw) return { lote: '', aplicadoPor: '', institucion: '' };
    const parsed = JSON.parse(raw) as Partial<ImmunizationLastDefaults>;
    return {
      lote: String(parsed?.lote || '').trim(),
      aplicadoPor: String(parsed?.aplicadoPor || '').trim(),
      institucion: String(parsed?.institucion || '').trim(),
    };
  } catch {
    return { lote: '', aplicadoPor: '', institucion: '' };
  }
}

export function saveLastImmDefaults(partial: Partial<ImmunizationLastDefaults>): void {
  try {
    const current = loadLastImmDefaults();
    const next: ImmunizationLastDefaults = {
      lote: partial.lote && partial.lote.trim() ? partial.lote.trim() : current.lote,
      aplicadoPor:
        partial.aplicadoPor && partial.aplicadoPor.trim()
          ? partial.aplicadoPor.trim()
          : current.aplicadoPor,
      institucion:
        partial.institucion && partial.institucion.trim()
          ? partial.institucion.trim()
          : current.institucion,
    };
    localStorage.setItem(IMM_LAST_DEFAULTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function computeSuggestedNextDate(
  prevIso: string,
  doseConfig?: VaccineDoseConfig
): string {
  const baseIso = normalizeBirthDateToISO(prevIso);
  if (!baseIso || !doseConfig || !doseConfig.offsetAmount) return '';
  const [y, m, d] = baseIso.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return '';
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return '';

  if (doseConfig.offsetUnit === 'days') {
    date.setDate(date.getDate() + doseConfig.offsetAmount);
  } else if (doseConfig.offsetUnit === 'months') {
    date.setMonth(date.getMonth() + doseConfig.offsetAmount);
  } else if (doseConfig.offsetUnit === 'years') {
    date.setFullYear(date.getFullYear() + doseConfig.offsetAmount);
  }

  const ry = date.getFullYear();
  const rm = String(date.getMonth() + 1).padStart(2, '0');
  const rd = String(date.getDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}`;
}

export function getTodayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type WorkerImmOverallStatus =
  | 'complete'
  | 'upcoming'
  | 'overdue'
  | 'unstarted'
  | 'pending';

export interface WorkerVaccineQuickSummary {
  vacKey: string;
  vacName: string;
  shortName: string;
  appliedPrimary: number;
  totalPrimary: number;
  appliedTotal: number;
  totalDoses: number;
  status: 'complete' | 'upcoming' | 'overdue' | 'unstarted' | 'booster';
  nextDoseLabel: string;
  nextDate: string;
}

export interface WorkerImmOverallSummary {
  pct: number;
  appliedPrimary: number;
  totalPrimary: number;
  status: WorkerImmOverallStatus;
  overdueCount: number;
  upcomingCount: number;
  boosterPendingCount: number;
  nextLabel: string;
  nextDate: string;
  perVaccine: WorkerVaccineQuickSummary[];
}

export function evaluateWorkerImmunizationSummary(
  worker: VaccineWorkerRecord,
  scheme: VaccineCatalogItem[],
  todayISO: string = getTodayLocalISO(),
  windowDays = 30
): WorkerImmOverallSummary {
  const tracked = scheme.filter((v) => v.includeInAlerts);
  const evalList = tracked.length > 0 ? tracked : scheme.slice(0, 4);

  const today = new Date(`${todayISO}T00:00:00`);
  const windowEnd = new Date(today);
  windowEnd.setDate(windowEnd.getDate() + windowDays);

  let appliedPrimaryAll = 0;
  let totalPrimaryAll = 0;
  let overdueCount = 0;
  let upcomingCount = 0;
  let boosterPendingCount = 0;
  let anyStarted = false;
  let nextLabel = '';
  let nextDate = '';

  const perVaccine: WorkerVaccineQuickSummary[] = evalList.map((vac) => {
    const raw = getWorkerVaccineDoses(worker, vac);
    const totalDoses = Math.max(vac.doses.length, raw.length);
    let totalPrimary = 0;
    let appliedPrimary = 0;
    let appliedTotal = 0;
    let vacOverdue = false;
    let vacUpcoming = false;
    let vacBoosterPending = false;
    let vacStarted = false;
    let vacNextLabel = '';
    let vacNextDate = '';

    for (let i = 0; i < totalDoses; i++) {
      const doseCfg = vac.doses[i];
      const doseLabel = doseCfg?.label || `Dosis ${i + 1}`;
      const isBooster = isBoosterDoseConfig(doseCfg || { label: doseLabel });
      const val = String(raw[i] || '').trim();
      const iso = normalizeBirthDateToISO(val);
      const upper = val.toUpperCase();
      const isPlaceholderMissing =
        !val ||
        upper === 'FALTA' ||
        upper === 'PENDIENTE' ||
        upper === 'SIN DOSIS' ||
        upper === 'N/A' ||
        upper === '-';

      if (!isBooster) totalPrimary += 1;

      if (!isPlaceholderMissing) {
        vacStarted = true;
        anyStarted = true;
        if (iso && iso > todayISO) {
          const dObj = new Date(`${iso}T00:00:00`);
          if (dObj <= windowEnd) {
            if (isBooster) {
              vacBoosterPending = true;
            } else {
              vacUpcoming = true;
            }
          }
          if (!vacNextDate || iso < vacNextDate) {
            vacNextDate = iso;
            vacNextLabel = `${vac.shortName || vac.name} · ${doseLabel}`;
          }
        } else {
          appliedTotal += 1;
          if (!isBooster) appliedPrimary += 1;
        }
      } else {
        if (!vacNextLabel) {
          vacNextLabel = `${vac.shortName || vac.name} · ${doseLabel}`;
        }
      }

      // Check overdue scheduled date (past date on dose > 0 with no later dose recorded)
      if (iso && iso < todayISO && i > 0) {
        const hasLater = raw.slice(i + 1).some((v) => String(v || '').trim() !== '');
        if (!hasLater) {
          if (isBooster) vacBoosterPending = true;
          else vacOverdue = true;
        }
      }
    }

    appliedPrimaryAll += appliedPrimary;
    totalPrimaryAll += totalPrimary;
    if (vacOverdue) overdueCount += 1;
    if (vacUpcoming) upcomingCount += 1;
    if (vacBoosterPending) boosterPendingCount += 1;

    if (vacNextDate && (!nextDate || vacNextDate < nextDate)) {
      nextDate = vacNextDate;
      nextLabel = vacNextLabel;
    } else if (!nextLabel && vacNextLabel && !vacStarted) {
      nextLabel = vacNextLabel;
    }

    let status: WorkerVaccineQuickSummary['status'] = 'complete';
    if (!vacStarted) status = 'unstarted';
    else if (vacOverdue) status = 'overdue';
    else if (vacUpcoming) status = 'upcoming';
    else if (totalPrimary > 0 && appliedPrimary < totalPrimary) status = 'upcoming';
    else if (vacBoosterPending) status = 'booster';

    return {
      vacKey: vac.key,
      vacName: vac.name,
      shortName: vac.shortName || vac.name,
      appliedPrimary,
      totalPrimary,
      appliedTotal,
      totalDoses,
      status,
      nextDoseLabel: vacNextLabel,
      nextDate: vacNextDate,
    };
  });

  const pct =
    totalPrimaryAll > 0
      ? Math.min(100, Math.round((appliedPrimaryAll / totalPrimaryAll) * 100))
      : 0;

  let status: WorkerImmOverallStatus = 'pending';
  if (!anyStarted) status = 'unstarted';
  else if (overdueCount > 0) status = 'overdue';
  else if (totalPrimaryAll > 0 && appliedPrimaryAll >= totalPrimaryAll) status = 'complete';
  else if (upcomingCount > 0) status = 'upcoming';

  return {
    pct,
    appliedPrimary: appliedPrimaryAll,
    totalPrimary: totalPrimaryAll,
    status,
    overdueCount,
    upcomingCount,
    boosterPendingCount,
    nextLabel,
    nextDate,
    perVaccine,
  };
}
