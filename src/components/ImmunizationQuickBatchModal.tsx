import { useMemo, useState } from 'react';
import { Calendar, CheckSquare, Search, Square, Users, X } from 'lucide-react';
import {
  normalizeBirthDateToISO,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
} from '../types/sso';
import {
  getWorkerVaccineDoseDetails,
  getWorkerVaccineDoses,
  isBoosterDoseConfig,
  setWorkerVaccineDoseDetails,
  setWorkerVaccineDoses,
} from '../utils/vaccineScheme';
import {
  getTodayLocalISO,
  loadLastImmDefaults,
  saveLastImmDefaults,
} from '../utils/immunizationUxHelpers';

interface ImmunizationQuickBatchModalProps {
  activeWorkers: VaccineWorkerRecord[];
  scheme: VaccineCatalogItem[];
  fieldHistory?: Record<string, string[]>;
  onApplyBatch: (
    updatedWorkers: VaccineWorkerRecord[],
    summaryText: string,
    recordedDetails: Array<{ key: string; value: string }>
  ) => void;
  onClose: () => void;
}

export function ImmunizationQuickBatchModal({
  activeWorkers,
  scheme,
  fieldHistory = {},
  onApplyBatch,
  onClose,
}: ImmunizationQuickBatchModalProps) {
  const todayISO = getTodayLocalISO();
  const lastDefaults = loadLastImmDefaults();

  const [selectedVacKey, setSelectedVacKey] = useState<string>(scheme[0]?.key || '');
  const [selectedDoseIdx, setSelectedDoseIdx] = useState<number>(0);
  const [fecha, setFecha] = useState<string>(todayISO);
  const [lote, setLote] = useState<string>(lastDefaults.lote);
  const [aplicadoPor, setAplicadoPor] = useState<string>(lastDefaults.aplicadoPor);
  const [institucion, setInstitucion] = useState<string>(lastDefaults.institucion);
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [onlyPendingDose, setOnlyPendingDose] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  const selectedVac = useMemo(
    () => scheme.find((v) => v.key === selectedVacKey) || scheme[0],
    [scheme, selectedVacKey]
  );

  const companies = useMemo(() => {
    const s = new Set<string>();
    activeWorkers.forEach((w) => {
      if (w.empresa) s.add(w.empresa.toUpperCase());
    });
    return Array.from(s).sort();
  }, [activeWorkers]);

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeWorkers.filter((w) => {
      if (companyFilter !== 'ALL' && (w.empresa || '').toUpperCase() !== companyFilter) {
        return false;
      }
      if (selectedVac && onlyPendingDose) {
        const raw = getWorkerVaccineDoses(w, selectedVac);
        const val = String(raw[selectedDoseIdx] || '').trim();
        const iso = normalizeBirthDateToISO(val);
        if (iso && iso <= todayISO) return false;
      }
      if (
        q &&
        !(
          w.nombre.toLowerCase().includes(q) ||
          w.cedula.toLowerCase().includes(q) ||
          w.area.toLowerCase().includes(q) ||
          w.cargo.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [activeWorkers, companyFilter, selectedVac, selectedDoseIdx, onlyPendingDose, search, todayISO]);

  const selectedCount = useMemo(
    () => Object.values(selectedIds).filter(Boolean).length,
    [selectedIds]
  );

  const toggleWorker = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectAllFiltered = () => {
    const next: Record<string, boolean> = { ...selectedIds };
    filteredWorkers.forEach((w) => {
      next[w.id] = true;
    });
    setSelectedIds(next);
  };

  const clearSelection = () => setSelectedIds({});

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVac || !fecha || selectedCount === 0) return;

    const cleanLote = lote.trim();
    const cleanResp = aplicadoPor.trim();
    const cleanInst = institucion.trim();

    const updated = activeWorkers.map((w) => {
      if (!selectedIds[w.id]) return w;
      const doses = [...getWorkerVaccineDoses(w, selectedVac)];
      while (doses.length <= selectedDoseIdx) doses.push('');
      doses[selectedDoseIdx] = fecha;

      const details = [...getWorkerVaccineDoseDetails(w, selectedVac)];
      while (details.length <= selectedDoseIdx) {
        details.push({ lote: '', aplicadoPor: '', institucion: '' });
      }
      details[selectedDoseIdx] = {
        lote: cleanLote || details[selectedDoseIdx]?.lote || '',
        aplicadoPor: cleanResp || details[selectedDoseIdx]?.aplicadoPor || '',
        institucion: cleanInst || details[selectedDoseIdx]?.institucion || '',
      };

      let nextW = setWorkerVaccineDoses(w, selectedVac.key, doses);
      nextW = setWorkerVaccineDoseDetails(nextW, selectedVac.key, details);
      return nextW;
    });

    const recordedDetails: Array<{ key: string; value: string }> = [];
    if (cleanLote) recordedDetails.push({ key: 'imm.lote', value: cleanLote });
    if (cleanResp) recordedDetails.push({ key: 'imm.aplicadoPor', value: cleanResp });
    if (cleanInst) recordedDetails.push({ key: 'imm.institucion', value: cleanInst });

    if (cleanLote || cleanResp || cleanInst) {
      saveLastImmDefaults({
        lote: cleanLote,
        aplicadoPor: cleanResp,
        institucion: cleanInst,
      });
    }

    const doseName = selectedVac.doses[selectedDoseIdx]?.label || `Dosis ${selectedDoseIdx + 1}`;
    onApplyBatch(
      updated,
      `Jornada guardada: ${selectedVac.name} (${doseName}) aplicada a ${selectedCount} trabajador(es).`,
      recordedDetails
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-700 to-sky-700 text-white flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-indigo-100 uppercase tracking-wide flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Registro rápido de jornada masiva
            </p>
            <h3 className="text-sm sm:text-base font-extrabold">
              Aplicar la misma vacuna y lote a varios trabajadores
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleApply} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-4 space-y-3 overflow-y-auto flex-1">
            {/* Paso 1: Datos de la dosis */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  1. Vacuna
                </label>
                <select
                  value={selectedVacKey}
                  onChange={(e) => {
                    setSelectedVacKey(e.target.value);
                    setSelectedDoseIdx(0);
                    setSelectedIds({});
                  }}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  {scheme.map((v) => (
                    <option key={v.key} value={v.key}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  2. Dosis
                </label>
                <select
                  value={selectedDoseIdx}
                  onChange={(e) => {
                    setSelectedDoseIdx(parseInt(e.target.value, 10) || 0);
                    setSelectedIds({});
                  }}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                >
                  {(selectedVac?.doses || []).map((d, idx) => (
                    <option key={idx} value={idx}>
                      {d.label}
                      {isBoosterDoseConfig(d) ? ' (Refuerzo)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  3. Fecha de aplicación
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    required
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setFecha(todayISO)}
                    className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white shrink-0"
                  >
                    <Calendar className="w-3 h-3" />
                    Hoy
                  </button>
                </div>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Lote (recordado automáticamente)
                </label>
                <input
                  type="text"
                  list="imm-batch-lotes-list"
                  value={lote}
                  onChange={(e) => setLote(e.target.value)}
                  placeholder="Ej. LOT-2026-A"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Responsable / Quien aplica
                </label>
                <input
                  type="text"
                  list="imm-batch-resp-list"
                  value={aplicadoPor}
                  onChange={(e) => setAplicadoPor(e.target.value)}
                  placeholder="Nombre del profesional"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Establecimiento / Institución
                </label>
                <input
                  type="text"
                  list="imm-batch-inst-list"
                  value={institucion}
                  onChange={(e) => setInstitucion(e.target.value)}
                  placeholder="Ej. MSP / Dispensario SSO"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                />
              </div>
            </div>

            <datalist id="imm-batch-lotes-list">
              {(fieldHistory['imm.lote'] || []).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="imm-batch-resp-list">
              {(fieldHistory['imm.aplicadoPor'] || []).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="imm-batch-inst-list">
              {(fieldHistory['imm.institucion'] || []).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>

            {/* Paso 2: Selección de trabajadores activos */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar trabajador, cédula o área..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <select
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                >
                  <option value="ALL">Todas las empresas</option>
                  {companies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyPendingDose}
                    onChange={(e) => setOnlyPendingDose(e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <span>Solo pendientes de esta dosis</span>
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100"
                >
                  Marcar filtrados ({filteredWorkers.length})
                </button>
                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                  >
                    Limpiar ({selectedCount})
                  </button>
                )}
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden max-h-[310px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWorkers.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No hay trabajadores activos que coincidan con este filtro.
                </div>
              ) : (
                filteredWorkers.map((w) => {
                  const checked = Boolean(selectedIds[w.id]);
                  const raw = selectedVac ? getWorkerVaccineDoses(w, selectedVac) : [];
                  const curVal = String(raw[selectedDoseIdx] || '').trim();
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleWorker(w.id)}
                      className={`cursor-pointer w-full px-3 py-2 flex items-center justify-between gap-3 text-left transition ${
                        checked
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/35'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {w.nombre}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {w.empresa} {w.cedula ? `· ${w.cedula}` : ''} {w.area ? `· ${w.area}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {curVal || 'Sin registro'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Seleccionados:{' '}
              <strong className="text-indigo-700 dark:text-indigo-300 tabular-nums">
                {selectedCount}
              </strong>{' '}
              trabajador(es)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={selectedCount === 0 || !fecha}
                className="cursor-pointer px-4 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white shadow-sm"
              >
                Aplicar Jornada ({selectedCount})
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
