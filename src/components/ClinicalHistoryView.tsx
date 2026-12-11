import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  FilePlus2,
  FileText,
  HeartPulse,
  Phone,
  Search,
  ShieldAlert,
  Syringe,
  User,
} from 'lucide-react';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  MD19_AREAS,
  normalizeBirthDateToISO,
  type AppTab,
  type CertificateRecord,
  type Md19Record,
  type PriorityWorkerRecord,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import { normalizeCompanyName } from '../utils/clinicalCloudSync';
import { buildVaccineBreakdown } from '../utils/vaccineScheme';

interface ClinicalHistoryViewProps {
  workers: WorkerProfile[];
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  operationalAreas: string[];
  vaccineScheme?: VaccineCatalogItem[];
  selectedWorkerId?: string | null;
  canEdit: boolean;
  onSelectWorkerId?: (workerId: string) => void;
  onEvaluateWorker: (worker: WorkerProfile) => void;
  onDownloadPdf: (
    worker: WorkerProfile,
    data: {
      certificates: CertificateRecord[];
      morbidityRecords: Md19Record[];
      immunizationRecord: VaccineWorkerRecord | null;
      priorityRecord: PriorityWorkerRecord | null;
    }
  ) => void;
  onOpenModuleForWorker?: (
    tab: Extract<AppTab, 'immunizations' | 'priority-groups'>,
    worker: WorkerProfile
  ) => void;
}

function formatDateDisplay(iso?: string): string {
  const norm = normalizeBirthDateToISO(iso);
  if (!norm) return '';
  const [y, m, d] = norm.split('-');
  return `${d}/${m}/${y}`;
}

export function ClinicalHistoryView({
  workers,
  certificates,
  morbidityRecords,
  immunizationWorkers,
  priorityWorkers,
  operationalAreas,
  vaccineScheme,
  selectedWorkerId,
  canEdit,
  onSelectWorkerId,
  onEvaluateWorker,
  onDownloadPdf,
  onOpenModuleForWorker,
}: ClinicalHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeId, setActiveId] = useState<string>(
    () => selectedWorkerId || workers[0]?.workerId || ''
  );

  useEffect(() => {
    if (selectedWorkerId) {
      setActiveId(selectedWorkerId);
    } else if (!activeId && workers.length > 0) {
      setActiveId(workers[0].workerId);
    }
  }, [selectedWorkerId, activeId, workers]);

  const filteredWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return workers;
    return workers.filter(
      (w) =>
        (w.workerName || '').toLowerCase().includes(q) ||
        (w.workerId || '').toLowerCase().includes(q) ||
        (w.workerRole || '').toLowerCase().includes(q) ||
        (w.company || '').toLowerCase().includes(q) ||
        getWorkAreaLabel(w).toLowerCase().includes(q)
    );
  }, [workers, searchQuery]);

  const selectedWorker = useMemo(
    () =>
      workers.find((w) => w.workerId === activeId) ||
      filteredWorkers[0] ||
      workers[0] ||
      null,
    [workers, filteredWorkers, activeId]
  );

  const consolidated = useMemo(() => {
    if (!selectedWorker) {
      return {
        certificates: [] as CertificateRecord[],
        morbidityRecords: [] as Md19Record[],
        immunizationRecord: null as VaccineWorkerRecord | null,
        priorityRecord: null as PriorityWorkerRecord | null,
      };
    }

    const cleanId = selectedWorker.workerId.trim();
    const cleanName = selectedWorker.workerName.trim().toUpperCase();

    const matchedCerts = certificates
      .filter(
        (c) =>
          (c.workerId || '').trim() === cleanId ||
          (c.workerName || '').trim().toUpperCase() === cleanName
      )
      .sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));

    const matchedMorb = morbidityRecords
      .filter((r) => (r.nombre || '').trim().toUpperCase() === cleanName)
      .sort((a, b) =>
        `${b.fecha || ''}${b.hora || ''}`.localeCompare(`${a.fecha || ''}${a.hora || ''}`)
      );

    const matchedImm =
      immunizationWorkers.find(
        (iw) =>
          (cleanId && (iw.cedula || '').trim() === cleanId) ||
          (iw.nombre || '').trim().toUpperCase() === cleanName
      ) || null;

    const matchedPriority =
      priorityWorkers.find(
        (pw) =>
          (cleanId && (pw.cedula || '').trim() === cleanId) ||
          (pw.nombre || '').trim().toUpperCase() === cleanName
      ) || null;

    return {
      certificates: matchedCerts,
      morbidityRecords: matchedMorb,
      immunizationRecord: matchedImm,
      priorityRecord: matchedPriority,
    };
  }, [
    selectedWorker,
    certificates,
    morbidityRecords,
    immunizationWorkers,
    priorityWorkers,
  ]);

  const handleChooseWorker = (workerId: string) => {
    setActiveId(workerId);
    onSelectWorkerId?.(workerId);
  };

  if (workers.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
        <ClipboardList className="w-10 h-10 text-slate-400 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          No hay trabajadores en el Directorio
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Registra personal en el Directorio de Trabajadores para visualizar su historia clínica individual y descargar su reporte PDF.
        </p>
      </div>
    );
  }

  const w = selectedWorker!;
  const wCompany = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
  const wArea = getWorkAreaLabel(w) || 'Sin área asignada';
  const wAge = calculateAgeFromBirthDate(w.birthDate) || w.workerAge || '—';
  const wBirth = formatDateDisplay(w.birthDate) || 'Sin registrar';
  const wIngreso = formatDateDisplay(w.fechaInicio) || 'Sin registrar';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Selector lateral de Trabajadores */}
      <aside className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 lg:sticky lg:top-20">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Historia Clínica ({workers.length})</span>
          </h2>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredWorkers.length} coinc.
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar trabajador, cédula, empresa..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        <div className="max-h-[420px] lg:max-h-[62vh] overflow-y-auto custom-scroll space-y-1.5 pr-1">
          {filteredWorkers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              Sin coincidencias para "{searchQuery}".
            </p>
          ) : (
            filteredWorkers.map((item) => {
              const isSelected = item.workerId === w.workerId;
              const comp = normalizeCompanyName(item.company) || 'PECSAMBIENTE';
              return (
                <button
                  key={item.workerId}
                  type="button"
                  onClick={() => handleChooseWorker(item.workerId)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/30'
                      : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.workerName}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                        item.estado === 'Retirado'
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                          : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {item.estado === 'Retirado' ? 'Retirado' : 'Activo'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">{item.workerId}</span>
                    <span className="truncate font-semibold">{comp}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Panel Derecho: Resumen / Historia Clínica Consolidada */}
      <section className="lg:col-span-8 space-y-4">
        {/* Cabecera del Trabajador + Acciones */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-navy-900 text-emerald-400 flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {w.workerName}
                  </h1>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                      w.estado === 'Retirado'
                        ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {w.estado === 'Retirado'
                      ? `Retirado${w.fechaRetiro ? ` (${formatDateDisplay(w.fechaRetiro) || w.fechaRetiro})` : ''}`
                      : 'Activo'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  C.I. <strong className="font-mono text-slate-700 dark:text-slate-200">{w.workerId}</strong> ·{' '}
                  <strong className="text-slate-700 dark:text-slate-200">{wCompany}</strong> ·{' '}
                  {wArea} · {w.workerRole}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onDownloadPdf(w, consolidated)}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Descargar PDF Historia Clínica</span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEvaluateWorker(w)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>Nueva Evaluación</span>
                </button>
              )}
            </div>
          </div>

          {/* Ficha Demográfica y Clínica Básica */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                Edad / Nacimiento
              </span>
              <strong className="text-slate-900 dark:text-white tabular-nums">
                {wAge} años
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {wBirth}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                Sangre / Sexo
              </span>
              <strong className="text-rose-700 dark:text-rose-300 font-mono">
                {w.bloodType || 'Sin registro'}
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                {w.sexo === 'F' ? 'Femenino' : w.sexo === 'M' ? 'Masculino' : 'No especificado'}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                Fecha de Ingreso
              </span>
              <strong className="text-slate-900 dark:text-white tabular-nums">
                {wIngreso}
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {wCompany}
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Phone className="w-3 h-3" /> Contacto
              </span>
              <strong className="text-slate-900 dark:text-white font-mono">
                {w.phone || 'Sin registrar'}
              </strong>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Emergencia
              </span>
            </div>
          </div>

          {w.allergies && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                <strong>Alergias registradas:</strong> {w.allergies}
              </span>
            </div>
          )}

          {/* KPI Resumen de Historia */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Certificados Alto Riesgo
              </span>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {consolidated.certificates.length}
              </p>
            </div>
            <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/20 p-3">
              <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                Atenciones MD-19
              </span>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {consolidated.morbidityRecords.length}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/50 dark:bg-rose-950/20 p-3">
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                Evoluciones G. Priorit.
              </span>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {consolidated.priorityRecord ? consolidated.priorityRecord.evoluciones.length : 0}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-3">
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Esquema Vacunación
              </span>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                {consolidated.immunizationRecord?.estadoDoc || 'Sin ficha'}
              </p>
            </div>
          </div>
        </div>

        {/* 1. Certificados de Alto Riesgo */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Certificados Médicos de Alto Riesgo ({consolidated.certificates.length})</span>
          </h3>
          {consolidated.certificates.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No registra certificados de alto riesgo emitidos.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2 px-3 font-bold">N° Reg.</th>
                    <th className="py-2 px-3 font-bold">Emisión</th>
                    <th className="py-2 px-3 font-bold">Vigencia</th>
                    <th className="py-2 px-3 font-bold">Riesgos</th>
                    <th className="py-2 px-3 font-bold">Actividad</th>
                    <th className="py-2 px-3 font-bold">Aptitud</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {consolidated.certificates.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2 px-3 font-mono font-bold">{c.regNumber}</td>
                      <td className="py-2 px-3 tabular-nums">{formatDateDisplay(c.issueDate) || c.issueDate}</td>
                      <td className="py-2 px-3 tabular-nums">{formatDateDisplay(c.expiryDate) || c.expiryDate}</td>
                      <td className="py-2 px-3 uppercase">{(c.risks || []).join(', ')}</td>
                      <td className="py-2 px-3">{c.activityToPerform || c.projectArea || '—'}</td>
                      <td className="py-2 px-3 font-bold">{c.aptitude}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 2. Grupos Prioritarios */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>Vigilancia en Grupos Prioritarios</span>
            </h3>
            {consolidated.priorityRecord && onOpenModuleForWorker && (
              <button
                type="button"
                onClick={() => onOpenModuleForWorker('priority-groups', w)}
                className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Abrir ficha completa →
              </button>
            )}
          </div>
          {!consolidated.priorityRecord ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No se encuentra registrado en Grupos Prioritarios.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Grupos:</span>{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {consolidated.priorityRecord.grupos.join(', ') || 'Sin asignar'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Prioridad:</span>{' '}
                  <strong className="text-rose-600 dark:text-rose-400">
                    {consolidated.priorityRecord.prioridad}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Antecedentes:</span>{' '}
                  <span>{consolidated.priorityRecord.antPersonales || 'Ninguno'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Próxima Cita:</span>{' '}
                  <strong>
                    {consolidated.priorityRecord.proximaCita
                      ? formatDateDisplay(consolidated.priorityRecord.proximaCita) ||
                        consolidated.priorityRecord.proximaCita
                      : 'Sin cita programada'}
                  </strong>
                </div>
              </div>

              {consolidated.priorityRecord.evoluciones.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2 px-3 font-bold">Fecha</th>
                        <th className="py-2 px-3 font-bold">Motivo</th>
                        <th className="py-2 px-3 font-bold">Diagnósticos</th>
                        <th className="py-2 px-3 font-bold">Tratamiento</th>
                        <th className="py-2 px-3 font-bold">Reposo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {[...consolidated.priorityRecord.evoluciones]
                        .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
                        .map((ev) => (
                          <tr key={ev.id}>
                            <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                              {formatDateDisplay(ev.fecha) || ev.fecha}
                            </td>
                            <td className="py-2 px-3">{ev.motivo || '—'}</td>
                            <td className="py-2 px-3">
                              {ev.diagnosticos && ev.diagnosticos.length > 0
                                ? ev.diagnosticos.join(' · ')
                                : ev.diagnostico || '—'}
                            </td>
                            <td className="py-2 px-3">{ev.tratamiento || '—'}</td>
                            <td className="py-2 px-3 tabular-nums">{ev.diasIncapacidad || 0}d</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Inmunizaciones */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Syringe className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Control de Inmunizaciones</span>
            </h3>
            <div className="flex flex-wrap items-center gap-3">
              {consolidated.immunizationRecord && (
                <button
                  type="button"
                  onClick={() => {
                    const immRec = consolidated.immunizationRecord;
                    if (!immRec) return;
                    void import('../utils/pdfGenerators').then(
                      ({ generateWorkerVaccinationPdf }) =>
                        generateWorkerVaccinationPdf(immRec, {
                          workerProfile: w,
                          vaccineScheme,
                        })
                    );
                  }}
                  className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Descargar PDF Vacunación
                </button>
              )}
              {consolidated.immunizationRecord && onOpenModuleForWorker && (
                <button
                  type="button"
                  onClick={() => onOpenModuleForWorker('immunizations', w)}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  Abrir carné de vacunas →
                </button>
              )}
            </div>
          </div>
          {!consolidated.immunizationRecord ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sin ficha registrada en el módulo de Inmunizaciones.
            </p>
          ) : (
            (() => {
              const breakdown = buildVaccineBreakdown(
                consolidated.immunizationRecord,
                vaccineScheme
              );
              const totals = breakdown.reduce(
                (acc, item) => ({
                  applied: acc.applied + item.appliedCount,
                  scheduled: acc.scheduled + item.scheduledCount,
                  missing: acc.missing + item.missingCount,
                }),
                { applied: 0, scheduled: 0, missing: 0 }
              );

              return (
                <div className="space-y-3">
                  {/* Leyenda y Resumen General de Dosis */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3 font-semibold">
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aplicada ({totals.applied})
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                        <CalendarClock className="w-3.5 h-3.5" />
                        Programada ({totals.scheduled})
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
                        <CircleDashed className="w-3.5 h-3.5" />
                        Faltante ({totals.missing})
                      </span>
                    </div>
                    {consolidated.immunizationRecord.estadoDoc && (
                      <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200">
                        Estado: {consolidated.immunizationRecord.estadoDoc}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {breakdown.map((vac) => {
                      const isComplete = vac.missingCount === 0 && vac.appliedCount > 0;
                      const noneStarted = vac.appliedCount === 0 && vac.scheduledCount === 0;
                      return (
                        <div
                          key={vac.key}
                          className={`p-3 rounded-xl border space-y-2 ${
                            isComplete
                              ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70'
                              : noneStarted
                                ? 'bg-rose-50/35 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/70'
                                : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200/80 dark:border-slate-700/70">
                            <span className="font-extrabold text-slate-900 dark:text-white">
                              {vac.name}
                            </span>
                            <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold tabular-nums">
                              {vac.appliedCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300">
                                  {vac.appliedCount} aplicada{vac.appliedCount !== 1 ? 's' : ''}
                                </span>
                              )}
                              {vac.scheduledCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
                                  {vac.scheduledCount} próx.
                                </span>
                              )}
                              {vac.missingCount > 0 ? (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300">
                                  {vac.missingCount} falta{vac.missingCount !== 1 ? 'n' : ''}
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                  Esquema completo
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1">
                            {vac.slots.map((slot, idx) => {
                              const metaParts = [
                                slot.lote ? `Lote: ${slot.lote}` : '',
                                slot.aplicadoPor ? `Aplicó: ${slot.aplicadoPor}` : '',
                                slot.institucion ? `Inst.: ${slot.institucion}` : '',
                              ].filter(Boolean);
                              return (
                                <div
                                  key={`${vac.key}-${idx}`}
                                  className={`px-2 py-1 rounded-lg text-[11px] space-y-0.5 ${
                                    slot.status === 'applied'
                                      ? 'bg-emerald-100/70 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/60'
                                      : slot.status === 'scheduled'
                                        ? 'bg-amber-100/75 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60'
                                        : 'bg-white/70 dark:bg-slate-900/60 text-rose-700 dark:text-rose-300 border border-dashed border-rose-300/80 dark:border-rose-800/70'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                                      {slot.status === 'applied' ? (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                      ) : slot.status === 'scheduled' ? (
                                        <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                      ) : (
                                        <CircleDashed className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0" />
                                      )}
                                      <span className="truncate">{slot.label}</span>
                                    </span>
                                    <span className="font-mono font-bold tabular-nums shrink-0">
                                      {slot.status === 'applied'
                                        ? slot.displayDate
                                        : slot.status === 'scheduled'
                                          ? `Próx: ${slot.displayDate}`
                                          : 'Falta'}
                                    </span>
                                  </div>
                                  {metaParts.length > 0 && (
                                    <div className="text-[10px] opacity-85 pl-5 truncate">
                                      {metaParts.join(' · ')}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()
          )}
        </div>

        {/* 4. Historial de Morbilidad MD-19 */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Atenciones de Morbilidad MD-19 ({consolidated.morbidityRecords.length})</span>
          </h3>
          {consolidated.morbidityRecords.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No registra atenciones médicas en Morbilidad MD-19.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2 px-3 font-bold">Fecha</th>
                    <th className="py-2 px-3 font-bold">Mes</th>
                    <th className="py-2 px-3 font-bold">Área</th>
                    <th className="py-2 px-3 font-bold">Diagnóstico CIE-10</th>
                    <th className="py-2 px-3 font-bold">Reposo</th>
                    <th className="py-2 px-3 font-bold">Medicación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {consolidated.morbidityRecords.map((r) => {
                    const areaStr =
                      r.area ||
                      operationalAreas[r.areaIdx] ||
                      MD19_AREAS[r.areaIdx] ||
                      '—';
                    const reposo = (r.enf?.[2] || 0) + (r.acc?.[2] || 0);
                    return (
                      <tr key={r.id}>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                          {formatDateDisplay(r.fecha) || r.fecha || '—'}
                        </td>
                        <td className="py-2 px-3">{r.mes}</td>
                        <td className="py-2 px-3">{areaStr}</td>
                        <td className="py-2 px-3 font-semibold">{r.dx || '—'}</td>
                        <td className="py-2 px-3 tabular-nums">{reposo > 0 ? `${reposo}d` : '—'}</td>
                        <td className="py-2 px-3">{r.med || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
