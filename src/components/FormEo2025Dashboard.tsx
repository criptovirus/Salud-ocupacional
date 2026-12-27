import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  Copy,
  FileDown,
  FileSpreadsheet,
  FolderCheck,
  FolderOpen,
  FolderPlus,
  History,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Stethoscope,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  calculateAgeFromBirthDate,
  type CertificateRecord,
  type FormEo2025Data,
  type FormEo2025DiagnosticoRow,
  type FormEo2025ExamRow,
  type FormEo2025ExtraActivityRow,
  type FormEo2025GinecoInfo,
  type FormEo2025MascInfo,
  type FormEo2025SubstanceRow,
  type FormEo2025WorkHistoryRow,
  type Md19Record,
  type PriorityWorkerRecord,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  buildInitialFormEo2025Data,
  computeImcSafe,
  FORM_EO_PHYSICAL_REGIONS,
  FORM_EO_PREVENTIVE_MEASURES,
  FORM_EO_RISK_GROUPS,
  formEoRiskKey,
  generateFormEo2025Excel,
  generateFormEo2025ExcelBlob,
  generateFormEo2025Pdf,
  generateFormEo2025PdfBlob,
  previewFormEo2025Filename,
  type ClinicalHistoryExportData,
} from '../utils/formEo2025ClinicalHistory';
import {
  loadCustomCie10Entries,
  loadFemoFilenamePrefs,
  loadFemoRecommendationPresets,
  loadFemoRiskPresets,
  mergeCie10Catalog,
  saveCustomCie10Entries,
  saveFemoFilenamePrefs,
  saveFemoRecommendationPresets,
  saveFemoRiskPresets,
  type Cie10Entry,
  type FemoFilenamePrefs,
  type FemoRecommendationPreset,
  type FemoRiskPreset,
} from '../utils/formEo2025Presets';

interface FormEo2025DashboardProps {
  workers: WorkerProfile[];
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  operationalAreas: string[];
  vaccineScheme?: VaccineCatalogItem[];
  diagnosisCatalog?: string[];
  initialWorkerId?: string;
  canEdit: boolean;
  getWorkerFolderLabel?: (workerId: string) => string;
  isWorkerFolderReadOnly?: (workerId: string) => boolean;
  onEnsureFolderWritePermission?: (
    worker: WorkerProfile
  ) => Promise<{ ok: boolean; error?: string; readOnlyFallback?: boolean }>;
  onSaveFilesToWorkerFolder?: (
    worker: WorkerProfile,
    files: File[],
    options?: { silent?: boolean }
  ) => Promise<{
    ok: boolean;
    savedPath?: string;
    error?: string;
    readOnlyFallback?: boolean;
    permissionDenied?: boolean;
  }>;
  onConnectWorkerFolder?: (worker: WorkerProfile) => Promise<boolean> | void;
  onUpdateWorker?: (worker: WorkerProfile) => Promise<void> | void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type EoPageFilter = 'all' | 'p1' | 'p2' | 'p3';

const EMPTY_WORK_ROW = (): FormEo2025WorkHistoryRow => ({
  centro: '',
  actividades: '',
  anterior: false,
  actual: false,
  tiempoTrabajo: '',
  incidente: false,
  accidente: false,
  enfermedadProf: false,
  calificadoSi: false,
  calificadoNo: false,
  fecha: '',
  especificar: '',
  observaciones: '',
});

const EMPTY_EXTRA_ROW = (): FormEo2025ExtraActivityRow => ({ tipo: '', fecha: '' });
const EMPTY_EXAM_ROW = (): FormEo2025ExamRow => ({ nombre: '', fecha: '', resultado: '' });
const EMPTY_DX_ROW = (): FormEo2025DiagnosticoRow => ({ cie: '', desc: '', pre: false, def: false });

function padArray<T>(src: T[] | undefined, length: number, makeEmpty: () => T): T[] {
  const arr = Array.isArray(src) ? src.map((item) => ({ ...item })) : [];
  while (arr.length < length) arr.push(makeEmpty());
  return arr;
}

function normalizeDraft(raw: FormEo2025Data): FormEo2025Data {
  return {
    ...raw,
    gineco: { ...(raw.gineco || {}) },
    masculino: { ...(raw.masculino || {}) },
    tabaco: { ...(raw.tabaco || {}) },
    alcohol: { ...(raw.alcohol || {}) },
    otrasSustancias: { ...(raw.otrasSustancias || {}) },
    examenFisicoMarks: { ...(raw.examenFisicoMarks || {}) },
    factoresRiesgo: { ...(raw.factoresRiesgo || {}) },
    actividadLaboral: padArray(raw.actividadLaboral, 5, EMPTY_WORK_ROW),
    actividadesExtra: padArray(raw.actividadesExtra, 2, EMPTY_EXTRA_ROW),
    examenes:
      Array.isArray(raw.examenes) && raw.examenes.length > 0
        ? raw.examenes.map((e) => ({ ...e }))
        : [EMPTY_EXAM_ROW()],
    diagnosticos: padArray(raw.diagnosticos, 7, EMPTY_DX_ROW),
  };
}

function getAptitudMeta(aptitud?: FormEo2025Data['aptitud']): {
  label: string;
  classes: string;
} {
  switch (aptitud) {
    case 'APTO':
      return {
        label: 'APTO',
        classes: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
      };
    case 'OBSERVACION':
      return {
        label: 'APTO EN OBSERVACIÓN',
        classes: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700',
      };
    case 'LIMITACIONES':
      return {
        label: 'APTO CON LIMITACIONES',
        classes: 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700',
      };
    case 'NO_APTO':
      return {
        label: 'NO APTO',
        classes: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700',
      };
    default:
      return {
        label: 'Sin definir',
        classes: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
  }
}

const INPUT_CLS =
  'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed';

const LABEL_CLS =
  'block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1';

function SectionCard({
  code,
  title,
  subtitle,
  children,
}: {
  code: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="px-4 py-2.5 bg-indigo-50/80 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-indigo-600 text-white text-[11px] font-black shrink-0">
            {code}
          </span>
          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
            {title}
          </h3>
        </div>
        {subtitle && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {subtitle}
          </span>
        )}
      </div>
      <div className="p-4 space-y-3">{children}</div>
    </section>
  );
}

export function FormEo2025Dashboard({
  workers,
  certificates,
  morbidityRecords,
  immunizationWorkers,
  priorityWorkers,
  operationalAreas,
  vaccineScheme,
  diagnosisCatalog = [],
  initialWorkerId,
  canEdit,
  getWorkerFolderLabel,
  isWorkerFolderReadOnly,
  onEnsureFolderWritePermission,
  onSaveFilesToWorkerFolder,
  onConnectWorkerFolder,
  onUpdateWorker,
  onNotify,
}: FormEo2025DashboardProps) {
  const [selectedId, setSelectedId] = useState<string>(
    () => initialWorkerId || workers[0]?.workerId || ''
  );
  const [workerSearch, setWorkerSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  const [pageFilter, setPageFilter] = useState<EoPageFilter>('all');
  const [draft, setDraft] = useState<FormEo2025Data>(() => normalizeDraft({}));
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingFolder, setSavingFolder] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Nombre automático base + sufijo + guardado automático en carpeta
  const [filenamePrefs, setFilenamePrefs] = useState<FemoFilenamePrefs>(() =>
    loadFemoFilenamePrefs()
  );
  const updateFilenamePrefs = (next: Partial<FemoFilenamePrefs>) => {
    setFilenamePrefs((prev) => {
      const merged = { ...prev, ...next };
      saveFemoFilenamePrefs(merged);
      return merged;
    });
  };

  // Opciones predeterminadas Sección G (Factores de riesgo)
  const [riskPresets, setRiskPresets] = useState<FemoRiskPreset[]>(() =>
    loadFemoRiskPresets()
  );
  const [riskPresetName, setRiskPresetName] = useState('');
  const [riskApplyMode, setRiskApplyMode] = useState<'replace' | 'merge'>('replace');

  // Opciones predeterminadas Sección M (Recomendaciones y/o tratamiento)
  const [recPresets, setRecPresets] = useState<FemoRecommendationPreset[]>(() =>
    loadFemoRecommendationPresets()
  );
  const [showNewRecForm, setShowNewRecForm] = useState(false);
  const [newRecLabel, setNewRecLabel] = useState('');
  const [newRecText, setNewRecText] = useState('');

  // Catálogo CIE-10 bidireccional (código o descripción)
  const [customCieEntries, setCustomCieEntries] = useState<Cie10Entry[]>(() =>
    loadCustomCie10Entries()
  );
  const [activeCieSuggest, setActiveCieSuggest] = useState<{
    rowIdx: number;
    field: 'cie' | 'desc';
  } | null>(null);

  // Copiar datos desde otro trabajador con F.E.M.O. guardado
  const [copyFromWorkerId, setCopyFromWorkerId] = useState('');

  // Sync if parent explicitly changes initialWorkerId
  useEffect(() => {
    if (initialWorkerId && workers.some((w) => w.workerId === initialWorkerId)) {
      setSelectedId(initialWorkerId);
    }
  }, [initialWorkerId, workers]);

  // Close worker dropdown on outside click
  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (ev: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(ev.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [pickerOpen]);

  const sortedWorkers = useMemo(
    () =>
      [...workers].sort((a, b) =>
        (a.workerName || '').localeCompare(b.workerName || '', 'es', { sensitivity: 'base' })
      ),
    [workers]
  );

  const filteredWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    if (!q) return sortedWorkers;
    return sortedWorkers.filter(
      (w) =>
        (w.workerName || '').toLowerCase().includes(q) ||
        (w.workerId || '').toLowerCase().includes(q) ||
        (w.workerRole || '').toLowerCase().includes(q)
    );
  }, [sortedWorkers, workerSearch]);

  const selectedWorker = useMemo(
    () =>
      workers.find((w) => w.workerId === selectedId) ||
      sortedWorkers[0] ||
      null,
    [workers, sortedWorkers, selectedId]
  );

  const consolidated = useMemo<ClinicalHistoryExportData>(() => {
    if (!selectedWorker) {
      return {
        certificates: [],
        morbidityRecords: [],
        immunizationRecord: null,
        priorityRecord: null,
        operationalAreas,
        vaccineScheme,
      };
    }
    const cleanId = (selectedWorker.workerId || '').trim();
    const cleanName = (selectedWorker.workerName || '').trim().toUpperCase();

    const matchedCerts = certificates
      .filter(
        (c) =>
          (cleanId && (c.workerId || '').trim() === cleanId) ||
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
      operationalAreas,
      vaccineScheme,
    };
  }, [
    selectedWorker,
    certificates,
    morbidityRecords,
    immunizationWorkers,
    priorityWorkers,
    operationalAreas,
    vaccineScheme,
  ]);

  // Load draft when switching worker
  const lastLoadedWorkerIdRef = useRef<string>('');
  useEffect(() => {
    if (!selectedWorker) return;
    if (lastLoadedWorkerIdRef.current === selectedWorker.workerId) return;
    lastLoadedWorkerIdRef.current = selectedWorker.workerId;
    const base = selectedWorker.formEo2025
      ? selectedWorker.formEo2025
      : buildInitialFormEo2025Data(selectedWorker, consolidated);
    setDraft(normalizeDraft(base));
    setIsDirty(false);
  }, [selectedWorker, consolidated]);

  const patch = <K extends keyof FormEo2025Data>(key: K, value: FormEo2025Data[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const patchGineco = <K extends keyof FormEo2025GinecoInfo>(
    key: K,
    value: FormEo2025GinecoInfo[K]
  ) => {
    setDraft((prev) => ({
      ...prev,
      gineco: { ...(prev.gineco || {}), [key]: value },
    }));
    setIsDirty(true);
  };

  const patchMasc = <K extends keyof FormEo2025MascInfo>(
    key: K,
    value: FormEo2025MascInfo[K]
  ) => {
    setDraft((prev) => ({
      ...prev,
      masculino: { ...(prev.masculino || {}), [key]: value },
    }));
    setIsDirty(true);
  };

  const patchSubstance = (
    field: 'tabaco' | 'alcohol' | 'otrasSustancias',
    patchObj: Partial<FormEo2025SubstanceRow>
  ) => {
    setDraft((prev) => ({
      ...prev,
      [field]: { ...(prev[field] || {}), ...patchObj },
    }));
    setIsDirty(true);
  };

  const updateVitalAndImc = (field: 'peso' | 'talla', value: string) => {
    setDraft((prev) => {
      const nextPeso = field === 'peso' ? value : prev.peso || '';
      const nextTalla = field === 'talla' ? value : prev.talla || '';
      return {
        ...prev,
        [field]: value,
        imc: computeImcSafe(nextPeso, nextTalla),
      };
    });
    setIsDirty(true);
  };

  const togglePhysicalMark = (key: string) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const nextMarks = { ...(prev.examenFisicoMarks || {}) };
      nextMarks[key] = !nextMarks[key];
      return { ...prev, examenFisicoMarks: nextMarks };
    });
    setIsDirty(true);
  };

  const toggleRiskMark = (groupIdx: number, itemIdx: number, col1to7: number) => {
    if (!canEdit) return;
    const key = formEoRiskKey(groupIdx, itemIdx, col1to7);
    setDraft((prev) => {
      const nextRisks = { ...(prev.factoresRiesgo || {}) };
      if (nextRisks[key]) delete nextRisks[key];
      else nextRisks[key] = true;
      return { ...prev, factoresRiesgo: nextRisks };
    });
    setIsDirty(true);
  };

  const updateWorkRow = (idx: number, patchObj: Partial<FormEo2025WorkHistoryRow>) => {
    setDraft((prev) => {
      const rows = padArray(prev.actividadLaboral, 5, EMPTY_WORK_ROW);
      rows[idx] = { ...rows[idx], ...patchObj };
      return { ...prev, actividadLaboral: rows };
    });
    setIsDirty(true);
  };

  const updateExtraRow = (idx: number, patchObj: Partial<FormEo2025ExtraActivityRow>) => {
    setDraft((prev) => {
      const rows = padArray(prev.actividadesExtra, 2, EMPTY_EXTRA_ROW);
      rows[idx] = { ...rows[idx], ...patchObj };
      return { ...prev, actividadesExtra: rows };
    });
    setIsDirty(true);
  };

  const updateExamRow = (idx: number, patchObj: Partial<FormEo2025ExamRow>) => {
    setDraft((prev) => {
      const rows = [...(prev.examenes || [])];
      rows[idx] = { ...(rows[idx] || EMPTY_EXAM_ROW()), ...patchObj };
      return { ...prev, examenes: rows };
    });
    setIsDirty(true);
  };

  const addExamRow = () => {
    setDraft((prev) => ({
      ...prev,
      examenes: [...(prev.examenes || []), EMPTY_EXAM_ROW()],
    }));
    setIsDirty(true);
  };

  const removeExamRow = (idx: number) => {
    setDraft((prev) => {
      const rows = [...(prev.examenes || [])];
      rows.splice(idx, 1);
      return { ...prev, examenes: rows.length > 0 ? rows : [EMPTY_EXAM_ROW()] };
    });
    setIsDirty(true);
  };

  const updateDxRow = (idx: number, patchObj: Partial<FormEo2025DiagnosticoRow>) => {
    setDraft((prev) => {
      const rows = padArray(prev.diagnosticos, 7, EMPTY_DX_ROW);
      rows[idx] = { ...rows[idx], ...patchObj };
      return { ...prev, diagnosticos: rows };
    });
    setIsDirty(true);
  };

  const mergedCieCatalog = useMemo(
    () => mergeCie10Catalog(diagnosisCatalog, customCieEntries),
    [diagnosisCatalog, customCieEntries]
  );

  const workersWithSavedFemo = useMemo(
    () =>
      workers
        .filter((w) => Boolean(w.formEo2025?.updatedAt) && w.workerId !== selectedWorker?.workerId)
        .sort((a, b) => (a.workerName || '').localeCompare(b.workerName || '', 'es')),
    [workers, selectedWorker?.workerId]
  );

  const activeFolderLabel = selectedWorker
    ? getWorkerFolderLabel?.(selectedWorker.workerId) || ''
    : '';
  const isCurrentFolderReadOnly = selectedWorker
    ? Boolean(isWorkerFolderReadOnly?.(selectedWorker.workerId))
    : false;

  const filenameOpts = useMemo(
    () => ({
      baseName: filenamePrefs.baseName || 'F.E.M.O.',
      extraSuffix: filenamePrefs.extraSuffix || '',
    }),
    [filenamePrefs.baseName, filenamePrefs.extraSuffix]
  );

  const previewPdfName = selectedWorker
    ? previewFormEo2025Filename(selectedWorker, 'pdf', filenameOpts)
    : '';
  const previewExcelName = selectedWorker
    ? previewFormEo2025Filename(selectedWorker, 'xlsx', filenameOpts)
    : '';

  const handleAutoFill = () => {
    if (!selectedWorker) return;
    const auto = buildInitialFormEo2025Data(selectedWorker, consolidated);
    setDraft(normalizeDraft(auto));
    setIsDirty(true);
    onNotify?.('Datos auto-llenados desde la ficha del trabajador. Revisa y guarda.', 'info');
  };

  const handleLoadPreviousSaved = () => {
    if (!selectedWorker?.formEo2025) {
      onNotify?.('Este trabajador aún no tiene un F.E.M.O. previo guardado.', 'info');
      return;
    }
    setDraft(normalizeDraft(selectedWorker.formEo2025));
    setIsDirty(false);
    onNotify?.('Se cargaron los datos del último F.E.M.O. guardado.', 'success');
  };

  const handleCopyFromWorker = (sourceWorkerId: string) => {
    setCopyFromWorkerId('');
    const source = workers.find((w) => w.workerId === sourceWorkerId);
    if (!source?.formEo2025) return;
    const src = source.formEo2025;
    setDraft((prev) => ({
      ...prev,
      puestoCiuo: prev.puestoCiuo || src.puestoCiuo || '',
      factoresRiesgo: { ...(src.factoresRiesgo || {}) },
      recomendaciones: src.recomendaciones || prev.recomendaciones || '',
      medicoNombre: src.medicoNombre || prev.medicoNombre || '',
      medicoCodigo: src.medicoCodigo || prev.medicoCodigo || '',
    }));
    setIsDirty(true);
    onNotify?.(
      `Se copiaron riesgos (G), recomendaciones (M) y médico desde ${source.workerName}.`,
      'success'
    );
  };

  // --- Sección G Presets ---
  const handleApplyRiskPreset = (preset: FemoRiskPreset) => {
    if (!canEdit) return;
    setDraft((prev) => ({
      ...prev,
      factoresRiesgo:
        riskApplyMode === 'merge'
          ? { ...(prev.factoresRiesgo || {}), ...preset.marks }
          : { ...preset.marks },
    }));
    setIsDirty(true);
    onNotify?.(
      `Perfil de riesgo "${preset.name}" aplicado (${Object.keys(preset.marks).length} casillas).`,
      'success'
    );
  };

  const handleSaveCurrentRiskPreset = () => {
    if (!canEdit) return;
    const name = riskPresetName.trim();
    if (!name) {
      onNotify?.('Escribe un nombre para la opción (ej. Obrero, Soldador, Supervisor).', 'error');
      return;
    }
    const marks: Record<string, boolean> = {};
    Object.entries(draft.factoresRiesgo || {}).forEach(([k, v]) => {
      if (v) marks[k] = true;
    });
    if (Object.keys(marks).length === 0) {
      onNotify?.('Marca al menos una casilla en la matriz G antes de guardar la opción.', 'error');
      return;
    }
    const existingIdx = riskPresets.findIndex(
      (p) => p.name.trim().toLowerCase() === name.toLowerCase()
    );
    let next: FemoRiskPreset[];
    if (existingIdx >= 0) {
      next = riskPresets.map((p, idx) =>
        idx === existingIdx ? { ...p, name, marks } : p
      );
    } else {
      next = [...riskPresets, { id: `risk_${Date.now()}`, name, marks }];
    }
    setRiskPresets(next);
    saveFemoRiskPresets(next);
    setRiskPresetName('');
    onNotify?.(`Opción "${name}" guardada para Sección G.`, 'success');
  };

  const handleDeleteRiskPreset = (id: string) => {
    const next = riskPresets.filter((p) => p.id !== id);
    setRiskPresets(next);
    saveFemoRiskPresets(next);
    onNotify?.('Opción de riesgo eliminada.', 'info');
  };

  // --- Sección M Presets ---
  const handleInsertRecPreset = (preset: FemoRecommendationPreset) => {
    if (!canEdit) return;
    setDraft((prev) => {
      const current = (prev.recomendaciones || '').trim();
      if (current.toLowerCase().includes(preset.text.trim().toLowerCase())) {
        return prev;
      }
      const nextText = current ? `${current}\n• ${preset.text.trim()}` : `• ${preset.text.trim()}`;
      return { ...prev, recomendaciones: nextText };
    });
    setIsDirty(true);
  };

  const handleAddRecPreset = () => {
    const label = newRecLabel.trim();
    const text = newRecText.trim();
    if (!label || !text) {
      onNotify?.('Ingresa un título corto y el texto de la recomendación.', 'error');
      return;
    }
    const next = [...recPresets, { id: `rec_${Date.now()}`, label, text }];
    setRecPresets(next);
    saveFemoRecommendationPresets(next);
    setNewRecLabel('');
    setNewRecText('');
    setShowNewRecForm(false);
    onNotify?.(`Recomendación "${label}" guardada.`, 'success');
  };

  const handleDeleteRecPreset = (id: string) => {
    const next = recPresets.filter((p) => p.id !== id);
    setRecPresets(next);
    saveFemoRecommendationPresets(next);
    onNotify?.('Recomendación eliminada.', 'info');
  };

  // --- Sección K CIE-10 ---
  const getCieSuggestions = (queryRaw: string, field: 'cie' | 'desc'): Cie10Entry[] => {
    const q = queryRaw.trim().toLowerCase();
    if (!q) return mergedCieCatalog.slice(0, 8);
    return mergedCieCatalog
      .filter((entry) =>
        field === 'cie'
          ? entry.code.toLowerCase().includes(q) || entry.desc.toLowerCase().includes(q)
          : entry.desc.toLowerCase().includes(q) || entry.code.toLowerCase().includes(q)
      )
      .slice(0, 10);
  };

  const handleSaveCustomCie = (row: FormEo2025DiagnosticoRow) => {
    const code = (row.cie || '').trim().toUpperCase();
    const desc = (row.desc || '').trim();
    if (!code || !desc) {
      onNotify?.('Ingresa código CIE-10 y descripción para guardarlo.', 'error');
      return;
    }
    const exists = mergedCieCatalog.some(
      (e) => e.code.toUpperCase() === code && e.desc.toLowerCase() === desc.toLowerCase()
    );
    if (exists) {
      onNotify?.(`CIE-10 ${code} ya existe en el catálogo.`, 'info');
      return;
    }
    const next = [{ code, desc }, ...customCieEntries.filter((e) => e.code !== code)];
    setCustomCieEntries(next);
    saveCustomCie10Entries(next);
    onNotify?.(`CIE-10 ${code} guardado para autocompletado.`, 'success');
  };

  const handleImportExamsFromEmo = () => {
    if (!selectedWorker) return;
    const auto = buildInitialFormEo2025Data(selectedWorker, consolidated);
    if (!auto.examenes || auto.examenes.length === 0) {
      onNotify?.('No hay resultados de laboratorio/exámenes en el último EMO.', 'info');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      examenes: auto.examenes?.map((e) => ({ ...e })) || [EMPTY_EXAM_ROW()],
    }));
    setIsDirty(true);
    onNotify?.(`Se importaron ${auto.examenes.length} exámenes del último EMO.`, 'success');
  };

  const buildWorkerWithDraft = (): WorkerProfile | null => {
    if (!selectedWorker) return null;
    return {
      ...selectedWorker,
      formEo2025: {
        ...draft,
        imc: draft.imc || computeImcSafe(draft.peso, draft.talla),
      },
    };
  };

  const triggerBrowserBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const savePdfAndExcelToWorkerFolder = async (
    workerPayload: WorkerProfile,
    options?: { skipPermissionCheck?: boolean; precheckError?: string }
  ): Promise<boolean> => {
    if (!onSaveFilesToWorkerFolder) {
      onNotify?.('Vincula primero la Carpeta Maestra para guardar automáticamente.', 'info');
      return false;
    }
    setSavingFolder(true);
    try {
      // Solicitar permiso de escritura ANTES de generar blobs para mantener activo el clic del usuario
      let preError = options?.precheckError || '';
      if (!options?.skipPermissionCheck && onEnsureFolderWritePermission && !isCurrentFolderReadOnly) {
        const perm = await onEnsureFolderWritePermission(workerPayload);
        if (!perm.ok) {
          preError = perm.error || 'Permiso de escritura denegado en la Carpeta Maestra.';
        }
      }

      const [pdfRes, xlsRes] = await Promise.all([
        generateFormEo2025PdfBlob(workerPayload, consolidated, filenameOpts),
        generateFormEo2025ExcelBlob(workerPayload, consolidated, filenameOpts),
      ]);

      // Si ya sabemos que no se puede escribir en la carpeta (solo lectura o permiso denegado), descargar respaldo
      if (preError || (!options?.skipPermissionCheck && isCurrentFolderReadOnly)) {
        triggerBrowserBlobDownload(pdfRes.blob, pdfRes.filename);
        window.setTimeout(() => {
          triggerBrowserBlobDownload(xlsRes.blob, xlsRes.filename);
        }, 250);
        onNotify?.(
          `${preError || 'La Carpeta Maestra está en modo solo lectura.'} Se descargaron PDF y Excel como respaldo.`,
          'error'
        );
        return false;
      }

      const pdfFile = new File([pdfRes.blob], pdfRes.filename, {
        type: 'application/pdf',
        lastModified: Date.now(),
      });
      const xlsFile = new File([xlsRes.blob], xlsRes.filename, {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        lastModified: Date.now(),
      });
      const res = await onSaveFilesToWorkerFolder(workerPayload, [pdfFile, xlsFile], {
        silent: false,
      });
      if (res.ok) {
        onNotify?.(
          `PDF y Excel guardados en Carpeta Maestra: ${res.savedPath || pdfRes.filename}`,
          'success'
        );
        return true;
      }

      // Respaldo automático: descargar ambos archivos para que el usuario no pierda el F.E.M.O.
      triggerBrowserBlobDownload(pdfRes.blob, pdfRes.filename);
      window.setTimeout(() => {
        triggerBrowserBlobDownload(xlsRes.blob, xlsRes.filename);
      }, 250);
      onNotify?.(
        `${res.error || 'No se pudo escribir en la Carpeta Maestra.'} Se descargaron PDF y Excel como respaldo.`,
        'error'
      );
      return false;
    } catch (err) {
      onNotify?.(
        `No se pudieron guardar los archivos en la Carpeta Maestra: ${err instanceof Error ? err.message : String(err)}`,
        'error'
      );
      return false;
    } finally {
      setSavingFolder(false);
    }
  };

  const handleSave = async () => {
    if (!selectedWorker || !onUpdateWorker || !canEdit) return;
    setSaving(true);
    try {
      // 1) Solicitar permiso de escritura INMEDIATAMENTE al hacer clic (antes del guardado en la nube)
      let permError = '';
      const shouldAutoSaveFiles = Boolean(filenamePrefs.autoSaveToFolder && onSaveFilesToWorkerFolder);
      if (
        shouldAutoSaveFiles &&
        activeFolderLabel &&
        !isCurrentFolderReadOnly &&
        onEnsureFolderWritePermission
      ) {
        const perm = await onEnsureFolderWritePermission(selectedWorker);
        if (!perm.ok) {
          permError = perm.error || 'Permiso de escritura denegado en la Carpeta Maestra.';
        }
      }

      const cleanData: FormEo2025Data = {
        ...draft,
        imc: draft.imc || computeImcSafe(draft.peso, draft.talla),
        updatedAt: new Date().toISOString(),
      };
      const updatedWorker: WorkerProfile = {
        ...selectedWorker,
        formEo2025: cleanData,
        updatedAt: new Date().toISOString(),
      };
      await onUpdateWorker(updatedWorker);
      setIsDirty(false);

      if (shouldAutoSaveFiles) {
        if (activeFolderLabel) {
          await savePdfAndExcelToWorkerFolder(updatedWorker, {
            skipPermissionCheck: true,
            precheckError:
              permError ||
              (isCurrentFolderReadOnly
                ? 'La Carpeta Maestra está en modo solo lectura (sin permiso de escritura).'
                : ''),
          });
        } else {
          onNotify?.(
            'F.E.M.O. guardado. Para autoguardar PDF y Excel, conecta la Carpeta Maestra.',
            'info'
          );
          return;
        }
      } else {
        onNotify?.('F.E.M.O. guardado correctamente.', 'success');
      }
    } catch {
      onNotify?.('No se pudo guardar el F.E.M.O.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    const workerPayload = buildWorkerWithDraft();
    if (!workerPayload) return;
    setExportingPdf(true);
    try {
      await generateFormEo2025Pdf(workerPayload, consolidated, filenameOpts);
      onNotify?.(`PDF generado: ${previewPdfName}`, 'success');
    } catch {
      onNotify?.('Error al generar el PDF del F.E.M.O.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadExcel = async () => {
    const workerPayload = buildWorkerWithDraft();
    if (!workerPayload) return;
    setExportingExcel(true);
    try {
      await generateFormEo2025Excel(workerPayload, consolidated, filenameOpts);
      onNotify?.(`Excel generado: ${previewExcelName}`, 'success');
    } catch {
      onNotify?.('Error al generar el Excel del F.E.M.O.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  // ---------------- Dashboard KPIs ----------------
  const kpis = useMemo(() => {
    const examMarksCount = Object.values(draft.examenFisicoMarks || {}).filter(Boolean).length;
    const riskCount = Object.values(draft.factoresRiesgo || {}).filter(Boolean).length;

    const checks = [
      Boolean(draft.empresa?.trim() && draft.ruc?.trim()),
      Boolean(draft.motivoTipo && draft.fechaAtencion?.trim()),
      Boolean(
        draft.antClinicos?.trim() ||
          draft.antFamiliares?.trim() ||
          draft.medicacionHabitual?.trim() ||
          draft.transfusionesAutoriza ||
          draft.tratamientoHormonal
      ),
      Boolean(draft.enfermedadActual?.trim()),
      Boolean(draft.presionArterial?.trim() || draft.peso?.trim() || draft.talla?.trim()),
      Boolean(examMarksCount > 0 || draft.examenFisicoDesc?.trim() || draft.examenFisicoObs?.trim()),
      Boolean(riskCount > 0),
      Boolean((draft.actividadLaboral || []).some((r) => r.centro?.trim() || r.actividades?.trim())),
      Boolean((draft.actividadesExtra || []).some((r) => r.tipo?.trim())),
      Boolean((draft.examenes || []).some((e) => e.nombre?.trim() && e.resultado?.trim())),
      Boolean((draft.diagnosticos || []).some((d) => d.cie?.trim() || d.desc?.trim())),
      Boolean(draft.aptitud),
      Boolean(draft.recomendaciones?.trim()),
      Boolean(draft.retiroRealiza),
      Boolean(draft.medicoNombre?.trim()),
    ];
    const done = checks.filter(Boolean).length;
    const pct = Math.round((done / checks.length) * 100);
    return { done, total: checks.length, pct, examMarksCount, riskCount };
  }, [draft]);

  const showP1 = pageFilter === 'all' || pageFilter === 'p1';
  const showP2 = pageFilter === 'all' || pageFilter === 'p2';
  const showP3 = pageFilter === 'all' || pageFilter === 'p3';

  if (!selectedWorker) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center">
        <User className="w-8 h-8 mx-auto text-slate-400 mb-2" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          No hay trabajadores registrados para llenar el Formulario E.O. 2025.
        </p>
      </div>
    );
  }

  const liveImc = computeImcSafe(draft.peso, draft.talla) || draft.imc || '';
  const aptMeta = getAptitudMeta(draft.aptitud);
  const workerAge =
    calculateAgeFromBirthDate(selectedWorker.birthDate) || selectedWorker.workerAge || '';
  const hasSavedEo = Boolean(selectedWorker.formEo2025?.updatedAt);

  return (
    <div className="space-y-4">
      {/* Toolbar superior */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Selector buscable de trabajador */}
          <div className="relative flex-1 max-w-xl" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-left hover:border-emerald-400 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {selectedWorker.workerName}
                    </span>
                    {hasSavedEo && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> Guardado
                      </span>
                    )}
                    {isDirty && (
                      <span className="inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold shrink-0">
                        Cambios sin guardar
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    CI: {selectedWorker.workerId || '—'} · {selectedWorker.workerRole || 'Sin cargo'}
                    {workerAge ? ` · ${workerAge} años` : ''}
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${pickerOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {pickerOpen && (
              <div className="absolute z-40 mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
                <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={workerSearch}
                      onChange={(e) => setWorkerSearch(e.target.value)}
                      placeholder="Buscar por nombre, cédula o cargo..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredWorkers.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-slate-500">
                      Sin coincidencias
                    </div>
                  ) : (
                    filteredWorkers.map((w) => {
                      const active = w.workerId === selectedWorker.workerId;
                      const saved = Boolean(w.formEo2025?.updatedAt);
                      return (
                        <button
                          key={w.workerId}
                          type="button"
                          onClick={() => {
                            lastLoadedWorkerIdRef.current = '';
                            setSelectedId(w.workerId);
                            setPickerOpen(false);
                            setWorkerSearch('');
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors ${
                            active ? 'bg-indigo-50/70 dark:bg-indigo-950/30' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {w.workerName}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {w.workerId} · {w.workerRole || 'Sin cargo'}
                            </div>
                          </div>
                          {saved && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[9px] font-bold shrink-0">
                              <CheckCircle2 className="w-2.5 h-2.5" /> EO 2025
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Botones de acción */}
          <div className="flex flex-wrap items-center gap-2">
            {hasSavedEo && (
              <button
                type="button"
                onClick={handleLoadPreviousSaved}
                disabled={!canEdit}
                title="Restaurar los datos del último F.E.M.O. guardado de este trabajador"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 disabled:opacity-50 transition-colors"
              >
                <History className="w-3.5 h-3.5" />
                Último F.E.M.O.
              </button>
            )}
            <button
              type="button"
              onClick={handleAutoFill}
              disabled={!canEdit}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Auto-llenar ficha
            </button>
            {workersWithSavedFemo.length > 0 && canEdit && (
              <div className="relative inline-flex items-center">
                <Copy className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={copyFromWorkerId}
                  onChange={(e) => handleCopyFromWorker(e.target.value)}
                  className="pl-7 pr-6 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  title="Copiar matriz de riesgos (G), recomendaciones (M) y médico desde otro trabajador"
                >
                  <option value="">Copiar de otro…</option>
                  {workersWithSavedFemo.map((w) => (
                    <option key={w.workerId} value={w.workerId}>
                      {w.workerName} ({w.workerRole || 'Sin cargo'})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={!canEdit || saving || !onUpdateWorker}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50 transition-colors shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Guardando...' : 'Guardar F.E.M.O.'}
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 transition-colors shadow-sm"
            >
              <FileDown className="w-3.5 h-3.5" />
              {exportingPdf ? 'Generando...' : 'PDF'}
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={exportingExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50 transition-colors shadow-sm"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exportingExcel ? 'Generando...' : 'Excel'}
            </button>
          </div>
        </div>

        {/* Panel de nombre automático y guardado directo en carpeta del trabajador */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className={LABEL_CLS}>Nombre base del archivo</label>
            <input
              type="text"
              value={filenamePrefs.baseName}
              onChange={(e) => updateFilenamePrefs({ baseName: e.target.value })}
              placeholder="F.E.M.O."
              className={INPUT_CLS}
            />
          </div>
          <div className="lg:col-span-3">
            <label className={LABEL_CLS}>Agregar caracteres / sufijo</label>
            <input
              type="text"
              value={filenamePrefs.extraSuffix}
              onChange={(e) => updateFilenamePrefs({ extraSuffix: e.target.value })}
              placeholder="Ej. INGRESO_2025 o PERIODICO"
              className={INPUT_CLS}
            />
          </div>
          <div className="lg:col-span-4 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
              Vista previa de nombre (.pdf / .xlsx)
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-200 truncate">
              {previewPdfName}
            </div>
          </div>
          <div className="lg:col-span-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filenamePrefs.autoSaveToFolder}
                  onChange={(e) => updateFilenamePrefs({ autoSaveToFolder: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Autoguardar en carpeta
              </label>
              {activeFolderLabel ? (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold truncate max-w-[155px] ${
                    isCurrentFolderReadOnly
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                  title={
                    isCurrentFolderReadOnly
                      ? `${activeFolderLabel} — sin permiso de escritura directa; se descargará respaldo automáticamente`
                      : activeFolderLabel
                  }
                >
                  {isCurrentFolderReadOnly ? (
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <FolderCheck className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{activeFolderLabel}</span>
                </span>
              ) : (
                onConnectWorkerFolder && (
                  <button
                    type="button"
                    onClick={() => void onConnectWorkerFolder(selectedWorker)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Conectar Carpeta Maestra
                  </button>
                )
              )}
            </div>
            <button
              type="button"
              disabled={savingFolder || (!onSaveFilesToWorkerFolder && !onConnectWorkerFolder)}
              onClick={async () => {
                const payload = buildWorkerWithDraft();
                if (!payload) return;
                let justConnected = false;
                if ((!activeFolderLabel || isCurrentFolderReadOnly) && onConnectWorkerFolder) {
                  const connected = await onConnectWorkerFolder(payload);
                  if (!connected) return;
                  justConnected = true;
                }
                await savePdfAndExcelToWorkerFolder(
                  payload,
                  justConnected ? { skipPermissionCheck: true } : undefined
                );
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold disabled:opacity-50 transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              {savingFolder
                ? 'Guardando en Carpeta Maestra...'
                : !activeFolderLabel
                  ? 'Conectar Carpeta Maestra'
                  : isCurrentFolderReadOnly
                    ? 'Reconectar Carpeta Maestra (Escritura)'
                    : 'Guardar PDF + Excel en carpeta'}
            </button>
          </div>
        </div>

        {/* KPIs del dashboard */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              <span>Completado</span>
              <span className="text-emerald-700 dark:text-emerald-400">{kpis.pct}%</span>
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
              {kpis.done} / {kpis.total} secciones
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${kpis.pct}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Hallazgos Examen Físico
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-black text-rose-600 dark:text-rose-400">
                {kpis.examMarksCount}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                marcas patológicas (F)
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Factores de Riesgo (G)
            </div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-black text-amber-600 dark:text-amber-400">
                {kpis.riskCount}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                casillas marcadas
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5 flex flex-col justify-between">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Aptitud Médica (L)
            </div>
            <div className="mt-1">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${aptMeta.classes}`}
              >
                {aptMeta.label}
              </span>
            </div>
          </div>
        </div>

        {/* Filtros por página del formulario oficial */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'Todas (A–O)'],
                ['p1', 'Pág. 1 · A–F'],
                ['p2', 'Pág. 2 · G Riesgos'],
                ['p3', 'Pág. 3 · H–O'],
              ] as Array<[EoPageFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPageFilter(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  pageFilter === id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {!canEdit && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              <ShieldAlert className="w-3.5 h-3.5" /> Modo solo lectura
            </span>
          )}
        </div>
      </div>

      {/* ===================== PÁGINA 1: SECCIONES A–F ===================== */}
      {showP1 && (
        <div className="space-y-4">
          {/* A */}
          <SectionCard
            code="A"
            title="Datos del Establecimiento - Datos del Usuario"
            subtitle="SNS-MSP / Form. E.O / 2025 · Pág. 1"
          >
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
              <span><strong>Trabajador:</strong> {selectedWorker.workerName}</span>
              <span><strong>Sexo:</strong> {selectedWorker.sexo === 'M' ? 'Hombre' : selectedWorker.sexo === 'F' ? 'Mujer' : '—'}</span>
              <span><strong>F. Nac.:</strong> {selectedWorker.birthDate || '—'}</span>
              <span><strong>Edad:</strong> {workerAge || '—'}</span>
              <span><strong>Grupo Sanguíneo:</strong> {selectedWorker.bloodType || '—'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className={LABEL_CLS}>Nombre de la Empresa</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.empresa || ''}
                  onChange={(e) => patch('empresa', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>RUC</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.ruc || ''}
                  onChange={(e) => patch('ruc', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>CIIU</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.ciiu || ''}
                  onChange={(e) => patch('ciiu', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Establecimiento / Centro</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.establecimiento || ''}
                  onChange={(e) => patch('establecimiento', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Número de Historia Clínica</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.historiaClinica || ''}
                  onChange={(e) => patch('historiaClinica', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Número de Archivo</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.numeroArchivo || ''}
                  onChange={(e) => patch('numeroArchivo', e.target.value)}
                />
              </div>
              <div className="lg:col-span-2">
                <label className={LABEL_CLS}>Lateralidad</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  placeholder="Ej. Diestro / Zurdo / Ambidiestro"
                  value={draft.lateralidad || ''}
                  onChange={(e) => patch('lateralidad', e.target.value)}
                />
              </div>
            </div>

            <div>
              <span className={LABEL_CLS}>Atención Prioritaria</span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['priEmbarazada', 'Embarazada'],
                    ['priDiscapacidad', 'Persona con Discapacidad'],
                    ['priCatastrofica', 'E. Catastrófica'],
                    ['priLactancia', 'Lactancia'],
                    ['priAdultoMayor', 'Adulto Mayor'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer select-none transition-colors ${
                      draft[key]
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-600 dark:text-emerald-300'
                        : 'bg-white border-slate-200 text-slate-600 dark:bg-slate-950 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(draft[key])}
                      onChange={(e) => patch(key, e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </SectionCard>

          {/* B */}
          <SectionCard code="B" title="Motivo de Consulta">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label className={LABEL_CLS}>Puesto de Trabajo CIUO</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.puestoCiuo || ''}
                  onChange={(e) => patch('puestoCiuo', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Fecha Atención (aaaa/mm/dd)</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  placeholder="2025/05/01"
                  value={draft.fechaAtencion || ''}
                  onChange={(e) => patch('fechaAtencion', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Fecha Ingreso Trabajo</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  placeholder="aaaa/mm/dd"
                  value={draft.fechaIngreso || ''}
                  onChange={(e) => patch('fechaIngreso', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Fecha Reintegro</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  placeholder="aaaa/mm/dd"
                  value={draft.fechaReintegro || ''}
                  onChange={(e) => patch('fechaReintegro', e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-end">
              <div>
                <label className={LABEL_CLS}>Fecha Último Día Laboral / Salida</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  placeholder="aaaa/mm/dd"
                  value={draft.fechaRetiro || ''}
                  onChange={(e) => patch('fechaRetiro', e.target.value)}
                />
              </div>
              <div className="lg:col-span-2">
                <span className={LABEL_CLS}>Tipo de Evaluación</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      ['INGRESO', 'INGRESO'],
                      ['PERIODICO', 'PERIÓDICO'],
                      ['REINTEGRO', 'REINTEGRO'],
                      ['RETIRO', 'RETIRO'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => patch('motivoTipo', draft.motivoTipo === val ? '' : val)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                        draft.motivoTipo === val
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Observación</label>
              <textarea
                rows={2}
                className={INPUT_CLS}
                disabled={!canEdit}
                value={draft.motivoObs || ''}
                onChange={(e) => patch('motivoObs', e.target.value)}
              />
            </div>
          </SectionCard>

          {/* C */}
          <SectionCard code="C" title="Antecedentes Personales">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Antecedentes Clínicos y Quirúrgicos</label>
                <textarea
                  rows={2}
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.antClinicos || ''}
                  onChange={(e) => patch('antClinicos', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Antecedentes Familiares</label>
                <textarea
                  rows={2}
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.antFamiliares || ''}
                  onChange={(e) => patch('antFamiliares', e.target.value)}
                />
              </div>
            </div>

            {/* Condición especial */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>En caso de requerir transfusiones autoriza</label>
                <div className="flex gap-2">
                  {(['SI', 'NO'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        patch('transfusionesAutoriza', draft.transfusionesAutoriza === opt ? '' : opt)
                      }
                      className={`px-4 py-1.5 rounded-lg border text-xs font-bold ${
                        draft.transfusionesAutoriza === opt
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className={LABEL_CLS}>¿Se encuentra bajo algún tratamiento hormonal?</label>
                <div className="flex flex-wrap items-center gap-2">
                  {(['SI', 'NO'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        patch('tratamientoHormonal', draft.tratamientoHormonal === opt ? '' : opt)
                      }
                      className={`px-4 py-1.5 rounded-lg border text-xs font-bold ${
                        draft.tratamientoHormonal === opt
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                  {draft.tratamientoHormonal === 'SI' && (
                    <input
                      className={`${INPUT_CLS} flex-1 min-w-[140px]`}
                      disabled={!canEdit}
                      placeholder="¿Cuál? Describir..."
                      value={draft.tratamientoHormonalCual || ''}
                      onChange={(e) => patch('tratamientoHormonalCual', e.target.value)}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Gineco-obstétricos */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
              <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 uppercase">
                Antecedentes Gineco Obstétricos
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className={LABEL_CLS}>FUM (aaaa/mm/dd)</label>
                  <input className={INPUT_CLS} disabled={!canEdit} value={draft.gineco?.fum || ''} onChange={(e) => patchGineco('fum', e.target.value)} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Gestas</label>
                  <input className={INPUT_CLS} disabled={!canEdit} value={draft.gineco?.gestas || ''} onChange={(e) => patchGineco('gestas', e.target.value)} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Partos</label>
                  <input className={INPUT_CLS} disabled={!canEdit} value={draft.gineco?.partos || ''} onChange={(e) => patchGineco('partos', e.target.value)} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Cesáreas</label>
                  <input className={INPUT_CLS} disabled={!canEdit} value={draft.gineco?.cesareas || ''} onChange={(e) => patchGineco('cesareas', e.target.value)} />
                </div>
                <div>
                  <label className={LABEL_CLS}>Abortos</label>
                  <input className={INPUT_CLS} disabled={!canEdit} value={draft.gineco?.abortos || ''} onChange={(e) => patchGineco('abortos', e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-2.5 items-end">
                <div className="flex flex-wrap gap-2 lg:col-span-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input type="checkbox" disabled={!canEdit} checked={Boolean(draft.gineco?.mpfSi)} onChange={(e) => patchGineco('mpfSi', e.target.checked)} />
                    MPF: SÍ
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input type="checkbox" disabled={!canEdit} checked={Boolean(draft.gineco?.mpfNo)} onChange={(e) => patchGineco('mpfNo', e.target.checked)} />
                    NO
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input type="checkbox" disabled={!canEdit} checked={Boolean(draft.gineco?.mpfNoResponde)} onChange={(e) => patchGineco('mpfNoResponde', e.target.checked)} />
                    No responde
                  </label>
                </div>
                <div className="lg:col-span-2">
                  <label className={LABEL_CLS}>Método Planificación Familiar (¿Cuál?)</label>
                  <input className={INPUT_CLS} disabled={!canEdit} value={draft.gineco?.mpfCual || ''} onChange={(e) => patchGineco('mpfCual', e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Examen 1 ¿Cuál?" value={draft.gineco?.examen1 || ''} onChange={(e) => patchGineco('examen1', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Tiempo (años)" value={draft.gineco?.examen1Tiempo || ''} onChange={(e) => patchGineco('examen1Tiempo', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Resultado" value={draft.gineco?.examen1Resultado || ''} onChange={(e) => patchGineco('examen1Resultado', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Examen 2 ¿Cuál?" value={draft.gineco?.examen2 || ''} onChange={(e) => patchGineco('examen2', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Tiempo (años)" value={draft.gineco?.examen2Tiempo || ''} onChange={(e) => patchGineco('examen2Tiempo', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Resultado" value={draft.gineco?.examen2Resultado || ''} onChange={(e) => patchGineco('examen2Resultado', e.target.value)} />
              </div>
            </div>

            {/* Masculinos */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
              <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 uppercase">
                Antecedentes Reproductivos Masculinos
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Antígeno prostático: tiempo (años)" value={draft.masculino?.antigenoTiempo || ''} onChange={(e) => patchMasc('antigenoTiempo', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Antígeno prostático: resultado" value={draft.masculino?.antigenoResultado || ''} onChange={(e) => patchMasc('antigenoResultado', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Eco prostático: tiempo (años)" value={draft.masculino?.ecoTiempo || ''} onChange={(e) => patchMasc('ecoTiempo', e.target.value)} />
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Eco prostático: resultado" value={draft.masculino?.ecoResultado || ''} onChange={(e) => patchMasc('ecoResultado', e.target.value)} />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-2.5 items-end">
                <div className="flex flex-wrap gap-2 lg:col-span-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input type="checkbox" disabled={!canEdit} checked={Boolean(draft.masculino?.mpfSi)} onChange={(e) => patchMasc('mpfSi', e.target.checked)} />
                    MPF: SÍ
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input type="checkbox" disabled={!canEdit} checked={Boolean(draft.masculino?.mpfNo)} onChange={(e) => patchMasc('mpfNo', e.target.checked)} />
                    NO
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <input type="checkbox" disabled={!canEdit} checked={Boolean(draft.masculino?.mpfNoResponde)} onChange={(e) => patchMasc('mpfNoResponde', e.target.checked)} />
                    No responde
                  </label>
                </div>
                <div className="lg:col-span-2">
                  <label className={LABEL_CLS}>MPF ¿Cuál?</label>
                  <input className={INPUT_CLS} disabled={!canEdit} value={draft.masculino?.mpfCual || ''} onChange={(e) => patchMasc('mpfCual', e.target.value)} />
                </div>
              </div>
            </div>

            {/* Consumo de sustancias */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead className="bg-emerald-50/80 dark:bg-emerald-950/30 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="text-left px-3 py-2">Consumo de Sustancias</th>
                    <th className="px-2 py-2">Tiempo consumo (meses)</th>
                    <th className="px-2 py-2">Ex consumidor</th>
                    <th className="px-2 py-2">Tiempo abstinencia (meses)</th>
                    <th className="px-2 py-2">No consume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(
                    [
                      ['tabaco', 'Tabaco'],
                      ['alcohol', 'Alcohol'],
                      ['otrasSustancias', 'Otras'],
                    ] as const
                  ).map(([key, label]) => {
                    const row = draft[key] || {};
                    return (
                      <tr key={key}>
                        <td className="px-3 py-2 font-bold text-slate-700 dark:text-slate-200">
                          <div className="flex items-center gap-2">
                            <span>{label}</span>
                            {key === 'otrasSustancias' && (
                              <input
                                className={`${INPUT_CLS} max-w-[140px]`}
                                disabled={!canEdit}
                                placeholder="¿Cuál?"
                                value={row.cual || ''}
                                onChange={(e) => patchSubstance(key, { cual: e.target.value })}
                              />
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={INPUT_CLS}
                            disabled={!canEdit}
                            value={row.tiempoConsumo || ''}
                            onChange={(e) => patchSubstance(key, { tiempoConsumo: e.target.value })}
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={Boolean(row.exConsumidor)}
                            onChange={(e) => patchSubstance(key, { exConsumidor: e.target.checked })}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            className={INPUT_CLS}
                            disabled={!canEdit}
                            value={row.tiempoAbstinencia || ''}
                            onChange={(e) => patchSubstance(key, { tiempoAbstinencia: e.target.value })}
                          />
                        </td>
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={Boolean(row.noConsume)}
                            onChange={(e) => patchSubstance(key, { noConsume: e.target.checked })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Estilo de vida y medicación habitual */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className={LABEL_CLS}>Actividad Física (¿Cuál?)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.actividadFisicaCual || ''} onChange={(e) => patch('actividadFisicaCual', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Tiempo Actividad Física</label>
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="Ej. 30 min / 3x sem" value={draft.actividadFisicaTiempo || ''} onChange={(e) => patch('actividadFisicaTiempo', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Medicación Habitual (¿Cuál?)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.medicacionHabitual || ''} onChange={(e) => patch('medicacionHabitual', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Cantidad / Dosis</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.medicacionCantidad || ''} onChange={(e) => patch('medicacionCantidad', e.target.value)} />
              </div>
            </div>

            <div>
              <label className={LABEL_CLS}>Observación (Sección C)</label>
              <input className={INPUT_CLS} disabled={!canEdit} value={draft.antecedentesObs || ''} onChange={(e) => patch('antecedentesObs', e.target.value)} />
            </div>
          </SectionCard>

          {/* D */}
          <SectionCard code="D" title="Enfermedad o Problema Actual">
            <textarea
              rows={2}
              className={INPUT_CLS}
              disabled={!canEdit}
              placeholder="Describir enfermedad o problema actual si aplica..."
              value={draft.enfermedadActual || ''}
              onChange={(e) => patch('enfermedadActual', e.target.value)}
            />
          </SectionCard>

          {/* E */}
          <SectionCard code="E" title="Constantes Vitales y Antropometría" subtitle="IMC se calcula automáticamente">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2.5">
              <div>
                <label className={LABEL_CLS}>Temp (°C)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.temperatura || ''} onChange={(e) => patch('temperatura', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>PA (mmHg)</label>
                <input className={INPUT_CLS} disabled={!canEdit} placeholder="120/80" value={draft.presionArterial || ''} onChange={(e) => patch('presionArterial', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>FC (lat/min)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.frecuenciaCardiaca || ''} onChange={(e) => patch('frecuenciaCardiaca', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>FR (fr/min)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.frecuenciaRespiratoria || ''} onChange={(e) => patch('frecuenciaRespiratoria', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>SpO2 (%)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.saturacionO2 || ''} onChange={(e) => patch('saturacionO2', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Peso (kg)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.peso || ''} onChange={(e) => updateVitalAndImc('peso', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>Talla (cm)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.talla || ''} onChange={(e) => updateVitalAndImc('talla', e.target.value)} />
              </div>
              <div>
                <label className={LABEL_CLS}>IMC (kg/m²)</label>
                <input
                  className={`${INPUT_CLS} font-extrabold bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300`}
                  readOnly
                  value={liveImc || '—'}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>P. Abd. (cm)</label>
                <input className={INPUT_CLS} disabled={!canEdit} value={draft.perimetroAbdominal || ''} onChange={(e) => patch('perimetroAbdominal', e.target.value)} />
              </div>
            </div>
          </SectionCard>

          {/* F */}
          <SectionCard
            code="F"
            title="Examen Físico Regional"
            subtitle="Haz clic en cada ítem para marcar patología con X roja"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
              {FORM_EO_PHYSICAL_REGIONS.map((region) => (
                <div
                  key={region.num}
                  className="rounded-xl border border-cyan-200 dark:border-cyan-900/60 overflow-hidden bg-white dark:bg-slate-950"
                >
                  <div className="px-2.5 py-1.5 bg-cyan-50 dark:bg-cyan-950/50 border-b border-cyan-200 dark:border-cyan-900/60 text-[11px] font-extrabold text-slate-800 dark:text-cyan-100">
                    {region.title}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {region.items.map((item) => {
                      const marked = Boolean(draft.examenFisicoMarks?.[item.key]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          disabled={!canEdit}
                          onClick={() => togglePhysicalMark(item.key)}
                          className={`w-full px-2.5 py-1.5 text-left text-[11px] flex items-center justify-between gap-2 transition-colors ${
                            marked
                              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 font-bold'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span
                            className={`inline-flex items-center justify-center w-4 h-4 rounded border text-[10px] font-black shrink-0 ${
                              marked
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 text-transparent'
                            }`}
                          >
                            X
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Descripción de hallazgos patológicos (colocar numeral)</label>
                <textarea
                  rows={2}
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.examenFisicoDesc || ''}
                  onChange={(e) => patch('examenFisicoDesc', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Observación (Sección F)</label>
                <textarea
                  rows={2}
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  value={draft.examenFisicoObs || ''}
                  onChange={(e) => patch('examenFisicoObs', e.target.value)}
                />
              </div>
            </div>
          </SectionCard>
        </div>
      )}

      {/* ===================== PÁGINA 2: SECCIÓN G ===================== */}
      {showP2 && (
        <SectionCard
          code="G"
          title="Factores de Riesgo del Trabajo Actual"
          subtitle="Pág. 2 · Marca X en las columnas 1 a 7 según actividad"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              Puesto: <strong>{draft.puestoCiuo || selectedWorker.workerRole || '—'}</strong> ·{' '}
              <strong>{kpis.riskCount}</strong> casillas seleccionadas
            </span>
            <button
              type="button"
              disabled={!canEdit || kpis.riskCount === 0}
              onClick={() => {
                patch('factoresRiesgo', {});
              }}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              Limpiar matriz G
            </button>
          </div>

          {/* Opciones predeterminadas Sección G (Obrero, Supervisor, personalizadas) */}
          <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/30 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-800 dark:text-indigo-200">
                Perfiles predeterminados (clic para autorrellenar)
              </span>
              <div className="inline-flex rounded-lg border border-indigo-200 dark:border-indigo-800 overflow-hidden text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setRiskApplyMode('replace')}
                  className={`px-2 py-0.5 ${
                    riskApplyMode === 'replace'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Reemplazar
                </button>
                <button
                  type="button"
                  onClick={() => setRiskApplyMode('merge')}
                  className={`px-2 py-0.5 ${
                    riskApplyMode === 'merge'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Sumar
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {riskPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="inline-flex items-center rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
                >
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleApplyRiskPreset(preset)}
                    className="px-2.5 py-1 text-[11px] font-bold text-slate-800 dark:text-slate-100 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 disabled:opacity-50"
                  >
                    {preset.name}{' '}
                    <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                      ({Object.keys(preset.marks).length})
                    </span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      title={`Eliminar opción ${preset.name}`}
                      onClick={() => handleDeleteRiskPreset(preset.id)}
                      className="px-1.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 border-l border-indigo-100 dark:border-indigo-900"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={riskPresetName}
                  onChange={(e) => setRiskPresetName(e.target.value)}
                  placeholder="Nombre de nueva opción (ej. Soldador, Bodega)..."
                  className={`${INPUT_CLS} flex-1 min-w-[200px]`}
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentRiskPreset}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Guardar matriz actual
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px] border-collapse">
              <thead className="bg-emerald-100/80 dark:bg-emerald-950/50 text-slate-800 dark:text-emerald-100 sticky top-0 z-10">
                <tr>
                  <th className="text-left px-2.5 py-2 border-b border-r border-slate-200 dark:border-slate-700 min-w-[260px]">
                    Categoría / Factor de Riesgo
                  </th>
                  {[1, 2, 3, 4, 5, 6, 7].map((col) => (
                    <th
                      key={col}
                      className="w-10 text-center py-2 border-b border-r border-slate-200 dark:border-slate-700 font-black"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {FORM_EO_RISK_GROUPS.map((group, gIdx) => (
                  <Fragment key={`grp-${gIdx}`}>
                    <tr className="bg-indigo-50/80 dark:bg-indigo-950/40">
                      <td
                        colSpan={8}
                        className="px-2.5 py-1 font-extrabold text-[10px] uppercase tracking-wide text-indigo-800 dark:text-indigo-200 border-b border-slate-200 dark:border-slate-700"
                      >
                        {group.category}
                      </td>
                    </tr>
                    {group.items.map((item, iIdx) => (
                      <tr
                        key={`r-${gIdx}-${iIdx}`}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800"
                      >
                        <td className="px-2.5 py-1 border-r border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                          {item.sub && (
                            <span className="inline-block mr-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              {item.sub}
                            </span>
                          )}
                          {item.label || 'Otro factor'}
                        </td>
                        {[1, 2, 3, 4, 5, 6, 7].map((col) => {
                          const k = formEoRiskKey(gIdx, iIdx, col);
                          const active = Boolean(draft.factoresRiesgo?.[k]);
                          return (
                            <td key={col} className="p-0 text-center border-r border-slate-200 dark:border-slate-700">
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => toggleRiskMark(gIdx, iIdx, col)}
                                className={`w-full h-7 flex items-center justify-center font-black transition-colors ${
                                  active
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-transparent hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                X
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 p-3">
            <div className="text-[10px] font-extrabold uppercase text-emerald-800 dark:text-emerald-300 mb-1">
              Medidas Preventivas (incluidas automáticamente en el PDF / Excel)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1 text-[11px] text-slate-700 dark:text-slate-300">
              {FORM_EO_PREVENTIVE_MEASURES.map((m) => (
                <span key={m}>• {m}</span>
              ))}
            </div>
          </div>
        </SectionCard>
      )}

      {/* ===================== PÁGINA 3: SECCIONES H–O ===================== */}
      {showP3 && (
        <div className="space-y-4">
          {/* H */}
          <SectionCard code="H" title="Actividad Laboral / Incidentes / Accidentes / Enfermedades Ocupacionales" subtitle="Pág. 3">
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px] min-w-[920px]">
                <thead className="bg-emerald-50/80 dark:bg-emerald-950/30 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-2 py-2 text-left">Centro de Trabajo</th>
                    <th className="px-2 py-2 text-left">Actividades</th>
                    <th className="px-1 py-2">Ant.</th>
                    <th className="px-1 py-2">Act.</th>
                    <th className="px-2 py-2">Tiempo</th>
                    <th className="px-1 py-2">Inc.</th>
                    <th className="px-1 py-2">Acc.</th>
                    <th className="px-1 py-2">Enf. P.</th>
                    <th className="px-1 py-2">IESS SÍ</th>
                    <th className="px-1 py-2">IESS NO</th>
                    <th className="px-2 py-2">Fecha</th>
                    <th className="px-2 py-2">Especificar</th>
                    <th className="px-2 py-2">Observaciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {padArray(draft.actividadLaboral, 5, EMPTY_WORK_ROW).map((row, idx) => (
                    <tr key={idx}>
                      <td className="p-1.5"><input className={INPUT_CLS} disabled={!canEdit} value={row.centro || ''} onChange={(e) => updateWorkRow(idx, { centro: e.target.value })} /></td>
                      <td className="p-1.5"><input className={INPUT_CLS} disabled={!canEdit} value={row.actividades || ''} onChange={(e) => updateWorkRow(idx, { actividades: e.target.value })} /></td>
                      <td className="p-1 text-center"><input type="checkbox" disabled={!canEdit} checked={Boolean(row.anterior)} onChange={(e) => updateWorkRow(idx, { anterior: e.target.checked })} /></td>
                      <td className="p-1 text-center"><input type="checkbox" disabled={!canEdit} checked={Boolean(row.actual)} onChange={(e) => updateWorkRow(idx, { actual: e.target.checked })} /></td>
                      <td className="p-1.5 w-20"><input className={INPUT_CLS} disabled={!canEdit} value={row.tiempoTrabajo || ''} onChange={(e) => updateWorkRow(idx, { tiempoTrabajo: e.target.value })} /></td>
                      <td className="p-1 text-center"><input type="checkbox" disabled={!canEdit} checked={Boolean(row.incidente)} onChange={(e) => updateWorkRow(idx, { incidente: e.target.checked })} /></td>
                      <td className="p-1 text-center"><input type="checkbox" disabled={!canEdit} checked={Boolean(row.accidente)} onChange={(e) => updateWorkRow(idx, { accidente: e.target.checked })} /></td>
                      <td className="p-1 text-center"><input type="checkbox" disabled={!canEdit} checked={Boolean(row.enfermedadProf)} onChange={(e) => updateWorkRow(idx, { enfermedadProf: e.target.checked })} /></td>
                      <td className="p-1 text-center"><input type="checkbox" disabled={!canEdit} checked={Boolean(row.calificadoSi)} onChange={(e) => updateWorkRow(idx, { calificadoSi: e.target.checked })} /></td>
                      <td className="p-1 text-center"><input type="checkbox" disabled={!canEdit} checked={Boolean(row.calificadoNo)} onChange={(e) => updateWorkRow(idx, { calificadoNo: e.target.checked })} /></td>
                      <td className="p-1.5 w-24"><input className={INPUT_CLS} disabled={!canEdit} placeholder="aaaa/mm/dd" value={row.fecha || ''} onChange={(e) => updateWorkRow(idx, { fecha: e.target.value })} /></td>
                      <td className="p-1.5"><input className={INPUT_CLS} disabled={!canEdit} value={row.especificar || ''} onChange={(e) => updateWorkRow(idx, { especificar: e.target.value })} /></td>
                      <td className="p-1.5"><input className={INPUT_CLS} disabled={!canEdit} value={row.observaciones || ''} onChange={(e) => updateWorkRow(idx, { observaciones: e.target.value })} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          {/* I */}
          <SectionCard code="I" title="Actividades Extra Laborales">
            <div className="space-y-2">
              {padArray(draft.actividadesExtra, 2, EMPTY_EXTRA_ROW).map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <div className="sm:col-span-3">
                    <label className={LABEL_CLS}>Tipo de Actividad {idx + 1}</label>
                    <input className={INPUT_CLS} disabled={!canEdit} value={row.tipo || ''} onChange={(e) => updateExtraRow(idx, { tipo: e.target.value })} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Fecha (aaaa/mm/dd)</label>
                    <input className={INPUT_CLS} disabled={!canEdit} value={row.fecha || ''} onChange={(e) => updateExtraRow(idx, { fecha: e.target.value })} />
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>

          {/* J */}
          <SectionCard code="J" title="Resultados de Exámenes Generales y Específicos">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Imagen, laboratorio y otros exámenes ocupacionales.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={handleImportExamsFromEmo}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100 disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" /> Importar de último EMO
                </button>
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={addExamRow}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus className="w-3 h-3" /> Agregar fila
                </button>
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead className="bg-emerald-50/80 dark:bg-emerald-950/30 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2 text-left w-1/3">Nombre del Examen</th>
                    <th className="px-2 py-2 text-left w-32">Fecha</th>
                    <th className="px-2.5 py-2 text-left">Resultados</th>
                    <th className="px-2 py-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(draft.examenes || [EMPTY_EXAM_ROW()]).map((ex, idx) => (
                    <tr key={idx}>
                      <td className="p-1.5">
                        <input className={INPUT_CLS} disabled={!canEdit} value={ex.nombre || ''} onChange={(e) => updateExamRow(idx, { nombre: e.target.value })} />
                      </td>
                      <td className="p-1.5">
                        <input className={INPUT_CLS} disabled={!canEdit} placeholder="aaaa/mm/dd" value={ex.fecha || ''} onChange={(e) => updateExamRow(idx, { fecha: e.target.value })} />
                      </td>
                      <td className="p-1.5">
                        <input className={INPUT_CLS} disabled={!canEdit} value={ex.resultado || ''} onChange={(e) => updateExamRow(idx, { resultado: e.target.value })} />
                      </td>
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => removeExamRow(idx)}
                          className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 disabled:opacity-40"
                          title="Eliminar fila"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <label className={LABEL_CLS}>Observaciones (Exámenes)</label>
              <input className={INPUT_CLS} disabled={!canEdit} value={draft.examenesObs || ''} onChange={(e) => patch('examenesObs', e.target.value)} />
            </div>
          </SectionCard>

          {/* K */}
          <SectionCard
            code="K"
            title="Diagnóstico (CIE-10)"
            subtitle="Escribe código o descripción para autocompletar · PRE: Presuntivo · DEF: Definitivo"
          >
            <div className="overflow-visible rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead className="bg-emerald-50/80 dark:bg-emerald-950/30 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-2 py-2 w-10">#</th>
                    <th className="px-2 py-2 text-left w-32">CIE-10</th>
                    <th className="px-2 py-2 text-left">Descripción</th>
                    <th className="px-2 py-2 w-14">PRE</th>
                    <th className="px-2 py-2 w-14">DEF</th>
                    <th className="px-2 py-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {padArray(draft.diagnosticos, 7, EMPTY_DX_ROW).map((dx, idx) => {
                    const showCieDrop =
                      activeCieSuggest?.rowIdx === idx && activeCieSuggest.field === 'cie';
                    const showDescDrop =
                      activeCieSuggest?.rowIdx === idx && activeCieSuggest.field === 'desc';
                    const suggestionsCie = showCieDrop
                      ? getCieSuggestions(dx.cie || '', 'cie')
                      : [];
                    const suggestionsDesc = showDescDrop
                      ? getCieSuggestions(dx.desc || '', 'desc')
                      : [];

                    return (
                      <tr key={idx}>
                        <td className="p-1.5 text-center font-bold text-slate-500">{idx + 1}</td>
                        <td className="p-1.5 relative">
                          <input
                            className={INPUT_CLS}
                            disabled={!canEdit}
                            placeholder="Ej. Z00.0"
                            value={dx.cie || ''}
                            onFocus={() => setActiveCieSuggest({ rowIdx: idx, field: 'cie' })}
                            onBlur={() =>
                              setTimeout(() => {
                                setActiveCieSuggest((cur) =>
                                  cur?.rowIdx === idx && cur.field === 'cie' ? null : cur
                                );
                              }, 160)
                            }
                            onChange={(e) => {
                              updateDxRow(idx, { cie: e.target.value.toUpperCase() });
                              setActiveCieSuggest({ rowIdx: idx, field: 'cie' });
                            }}
                          />
                          {showCieDrop && suggestionsCie.length > 0 && (
                            <div className="absolute left-1.5 top-full z-30 mt-0.5 w-80 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                              {suggestionsCie.map((s) => (
                                <button
                                  key={`${s.code}-${s.desc}`}
                                  type="button"
                                  onMouseDown={(ev) => {
                                    ev.preventDefault();
                                    updateDxRow(idx, { cie: s.code, desc: s.desc });
                                    setActiveCieSuggest(null);
                                  }}
                                  className="w-full px-2.5 py-1.5 text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-start gap-2"
                                >
                                  <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                                    {s.code}
                                  </span>
                                  <span className="text-[11px] text-slate-700 dark:text-slate-200 line-clamp-2">
                                    {s.desc}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-1.5 relative">
                          <input
                            className={INPUT_CLS}
                            disabled={!canEdit}
                            placeholder="Buscar diagnóstico o escribir descripción..."
                            value={dx.desc || ''}
                            onFocus={() => setActiveCieSuggest({ rowIdx: idx, field: 'desc' })}
                            onBlur={() =>
                              setTimeout(() => {
                                setActiveCieSuggest((cur) =>
                                  cur?.rowIdx === idx && cur.field === 'desc' ? null : cur
                                );
                              }, 160)
                            }
                            onChange={(e) => {
                              updateDxRow(idx, { desc: e.target.value });
                              setActiveCieSuggest({ rowIdx: idx, field: 'desc' });
                            }}
                          />
                          {showDescDrop && suggestionsDesc.length > 0 && (
                            <div className="absolute left-1.5 right-1.5 top-full z-30 mt-0.5 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                              {suggestionsDesc.map((s) => (
                                <button
                                  key={`${s.code}-${s.desc}`}
                                  type="button"
                                  onMouseDown={(ev) => {
                                    ev.preventDefault();
                                    updateDxRow(idx, { cie: s.code, desc: s.desc });
                                    setActiveCieSuggest(null);
                                  }}
                                  className="w-full px-2.5 py-1.5 text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-start gap-2"
                                >
                                  <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                                    {s.code}
                                  </span>
                                  <span className="text-[11px] text-slate-700 dark:text-slate-200">
                                    {s.desc}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-1.5 text-center">
                          <input type="checkbox" disabled={!canEdit} checked={Boolean(dx.pre)} onChange={(e) => updateDxRow(idx, { pre: e.target.checked })} />
                        </td>
                        <td className="p-1.5 text-center">
                          <input type="checkbox" disabled={!canEdit} checked={Boolean(dx.def)} onChange={(e) => updateDxRow(idx, { def: e.target.checked })} />
                        </td>
                        <td className="p-1.5 text-center">
                          {canEdit && dx.cie?.trim() && dx.desc?.trim() && (
                            <button
                              type="button"
                              title="Guardar este CIE-10 en el catálogo"
                              onClick={() => handleSaveCustomCie(dx)}
                              className="p-1 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Catálogo activo: <strong>{mergedCieCatalog.length}</strong> códigos CIE-10 guardados (incluye los del sistema y los que agregues con el ícono de guardar).
            </p>
          </SectionCard>

          {/* L */}
          <SectionCard code="L" title="Aptitud Médica para el Trabajo">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(
                [
                  ['APTO', 'APTO', 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'],
                  ['OBSERVACION', 'APTO EN OBSERVACIÓN', 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'],
                  ['LIMITACIONES', 'APTO CON LIMITACIONES', 'border-orange-400 bg-orange-50 text-orange-800 dark:bg-orange-950/50 dark:text-orange-200'],
                  ['NO_APTO', 'NO APTO', 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'],
                ] as const
              ).map(([val, label, activeCls]) => {
                const selected = draft.aptitud === val;
                return (
                  <button
                    key={val}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => patch('aptitud', selected ? '' : val)}
                    className={`px-3 py-2.5 rounded-xl border-2 text-xs font-extrabold transition-all ${
                      selected
                        ? activeCls
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    {selected ? `✓ ${label}` : label}
                  </button>
                );
              })}
            </div>
            <div>
              <label className={LABEL_CLS}>Observaciones de Aptitud / Limitaciones</label>
              <textarea
                rows={2}
                className={INPUT_CLS}
                disabled={!canEdit}
                value={draft.aptitudObs || ''}
                onChange={(e) => patch('aptitudObs', e.target.value)}
              />
            </div>
          </SectionCard>

          {/* M */}
          <SectionCard
            code="M"
            title="Recomendaciones y/o Tratamiento"
            subtitle="Escribe libremente o haz clic en las opciones preguardadas para insertarlas"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {recPresets.map((rp) => (
                  <div
                    key={rp.id}
                    className="inline-flex items-center rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 overflow-hidden"
                  >
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleInsertRecPreset(rp)}
                      title={rp.text}
                      className="px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50"
                    >
                      + {rp.label}
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        title={`Eliminar opción ${rp.label}`}
                        onClick={() => handleDeleteRecPreset(rp.id)}
                        className="px-1.5 py-1 text-emerald-600/60 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 border-l border-emerald-200/70 dark:border-emerald-800"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewRecForm((v) => !v);
                      if (!showNewRecForm && !newRecText && draft.recomendaciones?.trim()) {
                        setNewRecText(draft.recomendaciones.trim());
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3 h-3" /> Nueva opción
                  </button>
                )}
              </div>

              {showNewRecForm && canEdit && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newRecLabel}
                      onChange={(e) => setNewRecLabel(e.target.value)}
                      placeholder="Nombre corto (ej. Audiometría)"
                      className={INPUT_CLS}
                    />
                    <input
                      type="text"
                      value={newRecText}
                      onChange={(e) => setNewRecText(e.target.value)}
                      placeholder="Texto completo de la recomendación..."
                      className={`${INPUT_CLS} sm:col-span-2`}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewRecForm(false)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRecPreset}
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold"
                    >
                      Guardar opción
                    </button>
                  </div>
                </div>
              )}

              <textarea
                rows={4}
                className={INPUT_CLS}
                disabled={!canEdit}
                placeholder="Escribe recomendaciones o tratamiento, o haz clic en las opciones preguardadas arriba..."
                value={draft.recomendaciones || ''}
                onChange={(e) => patch('recomendaciones', e.target.value)}
              />
            </div>
          </SectionCard>

          {/* N */}
          <SectionCard code="N" title="Retiro (Evaluación)">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Se realiza la evaluación</label>
                <div className="flex gap-2">
                  {(['SI', 'NO', 'NA'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => patch('retiroRealiza', opt)}
                      className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold ${
                        draft.retiroRealiza === opt
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt === 'NA' ? 'N/A' : opt}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={LABEL_CLS}>La condición de salud está relacionada con el trabajo</label>
                <div className="flex gap-2">
                  {(['SI', 'NO', 'NA'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => patch('retiroRelacionada', opt)}
                      className={`px-3.5 py-1.5 rounded-lg border text-xs font-bold ${
                        draft.retiroRelacionada === opt
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt === 'NA' ? 'N/A' : opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Observación (Retiro)</label>
              <textarea
                rows={2}
                className={INPUT_CLS}
                disabled={!canEdit}
                value={draft.retiroObs || ''}
                onChange={(e) => patch('retiroObs', e.target.value)}
              />
            </div>
          </SectionCard>

          {/* O */}
          <SectionCard code="O" title="Datos del Profesional">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Nombres y Apellidos del Profesional</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  placeholder="Ej. DR. ANDRES JESUS RIVERO NARANJO"
                  value={draft.medicoNombre || ''}
                  onChange={(e) => patch('medicoNombre', e.target.value)}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Código Médico</label>
                <input
                  className={INPUT_CLS}
                  disabled={!canEdit}
                  placeholder="Ej. 1758472334"
                  value={draft.medicoCodigo || ''}
                  onChange={(e) => patch('medicoCodigo', e.target.value)}
                />
              </div>
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
