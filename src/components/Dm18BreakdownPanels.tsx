import { useEffect, useMemo, useRef, useState } from 'react';
import { Chart } from 'chart.js';
import {
  Activity,
  Building2,
  ChevronRight,
  FileText,
  Layers,
  Search,
  Stethoscope,
  TrendingDown,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { type CompanyAreasItem, type WorkerProfile } from '../types/sso';
import {
  buildDm18IndividualPatientOptions,
  buildScopedDm18WorkersMiniList,
  computeDm18CompanyAndAreaStats,
  computeDm18IndividualStats,
  exportDm18CompanyAreasPdf,
  exportDm18IndividualPdf,
  type Dm18CompanyStat,
} from '../utils/dm18BreakdownStats';
import { type Dm18Row } from '../utils/dm18Matrix';
import { ScopedWorkersMiniList } from './ScopedWorkersMiniList';

function normKey(v: string | undefined | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

function DeltaTag({
  val,
  unit = '',
  invertGood = false,
}: {
  val: number | null;
  unit?: string;
  invertGood?: boolean;
}) {
  if (val === null || val === 0) return null;
  const up = val > 0;
  const cls = invertGood
    ? up
      ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
      : 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
    : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800';
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ml-1 ${cls}`}
    >
      {up ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
      {up ? `+${val}` : val}
      {unit}
    </span>
  );
}

// ===========================================================================
// 1. DM-18 POR EMPRESA Y SUS ÁREAS CORRESPONDIENTES
// ===========================================================================

export function Dm18CompanyAreasStatsPanel({
  rows,
  workers,
  companyAreas,
  isDark,
  onFilterInGeneral,
  onInspectWorker,
  onNotify,
}: {
  rows: Dm18Row[];
  workers: WorkerProfile[];
  companyAreas: CompanyAreasItem[];
  isDark: boolean;
  onFilterInGeneral: (company: string, area: string) => void;
  onInspectWorker?: (workerKey: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [selectedCompany, setSelectedCompany] = useState<string>('');
  const [selectedArea, setSelectedArea] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const chartCompaniesRef = useRef<HTMLCanvasElement | null>(null);
  const chartAreasRef = useRef<HTMLCanvasElement | null>(null);

  const companyStats = useMemo(
    () => computeDm18CompanyAndAreaStats(rows, workers, companyAreas),
    [rows, workers, companyAreas]
  );

  const activeCompany: Dm18CompanyStat | null = useMemo(() => {
    if (companyStats.length === 0) return null;
    if (!selectedCompany) return companyStats[0];
    return companyStats.find((c) => c.company === selectedCompany) || companyStats[0];
  }, [companyStats, selectedCompany]);

  const scopedWorkers = useMemo(() => {
    if (!activeCompany) return [];
    return buildScopedDm18WorkersMiniList(
      rows,
      workers,
      activeCompany.company,
      selectedArea
    );
  }, [rows, workers, activeCompany, selectedArea]);

  useEffect(() => {
    const charts: Chart[] = [];
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(148, 163, 184, 0.24)';

    if (chartCompaniesRef.current && companyStats.length > 0) {
      charts.push(
        new Chart(chartCompaniesRef.current, {
          type: 'bar',
          data: {
            labels: companyStats.map((c) => c.company),
            datasets: [
              {
                label: 'Vigentes',
                data: companyStats.map((c) => c.completeStats.vigentes),
                backgroundColor: '#10b981',
                borderRadius: 4,
              },
              {
                label: 'Próximos ≤30d',
                data: companyStats.map((c) => c.completeStats.proximos),
                backgroundColor: '#f59e0b',
                borderRadius: 4,
              },
              {
                label: 'Vencidos',
                data: companyStats.map((c) => c.completeStats.vencidos),
                backgroundColor: '#ef4444',
                borderRadius: 4,
              },
              {
                label: 'Sin Fecha',
                data: companyStats.map((c) => c.completeStats.sinFecha),
                backgroundColor: '#94a3b8',
                borderRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
            scales: {
              x: { stacked: true, ticks: { color: textColor }, grid: { display: false } },
              y: {
                stacked: true,
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartAreasRef.current && activeCompany && activeCompany.areas.length > 0) {
      const topAreas = activeCompany.areas.slice(0, 14);
      charts.push(
        new Chart(chartAreasRef.current, {
          type: 'bar',
          data: {
            labels: topAreas.map((a) => a.area),
            datasets: [
              {
                label: 'Vigentes',
                data: topAreas.map((a) => a.vigentes),
                backgroundColor: '#10b981',
                borderRadius: 3,
              },
              {
                label: 'Alt. Química',
                data: topAreas.map((a) => a.chemAlteredRows),
                backgroundColor: '#e11d48',
                borderRadius: 3,
              },
              {
                label: 'Sobrepeso / Obes.',
                data: topAreas.map((a) => a.overweightOrObese),
                backgroundColor: '#f59e0b',
                borderRadius: 3,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
            scales: {
              x: {
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
              y: {
                ticks: { color: textColor, font: { size: 10 } },
                grid: { display: false },
              },
            },
          },
        })
      );
    }

    return () => {
      charts.forEach((c) => c.destroy());
    };
  }, [companyStats, activeCompany, isDark]);

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportDm18CompanyAreasPdf(companyStats);
      onNotify?.('PDF DM-18 por Empresas y Áreas generado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo generar el PDF por Empresas y Áreas.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-600" />
            <span>Estadística PECS-SSA-DM-18 por Empresa y sus Áreas ({companyStats.length})</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Analiza el cumplimiento, química sanguínea, especiales y antropometría de los exámenes ocupacionales por cada empresa y sus áreas operativas.
          </p>
        </div>
        <button
          type="button"
          disabled={exportingPdf || companyStats.length === 0}
          onClick={() => void handleExportPdf()}
          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>{exportingPdf ? 'Generando...' : 'PDF Empresas y Áreas DM-18'}</span>
        </button>
      </div>

      {/* Cards de Empresas */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {companyStats.map((comp) => {
          const isSel = activeCompany?.company === comp.company;
          const st = comp.completeStats;
          const chemAltTotal = st.chemistry.reduce((s, c) => s + c.altered, 0);
          const specAltTotal = st.specialExams.reduce((s, x) => s + x.altered, 0);
          return (
            <button
              key={comp.company}
              type="button"
              onClick={() => {
                setSelectedCompany(comp.company);
                setSelectedArea('');
              }}
              className={`text-left rounded-xl p-4 border transition cursor-pointer shadow-sm ${
                isSel
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 ring-1 ring-emerald-500/40'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                    {comp.isConfiguredInEmpresas ? 'Empresa Configurada' : 'Registros DM-18'}
                  </span>
                  <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {comp.company}
                  </h4>
                </div>
                <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                  {comp.areas.length} áreas
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 block">Registros</span>
                  <strong className="text-sm font-extrabold tabular-nums">{st.total}</strong>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 block">EMO Vigente</span>
                  <strong className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {st.compliancePct}%
                  </strong>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 block">IMC Prom.</span>
                  <strong className="text-sm font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                    {st.avgImc ?? '—'}
                  </strong>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                <span>
                  Alt. Quím.: <strong>{chemAltTotal}</strong> · Esp.:{' '}
                  <strong>{specAltTotal}</strong> · HGB Alt.:{' '}
                  <strong>{st.hgb.high + st.hgb.low}</strong>
                </span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center">
                  Áreas <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Vigencia de Exámenes Ocupacionales por Empresa
          </h4>
          <div className="h-64">
            <canvas ref={chartCompaniesRef} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Áreas de {activeCompany?.company || 'Empresa'}: Vigentes vs Hallazgos DM-18
          </h4>
          <div className="h-64">
            <canvas ref={chartAreasRef} />
          </div>
        </div>
      </div>

      {/* Tabla detallada de áreas de la empresa seleccionada + Lista rápida de trabajadores */}
      {activeCompany && (
        <div className="space-y-4">
          <ScopedWorkersMiniList
            title={
              selectedArea
                ? `Trabajadores en ${activeCompany.company} · Área: ${selectedArea}`
                : `Trabajadores en ${activeCompany.company}`
            }
            subtitle={
              selectedArea
                ? 'Mostrando personal de esta área. Haz clic en otra fila de área abajo para cambiar o buscar por nombre.'
                : 'Mostrando los primeros 5 trabajadores de la empresa. Haz clic en cualquier área abajo para ver el personal de esa área o busca por nombre.'
            }
            workers={scopedWorkers}
            accent="emerald"
            actionLabel="Ver EMO"
            onSelectWorker={
              onInspectWorker ? (w) => onInspectWorker(w.key) : undefined
            }
            onClearArea={selectedArea ? () => setSelectedArea('') : undefined}
          />

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-900/50 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" />
                  <span>
                    Áreas Correspondientes a {activeCompany.company} ({activeCompany.areas.length})
                  </span>
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Haz clic en cualquier área para ver sus trabajadores arriba, o usa «Filtrar» para abrir el análisis DM-18 completo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onFilterInGeneral(activeCompany.company, '')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition"
              >
                Ver toda {activeCompany.company} en General
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3">Área Operativa</th>
                    <th className="py-2.5 px-2 text-center">Total</th>
                    <th className="py-2.5 px-2 text-center">Vig.</th>
                    <th className="py-2.5 px-2 text-center">Próx.</th>
                    <th className="py-2.5 px-2 text-center">Venc.</th>
                    <th className="py-2.5 px-2 text-center">% EMO</th>
                    <th className="py-2.5 px-2 text-center">IMC Prom.</th>
                    <th className="py-2.5 px-2 text-center">Sobrep./Ob.</th>
                    <th className="py-2.5 px-2 text-center">Gluc. Alt.</th>
                    <th className="py-2.5 px-2 text-center">Líp. Alt.</th>
                    <th className="py-2.5 px-2 text-center">Quím. Alt.</th>
                    <th className="py-2.5 px-2 text-center">Esp. Alt.</th>
                    <th className="py-2.5 px-2 text-center">Lab. Alt.</th>
                    <th className="py-2.5 px-2 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeCompany.areas.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="py-6 text-center text-slate-400">
                        Esta empresa no tiene áreas con datos registrados aún.
                      </td>
                    </tr>
                  ) : (
                    activeCompany.areas.map((a) => {
                      const isAreaSelected = selectedArea === a.area;
                      return (
                        <tr
                          key={a.area}
                          onClick={() =>
                            setSelectedArea((prev) => (prev === a.area ? '' : a.area))
                          }
                          className={`cursor-pointer transition ${
                            isAreaSelected
                              ? 'bg-emerald-50/90 dark:bg-emerald-950/40 ring-1 ring-inset ring-emerald-400/50'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="py-2 px-3 font-extrabold text-slate-900 dark:text-white">
                            <div className="flex items-center gap-1.5">
                              <span>{a.area}</span>
                              {isAreaSelected && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                                  Seleccionada
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-center font-bold tabular-nums">{a.total}</td>
                          <td className="py-2 px-2 text-center text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                            {a.vigentes}
                          </td>
                          <td className="py-2 px-2 text-center text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                            {a.proximos}
                          </td>
                          <td className="py-2 px-2 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                            {a.vencidos}
                          </td>
                          <td className="py-2 px-2 text-center font-extrabold tabular-nums">
                            {a.compliancePct}%
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">
                            {a.avgImc ?? '—'}
                          </td>
                          <td className="py-2 px-2 text-center text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                            {a.overweightOrObese}
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">{a.glucosaAltered}</td>
                          <td className="py-2 px-2 text-center tabular-nums">{a.lipidsAltered}</td>
                          <td className="py-2 px-2 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                            {a.chemAlteredRows}
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">{a.specAlteredRows}</td>
                          <td className="py-2 px-2 text-center tabular-nums">{a.labAlteredRows}</td>
                          <td
                            className="py-2 px-2 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onFilterInGeneral(activeCompany.company, a.area)}
                              className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-[11px] font-bold cursor-pointer transition"
                            >
                              Filtrar
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ===========================================================================
// 2. ESTADÍSTICA INDIVIDUAL INTEGRANDO TODOS LOS DATOS DE EXÁMENES OCUPACIONALES
// ===========================================================================

export function Dm18IndividualStatsPanel({
  workers,
  standaloneRows,
  isDark,
  initialPatientKey,
  onNotify,
}: {
  workers: WorkerProfile[];
  standaloneRows: { activos: Dm18Row[]; retirados: Dm18Row[] };
  isDark: boolean;
  initialPatientKey?: string;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const options = useMemo(
    () => buildDm18IndividualPatientOptions(workers, standaloneRows),
    [workers, standaloneRows]
  );

  const [selectedKey, setSelectedKey] = useState<string>(
    () => initialPatientKey || options[0]?.key || ''
  );

  useEffect(() => {
    if (initialPatientKey) {
      setSelectedKey(initialPatientKey);
    }
  }, [initialPatientKey]);
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const searchRef = useRef<HTMLDivElement | null>(null);
  const chartAntRef = useRef<HTMLCanvasElement | null>(null);
  const chartChemRef = useRef<HTMLCanvasElement | null>(null);
  const chartHgbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const selectedOption = useMemo(() => {
    if (options.length === 0) return null;
    return options.find((o) => o.key === selectedKey) || options[0];
  }, [options, selectedKey]);

  const filteredOptions = useMemo(() => {
    const q = normKey(searchQuery);
    return options
      .filter((o) => {
        if (!q) return true;
        return (
          normKey(o.name).includes(q) ||
          normKey(o.workerId).includes(q) ||
          normKey(o.company).includes(q) ||
          normKey(o.area).includes(q)
        );
      })
      .slice(0, 45);
  }, [options, searchQuery]);

  const report = useMemo(() => {
    if (!selectedOption) return null;
    return computeDm18IndividualStats(selectedOption, workers, standaloneRows);
  }, [selectedOption, workers, standaloneRows]);

  useEffect(() => {
    if (!report || report.exams.length === 0) return;
    const charts: Chart[] = [];
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(148, 163, 184, 0.24)';

    const labels = report.exams.map((e) => `${e.year} (${e.displayDate.slice(0, 5)})`);

    if (chartAntRef.current) {
      charts.push(
        new Chart(chartAntRef.current, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Peso (kg)',
                data: report.exams.map((e) => e.peso),
                borderColor: '#2563eb',
                yAxisID: 'yPeso',
                tension: 0.3,
                spanGaps: true,
                pointRadius: 4,
              },
              {
                label: 'IMC',
                data: report.exams.map((e) => e.imc),
                borderColor: '#10b981',
                yAxisID: 'yImc',
                tension: 0.3,
                spanGaps: true,
                pointRadius: 4,
              },
              {
                label: 'Cintura (cm)',
                data: report.exams.map((e) => e.cinturaCm),
                borderColor: '#f59e0b',
                yAxisID: 'yPeso',
                tension: 0.3,
                spanGaps: true,
                pointRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
            scales: {
              x: { ticks: { color: textColor }, grid: { display: false } },
              yPeso: {
                type: 'linear',
                position: 'left',
                ticks: { color: '#2563eb' },
                grid: { color: gridColor },
              },
              yImc: {
                type: 'linear',
                position: 'right',
                ticks: { color: '#10b981' },
                grid: { display: false },
              },
            },
          },
        })
      );
    }

    if (chartChemRef.current) {
      const numOrNull = (v: string | undefined) => {
        const n = Number(String(v || '').replace(',', '.'));
        return !Number.isNaN(n) && n > 0 ? n : null;
      };
      charts.push(
        new Chart(chartChemRef.current, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Glucosa',
                data: report.exams.map((e) => numOrNull(e.row['GLUCOSA'])),
                borderColor: '#ef4444',
                tension: 0.25,
                spanGaps: true,
                pointRadius: 4,
              },
              {
                label: 'Colesterol',
                data: report.exams.map((e) => numOrNull(e.row['COLESTEROL'])),
                borderColor: '#f59e0b',
                tension: 0.25,
                spanGaps: true,
                pointRadius: 4,
              },
              {
                label: 'Triglicéridos',
                data: report.exams.map((e) => numOrNull(e.row['TRIGLICÉRIDOS'])),
                borderColor: '#8b5cf6',
                tension: 0.25,
                spanGaps: true,
                pointRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
            scales: {
              x: { ticks: { color: textColor }, grid: { display: false } },
              y: { ticks: { color: textColor }, grid: { color: gridColor } },
            },
          },
        })
      );
    }

    if (chartHgbRef.current) {
      charts.push(
        new Chart(chartHgbRef.current, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Hemoglobina (g/dL)',
                data: report.exams.map((e) => e.hgb),
                backgroundColor: '#0284c7',
                borderRadius: 4,
              },
              {
                label: 'Hematocrito (%)',
                data: report.exams.map((e) => e.hto),
                backgroundColor: '#14b8a6',
                borderRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
            scales: {
              x: { ticks: { color: textColor }, grid: { display: false } },
              y: { ticks: { color: textColor }, grid: { color: gridColor } },
            },
          },
        })
      );
    }

    return () => {
      charts.forEach((c) => c.destroy());
    };
  }, [report, isDark]);

  const handlePdf = async () => {
    if (!report) return;
    setExportingPdf(true);
    try {
      await exportDm18IndividualPdf(report);
      onNotify?.('PDF individual DM-18 descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('Error al generar el PDF individual DM-18.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Selector de paciente */}
      <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div ref={searchRef} className="relative flex-1 min-w-[280px] max-w-xl">
          <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 block mb-1">
            Buscar Trabajador para Estadística Individual de Exámenes Ocupacionales
          </label>
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder={
                selectedOption
                  ? `${selectedOption.name} (H.C. ${selectedOption.workerId})`
                  : 'Escribe nombre o cédula...'
              }
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {dropdownOpen && (
            <div className="dm18-dropdown-enter absolute left-0 right-0 mt-1.5 max-h-72 overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-30 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOptions.length === 0 ? (
                <div className="px-4 py-3 text-xs text-slate-400 text-center">
                  Sin coincidencias.
                </div>
              ) : (
                filteredOptions.map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => {
                      setSelectedKey(o.key);
                      setSearchQuery('');
                      setDropdownOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer ${
                      o.key === selectedOption?.key
                        ? 'bg-emerald-50 dark:bg-emerald-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {o.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        H.C. {o.workerId} · {o.company} · {o.area}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                      {o.examCount} EMO(s)
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={exportingPdf || !report || report.exams.length === 0}
          onClick={() => void handlePdf()}
          className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <FileText className="w-4 h-4" />
          <span>{exportingPdf ? 'Generando...' : 'PDF Individual DM-18'}</span>
        </button>
      </div>

      {report && (
        <>
          {/* Resumen del paciente */}
          <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {report.patient.name}
                </h4>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  H.C. / C.I.: <span className="font-mono">{report.patient.workerId}</span> ·{' '}
                  {report.patient.company} · {report.patient.area} · {report.patient.cargo || 'Sin cargo'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold">
                Exámenes: {report.exams.length}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-bold">
                Años evaluados: {report.yearsCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold">
                Indicadores alterados acum.: {report.totalAlteredIndicators}
              </span>
            </div>
          </div>

          {report.exams.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Este trabajador no tiene exámenes ocupacionales PECS-SSA-DM-18 registrados todavía.
            </div>
          ) : (
            <>
              {/* 3 Gráficos longitudinales DM-18 */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                    Antropometría (Peso, IMC, Cintura)
                  </h4>
                  <div className="h-56">
                    <canvas ref={chartAntRef} />
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                    Química Sanguínea (Glucosa, Colest., Triglic.)
                  </h4>
                  <div className="h-56">
                    <canvas ref={chartChemRef} />
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                    Biometría Hemática (HGB &amp; HTO)
                  </h4>
                  <div className="h-56">
                    <canvas ref={chartHgbRef} />
                  </div>
                </div>
              </div>

              {/* Tabla comparativa de exámenes DM-18 */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Stethoscope className="w-4 h-4 text-emerald-600" />
                    <span>Historial Comparativo de Exámenes Ocupacionales (PECS-SSA-DM-18)</span>
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2.5 px-3">Fecha / Año</th>
                        <th className="py-2.5 px-2">Tipo / Aptitud</th>
                        <th className="py-2.5 px-2 text-center">Peso</th>
                        <th className="py-2.5 px-2 text-center">IMC</th>
                        <th className="py-2.5 px-2">Nutrición</th>
                        <th className="py-2.5 px-2 text-center">HGB</th>
                        <th className="py-2.5 px-2 text-center">Glucosa</th>
                        <th className="py-2.5 px-2 text-center">Colesterol</th>
                        <th className="py-2.5 px-2 text-center">Triglic.</th>
                        <th className="py-2.5 px-2 text-center">Úrea / Creat.</th>
                        <th className="py-2.5 px-2 text-center">TGO / TGP</th>
                        <th className="py-2.5 px-2 text-center">Alt. Tot.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {report.exams.map((ex) => (
                        <tr key={ex.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-extrabold text-indigo-700 dark:text-indigo-400 whitespace-nowrap">
                            {ex.displayDate}
                          </td>
                          <td className="py-2 px-2">
                            <div className="font-bold">{ex.examType}</div>
                            <div className="text-[10px] text-slate-500">{ex.aptitude}</div>
                          </td>
                          <td className="py-2 px-2 text-center font-bold tabular-nums whitespace-nowrap">
                            {ex.peso !== null ? `${ex.peso}kg` : '—'}
                            <DeltaTag val={ex.deltaPeso} unit="kg" />
                          </td>
                          <td className="py-2 px-2 text-center font-bold tabular-nums whitespace-nowrap">
                            {ex.imc ?? '—'}
                            <DeltaTag val={ex.deltaImc} invertGood />
                          </td>
                          <td className="py-2 px-2 font-semibold">
                            {ex.row['VALORACIÓN NUTRICIONAL'] || '—'}
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">
                            {ex.hgb ?? '—'}
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums whitespace-nowrap">
                            <span
                              className={
                                /ALTO|BAJO/.test(ex.row['ESTD GLUCOSA'] || '')
                                  ? 'font-extrabold text-rose-600 dark:text-rose-400'
                                  : ''
                              }
                            >
                              {ex.row['GLUCOSA'] || '—'}
                            </span>
                            <DeltaTag val={ex.deltaGlucosa} invertGood />
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums whitespace-nowrap">
                            <span
                              className={
                                /ALTO|BAJO/.test(ex.row['ESTD COLESTEROL'] || '')
                                  ? 'font-extrabold text-rose-600 dark:text-rose-400'
                                  : ''
                              }
                            >
                              {ex.row['COLESTEROL'] || '—'}
                            </span>
                            <DeltaTag val={ex.deltaColesterol} invertGood />
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums whitespace-nowrap">
                            <span
                              className={
                                /ALTO|BAJO/.test(ex.row['ESTD TRIGLICERIO'] || '')
                                  ? 'font-extrabold text-rose-600 dark:text-rose-400'
                                  : ''
                              }
                            >
                              {ex.row['TRIGLICÉRIDOS'] || '—'}
                            </span>
                            <DeltaTag val={ex.deltaTrigliceridos} invertGood />
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">
                            {ex.row['ÚREA'] || '—'} / {ex.row['CREATININA'] || '—'}
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">
                            {ex.row['TGO/AST'] || '—'} / {ex.row['TGP/ALT'] || '—'}
                          </td>
                          <td className="py-2 px-2 text-center font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                            {ex.alteredChemList.length +
                              ex.alteredLabList.length +
                              ex.alteredSpecList.length}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Detalle completo de los 56 campos por cada examen realizado */}
              <div className="space-y-3">
                {report.exams
                  .slice()
                  .reverse()
                  .map((ex) => (
                    <div
                      key={`card-${ex.uid}`}
                      className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Activity className="w-4 h-4 text-emerald-600" />
                          <h5 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            Examen {ex.examType} — {ex.displayDate} (Año {ex.year})
                          </h5>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                          Aptitud: {ex.aptitude} · {ex.vigenciaLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[11px]">
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                          <span className="text-slate-500 block">G. Sanguíneo / Plaquetas</span>
                          <strong>
                            {ex.row['G SANGUÍNEO'] || '—'} / {ex.plaquetas ?? '—'}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                          <span className="text-slate-500 block">Ác. Úrico / HDL / LDL</span>
                          <strong>
                            {ex.row['AC. ÚRICO'] || '—'} / {ex.row['HDL'] || '—'} /{' '}
                            {ex.row['LDL'] || '—'}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                          <span className="text-slate-500 block">Copro / Uro / Drogas</span>
                          <strong>
                            {ex.row['COPROANÁLISIS'] || '—'} / {ex.row['UROANÁLISIS'] || '—'} /{' '}
                            {ex.row['TEST DE DROGAS'] || '—'}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                          <span className="text-slate-500 block">Visual / Audio / Espiro</span>
                          <strong>
                            {ex.row['AGUDEZA VISUAL'] || '—'} / {ex.row['AUDIOMETRÍA'] || '—'} /{' '}
                            {ex.row['ESPIROMETRÍA'] || '—'}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                          <span className="text-slate-500 block">EKG / Rx Tórax / Lumbar</span>
                          <strong>
                            {ex.row['EKG'] || '—'} / {ex.row['RX DE TORAX'] || '—'} /{' '}
                            {ex.row['RX DE COLUMNA LUMBAR'] || '—'}
                          </strong>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                          <span className="text-slate-500 block">Epworth / Bender / Tabaco</span>
                          <strong>
                            {ex.row['TEST EPWORHT'] || '—'} / {ex.row['TEST BENDER'] || '—'} /{' '}
                            {ex.row['TABACO'] || '—'}
                          </strong>
                        </div>
                      </div>

                      {(ex.alteredChemList.length > 0 ||
                        ex.alteredLabList.length > 0 ||
                        ex.alteredSpecList.length > 0) && (
                        <div className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-[11px]">
                          <strong className="text-rose-700 dark:text-rose-300">
                            Indicadores Alterados:{' '}
                          </strong>
                          <span className="text-rose-900 dark:text-rose-200">
                            {[
                              ...ex.alteredChemList.map(
                                (c) => `${c.label}: ${c.value} (${c.status})`
                              ),
                              ...ex.alteredLabList.map((l) => `${l.label}: ${l.value}`),
                              ...ex.alteredSpecList.map((s) => `${s.label}: ${s.value}`),
                            ].join(' · ')}
                          </span>
                        </div>
                      )}

                      {(ex.row['DIAGNÓSTICO'] || ex.row['RECOMENDACIONES']) && (
                        <div className="text-xs space-y-1">
                          {ex.row['DIAGNÓSTICO'] && (
                            <div>
                              <strong>Diagnóstico:</strong> {ex.row['DIAGNÓSTICO']}
                            </div>
                          )}
                          {ex.row['RECOMENDACIONES'] && (
                            <div>
                              <strong>Recomendaciones:</strong> {ex.row['RECOMENDACIONES']}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
