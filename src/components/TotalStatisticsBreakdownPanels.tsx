import { useEffect, useMemo, useRef, useState } from 'react';
import { Chart } from 'chart.js';
import {
  Activity,
  Award,
  Building2,
  Calendar,
  ChevronRight,
  Download,
  FileText,
  HeartPulse,
  Layers,
  Search,
  Stethoscope,
  Syringe,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  getWorkAreaLabel,
  normalizeBirthDateToISO,
  type CertificateRecord,
  type CompanyAreasItem,
  type Md19Record,
  type PriorityWorkerRecord,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  normalizeCompanyName,
  normalizeOperationalAreaName,
} from '../utils/clinicalCloudSync';
import { getDm18VigenciaInfo } from '../utils/dm18Matrix';
import {
  ScopedWorkersMiniList,
  type ScopedWorkerMiniItem,
} from './ScopedWorkersMiniList';
import {
  computeAreaStatistics,
  computeCompanyStatistics,
  computeIndividualPatientAnnualStats,
  exportAreaBreakdownExcel,
  exportAreaBreakdownPdf,
  exportCompanyBreakdownExcel,
  exportCompanyBreakdownPdf,
  exportIndividualAnnualExcel,
  exportIndividualAnnualPdf,
  normalizeLookupKey,
  type AreaStatRow,
  type CompanyStatRow,
} from '../utils/ssoBreakdownStats';

interface SharedStatsDatasets {
  workers: WorkerProfile[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  certificates: CertificateRecord[];
  vaccineScheme: VaccineCatalogItem[];
}

// ===========================================================================
// 1. ESTADÍSTICA POR EMPRESA (BASADA EN EL APARTADO EMPRESAS)
// ===========================================================================

function buildWorkersMiniListForScope(
  workers: WorkerProfile[],
  companyFilter: string,
  areaFilter: string,
  statusFilter: 'ALL' | 'Activo' | 'Retirado' = 'ALL'
): ScopedWorkerMiniItem[] {
  const normComp = companyFilter ? normalizeCompanyName(companyFilter) : '';
  const normArea = areaFilter ? normalizeOperationalAreaName(areaFilter) : '';

  return workers
    .filter((w) => {
      if (statusFilter !== 'ALL' && (w.estado || 'Activo') !== statusFilter) {
        return false;
      }
      const wComp = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
      if (normComp && wComp !== normComp) return false;
      const wArea =
        normalizeOperationalAreaName(getWorkAreaLabel(w)) || 'SIN ÁREA ASIGNADA';
      if (normArea && wArea !== normArea) return false;
      return true;
    })
    .map((w) => {
      const sortedEmos = [...(w.emoRecords || [])].sort((a, b) =>
        (normalizeBirthDateToISO(b.examDate) || b.examDate).localeCompare(
          normalizeBirthDateToISO(a.examDate) || a.examDate
        )
      );
      const latest = sortedEmos[0];
      const vig = latest ? getDm18VigenciaInfo(latest.examDate) : null;
      const emoStatus: ScopedWorkerMiniItem['emoStatus'] =
        vig &&
        (vig.status === 'VIGENTE' ||
          vig.status === 'PROXIMO' ||
          vig.status === 'VENCIDO')
          ? vig.status
          : 'SIN_FECHA';
      return {
        key: w.workerId,
        workerId: w.workerId,
        name: w.workerName,
        company: normalizeCompanyName(w.company) || 'PECSAMBIENTE',
        area: normalizeOperationalAreaName(getWorkAreaLabel(w)) || 'SIN ÁREA ASIGNADA',
        cargo: w.workerRole || '',
        estado: (w.estado === 'Retirado' ? 'Retirado' : 'Activo') as 'Activo' | 'Retirado',
        emoStatus,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function CompanyStatsPanel({
  companyAreas,
  datasets,
  isDark,
  onInspectCompanyAreas,
  onInspectWorker,
  onNotify,
}: {
  companyAreas: CompanyAreasItem[];
  datasets: SharedStatsDatasets;
  isDark: boolean;
  onInspectCompanyAreas: (companyName: string) => void;
  onInspectWorker?: (workerId: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [selectedCompany, setSelectedCompany] = useState<string>('');
  const [selectedAreaInsideCompany, setSelectedAreaInsideCompany] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const chartPopRef = useRef<HTMLCanvasElement | null>(null);
  const chartPctRef = useRef<HTMLCanvasElement | null>(null);

  const companyRows = useMemo(
    () => computeCompanyStatistics(companyAreas, datasets),
    [companyAreas, datasets]
  );

  const activeCompanyRow: CompanyStatRow | null = useMemo(() => {
    if (companyRows.length === 0) return null;
    if (!selectedCompany) return companyRows[0];
    return companyRows.find((r) => r.company === selectedCompany) || companyRows[0];
  }, [companyRows, selectedCompany]);

  const activeCompanyAreasDetail = useMemo(() => {
    if (!activeCompanyRow) return [];
    return computeAreaStatistics(
      companyAreas,
      [],
      datasets,
      activeCompanyRow.company,
      'ALL'
    );
  }, [activeCompanyRow, companyAreas, datasets]);

  const scopedCompanyWorkers = useMemo(() => {
    if (!activeCompanyRow) return [];
    return buildWorkersMiniListForScope(
      datasets.workers,
      activeCompanyRow.company,
      selectedAreaInsideCompany
    );
  }, [datasets.workers, activeCompanyRow, selectedAreaInsideCompany]);

  useEffect(() => {
    const charts: Chart[] = [];
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(148, 163, 184, 0.24)';

    if (chartPopRef.current && companyRows.length > 0) {
      charts.push(
        new Chart(chartPopRef.current, {
          type: 'bar',
          data: {
            labels: companyRows.map((r) => r.company),
            datasets: [
              {
                label: 'Activos',
                data: companyRows.map((r) => r.activos),
                backgroundColor: '#2563eb',
                borderRadius: 4,
              },
              {
                label: 'EMO Vigentes',
                data: companyRows.map((r) => r.emoVigentes),
                backgroundColor: '#10b981',
                borderRadius: 4,
              },
              {
                label: 'Atenciones MD-19',
                data: companyRows.map((r) => r.morbAtenciones),
                backgroundColor: '#0ea5e9',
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
              y: {
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartPctRef.current && companyRows.length > 0) {
      charts.push(
        new Chart(chartPctRef.current, {
          type: 'bar',
          data: {
            labels: companyRows.map((r) => r.company),
            datasets: [
              {
                label: '% Cumplimiento EMO',
                data: companyRows.map((r) => r.emoCompliancePct),
                backgroundColor: '#059669',
                borderRadius: 4,
              },
              {
                label: '% Cobertura Vacunación',
                data: companyRows.map((r) => r.immCoveragePct),
                backgroundColor: '#0d9488',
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
              y: {
                min: 0,
                max: 100,
                ticks: { color: textColor, callback: (v) => `${v}%` },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    return () => {
      charts.forEach((c) => c.destroy());
    };
  }, [companyRows, isDark]);

  const handlePdf = async () => {
    setExportingPdf(true);
    try {
      await exportCompanyBreakdownPdf(companyRows);
      onNotify?.('PDF comparativo por empresas descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo generar el PDF por empresas.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExcel = async () => {
    setExportingXlsx(true);
    try {
      await exportCompanyBreakdownExcel(companyRows);
      onNotify?.('Excel comparativo por empresas descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo generar el Excel por empresas.', 'error');
    } finally {
      setExportingXlsx(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-600" />
            <span>
              Estadística por Empresas (Vinculada al Apartado Empresas · {companyRows.length})
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Consolidado completo calculado sobre todas las empresas y catálogos de áreas configurados en el apartado Empresas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            disabled={exportingPdf || companyRows.length === 0}
            onClick={() => void handlePdf()}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{exportingPdf ? 'Generando...' : 'PDF Empresas'}</span>
          </button>
          <button
            type="button"
            disabled={exportingXlsx || companyRows.length === 0}
            onClick={() => void handleExcel()}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingXlsx ? 'Exportando...' : 'Excel Empresas'}</span>
          </button>
        </div>
      </div>

      {/* Tarjetas por Empresa */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {companyRows.map((c) => {
          const isSelected = activeCompanyRow?.company === c.company;
          return (
            <button
              key={c.company}
              type="button"
              onClick={() => {
                setSelectedCompany(c.company);
                setSelectedAreaInsideCompany('');
              }}
              className={`text-left rounded-2xl p-4 border transition cursor-pointer shadow-sm ${
                isSelected
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 ring-1 ring-emerald-500/40'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {c.isConfiguredInEmpresas ? 'Registrada en Empresas' : 'Detectada en registros'}
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {c.company}
                  </h3>
                </div>
                <span className="px-2 py-1 rounded-lg text-[11px] font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 tabular-nums">
                  {c.configuredAreasCount} áreas
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    Personal
                  </span>
                  <strong className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {c.trabajadores}
                  </strong>
                  <span className="text-[10px] text-slate-500 block">
                    {c.activos} act. / {c.retirados} ret.
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    EMO Vigente
                  </span>
                  <strong className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {c.emoCompliancePct}%
                  </strong>
                  <span className="text-[10px] text-slate-500 block">
                    {c.emoVigentes} vig. / {c.emoVencidos} venc.
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    MD-19 / Vac.
                  </span>
                  <strong className="text-sm font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                    {c.morbAtenciones}
                  </strong>
                  <span className="text-[10px] text-slate-500 block">
                    Vac: {c.immCoveragePct}%
                  </span>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span>
                  Sobrepeso/Ob.: <strong>{c.overweightOrObese}</strong> · Quím. Alt.:{' '}
                  <strong>{c.alteredChem}</strong>
                </span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-0.5">
                  Detalle <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Gráficos comparativos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Personal Activo, EMO Vigentes y Morbilidad MD-19 por Empresa
          </h3>
          <div className="h-64">
            <canvas ref={chartPopRef} />
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Cumplimiento EMO (%) vs Cobertura de Inmunizaciones (%) por Empresa
          </h3>
          <div className="h-64">
            <canvas ref={chartPctRef} />
          </div>
        </div>
      </div>

      {/* Tabla comparativa general por empresa */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Tabla Comparativa Integral por Empresa
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Haz clic en una empresa para ver el desglose de sus áreas abajo
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Empresa</th>
                <th className="py-2.5 px-2.5 text-center">Áreas Cat.</th>
                <th className="py-2.5 px-2.5 text-center">Trab.</th>
                <th className="py-2.5 px-2.5 text-center">Activos</th>
                <th className="py-2.5 px-2.5 text-center">EMO Vig.</th>
                <th className="py-2.5 px-2.5 text-center">% EMO</th>
                <th className="py-2.5 px-2.5 text-center">Quím. Alt.</th>
                <th className="py-2.5 px-2.5 text-center">Sobrepeso/Ob.</th>
                <th className="py-2.5 px-2.5 text-center">MD-19</th>
                <th className="py-2.5 px-2.5 text-center">Reposo (d)</th>
                <th className="py-2.5 px-2.5 text-center">Vac. %</th>
                <th className="py-2.5 px-2.5 text-center">Priorit.</th>
                <th className="py-2.5 px-2.5 text-center">Cert. AR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {companyRows.map((r) => (
                <tr
                  key={r.company}
                  onClick={() => {
                    setSelectedCompany(r.company);
                    setSelectedAreaInsideCompany('');
                  }}
                  className={`cursor-pointer transition ${
                    activeCompanyRow?.company === r.company
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <td className="py-2.5 px-3 font-extrabold text-slate-900 dark:text-white">
                    {r.company}
                  </td>
                  <td className="py-2.5 px-2.5 text-center tabular-nums">
                    {r.configuredAreasCount}
                  </td>
                  <td className="py-2.5 px-2.5 text-center font-bold tabular-nums">
                    {r.trabajadores}
                  </td>
                  <td className="py-2.5 px-2.5 text-center tabular-nums">{r.activos}</td>
                  <td className="py-2.5 px-2.5 text-center font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {r.emoVigentes}
                  </td>
                  <td className="py-2.5 px-2.5 text-center font-extrabold tabular-nums">
                    {r.emoCompliancePct}%
                  </td>
                  <td className="py-2.5 px-2.5 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                    {r.alteredChem}
                  </td>
                  <td className="py-2.5 px-2.5 text-center text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                    {r.overweightOrObese}
                  </td>
                  <td className="py-2.5 px-2.5 text-center tabular-nums">
                    {r.morbAtenciones}
                  </td>
                  <td className="py-2.5 px-2.5 text-center tabular-nums">
                    {r.morbReposoDias}
                  </td>
                  <td className="py-2.5 px-2.5 text-center font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                    {r.immCoveragePct}%
                  </td>
                  <td className="py-2.5 px-2.5 text-center tabular-nums">
                    {r.prioritarios}
                  </td>
                  <td className="py-2.5 px-2.5 text-center tabular-nums">
                    {r.certificados}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Drilldown de la empresa seleccionada */}
      {activeCompanyRow && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-900/50 shadow-sm p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Desglose Interno: {activeCompanyRow.company}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Áreas configuradas en Empresas: {activeCompanyRow.configuredAreasCount} · Hombres: {activeCompanyRow.hombres} · Mujeres: {activeCompanyRow.mujeres} · Accidentes MD-19: {activeCompanyRow.morbAccidentes} · Certificados Vigentes: {activeCompanyRow.certVigentes}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onInspectCompanyAreas(activeCompanyRow.company)}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Analizar en Estadística por Áreas</span>
            </button>
          </div>

          <ScopedWorkersMiniList
            title={
              selectedAreaInsideCompany
                ? `Trabajadores en ${activeCompanyRow.company} · Área: ${selectedAreaInsideCompany}`
                : `Trabajadores en ${activeCompanyRow.company}`
            }
            subtitle="Mostrando los primeros 5 trabajadores. Haz clic en cualquier área abajo para filtrar o busca por nombre."
            workers={scopedCompanyWorkers}
            accent="emerald"
            actionLabel="Ver Anual"
            onSelectWorker={
              onInspectWorker ? (w) => onInspectWorker(w.workerId) : undefined
            }
            onClearArea={
              selectedAreaInsideCompany
                ? () => setSelectedAreaInsideCompany('')
                : undefined
            }
          />

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2 px-3">Área Operativa ({activeCompanyAreasDetail.length})</th>
                  <th className="py-2 px-2.5 text-center">Trab.</th>
                  <th className="py-2 px-2.5 text-center">Activos</th>
                  <th className="py-2 px-2.5 text-center">EMO Vig. (%)</th>
                  <th className="py-2 px-2.5 text-center">Quím. Alt.</th>
                  <th className="py-2 px-2.5 text-center">MD-19</th>
                  <th className="py-2 px-2.5 text-center">Reposo (d)</th>
                  <th className="py-2 px-2.5 text-center">Vac. %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeCompanyAreasDetail.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400">
                      Esta empresa aún no tiene áreas o trabajadores registrados.
                    </td>
                  </tr>
                ) : (
                  activeCompanyAreasDetail.map((a) => {
                    const isAreaSel = selectedAreaInsideCompany === a.area;
                    return (
                      <tr
                        key={a.area}
                        onClick={() =>
                          setSelectedAreaInsideCompany((prev) =>
                            prev === a.area ? '' : a.area
                          )
                        }
                        className={`cursor-pointer transition ${
                          isAreaSel
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-100">
                          <div className="flex items-center gap-1.5">
                            <span>{a.area}</span>
                            {isAreaSel && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                                Seleccionada
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-center font-bold tabular-nums">
                          {a.trabajadores}
                        </td>
                        <td className="py-2 px-2.5 text-center tabular-nums">{a.activos}</td>
                        <td className="py-2 px-2.5 text-center text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                          {a.emoVigentes} ({a.emoCompliancePct}%)
                        </td>
                        <td className="py-2 px-2.5 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                          {a.alteredChem}
                        </td>
                        <td className="py-2 px-2.5 text-center tabular-nums">
                          {a.morbAtenciones}
                        </td>
                        <td className="py-2 px-2.5 text-center tabular-nums">
                          {a.morbReposoDias}
                        </td>
                        <td className="py-2 px-2.5 text-center font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                          {a.immCoveragePct}%
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ===========================================================================
// 2. ESTADÍSTICA POR ÁREAS OPERATIVAS
// ===========================================================================

export function AreaStatsPanel({
  companyAreas,
  operationalAreas,
  datasets,
  isDark,
  initialCompany,
  onInspectWorker,
  onNotify,
}: {
  companyAreas: CompanyAreasItem[];
  operationalAreas: string[];
  datasets: SharedStatsDatasets;
  isDark: boolean;
  initialCompany?: string;
  onInspectWorker?: (workerId: string) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [selectedCompany, setSelectedCompany] = useState(initialCompany || '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Activo' | 'Retirado'>('ALL');
  const [selectedAreaKey, setSelectedAreaKey] = useState<string>('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  useEffect(() => {
    if (initialCompany !== undefined) {
      setSelectedCompany(initialCompany);
      setSelectedAreaKey('');
    }
  }, [initialCompany]);

  const chartAreaPopRef = useRef<HTMLCanvasElement | null>(null);
  const chartAreaHealthRef = useRef<HTMLCanvasElement | null>(null);

  const companyOptions = useMemo(() => {
    const set = new Set<string>();
    companyAreas.forEach((c) => {
      const n = normalizeCompanyName(c.name);
      if (n) set.add(n);
    });
    datasets.workers.forEach((w) => {
      const n = normalizeCompanyName(w.company);
      if (n) set.add(n);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [companyAreas, datasets.workers]);

  const areaRows = useMemo(
    () =>
      computeAreaStatistics(
        companyAreas,
        operationalAreas,
        datasets,
        selectedCompany,
        statusFilter
      ),
    [companyAreas, operationalAreas, datasets, selectedCompany, statusFilter]
  );

  const activeAreaRow: AreaStatRow | null = useMemo(() => {
    if (areaRows.length === 0) return null;
    if (!selectedAreaKey) return areaRows[0];
    return areaRows.find((a) => a.area === selectedAreaKey) || areaRows[0];
  }, [areaRows, selectedAreaKey]);

  const activeAreaWorkers = useMemo(() => {
    if (!activeAreaRow) return [];
    return buildWorkersMiniListForScope(
      datasets.workers,
      selectedCompany,
      activeAreaRow.area,
      statusFilter
    );
  }, [datasets.workers, selectedCompany, activeAreaRow, statusFilter]);

  const totals = useMemo(() => {
    return areaRows.reduce(
      (acc, r) => {
        acc.workers += r.trabajadores;
        acc.activos += r.activos;
        acc.emoVig += r.emoVigentes;
        acc.morb += r.morbAtenciones;
        acc.reposo += r.morbReposoDias;
        acc.chem += r.alteredChem;
        acc.overweight += r.overweightOrObese;
        return acc;
      },
      { workers: 0, activos: 0, emoVig: 0, morb: 0, reposo: 0, chem: 0, overweight: 0 }
    );
  }, [areaRows]);

  useEffect(() => {
    const charts: Chart[] = [];
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(148, 163, 184, 0.24)';

    const topAreas = areaRows.slice(0, 14);

    if (chartAreaPopRef.current && topAreas.length > 0) {
      charts.push(
        new Chart(chartAreaPopRef.current, {
          type: 'bar',
          data: {
            labels: topAreas.map((a) => a.area),
            datasets: [
              {
                label: 'Activos',
                data: topAreas.map((a) => a.activos),
                backgroundColor: '#2563eb',
                borderRadius: 4,
              },
              {
                label: 'EMO Vigentes',
                data: topAreas.map((a) => a.emoVigentes),
                backgroundColor: '#10b981',
                borderRadius: 4,
              },
              {
                label: 'Retirados',
                data: topAreas.map((a) => a.retirados),
                backgroundColor: '#94a3b8',
                borderRadius: 4,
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

    if (chartAreaHealthRef.current && topAreas.length > 0) {
      charts.push(
        new Chart(chartAreaHealthRef.current, {
          type: 'bar',
          data: {
            labels: topAreas.map((a) => a.area),
            datasets: [
              {
                label: 'Atenciones MD-19',
                data: topAreas.map((a) => a.morbAtenciones),
                backgroundColor: '#0284c7',
                borderRadius: 4,
              },
              {
                label: 'Sobrepeso / Obesidad',
                data: topAreas.map((a) => a.overweightOrObese),
                backgroundColor: '#f59e0b',
                borderRadius: 4,
              },
              {
                label: 'Química Alterada',
                data: topAreas.map((a) => a.alteredChem),
                backgroundColor: '#e11d48',
                borderRadius: 4,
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
  }, [areaRows, isDark]);

  const handlePdf = async () => {
    setExportingPdf(true);
    try {
      await exportAreaBreakdownPdf(areaRows, selectedCompany);
      onNotify?.('PDF estadístico por áreas descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo generar el PDF por áreas.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExcel = async () => {
    setExportingXlsx(true);
    try {
      await exportAreaBreakdownExcel(areaRows, selectedCompany);
      onNotify?.('Excel estadístico por áreas descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo generar el Excel por áreas.', 'error');
    } finally {
      setExportingXlsx(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado y filtros */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-600" />
            <span>Estadística Comparativa por Áreas Operativas ({areaRows.length})</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Filtra por empresa del catálogo Empresas para analizar exclusivamente las áreas de esa compañía o visualiza todas consolidadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            value={selectedCompany}
            onChange={(e) => {
              setSelectedCompany(e.target.value);
              setSelectedAreaKey('');
            }}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="">Empresa: Todas</option>
            {companyOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'Activo' | 'Retirado')
            }
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">Estado: Todos</option>
            <option value="Activo">Solo Activos</option>
            <option value="Retirado">Solo Retirados</option>
          </select>

          <button
            type="button"
            disabled={exportingPdf || areaRows.length === 0}
            onClick={() => void handlePdf()}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{exportingPdf ? 'Generando...' : 'PDF Áreas'}</span>
          </button>
          <button
            type="button"
            disabled={exportingXlsx || areaRows.length === 0}
            onClick={() => void handleExcel()}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingXlsx ? 'Exportando...' : 'Excel Áreas'}</span>
          </button>
        </div>
      </div>

      {/* KPIs Resumen del filtro */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            ÁREAS EVALUADAS
          </span>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {areaRows.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Población: <strong>{totals.workers}</strong> ({totals.activos} activos)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-emerald-200 dark:border-emerald-900/50">
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            EMO VIGENTES EN ÁREAS
          </span>
          <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
            {totals.emoVig}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Química alterada: <strong>{totals.chem}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-sky-200 dark:border-sky-900/50">
          <span className="text-[11px] font-bold text-sky-700 dark:text-sky-400">
            MORBILIDAD EN ÁREAS
          </span>
          <div className="text-2xl font-extrabold text-sky-600 dark:text-sky-400 mt-0.5 tabular-nums">
            {totals.morb}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Días de reposo: <strong>{totals.reposo}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-amber-200 dark:border-amber-900/50">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
            SOBREPESO / OBESIDAD
          </span>
          <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
            {totals.overweight}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Según perfil antropométrico IMC ≥ 25
          </div>
        </div>
      </div>

      {/* Gráficos por Área */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Distribución de Personal y EMO Vigentes por Área
          </h3>
          <div className="h-80">
            <canvas ref={chartAreaPopRef} />
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Morbilidad MD-19 y Hallazgos Clínicos por Área
          </h3>
          <div className="h-80">
            <canvas ref={chartAreaHealthRef} />
          </div>
        </div>
      </div>

      {/* Tabla completa por Áreas */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Matriz Completa por Área Operativa
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Selecciona una fila para ver diagnósticos y detalle del área
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Área Operativa</th>
                <th className="py-2.5 px-2 text-center">Trab.</th>
                <th className="py-2.5 px-2 text-center">Act.</th>
                <th className="py-2.5 px-2 text-center">EMO Vig.</th>
                <th className="py-2.5 px-2 text-center">% EMO</th>
                <th className="py-2.5 px-2 text-center">Quím. Alt.</th>
                <th className="py-2.5 px-2 text-center">Esp. Alt.</th>
                <th className="py-2.5 px-2 text-center">Sobrepeso/Ob.</th>
                <th className="py-2.5 px-2 text-center">MD-19</th>
                <th className="py-2.5 px-2 text-center">Accid.</th>
                <th className="py-2.5 px-2 text-center">Reposo (d)</th>
                <th className="py-2.5 px-2 text-center">Vac. %</th>
                <th className="py-2.5 px-2 text-center">Priorit.</th>
                <th className="py-2.5 px-2 text-center">Cert. AR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {areaRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-8 text-center text-slate-400">
                    No existen áreas registradas para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                areaRows.map((a) => (
                  <tr
                    key={a.area}
                    onClick={() => setSelectedAreaKey(a.area)}
                    className={`cursor-pointer transition ${
                      activeAreaRow?.area === a.area
                        ? 'bg-sky-50/80 dark:bg-sky-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-extrabold text-slate-900 dark:text-white">
                      <div>{a.area}</div>
                      {a.companies.length > 0 && (
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {a.companies.join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold tabular-nums">
                      {a.trabajadores}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">{a.activos}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {a.emoVigentes}
                    </td>
                    <td className="py-2.5 px-2 text-center font-extrabold tabular-nums">
                      {a.emoCompliancePct}%
                    </td>
                    <td className="py-2.5 px-2 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                      {a.alteredChem}
                    </td>
                    <td className="py-2.5 px-2 text-center text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                      {a.alteredSpec}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold tabular-nums">
                      {a.overweightOrObese}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {a.morbAtenciones}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {a.morbAccidentes}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {a.morbReposoDias}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                      {a.immCoveragePct}%
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {a.prioritarios}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {a.certificados}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detalle del área seleccionada + Lista compacta de trabajadores */}
      {activeAreaRow && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-sky-200 dark:border-sky-900/50 shadow-sm p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Ficha Detallada del Área: {activeAreaRow.area}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 block">Hombres / Mujeres</span>
                  <strong className="font-extrabold">
                    {activeAreaRow.hombres} / {activeAreaRow.mujeres}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 block">Vig. / Próx. / Venc.</span>
                  <strong className="font-extrabold">
                    {activeAreaRow.emoVigentes} / {activeAreaRow.emoProximos} /{' '}
                    {activeAreaRow.emoVencidos}
                  </strong>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <span className="text-[10px] text-slate-500 block">Sin EMO / Priorit. Alto</span>
                  <strong className="font-extrabold">
                    {activeAreaRow.emoSinFecha} / {activeAreaRow.prioritariosAlto}
                  </strong>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Top Diagnósticos MD-19 en {activeAreaRow.area}
              </h4>
              {activeAreaRow.topDiagnoses.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sin atenciones de morbilidad registradas en esta área.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {activeAreaRow.topDiagnoses.map((d) => (
                    <div
                      key={d.dx}
                      className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60"
                    >
                      <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {d.dx}
                      </span>
                      <span className="font-extrabold text-sky-600 dark:text-sky-400 tabular-nums shrink-0 ml-2">
                        {d.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <ScopedWorkersMiniList
            title={`Trabajadores en Área: ${activeAreaRow.area}${
              selectedCompany ? ` (${selectedCompany})` : ''
            }`}
            subtitle="Mostrando los primeros 5 trabajadores del área seleccionada. Busca por nombre o cédula."
            workers={activeAreaWorkers}
            accent="sky"
            actionLabel="Ver Anual"
            onSelectWorker={
              onInspectWorker ? (w) => onInspectWorker(w.workerId) : undefined
            }
          />
        </div>
      )}
    </div>
  );
}

// ===========================================================================
// 3. ESTADÍSTICA INDIVIDUAL ANALIZANDO CADA AÑO DEL PACIENTE
// ===========================================================================

function DeltaBadge({
  val,
  unit = '',
  invertGood = false,
}: {
  val: number | null;
  unit?: string;
  invertGood?: boolean;
}) {
  if (val === null || val === 0) return null;
  const isUp = val > 0;
  const colorClass = invertGood
    ? isUp
      ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
      : 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
    : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800';
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ml-1 ${colorClass}`}
    >
      {isUp ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
      {isUp ? `+${val}` : val}
      {unit}
    </span>
  );
}

export function IndividualPatientAnnualPanel({
  datasets,
  isDark,
  initialWorkerId,
  onNotify,
}: {
  datasets: SharedStatsDatasets;
  isDark: boolean;
  initialWorkerId?: string;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(
    initialWorkerId || datasets.workers[0]?.workerId || ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const chartAnthroRef = useRef<HTMLCanvasElement | null>(null);
  const chartLabsRef = useRef<HTMLCanvasElement | null>(null);
  const chartActivityRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (initialWorkerId) {
      setSelectedWorkerId(initialWorkerId);
    }
  }, [initialWorkerId]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const selectedWorker = useMemo(() => {
    if (datasets.workers.length === 0) return null;
    return (
      datasets.workers.find((w) => w.workerId === selectedWorkerId) ||
      datasets.workers[0]
    );
  }, [datasets.workers, selectedWorkerId]);

  const matchingWorkers = useMemo(() => {
    const q = normalizeLookupKey(searchQuery);
    const list = datasets.workers.filter((w) => {
      if (!q) return true;
      return (
        normalizeLookupKey(w.workerName).includes(q) ||
        normalizeLookupKey(w.workerId).includes(q) ||
        normalizeLookupKey(w.company).includes(q) ||
        normalizeLookupKey(getWorkAreaLabel(w)).includes(q)
      );
    });
    return list.slice(0, 40);
  }, [datasets.workers, searchQuery]);

  const report = useMemo(() => {
    if (!selectedWorker) return null;
    return computeIndividualPatientAnnualStats(selectedWorker, datasets);
  }, [selectedWorker, datasets]);

  useEffect(() => {
    if (!report || report.years.length === 0) return;
    const charts: Chart[] = [];
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(148, 163, 184, 0.24)';
    const labels = report.years.map((y) => y.year);

    if (chartAnthroRef.current) {
      charts.push(
        new Chart(chartAnthroRef.current, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Peso (kg)',
                data: report.years.map((y) => y.peso),
                borderColor: '#2563eb',
                backgroundColor: 'rgba(37, 99, 235, 0.14)',
                yAxisID: 'yPeso',
                tension: 0.3,
                spanGaps: true,
                pointRadius: 4,
              },
              {
                label: 'IMC (kg/m²)',
                data: report.years.map((y) => y.imc),
                borderColor: '#10b981',
                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                yAxisID: 'yImc',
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

    if (chartLabsRef.current) {
      const getChem = (idx: number, key: string) =>
        report.years[idx].chemistry.find((c) => c.key === key)?.value ?? null;
      charts.push(
        new Chart(chartLabsRef.current, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Glucosa (mg/dL)',
                data: report.years.map((_, i) => getChem(i, 'GLUCOSA')),
                borderColor: '#ef4444',
                tension: 0.25,
                spanGaps: true,
                pointRadius: 4,
              },
              {
                label: 'Colesterol (mg/dL)',
                data: report.years.map((_, i) => getChem(i, 'COLESTEROL')),
                borderColor: '#f59e0b',
                tension: 0.25,
                spanGaps: true,
                pointRadius: 4,
              },
              {
                label: 'Triglicéridos (mg/dL)',
                data: report.years.map((_, i) => getChem(i, 'TRIGLICÉRIDOS')),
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

    if (chartActivityRef.current) {
      charts.push(
        new Chart(chartActivityRef.current, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'EMOs',
                data: report.years.map((y) => y.emoCount),
                backgroundColor: '#10b981',
                borderRadius: 4,
              },
              {
                label: 'Consultas MD-19',
                data: report.years.map((y) => y.morbConsultas),
                backgroundColor: '#0284c7',
                borderRadius: 4,
              },
              {
                label: 'Días Reposo',
                data: report.years.map((y) => y.morbReposoDias),
                backgroundColor: '#f97316',
                borderRadius: 4,
              },
              {
                label: 'Alt. Química',
                data: report.years.map((y) => y.chemAlteredCount),
                backgroundColor: '#e11d48',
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
              y: {
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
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
      await exportIndividualAnnualPdf(report);
      onNotify?.('PDF anual individual descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('Error al generar el PDF anual del paciente.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExcel = async () => {
    if (!report) return;
    setExportingXlsx(true);
    try {
      await exportIndividualAnnualExcel(report);
      onNotify?.('Excel anual individual descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('Error al generar el Excel anual del paciente.', 'error');
    } finally {
      setExportingXlsx(false);
    }
  };

  if (datasets.workers.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
        No hay pacientes registrados en el sistema todavía.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Buscador de paciente */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div ref={searchContainerRef} className="relative flex-1 min-w-[280px] max-w-xl">
          <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 block mb-1">
            Seleccionar Paciente (Buscar por Apellidos, Nombres o N° Historia Clínica / Cédula)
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
                selectedWorker
                  ? `${selectedWorker.workerName} (${selectedWorker.workerId})`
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
              {matchingWorkers.length === 0 ? (
                <div className="px-4 py-3 text-xs text-slate-400 text-center">
                  No se encontraron pacientes que coincidan.
                </div>
              ) : (
                matchingWorkers.map((w) => {
                  const isSel = w.workerId === selectedWorker?.workerId;
                  return (
                    <button
                      key={w.workerId}
                      type="button"
                      onClick={() => {
                        setSelectedWorkerId(w.workerId);
                        setSearchQuery('');
                        setDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer ${
                        isSel
                          ? 'bg-emerald-50 dark:bg-emerald-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                          {w.workerName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          H.C. {w.workerId} · {normalizeCompanyName(w.company) || 'PECSAMBIENTE'} ·{' '}
                          {getWorkAreaLabel(w) || 'Sin área'}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {(w.emoRecords || []).length} EMO
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            disabled={exportingPdf || !report || report.years.length === 0}
            onClick={() => void handlePdf()}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <FileText className="w-4 h-4" />
            <span>{exportingPdf ? 'Generando...' : 'PDF Individual Anual'}</span>
          </button>
          <button
            type="button"
            disabled={exportingXlsx || !report || report.years.length === 0}
            onClick={() => void handleExcel()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Download className="w-4 h-4" />
            <span>{exportingXlsx ? 'Exportando...' : 'Excel Individual Anual'}</span>
          </button>
        </div>
      </div>

      {report && (
        <>
          {/* Ficha del Paciente & Totales Acumulados */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-extrabold text-base shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {report.worker.workerName}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${
                        report.worker.estado === 'Retirado'
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {report.worker.estado || 'Activo'}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                    H.C. / C.I.: <span className="font-mono">{report.worker.workerId}</span> ·{' '}
                    {report.company} · {report.area} · {report.worker.workerRole || 'Sin cargo'} · Edad: {report.age} años
                  </p>
                </div>
              </div>

              <div className="text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                Estado EMO Actual: <strong>{report.latestEmoVigencia.label}</strong>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-indigo-500" /> AÑOS ANALIZADOS
                </span>
                <strong className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {report.years.length}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                  <Stethoscope className="w-3 h-3 text-emerald-500" /> EMOs (DM-18)
                </span>
                <strong className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {report.totals.totalEmos}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                  <Activity className="w-3 h-3 text-sky-500" /> ATENCIONES MD-19
                </span>
                <strong className="text-lg font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
                  {report.totals.totalMorbidity}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                  <Users className="w-3 h-3 text-orange-500" /> DÍAS REPOSO
                </span>
                <strong className="text-lg font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">
                  {report.totals.totalReposoDias}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                  <Syringe className="w-3 h-3 text-teal-500" /> DOSIS VACUNAS
                </span>
                <strong className="text-lg font-extrabold text-teal-600 dark:text-teal-400 tabular-nums">
                  {report.totals.totalVaccineDoses}
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                  <Award className="w-3 h-3 text-purple-500" /> CERT. AR / EVOL.
                </span>
                <strong className="text-lg font-extrabold text-purple-600 dark:text-purple-400 tabular-nums">
                  {report.totals.totalCerts} / {report.totals.totalPrioEvols}
                </strong>
              </div>
            </div>
          </div>

          {report.years.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Este paciente aún no registra evaluaciones EMO, atenciones médicas, vacunas ni certificados con fecha para generar análisis anual.
            </div>
          ) : (
            <>
              {/* 3 Gráficos de Evolución Longitudinal */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                    Evolución Peso e IMC por Año
                  </h4>
                  <div className="h-56">
                    <canvas ref={chartAnthroRef} />
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                    Tendencia Química Sanguínea por Año
                  </h4>
                  <div className="h-56">
                    <canvas ref={chartLabsRef} />
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                    Atenciones, Reposo y Alertas por Año
                  </h4>
                  <div className="h-56">
                    <canvas ref={chartActivityRef} />
                  </div>
                </div>
              </div>

              {/* Matriz comparativa año por año */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                    Comparativa Longitudinal Año por Año del Paciente
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Muestra la variación respecto al año evaluado anterior
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-2.5 px-3">Año</th>
                        <th className="py-2.5 px-2.5 text-center">EMOs</th>
                        <th className="py-2.5 px-2.5">Aptitud</th>
                        <th className="py-2.5 px-2.5 text-center">Peso (kg)</th>
                        <th className="py-2.5 px-2.5 text-center">IMC</th>
                        <th className="py-2.5 px-2.5">Nutrición</th>
                        <th className="py-2.5 px-2.5 text-center">HGB</th>
                        <th className="py-2.5 px-2.5 text-center">Glucosa</th>
                        <th className="py-2.5 px-2.5 text-center">Colesterol</th>
                        <th className="py-2.5 px-2.5 text-center">Triglic.</th>
                        <th className="py-2.5 px-2.5 text-center">MD-19 / Reposo</th>
                        <th className="py-2.5 px-2.5 text-center">Vac. / Cert.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {report.years.map((y) => {
                        const getChem = (key: string) =>
                          y.chemistry.find((c) => c.key === key);
                        const glu = getChem('GLUCOSA');
                        const col = getChem('COLESTEROL');
                        const tri = getChem('TRIGLICÉRIDOS');
                        return (
                          <tr
                            key={y.year}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-2.5 px-3 font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                              {y.year}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-bold tabular-nums">
                              {y.emoCount}
                            </td>
                            <td className="py-2.5 px-2.5 font-semibold text-slate-700 dark:text-slate-200">
                              {y.aptitude || '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-bold tabular-nums whitespace-nowrap">
                              {y.peso !== null ? `${y.peso} kg` : '—'}
                              <DeltaBadge val={y.deltaPeso} unit="kg" />
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-bold tabular-nums whitespace-nowrap">
                              {y.imc !== null ? y.imc : '—'}
                              <DeltaBadge val={y.deltaImc} invertGood />
                            </td>
                            <td className="py-2.5 px-2.5 font-bold">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] ${
                                  y.nutricion.includes('SOBREPESO') ||
                                  y.nutricion.includes('OBESIDAD')
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    : y.nutricion === 'NORMAL'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {y.nutricion}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-center tabular-nums whitespace-nowrap">
                              {y.hgb !== null ? `${y.hgb}` : '—'}
                              <DeltaBadge val={y.deltaHgb} />
                            </td>
                            <td className="py-2.5 px-2.5 text-center tabular-nums whitespace-nowrap">
                              <span
                                className={
                                  /ALTO|BAJO/.test(glu?.status || '')
                                    ? 'font-extrabold text-rose-600 dark:text-rose-400'
                                    : ''
                                }
                              >
                                {glu?.value !== null && glu?.value !== undefined
                                  ? glu.value
                                  : '—'}
                              </span>
                              <DeltaBadge val={y.deltaGlucosa} invertGood />
                            </td>
                            <td className="py-2.5 px-2.5 text-center tabular-nums whitespace-nowrap">
                              <span
                                className={
                                  /ALTO|BAJO/.test(col?.status || '')
                                    ? 'font-extrabold text-rose-600 dark:text-rose-400'
                                    : ''
                                }
                              >
                                {col?.value !== null && col?.value !== undefined
                                  ? col.value
                                  : '—'}
                              </span>
                              <DeltaBadge val={y.deltaColesterol} invertGood />
                            </td>
                            <td className="py-2.5 px-2.5 text-center tabular-nums whitespace-nowrap">
                              <span
                                className={
                                  /ALTO|BAJO/.test(tri?.status || '')
                                    ? 'font-extrabold text-rose-600 dark:text-rose-400'
                                    : ''
                                }
                              >
                                {tri?.value !== null && tri?.value !== undefined
                                  ? tri.value
                                  : '—'}
                              </span>
                              <DeltaBadge val={y.deltaTrigliceridos} invertGood />
                            </td>
                            <td className="py-2.5 px-2.5 text-center tabular-nums">
                              <strong>{y.morbConsultas}</strong> cons. ·{' '}
                              <span className="text-orange-600 dark:text-orange-400 font-bold">
                                {y.morbReposoDias}d
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-center tabular-nums">
                              {y.vaccineDosesApplied} vac. / {y.certCount} cert.
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Detalle narrativo por año */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.years.map((y) => (
                  <div
                    key={`detail-${y.year}`}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-extrabold text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
                        <HeartPulse className="w-4 h-4" />
                        <span>Año {y.year}</span>
                      </h4>
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {y.examType} · {y.latestEmoDate || 'Sin fecha EMO'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                        <span className="text-slate-500 block">Úrea / Creat.</span>
                        <strong>
                          {y.chemistry.find((c) => c.key === 'ÚREA')?.value ?? '—'} /{' '}
                          {y.chemistry.find((c) => c.key === 'CREATININA')?.value ?? '—'}
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                        <span className="text-slate-500 block">Ác. Úrico / HDL</span>
                        <strong>
                          {y.chemistry.find((c) => c.key === 'AC. ÚRICO')?.value ?? '—'} /{' '}
                          {y.chemistry.find((c) => c.key === 'HDL')?.value ?? '—'}
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                        <span className="text-slate-500 block">TGO / TGP</span>
                        <strong>
                          {y.chemistry.find((c) => c.key === 'TGO/AST')?.value ?? '—'} /{' '}
                          {y.chemistry.find((c) => c.key === 'TGP/ALT')?.value ?? '—'}
                        </strong>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                        <span className="text-slate-500 block">Cintura / R. Cardio</span>
                        <strong>{y.cinturaCm !== null ? `${y.cinturaCm} cm` : '—'}</strong>
                      </div>
                    </div>

                    {(y.chemAlteredLabels.length > 0 || y.specAlteredLabels.length > 0) && (
                      <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/50 text-[11px] space-y-1">
                        <strong className="text-rose-700 dark:text-rose-300 block">
                          Hallazgos Alterados en el Año:
                        </strong>
                        <p className="text-rose-900 dark:text-rose-200">
                          {[...y.chemAlteredLabels, ...y.specAlteredLabels].join(' · ')}
                        </p>
                      </div>
                    )}

                    {y.diagnosesEmo.length > 0 && (
                      <div className="text-xs">
                        <strong className="text-slate-700 dark:text-slate-200">
                          Diagnóstico EMO:
                        </strong>{' '}
                        <span className="text-slate-600 dark:text-slate-300">
                          {y.diagnosesEmo.join(' | ')}
                        </span>
                      </div>
                    )}

                    {y.morbDiagnoses.length > 0 && (
                      <div className="text-xs">
                        <strong className="text-sky-700 dark:text-sky-400">
                          Morbilidad MD-19 ({y.morbConsultas} atenciones · {y.morbReposoDias}d reposo):
                        </strong>{' '}
                        <span className="text-slate-600 dark:text-slate-300">
                          {y.morbDiagnoses.join(' | ')}
                        </span>
                      </div>
                    )}

                    {y.vaccineLabels.length > 0 && (
                      <div className="text-xs">
                        <strong className="text-teal-700 dark:text-teal-400">
                          Vacunas aplicadas:
                        </strong>{' '}
                        <span className="text-slate-600 dark:text-slate-300">
                          {y.vaccineLabels.join(', ')}
                        </span>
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
