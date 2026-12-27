import { useState } from 'react';
import { Calendar, CheckCircle2, FileText, Sparkles, X } from 'lucide-react';
import {
  normalizeBirthDateToISO,
  type VaccineCatalogItem,
  type VaccineDoseDetail,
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
  computeSuggestedNextDate,
  getTodayLocalISO,
  loadLastImmDefaults,
  saveLastImmDefaults,
} from '../utils/immunizationUxHelpers';

interface ImmunizationQuickVaccineModalProps {
  worker: VaccineWorkerRecord;
  vaccine: VaccineCatalogItem;
  prefillTodayDoseIdx?: number | null;
  fieldHistory?: Record<string, string[]>;
  onSave: (updatedWorker: VaccineWorkerRecord, recordedDetails: Array<{ key: string; value: string }>) => void;
  onOpenFullCard: () => void;
  onDownloadPdf: () => void;
  onDownloadExcel?: () => void;
  onClose: () => void;
}

export function ImmunizationQuickVaccineModal({
  worker,
  vaccine,
  prefillTodayDoseIdx = null,
  fieldHistory = {},
  onSave,
  onOpenFullCard,
  onDownloadPdf,
  onDownloadExcel,
  onClose,
}: ImmunizationQuickVaccineModalProps) {
  const todayISO = getTodayLocalISO();
  const lastDefaults = loadLastImmDefaults();

  const [doses, setDoses] = useState<string[]>(() => {
    const base = getWorkerVaccineDoses(worker, vaccine);
    const len = Math.max(vaccine.doses.length, base.length);
    const arr = Array.from({ length: len }, (_, i) => {
      const raw = base[i] || '';
      const iso = normalizeBirthDateToISO(raw);
      return iso || raw;
    });
    if (prefillTodayDoseIdx !== null && prefillTodayDoseIdx >= 0 && prefillTodayDoseIdx < arr.length) {
      arr[prefillTodayDoseIdx] = todayISO;
    }
    return arr;
  });

  const [details, setDetails] = useState<VaccineDoseDetail[]>(() => {
    const base = getWorkerVaccineDoseDetails(worker, vaccine);
    const len = Math.max(vaccine.doses.length, base.length);
    return Array.from({ length: len }, (_, i) => ({
      lote: base[i]?.lote || '',
      aplicadoPor: base[i]?.aplicadoPor || '',
      institucion: base[i]?.institucion || '',
    }));
  });

  const updateDoseDate = (idx: number, val: string) => {
    setDoses((prev) => prev.map((d, i) => (i === idx ? val : d)));
  };

  const updateDetailField = (
    idx: number,
    field: keyof VaccineDoseDetail,
    val: string
  ) => {
    setDetails((prev) =>
      prev.map((det, i) => (i === idx ? { ...det, [field]: val } : det))
    );
  };

  const applyLastDefaultsToRow = (idx: number) => {
    setDetails((prev) =>
      prev.map((det, i) =>
        i === idx
          ? {
              lote: det.lote || lastDefaults.lote,
              aplicadoPor: det.aplicadoPor || lastDefaults.aplicadoPor,
              institucion: det.institucion || lastDefaults.institucion,
            }
          : det
      )
    );
  };

  const hasAnyLastDefaults = Boolean(
    lastDefaults.lote || lastDefaults.aplicadoPor || lastDefaults.institucion
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let next = setWorkerVaccineDoses(worker, vaccine.key, doses);
    next = setWorkerVaccineDoseDetails(next, vaccine.key, details);

    const recordedDetails: Array<{ key: string; value: string }> = [];
    let latestLote = '';
    let latestResp = '';
    let latestInst = '';

    details.forEach((det) => {
      if (det.lote?.trim()) {
        latestLote = det.lote.trim();
        recordedDetails.push({ key: 'imm.lote', value: latestLote });
      }
      if (det.aplicadoPor?.trim()) {
        latestResp = det.aplicadoPor.trim();
        recordedDetails.push({ key: 'imm.aplicadoPor', value: latestResp });
      }
      if (det.institucion?.trim()) {
        latestInst = det.institucion.trim();
        recordedDetails.push({ key: 'imm.institucion', value: latestInst });
      }
    });

    if (latestLote || latestResp || latestInst) {
      saveLastImmDefaults({
        lote: latestLote,
        aplicadoPor: latestResp,
        institucion: latestInst,
      });
    }

    onSave(next, recordedDetails);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 bg-gradient-to-r from-emerald-700 to-teal-700 text-white flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-emerald-100 uppercase tracking-wide">
              Edición rápida de vacuna
            </p>
            <h3 className="text-sm sm:text-base font-extrabold truncate">
              {vaccine.name}
            </h3>
            <p className="text-xs text-emerald-50/90 truncate">
              {worker.nombre} {worker.cedula ? `· C.I. ${worker.cedula}` : ''}
            </p>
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

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-4 overflow-y-auto space-y-3">
            {doses.map((val, idx) => {
              const cfg = vaccine.doses[idx];
              const label = cfg?.label || `Dosis ${idx + 1}`;
              const isBooster = isBoosterDoseConfig(cfg || { label });
              const prevDate = idx > 0 ? doses[idx - 1] : '';
              const suggestedDate =
                idx > 0 && !val && prevDate ? computeSuggestedNextDate(prevDate, cfg) : '';
              const isIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(val);
              const isApplied = isIsoDate && val <= todayISO;
              const isFuture = isIsoDate && val > todayISO;
              const det = details[idx] || { lote: '', aplicadoPor: '', institucion: '' };

              return (
                <div
                  key={`${vaccine.key}-q-${idx}`}
                  className={`rounded-xl border p-3 space-y-2.5 ${
                    isBooster
                      ? 'bg-teal-50/50 dark:bg-teal-950/20 border-teal-200 dark:border-teal-800/70'
                      : isApplied
                        ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70'
                        : isFuture
                          ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/70'
                          : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {label}
                      </span>
                      {isBooster && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300">
                          Refuerzo · no urgente
                        </span>
                      )}
                      {isApplied && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          Aplicada
                        </span>
                      )}
                      {isFuture && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
                          Programada
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {suggestedDate && (
                        <button
                          type="button"
                          onClick={() => updateDoseDate(idx, suggestedDate)}
                          className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-sky-100 hover:bg-sky-200 dark:bg-sky-900/50 dark:hover:bg-sky-800/60 text-sky-700 dark:text-sky-300 transition"
                        >
                          <Sparkles className="w-3 h-3" />
                          Sugerida: {suggestedDate}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          updateDoseDate(idx, todayISO);
                          if (!det.lote && !det.aplicadoPor && !det.institucion && hasAnyLastDefaults) {
                            applyLastDefaultsToRow(idx);
                          }
                        }}
                        className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition"
                      >
                        <Calendar className="w-3 h-3" />
                        Hoy
                      </button>
                      {hasAnyLastDefaults && (
                        <button
                          type="button"
                          onClick={() => applyLastDefaultsToRow(idx)}
                          className="cursor-pointer px-2 py-1 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition"
                          title="Completar Lote, Responsable e Institución con los últimos usados"
                        >
                          Usar últimos
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                        Fecha
                      </label>
                      <input
                        type="date"
                        value={isIsoDate ? val : ''}
                        onChange={(e) => updateDoseDate(idx, e.target.value)}
                        className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                        Lote
                      </label>
                      <input
                        type="text"
                        list="imm-quick-lotes-list"
                        value={det.lote || ''}
                        onChange={(e) => updateDetailField(idx, 'lote', e.target.value)}
                        placeholder="Ej. LOT-2026"
                        className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                        Responsable
                      </label>
                      <input
                        type="text"
                        list="imm-quick-resp-list"
                        value={det.aplicadoPor || ''}
                        onChange={(e) => updateDetailField(idx, 'aplicadoPor', e.target.value)}
                        placeholder="Nombre quien aplica"
                        className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                        Establecimiento
                      </label>
                      <input
                        type="text"
                        list="imm-quick-inst-list"
                        value={det.institucion || ''}
                        onChange={(e) => updateDetailField(idx, 'institucion', e.target.value)}
                        placeholder="Ej. MSP / Dispensario"
                        className="w-full px-2 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <datalist id="imm-quick-lotes-list">
              {(fieldHistory['imm.lote'] || []).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="imm-quick-resp-list">
              {(fieldHistory['imm.aplicadoPor'] || []).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <datalist id="imm-quick-inst-list">
              {(fieldHistory['imm.institucion'] || []).map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </div>

          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenFullCard}
                className="cursor-pointer px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                Abrir ficha completa
              </button>
              <button
                type="button"
                onClick={onDownloadPdf}
                className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-600/15 text-sky-700 dark:text-sky-300 hover:bg-sky-600 hover:text-white transition"
              >
                <FileText className="w-3.5 h-3.5" />
                PDF
              </button>
              {onDownloadExcel && (
                <button
                  type="button"
                  onClick={onDownloadExcel}
                  className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition"
                >
                  Excel
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="cursor-pointer px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm"
              >
                Guardar Vacuna
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
