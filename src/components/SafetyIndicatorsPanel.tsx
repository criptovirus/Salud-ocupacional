import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkerProfile } from '../types/sso';
import {
  ABSENCE_CAUSE_LABELS,
  computeSafetyKpis,
  SAFETY_EVENT_LABELS,
  SAFETY_SEVERITY_LABELS,
  type AbsenceCause,
  type SafetyAbsenceRecord,
  type SafetyAccidentRecord,
  type SafetyEventType,
  type SafetyIndicatorsData,
  type SafetySeverity,
} from '../utils/safetyMetrics';
import { formatDateToDDMMYYYY, getTodayISO } from '../utils/morbidityHelpers';
import { SegmentedTabs } from './SegmentedTabs';

interface SafetyIndicatorsPanelProps {
  data: SafetyIndicatorsData;
  workers: WorkerProfile[];
  canEdit: boolean;
  onSave: (next: SafetyIndicatorsData, auditDetail?: string) => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function SafetyIndicatorsPanel({
  data,
  workers,
  canEdit,
  onSave,
  onNotify,
}: SafetyIndicatorsPanelProps) {
  const currentMonth = getTodayISO().slice(0, 7);
  const [periodMonth, setPeriodMonth] = useState<string>(currentMonth);
  const [subView, setSubView] = useState<'accidents' | 'absences'>('accidents');
  const [modalKind, setModalKind] = useState<'accident' | 'absence' | null>(null);
  const [hoursDraft, setHoursDraft] = useState<string>('');

  const [accForm, setAccForm] = useState({
    date: getTodayISO(),
    company: '',
    area: '',
    workerName: '',
    workerId: '',
    type: 'accidente_trabajo' as SafetyEventType,
    severity: 'leve' as SafetySeverity,
    lostDays: '0',
    withTimeLoss: false,
    description: '',
    rootCause: '',
    correctiveAction: '',
    status: 'abierto' as 'abierto' | 'cerrado',
  });

  const [absForm, setAbsForm] = useState({
    startDate: getTodayISO(),
    endDate: getTodayISO(),
    days: '1',
    company: '',
    area: '',
    workerName: '',
    workerId: '',
    cause: 'enfermedad_comun' as AbsenceCause,
    notes: '',
  });

  const activeWorkers = useMemo(
    () => workers.filter((w) => w.estado !== 'Retirado'),
    [workers]
  );

  const kpis = useMemo(
    () => computeSafetyKpis(data, activeWorkers.length, periodMonth),
    [data, activeWorkers.length, periodMonth]
  );

  const filteredAccidents = useMemo(() => {
    const list =
      periodMonth === 'ALL'
        ? data.accidents
        : data.accidents.filter((a) => (a.date || '').startsWith(periodMonth));
    return [...list].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.accidents, periodMonth]);

  const filteredAbsences = useMemo(() => {
    const list =
      periodMonth === 'ALL'
        ? data.absences
        : data.absences.filter((a) => (a.startDate || '').startsWith(periodMonth));
    return [...list].sort((a, b) =>
      (b.startDate || '').localeCompare(a.startDate || '')
    );
  }, [data.absences, periodMonth]);

  const handleSaveHours = async () => {
    if (periodMonth === 'ALL') return;
    const val = Number(hoursDraft);
    if (!Number.isFinite(val) || val < 0) {
      onNotify('Ingresa un número válido de horas-hombre trabajadas.', 'error');
      return;
    }
    const next: SafetyIndicatorsData = {
      ...data,
      monthlyHoursWorked: {
        ...data.monthlyHoursWorked,
        [periodMonth]: Math.round(val),
      },
    };
    await onSave(
      next,
      `Actualizadas horas-hombre de ${periodMonth}: ${Math.round(val)} h`
    );
    setHoursDraft('');
    onNotify('Horas-hombre trabajadas guardadas.', 'success');
  };

  const handleWorkerPick = (cedula: string, target: 'accident' | 'absence') => {
    const w = activeWorkers.find((x) => x.workerId === cedula);
    if (!w) return;
    if (target === 'accident') {
      setAccForm((p) => ({
        ...p,
        workerName: w.workerName,
        workerId: w.workerId,
        company: w.company || p.company,
        area: w.workArea || p.area,
      }));
    } else {
      setAbsForm((p) => ({
        ...p,
        workerName: w.workerName,
        workerId: w.workerId,
        company: w.company || p.company,
        area: w.workArea || p.area,
      }));
    }
  };

  const handleCreateAccident = async () => {
    if (!accForm.date || !accForm.description.trim()) {
      onNotify('Ingresa la fecha y una breve descripción del evento.', 'error');
      return;
    }
    const lostDaysNum = Math.max(0, Number(accForm.lostDays) || 0);
    const entry: SafetyAccidentRecord = {
      id: `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      date: accForm.date,
      company: accForm.company.trim() || 'Sin empresa',
      area: accForm.area.trim() || 'General',
      workerName: accForm.workerName.trim(),
      workerId: accForm.workerId.trim(),
      type: accForm.type,
      severity: accForm.severity,
      lostDays: lostDaysNum,
      withTimeLoss: accForm.withTimeLoss || lostDaysNum > 0,
      description: accForm.description.trim(),
      rootCause: accForm.rootCause.trim(),
      correctiveAction: accForm.correctiveAction.trim(),
      status: accForm.status,
      createdAt: new Date().toISOString(),
    };
    const next: SafetyIndicatorsData = {
      ...data,
      accidents: [entry, ...data.accidents],
    };
    await onSave(
      next,
      `${SAFETY_EVENT_LABELS[entry.type]} registrado (${entry.date}${
        entry.workerName ? ` · ${entry.workerName}` : ''
      })`
    );
    setModalKind(null);
    onNotify('Evento de seguridad registrado.', 'success');
  };

  const handleCreateAbsence = async () => {
    if (!absForm.startDate) {
      onNotify('Selecciona la fecha de inicio de la ausencia.', 'error');
      return;
    }
    const daysNum = Math.max(0.5, Number(absForm.days) || 1);
    const entry: SafetyAbsenceRecord = {
      id: `abs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      startDate: absForm.startDate,
      endDate: absForm.endDate || absForm.startDate,
      days: daysNum,
      company: absForm.company.trim() || 'Sin empresa',
      area: absForm.area.trim() || 'General',
      workerName: absForm.workerName.trim(),
      workerId: absForm.workerId.trim(),
      cause: absForm.cause,
      notes: absForm.notes.trim(),
      createdAt: new Date().toISOString(),
    };
    const next: SafetyIndicatorsData = {
      ...data,
      absences: [entry, ...data.absences],
    };
    await onSave(
      next,
      `Ausencia registrada: ${ABSENCE_CAUSE_LABELS[entry.cause]} (${entry.days} día(s)${
        entry.workerName ? ` · ${entry.workerName}` : ''
      })`
    );
    setModalKind(null);
    onNotify('Registro de ausentismo guardado.', 'success');
  };

  const handleDeleteAccident = async (id: string) => {
    const target = data.accidents.find((a) => a.id === id);
    await onSave(
      { ...data, accidents: data.accidents.filter((a) => a.id !== id) },
      `Evento eliminado: ${target?.description || id}`
    );
    onNotify('Evento eliminado.', 'info');
  };

  const handleToggleAccidentStatus = async (id: string) => {
    const nextList = data.accidents.map((a) =>
      a.id === id
        ? { ...a, status: (a.status === 'cerrado' ? 'abierto' : 'cerrado') as 'abierto' | 'cerrado' }
        : a
    );
    await onSave({ ...data, accidents: nextList }, `Estado de evento actualizado (${id})`);
  };

  const handleDeleteAbsence = async (id: string) => {
    const target = data.absences.find((a) => a.id === id);
    await onSave(
      { ...data, absences: data.absences.filter((a) => a.id !== id) },
      `Ausencia eliminada (${target?.workerName || id})`
    );
    onNotify('Registro de ausentismo eliminado.', 'info');
  };

  return (
    <div className="space-y-4">
      {/* Controls bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Indicadores de Accidentabilidad y Ausentismo</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Fórmulas SSO: IF = (Accidentes c/ baja × 1.000.000) / HH · IG = (Días perdidos × 1.000.000) / HH
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={periodMonth === 'ALL' ? '' : periodMonth}
            onChange={(e) => setPeriodMonth(e.target.value || 'ALL')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
          />
          <button
            type="button"
            onClick={() => setPeriodMonth('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
              periodMonth === 'ALL'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            Todo
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setModalKind('accident')}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Evento / Accidente</span>
              </button>
              <button
                type="button"
                onClick={() => setModalKind('absence')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ausentismo</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Índice Frecuencia (IF)
          </span>
          <strong className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums block mt-1">
            {kpis.frequencyIndex.toFixed(2)}
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {kpis.accidentsWithLoss} acc. c/ baja
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Índice Gravedad (IG)
          </span>
          <strong className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums block mt-1">
            {kpis.severityIndex.toFixed(2)}
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {kpis.lostDaysAccidents} días perdidos acc.
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Tasa de Ausentismo
          </span>
          <strong className="text-xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums block mt-1">
            {kpis.absenteeismRate.toFixed(2)}%
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {kpis.totalAbsenceDays} días ({kpis.totalAbsenceCases} casos)
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Días sin Accidentes
          </span>
          <strong className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums block mt-1">
            {kpis.daysWithoutAccidents !== null ? kpis.daysWithoutAccidents : '—'}
          </strong>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {kpis.daysWithoutAccidents !== null ? 'Racha acumulada' : 'Sin bajas registradas'}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 col-span-2 lg:col-span-1">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Horas-Hombre ({periodMonth === 'ALL' ? 'Est.' : periodMonth})
          </span>
          <strong className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums block mt-1">
            {Math.round(kpis.hoursWorked).toLocaleString('es-ES')}
          </strong>
          {canEdit && periodMonth !== 'ALL' && (
            <div className="flex items-center gap-1 mt-1.5">
              <input
                type="number"
                min={0}
                value={hoursDraft}
                onChange={(e) => setHoursDraft(e.target.value)}
                placeholder="Ajustar HH"
                className="w-full px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px]"
              />
              <button
                type="button"
                onClick={() => void handleSaveHours()}
                className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
              >
                OK
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <SegmentedTabs
        ariaLabel="Subvistas de accidentabilidad y ausentismo"
        value={subView}
        onChange={setSubView}
        gridClassName="grid-cols-1 sm:grid-cols-2"
        items={[
          {
            id: 'accidents',
            label: 'Accidentes e Incidentes',
            count: filteredAccidents.length,
            icon: <AlertTriangle className="w-3.5 h-3.5" />,
          },
          {
            id: 'absences',
            label: 'Ausentismo',
            count: filteredAbsences.length,
            icon: <CalendarClock className="w-3.5 h-3.5" />,
          },
        ]}
      />

      {/* Tables */}
      {subView === 'accidents' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {filteredAccidents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No hay accidentes ni incidentes registrados en este periodo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3.5 py-2.5 font-bold">Fecha</th>
                    <th className="px-3.5 py-2.5 font-bold">Tipo / Severidad</th>
                    <th className="px-3.5 py-2.5 font-bold">Trabajador / Área</th>
                    <th className="px-3.5 py-2.5 font-bold">Descripción</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Días</th>
                    <th className="px-3.5 py-2.5 font-bold text-center">Estado</th>
                    {canEdit && <th className="px-3.5 py-2.5 font-bold text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAccidents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3.5 py-2.5 whitespace-nowrap tabular-nums">
                        {formatDateToDDMMYYYY(ev.date)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {SAFETY_EVENT_LABELS[ev.type]}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {SAFETY_SEVERITY_LABELS[ev.severity]}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {ev.workerName || 'General'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ev.company} · {ev.area}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 max-w-xs">
                        <div className="text-slate-800 dark:text-slate-200">{ev.description}</div>
                        {ev.correctiveAction && (
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                            Acción: {ev.correctiveAction}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold tabular-nums">
                        {ev.lostDays}
                      </td>
                      <td className="px-3.5 py-2.5 text-center">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => void handleToggleAccidentStatus(ev.id)}
                          className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                            ev.status === 'cerrado'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {ev.status === 'cerrado' ? 'Cerrado' : 'Abierto'}
                        </button>
                      </td>
                      {canEdit && (
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteAccident(ev.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            title="Eliminar evento"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {filteredAbsences.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No hay registros de ausentismo en este periodo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-3.5 py-2.5 font-bold">Periodo</th>
                    <th className="px-3.5 py-2.5 font-bold">Trabajador / Área</th>
                    <th className="px-3.5 py-2.5 font-bold">Causa</th>
                    <th className="px-3.5 py-2.5 font-bold text-right">Días</th>
                    <th className="px-3.5 py-2.5 font-bold">Observaciones</th>
                    {canEdit && <th className="px-3.5 py-2.5 font-bold text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAbsences.map((ab) => (
                    <tr key={ab.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3.5 py-2.5 whitespace-nowrap tabular-nums">
                        {formatDateToDDMMYYYY(ab.startDate)} → {formatDateToDDMMYYYY(ab.endDate)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {ab.workerName || 'General'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ab.company} · {ab.area}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-medium">
                        {ABSENCE_CAUSE_LABELS[ab.cause]}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold tabular-nums">
                        {ab.days}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                        {ab.notes || '—'}
                      </td>
                      {canEdit && (
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteAbsence(ab.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            title="Eliminar ausencia"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal */}
      {modalKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg overflow-hidden my-auto">
            <div className="bg-navy-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-bold flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <span>
                  {modalKind === 'accident'
                    ? 'Registrar Evento / Accidente'
                    : 'Registrar Ausencia'}
                </span>
              </h4>
              <button
                type="button"
                onClick={() => setModalKind(null)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalKind === 'accident' ? (
              <div className="p-5 space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Vincular trabajador (opcional)
                  </label>
                  <select
                    value={accForm.workerId}
                    onChange={(e) => handleWorkerPick(e.target.value, 'accident')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">Seleccionar trabajador...</option>
                    {activeWorkers.map((w) => (
                      <option key={w.workerId} value={w.workerId}>
                        {w.workerName} ({w.workerId})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Fecha</label>
                    <input
                      type="date"
                      value={accForm.date}
                      onChange={(e) => setAccForm((p) => ({ ...p, date: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Días perdidos</label>
                    <input
                      type="number"
                      min={0}
                      value={accForm.lostDays}
                      onChange={(e) =>
                        setAccForm((p) => ({
                          ...p,
                          lostDays: e.target.value,
                          withTimeLoss: Number(e.target.value) > 0 || p.withTimeLoss,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Tipo</label>
                    <select
                      value={accForm.type}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, type: e.target.value as SafetyEventType }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      {(Object.keys(SAFETY_EVENT_LABELS) as SafetyEventType[]).map((t) => (
                        <option key={t} value={t}>
                          {SAFETY_EVENT_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Severidad</label>
                    <select
                      value={accForm.severity}
                      onChange={(e) =>
                        setAccForm((p) => ({ ...p, severity: e.target.value as SafetySeverity }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      {(Object.keys(SAFETY_SEVERITY_LABELS) as SafetySeverity[]).map((s) => (
                        <option key={s} value={s}>
                          {SAFETY_SEVERITY_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Descripción *</label>
                  <textarea
                    rows={2}
                    value={accForm.description}
                    onChange={(e) => setAccForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Describe brevemente lo ocurrido..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Acción correctiva</label>
                  <input
                    type="text"
                    value={accForm.correctiveAction}
                    onChange={(e) =>
                      setAccForm((p) => ({ ...p, correctiveAction: e.target.value }))
                    }
                    placeholder="Ej. Capacitación, ajuste de EPP, señalización..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalKind(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateAccident()}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                  >
                    Guardar Evento
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Vincular trabajador (opcional)
                  </label>
                  <select
                    value={absForm.workerId}
                    onChange={(e) => handleWorkerPick(e.target.value, 'absence')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value="">Seleccionar trabajador...</option>
                    {activeWorkers.map((w) => (
                      <option key={w.workerId} value={w.workerId}>
                        {w.workerName} ({w.workerId})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Inicio</label>
                    <input
                      type="date"
                      value={absForm.startDate}
                      onChange={(e) => setAbsForm((p) => ({ ...p, startDate: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Fin</label>
                    <input
                      type="date"
                      value={absForm.endDate}
                      onChange={(e) => setAbsForm((p) => ({ ...p, endDate: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Días</label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={absForm.days}
                      onChange={(e) => setAbsForm((p) => ({ ...p, days: e.target.value }))}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Causa</label>
                  <select
                    value={absForm.cause}
                    onChange={(e) =>
                      setAbsForm((p) => ({ ...p, cause: e.target.value as AbsenceCause }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {(Object.keys(ABSENCE_CAUSE_LABELS) as AbsenceCause[]).map((c) => (
                      <option key={c} value={c}>
                        {ABSENCE_CAUSE_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Observaciones</label>
                  <input
                    type="text"
                    value={absForm.notes}
                    onChange={(e) => setAbsForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Certificado médico, diagnóstico o nota..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalKind(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateAbsence()}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                  >
                    Guardar Ausencia
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
