import { useMemo } from 'react';
import { Activity, FilePlus2, Syringe, Users } from 'lucide-react';
import {
  type AppTab,
  type CertificateRecord,
  type Md19Record,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';

interface SsoDashboardProps {
  records: CertificateRecord[];
  workers: WorkerProfile[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  navLabels: Record<AppTab, string>;
  canCreate: boolean;
  onNewEvaluation: () => void;
  onViewAllRecords: () => void;
  onOpenMorbidity: () => void;
  onOpenImmunizations: () => void;
  onOpenWorkers: () => void;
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
  records,
  workers,
  morbidityRecords,
  immunizationWorkers,
  navLabels,
  canCreate,
  onNewEvaluation,
  onViewAllRecords,
  onOpenMorbidity,
  onOpenImmunizations,
  onOpenWorkers,
}: SsoDashboardProps) {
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
      if (!w || w.activo === false || w.empresa === 'RETIRADOS') return;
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
  }, [immunizationWorkers]);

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
      {/* Executive Summary & Module Overview */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Resumen Ejecutivo de Salud Ocupacional
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Vigilancia médica, certificados de trabajos de alto riesgo, control de inmunizaciones y morbilidad diaria
          </p>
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
        </div>
      </section>
    </div>
  );
}
