import { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
import { Eye, FileDown, PlusCircle } from 'lucide-react';
import { BASE_PROTOCOLS, type CertificateRecord } from '../types/sso';

Chart.register(...registerables);

interface SsoDashboardProps {
  records: CertificateRecord[];
  isDark: boolean;
  canCreate: boolean;
  onNewEvaluation: () => void;
  onOpenPreview: (cert: CertificateRecord) => void;
  onDownloadPdf: (cert: CertificateRecord) => void;
  onViewAllRecords: () => void;
  onOpenMorbidity: () => void;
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

export function SsoDashboard({
  records,
  isDark,
  canCreate,
  onNewEvaluation,
  onOpenPreview,
  onDownloadPdf,
  onViewAllRecords,
  onOpenMorbidity,
}: SsoDashboardProps) {
  const risksCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aptCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const risksChartRef = useRef<Chart | null>(null);
  const aptChartRef = useRef<Chart | null>(null);

  let el = 0;
  let al = 0;
  let cf = 0;
  let aptos = 0;
  let rest = 0;
  let noApto = 0;
  let expiring = 0;
  let expired = 0;

  records.forEach((r) => {
    if ((r.risks || []).includes('electrico')) el++;
    if ((r.risks || []).includes('alturas')) al++;
    if ((r.risks || []).includes('confinados')) cf++;

    const d = daysUntilExpiry(r.expiryDate);
    if (d < 0) expired++;
    else if (d <= 30) expiring++;

    if (r.aptitude === 'APTO' && d >= 0) aptos++;
    if (r.aptitude === 'APTO CON RESTRICCIONES') rest++;
    else if (r.aptitude !== 'APTO') noApto++;
  });

  const aptosPct = records.length ? Math.round((aptos / records.length) * 100) : 0;

  useEffect(() => {
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.15)'
      : 'rgba(203, 213, 225, 0.5)';

    if (risksCanvasRef.current) {
      if (risksChartRef.current) risksChartRef.current.destroy();
      risksChartRef.current = new Chart(risksCanvasRef.current, {
        type: 'bar',
        data: {
          labels: ['Eléctrico', 'Alturas', 'Confinados'],
          datasets: [
            {
              data: [el, al, cf],
              backgroundColor: ['#f59e0b', '#10b981', '#06b6d4'],
              borderRadius: 8,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: textColor }, grid: { color: gridColor } },
            y: {
              beginAtZero: true,
              ticks: { precision: 0, color: textColor },
              grid: { color: gridColor },
            },
          },
        },
      });
    }

    if (aptCanvasRef.current) {
      if (aptChartRef.current) aptChartRef.current.destroy();
      let aptCount = 0;
      let restCount = 0;
      let noAptoCount = 0;
      records.forEach((r) => {
        if (r.aptitude === 'APTO') aptCount++;
        else if (r.aptitude === 'APTO CON RESTRICCIONES') restCount++;
        else noAptoCount++;
      });

      aptChartRef.current = new Chart(aptCanvasRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Apto', 'Con Restricciones', 'No Apto / Temp.'],
          datasets: [
            {
              data: [aptCount, restCount, noAptoCount],
              backgroundColor: ['#10b981', '#f59e0b', '#e11d48'],
              borderWidth: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: textColor } },
          },
        },
      });
    }

    return () => {
      if (risksChartRef.current) risksChartRef.current.destroy();
      if (aptChartRef.current) aptChartRef.current.destroy();
    };
  }, [records, isDark, el, al, cf]);

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Resumen Ejecutivo de Salud Ocupacional
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Vigilancia médica, certificados de trabajos de alto riesgo y acceso rápido a morbilidad diaria
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMorbidity}
            className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition cursor-pointer whitespace-nowrap"
          >
            Matriz Morbilidad MD-19
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={onNewEvaluation}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Nueva Evaluación</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Evaluaciones
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-navy-900 dark:text-white tabular-nums">
              {records.length}
            </span>
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Sincronizado
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {el} Eléctrico · {al} Alturas · {cf} Confinados
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Aptos Vigentes
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {aptos}
            </span>
            <span className="text-sm font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
              ({aptosPct}%)
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            Habilitados sin restricción y vigentes
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">
            Restricciones / No Aptos
          </span>
          <div className="mt-2">
            <span className="text-3xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
              {rest + noApto}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {rest} con restricciones · {noApto} no aptos
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
            Por Vencer (≤ 30 días)
          </span>
          <div className="mt-2">
            <span className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
              {expiring + expired}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {expiring} próximos a vencer · {expired} vencidos
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-navy-900 dark:text-white mb-3">
            Distribución por Tipo de Trabajo de Alto Riesgo
          </h3>
          <div className="h-56">
            <canvas ref={risksCanvasRef} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-navy-900 dark:text-white mb-3">
            Estado de Aptitud Médica Ocupacional
          </h3>
          <div className="h-56">
            <canvas ref={aptCanvasRef} />
          </div>
        </div>
      </div>

      {/* Recent Certificates Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm sm:text-base font-bold text-navy-900 dark:text-white">
            Últimos Certificados Registrados
          </h3>
          <button
            type="button"
            onClick={onViewAllRecords}
            className="text-xs font-bold text-navy-900 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            Ver todos →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 text-xs">
                <th className="py-3 px-4 font-bold">Registro</th>
                <th className="py-3 px-4 font-bold">Trabajador / Actividad</th>
                <th className="py-3 px-4 font-bold">Riesgos</th>
                <th className="py-3 px-4 font-bold">Aptitud</th>
                <th className="py-3 px-4 font-bold">Vigencia</th>
                <th className="py-3 px-4 font-bold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {records.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Sin evaluaciones aún. Haz clic en &ldquo;Nueva Evaluación&rdquo; para
                    emitir tu primer certificado.
                  </td>
                </tr>
              ) : (
                records.slice(0, 5).map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-bold text-navy-900 dark:text-emerald-300 tabular-nums whitespace-nowrap">
                      {r.regNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {r.workerName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {r.activityToPerform || r.workerRole}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      {(r.risks || [])
                        .map((x) => BASE_PROTOCOLS[x]?.shortLabel || x)
                        .join(' · ')}
                    </td>
                    <td className="py-3 px-4 text-xs font-extrabold">{r.aptitude}</td>
                    <td className="py-3 px-4">
                      <ValidityBadge expiryDate={r.expiryDate} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenPreview(r)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                        title="Vista previa"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadPdf(r)}
                        className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                        title="Descargar PDF A4"
                      >
                        <FileDown className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
