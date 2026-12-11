import type {
  PriorityWorkerRecord,
  VaccineWorkerRecord,
} from '../types/sso';

export interface ClinicalReminderItem {
  id: string;
  source: 'cita-medica' | 'vacuna';
  urgency: 'overdue' | 'today' | 'upcoming' | 'scheduled';
  dueDate: string; // YYYY-MM-DD
  diffDays: number;
  workerId: string;
  workerName: string;
  cedula: string;
  cargo: string;
  area: string;
  title: string;
  subtitle: string;
  timeLabel: string;
}

const LABELS = {
  fa: ['Dosis Única', 'Refuerzo (10 años)'],
  tif: ['Dosis Única', 'Refuerzo (3 años)'],
  hep: [
    '1ra Dosis',
    '2da Dosis (+1 mes)',
    '3ra Dosis (+6 meses)',
    'Refuerzo 1 (5 años)',
    'Refuerzo 2 (5 años)',
    'Refuerzo 3 (5 años)',
  ],
  tet: [
    '1ra Dosis',
    '2da Dosis (+1 mes)',
    '3ra Dosis (+6 meses)',
    '4ta Dosis (+1 año)',
    '5ta Dosis (+1 año)',
    'Refuerzo 1 (10 años)',
    'Refuerzo 2 (10 años)',
  ],
} as const;

function getTodayLocal(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseSmartDate(raw: unknown): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const isoMatch = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    let y = parseInt(isoMatch[1], 10);
    if (y >= 1930 && y <= 1939) y += 100;
    return new Date(y, parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10));
  }
  const dmyMatch = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const mon = parseInt(dmyMatch[2], 10);
    let y = parseInt(dmyMatch[3], 10);
    if (y < 100) y += y >= 30 && y <= 99 ? 1900 : 2000;
    if (y >= 1930 && y <= 1939) y += 100;
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return new Date(y, mon - 1, day);
    }
  }
  return null;
}

function formatRelativeLabel(diffDays: number, dateStr: string): string {
  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return `Vencida hace ${abs} día${abs === 1 ? '' : 's'} (${dateStr})`;
  }
  if (diffDays === 0) {
    return `Hoy (${dateStr})`;
  }
  if (diffDays === 1) {
    return `Mañana (${dateStr})`;
  }
  return `En ${diffDays} días (${dateStr})`;
}

export function buildClinicalReminders(
  priorityWorkers: PriorityWorkerRecord[],
  immunizationWorkers: VaccineWorkerRecord[],
  vaccineWindowDays = 30
): {
  reminders: ClinicalReminderItem[];
  overdueCount: number;
  upcomingCount: number;
  appointmentsCount: number;
  vaccinesCount: number;
  unstartedVaccinesCount: number;
} {
  const today = getTodayLocal();
  const vacWindowEnd = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + vaccineWindowDays
  );

  const reminders: ClinicalReminderItem[] = [];

  // 1. Próximas citas médicas desde Grupos Prioritarios
  priorityWorkers.forEach((w) => {
    if (!w || w.estado === 'Retirado') return;

    // Tomar proximaCita explícita del trabajador o de la última evolución si existe
    let appointmentDateStr = (w.proximaCita || '').trim();
    if (!appointmentDateStr && Array.isArray(w.evoluciones) && w.evoluciones.length > 0) {
      const sortedEvs = [...w.evoluciones].sort((a, b) =>
        (b.fecha || '').localeCompare(a.fecha || '')
      );
      const latestWithCita = sortedEvs.find((ev) => (ev.proximaCita || '').trim() !== '');
      if (latestWithCita?.proximaCita) {
        appointmentDateStr = latestWithCita.proximaCita.trim();
      }
    }

    if (!appointmentDateStr) return;
    const target = parseSmartDate(appointmentDateStr);
    if (!target) return;

    const iso = formatDateISO(target);
    const diffDays = Math.round(
      (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
    );

    const urgency: ClinicalReminderItem['urgency'] =
      diffDays < 0
        ? 'overdue'
        : diffDays === 0
          ? 'today'
          : diffDays <= 7
            ? 'upcoming'
            : 'scheduled';

    const latestEv = Array.isArray(w.evoluciones) && w.evoluciones.length > 0
      ? [...w.evoluciones].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))[0]
      : null;

    const noteText =
      (w.proximaCitaNota || '').trim() ||
      (latestEv?.diagnostico ? `Control: ${latestEv.diagnostico}` : '') ||
      (w.grupos?.length ? `Seguimiento ${w.grupos[0]}` : 'Control médico prioritario');

    reminders.push({
      id: `cita_${w.id}_${iso}`,
      source: 'cita-medica',
      urgency,
      dueDate: iso,
      diffDays,
      workerId: w.id,
      workerName: w.nombre,
      cedula: w.cedula,
      cargo: w.cargo,
      area: w.area,
      title: `Cita médica: ${w.nombre}`,
      subtitle: noteText,
      timeLabel: formatRelativeLabel(diffDays, iso),
    });
  });

  // 2. Próximas vacunas y dosis vencidas desde Inmunizaciones
  let unstartedVaccinesCount = 0;
  const vacTypes: Array<{
    key: 'hep' | 'tet' | 'tif' | 'fa';
    name: string;
    labels: readonly string[];
  }> = [
    { key: 'hep', name: 'Hepatitis A y B', labels: LABELS.hep },
    { key: 'tet', name: 'Tétanos / Difteria', labels: LABELS.tet },
    { key: 'tif', name: 'Tifoidea', labels: LABELS.tif },
    { key: 'fa', name: 'Fiebre Amarilla', labels: LABELS.fa },
  ];

  immunizationWorkers.forEach((w) => {
    if (!w || w.activo === false || w.empresa === 'RETIRADOS') return;
    vacTypes.forEach((vt) => {
      const arr = w[vt.key] || [];
      const hasAnyEntry = arr.some((v) => v && String(v).trim() !== '');
      if (!hasAnyEntry) {
        unstartedVaccinesCount += 1;
        return;
      }

      for (let i = 0; i < arr.length; i++) {
        const d = parseSmartDate(arr[i]);
        if (!d) continue;
        const iso = formatDateISO(d);
        const diffDays = Math.round(
          (d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
        );
        const doseLabel = vt.labels[i] || `Dosis ${i + 1}`;

        if (d >= today && d <= vacWindowEnd) {
          reminders.push({
            id: `vac_up_${w.id}_${vt.key}_${i}_${iso}`,
            source: 'vacuna',
            urgency: diffDays === 0 ? 'today' : diffDays <= 7 ? 'upcoming' : 'scheduled',
            dueDate: iso,
            diffDays,
            workerId: w.id,
            workerName: w.nombre,
            cedula: w.cedula,
            cargo: w.cargo,
            area: w.area,
            title: `Vacuna ${vt.name}: ${w.nombre}`,
            subtitle: `${doseLabel} · ${w.area || w.empresa}`,
            timeLabel: formatRelativeLabel(diffDays, iso),
          });
        } else if (d < today && i > 0) {
          const hasLater = arr.slice(i + 1).some((v) => v && String(v).trim() !== '');
          if (!hasLater) {
            reminders.push({
              id: `vac_ov_${w.id}_${vt.key}_${i}_${iso}`,
              source: 'vacuna',
              urgency: 'overdue',
              dueDate: iso,
              diffDays,
              workerId: w.id,
              workerName: w.nombre,
              cedula: w.cedula,
              cargo: w.cargo,
              area: w.area,
              title: `Vacuna vencida (${vt.name}): ${w.nombre}`,
              subtitle: `${doseLabel} · Requiere reprogramación/registro`,
              timeLabel: formatRelativeLabel(diffDays, iso),
            });
          }
        }
      }
    });
  });

  reminders.sort((a, b) => a.diffDays - b.diffDays || a.workerName.localeCompare(b.workerName));

  const overdueCount = reminders.filter((r) => r.urgency === 'overdue').length;
  const upcomingCount = reminders.filter(
    (r) => r.urgency === 'today' || r.urgency === 'upcoming'
  ).length;
  const appointmentsCount = reminders.filter((r) => r.source === 'cita-medica').length;
  const vaccinesCount = reminders.filter((r) => r.source === 'vacuna').length;

  return {
    reminders,
    overdueCount,
    upcomingCount,
    appointmentsCount,
    vaccinesCount,
    unstartedVaccinesCount,
  };
}
