import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BriefcaseMedical,
  CalendarClock,
  FilePlus2,
  HeartPulse,
  ListTodo,
  Stethoscope,
  Syringe,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  type AppTab,
  type BotiquinInspection,
  type CertificateRecord,
  type InventoryItem,
  type Md19Record,
  type PendQuickNote,
  type PendSection,
  type PriorityWorkerRecord,
  type UserAccount,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  buildClinicalReminders,
  buildRetiredPersonnelLookup,
  DISMISSED_REMINDERS_EVENT,
  DISMISSED_REMINDERS_STORAGE_KEY,
} from '../utils/clinicalReminders';
import {
  buildDm18ListsFromWorkers,
  getDm18VigenciaInfo,
  loadStandaloneDm18Rows,
} from '../utils/dm18Matrix';
import { EditableText } from './EditableText';

interface SsoDashboardProps {
  currentUser: UserAccount;
  records: CertificateRecord[];
  workers: WorkerProfile[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  botiquinInspections?: BotiquinInspection[];
  inventoryItems?: InventoryItem[];
  vaccineScheme?: VaccineCatalogItem[];
  pendSections: PendSection[];
  pendQuickNotes: PendQuickNote[];
  navLabels: Record<AppTab, string>;
  canCreate: boolean;
  onNewEvaluation: () => void;
  onViewAllRecords: () => void;
  onOpenMorbidity: () => void;
  onOpenImmunizations: () => void;
  onOpenPriorityGroups: () => void;
  onOpenPendingTasks: () => void;
  onOpenWorkers: () => void;
  onOpenDm18?: () => void;
  onOpenBotiquines?: () => void;
}

export function daysUntilExpiry(expDate: string): number {
  if (!expDate) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round(
    (new Date(`${expDate}T00:00:00`).getTime() - today.getTime()) / 86400000
  );
}

export function ValidityBadge({ expiryDate }: { expiryDate: string }) {
  const d = daysUntilExpiry(expiryDate);
  if (d < 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 tabular-nums">
        Vencido
      </span>
    );
  }
  if (d <= 30) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 tabular-nums">
        Por vencer ({d}d)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums">
      Vigente ({d}d)
    </span>
  );
}

function parseImmDate(raw: unknown): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const iso = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
  }
  return null;
}

export function SsoDashboard({
  currentUser,
  records,
  workers,
  morbidityRecords,
  immunizationWorkers,
  priorityWorkers,
  botiquinInspections = [],
  inventoryItems = [],
  vaccineScheme,
  pendSections,
  pendQuickNotes,
  navLabels,
  canCreate,
  onNewEvaluation,
  onViewAllRecords,
  onOpenMorbidity,
  onOpenImmunizations,
  onOpenPriorityGroups,
  onOpenPendingTasks,
  onOpenWorkers,
  onOpenDm18,
  onOpenBotiquines,
}: SsoDashboardProps) {
  const retiredLookup = useMemo(
    () =>
      buildRetiredPersonnelLookup(
        workers,
        priorityWorkers,
        immunizationWorkers
      ),
    [workers, priorityWorkers, immunizationWorkers]
  );

  const [dismissedVersion, setDismissedVersion] = useState(0);

  useEffect(() => {
    const refresh = () => setDismissedVersion((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === DISMISSED_REMINDERS_STORAGE_KEY) refresh();
    };
    window.addEventListener(DISMISSED_REMINDERS_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DISMISSED_REMINDERS_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const clinicalReminders = useMemo(
    () =>
      buildClinicalReminders(
        priorityWorkers,
        immunizationWorkers,
        30,
        workers,
        botiquinInspections,
        inventoryItems,
        vaccineScheme
      ),
    [
      priorityWorkers,
      immunizationWorkers,
      workers,
      botiquinInspections,
      inventoryItems,
      vaccineScheme,
      dismissedVersion,
    ]
  );

  const prioritySummary = useMemo(() => {
    let active = 0;
    let highRisk = 0;
    let withAppointments = 0;
    priorityWorkers.forEach((w) => {
      if (w.estado !== 'Retirado' && !retiredLookup.isPersonRetired(w.nombre, w.cedula)) {
        active += 1;
        if (w.prioridad === 'Alto') highRisk += 1;
        if ((w.proximaCita || '').trim()) withAppointments += 1;
      }
    });
    return { total: priorityWorkers.length, active, highRisk, withAppointments };
  }, [priorityWorkers, retiredLookup]);

  const pendSummary = useMemo(() => {
    let totalActs = 0;
    let completedActs = 0;
    let pctSum = 0;
    pendSections.forEach((sec) => {
      sec.subsections.forEach((sub) => {
        sub.activities.forEach((act) => {
          totalActs += 1;
          const p = Number(act.progress || 0);
          pctSum += p;
          if (p >= 100) completedActs += 1;
        });
      });
    });
    const avgPct = totalActs > 0 ? Math.round(pctSum / totalActs) : 0;
    const activeNotes = pendQuickNotes.filter((n) => !n.done).length;
    return {
      totalActs,
      pendingActs: totalActs - completedActs,
      avgPct,
      activeNotes,
    };
  }, [pendSections, pendQuickNotes]);

  const morbiditySummary = useMemo(() => {
    let morbilidad = 0;
    let inmunizaciones = 0;
    let accidentes = 0;
    let reposoTotal = 0;

    morbidityRecords.forEach((rec) => {
      const enf = Array.isArray(rec.enf) ? rec.enf : [0, 0, 0];
      const acc = Array.isArray(rec.acc) ? rec.acc : [0, 0, 0];
      const inm = Array.isArray(rec.inmun) ? rec.inmun : [0, 0, 0, 0];
      if ((Number(enf[0]) || 0) > 0 || (Number(enf[1]) || 0) > 0) morbilidad += 1;
      if (inm.some((v) => (Number(v) || 0) > 0)) inmunizaciones += 1;
      if ((Number(acc[0]) || 0) > 0 || (Number(acc[1]) || 0) > 0) accidentes += 1;
      reposoTotal += (Number(enf[2]) || 0) + (Number(acc[2]) || 0);
    });

    return {
      total: morbidityRecords.length,
      morbilidad,
      inmunizaciones,
      accidentes,
      reposoTotal,
    };
  }, [morbidityRecords]);

  const immunizationsSummary = useMemo(() => {
    let activeWorkers = 0;
    let upcoming30 = 0;
    let overdue = 0;

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const windowEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);

    immunizationWorkers.forEach((w) => {
      if (
        !w ||
        w.activo === false ||
        w.empresa === 'RETIRADOS' ||
        retiredLookup.isPersonRetired(w.nombre, w.cedula)
      ) {
        return;
      }
      activeWorkers += 1;
      (['hep', 'tet', 'tif', 'fa'] as const).forEach((k) => {
        const arr: string[] = Array.isArray(w[k]) ? w[k] : [];
        const hasAny = arr.some((v) => v && String(v).trim() !== '');
        if (!hasAny) {
          overdue += 1;
          return;
        }
        for (let i = 0; i < arr.length; i++) {
          const d = parseImmDate(arr[i]);
          if (!d) continue;
          if (d >= today && d <= windowEnd) {
            upcoming30 += 1;
          } else if (d < today && i > 0) {
            const hasLater = arr.slice(i + 1).some((v) => v && String(v).trim() !== '');
            if (!hasLater) overdue += 1;
          }
        }
      });
    });

    return {
      activeWorkers,
      upcoming30,
      overdue,
    };
  }, [immunizationWorkers, retiredLookup]);

  const workersSummary = useMemo(() => {
    let withArea = 0;
    let withBlood = 0;
    let male = 0;
    let female = 0;

    workers.forEach((w) => {
      if ((w.areaIdx !== undefined && w.areaIdx !== null) || w.workArea) {
        withArea += 1;
      }
      if (w.bloodType) withBlood += 1;
      if (w.sexo === 'M') male += 1;
      else if (w.sexo === 'F') female += 1;
    });

    return {
      total: workers.length,
      withArea,
      withBlood,
      male,
      female,
    };
  }, [workers]);

  const dm18Summary = useMemo(() => {
    const standalone = loadStandaloneDm18Rows();
    const lists = buildDm18ListsFromWorkers(workers, standalone);
    const workerExamsCount = workers.reduce(
      (sum, w) => sum + (Array.isArray(w.emoRecords) ? w.emoRecords.length : 0),
      0
    );
    const standalonePerformedCount = [...standalone.activos, ...standalone.retirados].filter(
      (r) => Boolean((r['FECHA REALIZADA'] || '').trim())
    ).length;
    const totalRealizados = workerExamsCount + standalonePerformedCount;

    let vigentes = 0;
    let proximos = 0;
    let vencidos = 0;
    let sinFecha = 0;
    lists.activos.forEach((r) => {
      const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
      if (vig.status === 'VIGENTE') vigentes += 1;
      else if (vig.status === 'PROXIMO') proximos += 1;
      else if (vig.status === 'VENCIDO') vencidos += 1;
      else sinFecha += 1;
    });
    const evaluated = vigentes + proximos + vencidos;
    const compliancePct = evaluated > 0 ? Math.round((vigentes / evaluated) * 100) : 0;

    return {
      totalRealizados,
      evaluated,
      vigentes,
      proximos,
      vencidos,
      sinFecha,
      compliancePct,
    };
  }, [workers]);

  const botiquinSummary = useMemo(() => {
    let totalEvalItems = 0;
    let okItems = 0;
    let noOkItems = 0;
    let maintenanceCount = 0;

    botiquinInspections.forEach((ins) => {
      if (ins.mantenimiento === 'SÍ') maintenanceCount += 1;
      (ins.items || []).forEach((it) => {
        if (it.status !== 'N/A') {
          totalEvalItems += 1;
          if (it.status === 'OK') okItems += 1;
          else if (it.status === 'NO OK') noOkItems += 1;
        }
      });
    });

    const compliancePct =
      totalEvalItems > 0 ? Math.round((okItems / totalEvalItems) * 100) : 0;

    return {
      total: botiquinInspections.length,
      compliancePct,
      noOkItems,
      maintenanceCount,
    };
  }, [botiquinInspections]);

  let aptos = 0;
  let rest = 0;
  let noApto = 0;
  let expiring = 0;
  let expired = 0;

  records.forEach((r) => {
    const d = daysUntilExpiry(r.expiryDate);
    if (d < 0) expired++;
    else if (d <= 30) expiring++;

    if (r.aptitude === 'APTO' && d >= 0) aptos++;
    if (r.aptitude === 'APTO CON RESTRICCIONES') rest++;
    else if (r.aptitude !== 'APTO') noApto++;
  });

  return (
    <div className="space-y-6">
      {/* Bienvenida Personalizada por Usuario */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-emerald-500 text-white flex items-center justify-center shadow-sm shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              {currentUser.roleLabel}
            </p>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              ¡Bienvenido, {currentUser.fullName}!
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Recordatorios automáticos activos: {clinicalReminders.appointmentsCount} citas médicas ·{' '}
              {clinicalReminders.vaccinesCount} vacunas
              {clinicalReminders.recommendationsCount > 0
                ? ` (${clinicalReminders.recommendationsCount} recomend. refuerzo)`
                : ''}{' '}
              · {clinicalReminders.emoCount} EMO ·{' '}
              {clinicalReminders.botiquinesCount + clinicalReminders.inventoryCount} botiquines/inv. ·{' '}
              {pendSummary.pendingActs} actividades pendientes
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPendingTasks}
            className="px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <CalendarClock className="w-4 h-4" />
            <span>Ver Recordatorios ({clinicalReminders.reminders.length})</span>
          </button>
          <button
            type="button"
            onClick={onOpenPriorityGroups}
            className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <HeartPulse className="w-4 h-4" />
            <span>Grupos Prioritarios</span>
          </button>
        </div>
      </section>

      {/* Executive Summary & Module Overview */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
        <div>
          <EditableText
            id="dashboard.execTitle"
            defaultText="Resumen Ejecutivo de Salud Ocupacional"
            as="h2"
            className="text-base font-bold text-slate-900 dark:text-white"
          />
          <EditableText
            id="dashboard.execSubtitle"
            defaultText="Vigilancia médica, grupos prioritarios, certificados de alto riesgo, control de inmunizaciones, morbilidad diaria y pendientes"
            as="p"
            className="text-xs text-slate-500 dark:text-slate-400"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Certificados Alto Riesgo Summary */}
          <button
            type="button"
            onClick={canCreate ? onNewEvaluation : onViewAllRecords}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-emerald-400 dark:hover:border-emerald-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {navLabels['certificate-form']}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {records.length}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                certificados emitidos
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {aptos} aptos vigentes · {rest + noApto} restr./no aptos · {expiring + expired} por vencer/vencidos
            </p>
          </button>

          {/* Morbilidad MD-19 Summary */}
          <button
            type="button"
            onClick={onOpenMorbidity}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-blue-400 dark:hover:border-blue-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {navLabels.morbidity}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {morbiditySummary.total}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                atenciones registradas
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {morbiditySummary.morbilidad} morbilidad · {morbiditySummary.inmunizaciones} vacunas · {morbiditySummary.accidentes} acc/inc · {morbiditySummary.reposoTotal}d reposo
            </p>
          </button>

          {/* Inmunizaciones Summary */}
          <button
            type="button"
            onClick={onOpenImmunizations}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-amber-400 dark:hover:border-amber-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Syringe className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {navLabels.immunizations}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {immunizationsSummary.activeWorkers}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                activos en esquema
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {immunizationsSummary.upcoming30} dosis a pedir (30d) · {immunizationsSummary.overdue} vencidas/sin iniciar
            </p>
          </button>

          {/* Grupos Prioritarios Summary */}
          <button
            type="button"
            onClick={onOpenPriorityGroups}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-rose-400 dark:hover:border-rose-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <HeartPulse className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {navLabels['priority-groups']}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {prioritySummary.active}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                activos en seguimiento ({prioritySummary.total} total)
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {prioritySummary.highRisk} prioridad alta · {prioritySummary.withAppointments} citas médicas programadas
            </p>
          </button>

          {/* Pendientes y Recordatorios Summary */}
          <button
            type="button"
            onClick={onOpenPendingTasks}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-400 dark:hover:border-sky-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <ListTodo className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {navLabels['pending-tasks']}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {pendSummary.avgPct}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                avance global ({pendSummary.pendingActs} pendientes)
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {clinicalReminders.reminders.length} alertas clínicas auto. · {pendSummary.activeNotes} notas rápidas
            </p>
          </button>

          {/* Directorio Trabajadores Summary */}
          <button
            type="button"
            onClick={onOpenWorkers}
            className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-indigo-400 dark:hover:border-indigo-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {navLabels.workers}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {workersSummary.total}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                trabajadores registrados
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {workersSummary.withArea} con área asignada · {workersSummary.withBlood} con tipo sangre · {workersSummary.male} M / {workersSummary.female} F
            </p>
          </button>

          {/* Exámenes Ocupacionales PECS-SSA-DM-18 Summary */}
          <button
            type="button"
            onClick={onOpenDm18}
            className="text-left rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 hover:border-emerald-400 dark:hover:border-emerald-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Exámenes Ocupacionales (DM-18)
                </span>
              </div>
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {dm18Summary.totalRealizados}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                exámenes realizados ({dm18Summary.compliancePct}% vig.)
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {dm18Summary.vigentes} vigentes · {dm18Summary.proximos} próx. ≤30d · {dm18Summary.vencidos} vencidos
            </p>
          </button>

          {/* Inspección de Botiquines Summary */}
          <button
            type="button"
            onClick={onOpenBotiquines}
            className="text-left rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/20 hover:border-teal-400 dark:hover:border-teal-600 p-4 transition cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-950/80 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <BriefcaseMedical className="w-4 h-4" />
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {navLabels.botiquines || 'Inspección de Botiquines'}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 opacity-80 group-hover:opacity-100 shrink-0">
                Abrir →
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
                {botiquinSummary.total}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                inspecciones ({botiquinSummary.compliancePct}% ítems OK)
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
              {botiquinSummary.maintenanceCount} en mantenimiento · {botiquinSummary.noOkItems} novedades NO OK
            </p>
          </button>
        </div>
      </section>
    </div>
  );
}
