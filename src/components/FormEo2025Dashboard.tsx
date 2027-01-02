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
  getFormEoYear,
  getWorkerFormEoForYear,
  getWorkerFormEoYears,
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
import { splitSpanishFullName } from '../utils/aptitudCertificado';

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

const PAPER_CELL_INPUT =
  'w-full bg-transparent text-slate-900 dark:text-slate-100 text-[11px] font-medium text-center px-1.5 py-1 focus:outline-none focus:bg-indigo-50/50 dark:focus:bg-indigo-950/30 disabled:opacity-60';

const PAPER_CELL_INPUT_LEFT =
  'w-full bg-transparent text-slate-900 dark:text-slate-100 text-[11px] font-medium text-left px-2 py-1 focus:outline-none focus:bg-indigo-50/50 dark:focus:bg-indigo-950/30 disabled:opacity-60';

const PAPER_SEC_BAR =
  'bg-[#CCCCFF] dark:bg-indigo-950/70 border-b border-slate-800 dark:border-slate-500 px-2.5 py-1 font-extrabold text-[11px] tracking-wide text-slate-900 dark:text-indigo-100';

const PAPER_GREEN = 'bg-[#CCFFCC] dark:bg-emerald-950/60';
const PAPER_CYAN = 'bg-[#CCFFFF] dark:bg-cyan-950/50';
const PAPER_BLOCK = 'border-2 border-slate-800 dark:border-slate-500';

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

  // Gestión por años (una hoja/3 páginas por año en Excel; elegir año para PDF)
  const currentSystemYear = String(new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState<string>(currentSystemYear);
  const [pdfYear, setPdfYear] = useState<string>(currentSystemYear);
  const [extraYears, setExtraYears] = useState<string[]>([]);
  const [showAddYear, setShowAddYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState(currentSystemYear);

  // Datos demográficos del trabajador editables desde Sección A (se guardan en WorkerProfile)
  const [workerSexo, setWorkerSexo] = useState<'M' | 'F' | ''>('');
  const [workerBirthDate, setWorkerBirthDate] = useState('');
  const [workerBloodType, setWorkerBloodType] = useState('');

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

  // Load draft & demographics when switching worker
  const lastLoadedWorkerIdRef = useRef<string>('');
  useEffect(() => {
    if (!selectedWorker) return;
    if (lastLoadedWorkerIdRef.current === selectedWorker.workerId) return;
    lastLoadedWorkerIdRef.current = selectedWorker.workerId;
    const savedYears = getWorkerFormEoYears(selectedWorker);
    const defaultYr = savedYears.includes(currentSystemYear)
      ? currentSystemYear
      : savedYears[0] || currentSystemYear;
    const base =
      getWorkerFormEoForYear(selectedWorker, defaultYr) ||
      selectedWorker.formEo2025 ||
      buildInitialFormEo2025Data(selectedWorker, consolidated);
    setSelectedYear(defaultYr);
    setPdfYear(defaultYr);
    setExtraYears([]);
    setShowAddYear(false);
    setWorkerSexo(selectedWorker.sexo || '');
    setWorkerBirthDate(selectedWorker.birthDate || '');
    setWorkerBloodType(selectedWorker.bloodType || '');
    setDraft(normalizeDraft(base));
    setIsDirty(false);
  }, [selectedWorker, consolidated, currentSystemYear]);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>([currentSystemYear, selectedYear, ...extraYears]);
    if (selectedWorker) {
      getWorkerFormEoYears(selectedWorker).forEach((y) => yrs.add(y));
    }
    return Array.from(yrs)
      .filter((y) => /^\d{4}$/.test(y))
      .sort((a, b) => b.localeCompare(a));
  }, [selectedWorker, currentSystemYear, selectedYear, extraYears]);

  const handleSelectYear = (nextYr: string) => {
    if (!selectedWorker || !/^\d{4}$/.test(nextYr)) return;
    setSelectedYear(nextYr);
    setPdfYear(nextYr);
    const existing = getWorkerFormEoForYear(selectedWorker, nextYr);
    if (existing) {
      setDraft(normalizeDraft(existing));
      setIsDirty(false);
    } else {
      const fresh = buildInitialFormEo2025Data(selectedWorker, consolidated);
      fresh.fechaAtencion = `${nextYr}-01-01`;
      setDraft(normalizeDraft(fresh));
      setIsDirty(true);
    }
  };

  const handleAddYear = () => {
    const clean = newYearInput.trim();
    if (!/^\d{4}$/.test(clean)) {
      onNotify?.('Ingresa un año válido de 4 dígitos (ej. 2027).', 'error');
      return;
    }
    setExtraYears((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setShowAddYear(false);
    handleSelectYear(clean);
  };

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

  const buildWorkerWithDraft = (targetPdfYear?: string): WorkerProfile | null => {
    if (!selectedWorker) return null;
    const resolvedBirth = workerBirthDate.trim();
    const resolvedAge =
      calculateAgeFromBirthDate(resolvedBirth) || selectedWorker.workerAge || '';
    const activeDraftClean: FormEo2025Data = {
      ...draft,
      imc: draft.imc || computeImcSafe(draft.peso, draft.talla),
    };
    const mergedByYear: Record<string, FormEo2025Data> = {
      ...(selectedWorker.formEo2025ByYear || {}),
    };
    if (selectedWorker.formEo2025) {
      const legacyYr = getFormEoYear(selectedWorker.formEo2025);
      if (!mergedByYear[legacyYr]) mergedByYear[legacyYr] = selectedWorker.formEo2025;
    }
    mergedByYear[selectedYear] = activeDraftClean;

    const chosenYear = targetPdfYear || selectedYear;
    const chosenData = mergedByYear[chosenYear] || activeDraftClean;

    return {
      ...selectedWorker,
      sexo: workerSexo,
      birthDate: resolvedBirth,
      bloodType: workerBloodType.trim(),
      workerAge: resolvedAge,
      formEo2025: chosenData,
      formEo2025ByYear: mergedByYear,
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

      const resolvedBirth = workerBirthDate.trim();
      const resolvedAge =
        calculateAgeFromBirthDate(resolvedBirth) || selectedWorker.workerAge || '';
      const cleanData: FormEo2025Data = {
        ...draft,
        imc: draft.imc || computeImcSafe(draft.peso, draft.talla),
        updatedAt: new Date().toISOString(),
      };
      const nextByYear: Record<string, FormEo2025Data> = {
        ...(selectedWorker.formEo2025ByYear || {}),
      };
      if (selectedWorker.formEo2025) {
        const legacyYr = getFormEoYear(selectedWorker.formEo2025);
        if (!nextByYear[legacyYr]) nextByYear[legacyYr] = selectedWorker.formEo2025;
      }
      nextByYear[selectedYear] = cleanData;
      const latestYr = Object.keys(nextByYear).sort((a, b) => b.localeCompare(a))[0];

      const updatedWorker: WorkerProfile = {
        ...selectedWorker,
        sexo: workerSexo,
        birthDate: resolvedBirth,
        bloodType: workerBloodType.trim(),
        workerAge: resolvedAge,
        formEo2025: nextByYear[latestYr] || cleanData,
        formEo2025ByYear: nextByYear,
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
    const workerPayload = buildWorkerWithDraft(pdfYear);
    if (!workerPayload) return;
    setExportingPdf(true);
    try {
      const pdfOpts = {
        ...filenameOpts,
        extraSuffix: [filenameOpts.extraSuffix, pdfYear].filter(Boolean).join('_'),
      };
      await generateFormEo2025Pdf(workerPayload, consolidated, pdfOpts);
      onNotify?.(`PDF ${pdfYear} generado correctamente.`, 'success');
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
      const yrCount = Object.keys(workerPayload.formEo2025ByYear || {}).length || 1;
      onNotify?.(
        `Excel generado (${yrCount} ${yrCount === 1 ? 'año' : 'años'} en un solo archivo): ${previewExcelName}`,
        'success'
      );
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
    calculateAgeFromBirthDate(workerBirthDate || selectedWorker.birthDate) ||
    selectedWorker.workerAge ||
    '';
  const hasSavedEo = Boolean(
    getWorkerFormEoForYear(selectedWorker, selectedYear)?.updatedAt ||
      selectedWorker.formEo2025?.updatedAt
  );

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
            {/* Selector de Año F.E.M.O. */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-2 py-1">
              <span className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                Año:
              </span>
              <select
                value={selectedYear}
                onChange={(e) => handleSelectYear(e.target.value)}
                className="bg-transparent text-xs font-extrabold text-indigo-800 dark:text-indigo-200 focus:outline-none cursor-pointer"
                title="Seleccionar año del F.E.M.O."
              >
                {availableYears.map((yr) => {
                  const hasYr = Boolean(getWorkerFormEoForYear(selectedWorker, yr)?.updatedAt);
                  return (
                    <option key={yr} value={yr}>
                      {yr} {hasYr ? '●' : ''}
                    </option>
                  );
                })}
              </select>
              {canEdit &&
                (showAddYear ? (
                  <div className="inline-flex items-center gap-1 pl-1 border-l border-indigo-200 dark:border-indigo-800">
                    <input
                      type="text"
                      maxLength={4}
                      value={newYearInput}
                      onChange={(e) => setNewYearInput(e.target.value.replace(/\D/g, ''))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddYear();
                        if (e.key === 'Escape') setShowAddYear(false);
                      }}
                      placeholder="2027"
                      className="w-12 px-1 py-0.5 text-[11px] font-bold rounded bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-center"
                    />
                    <button
                      type="button"
                      onClick={handleAddYear}
                      className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setNewYearInput(String(Number(availableYears[0] || currentSystemYear) + 1));
                      setShowAddYear(true);
                    }}
                    title="Crear F.E.M.O. para otro año"
                    className="ml-0.5 p-0.5 rounded hover:bg-indigo-200/70 dark:hover:bg-indigo-900 text-indigo-700 dark:text-indigo-300 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                ))}
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={!canEdit || saving || !onUpdateWorker}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50 transition-colors shadow-sm"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Guardando...' : `Guardar ${selectedYear}`}
            </button>
            <div className="inline-flex items-center rounded-xl overflow-hidden shadow-sm bg-rose-600">
              {availableYears.length > 1 && (
                <select
                  value={pdfYear}
                  onChange={(e) => setPdfYear(e.target.value)}
                  aria-label="Año para PDF"
                  title="Elegir año del PDF a generar"
                  className="bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold px-2 py-2 focus:outline-none cursor-pointer border-r border-rose-500"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={exportingPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingPdf ? 'Generando...' : `PDF ${pdfYear}`}
              </button>
            </div>
            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={exportingExcel}
              title="Genera un solo archivo Excel con las hojas de todos los años guardados"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50 transition-colors shadow-sm cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exportingExcel ? 'Generando...' : availableYears.length > 1 ? `Excel (${availableYears.length} años)` : 'Excel'}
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

      {/* ===================== PÁGINA 1: SECCIONES A–F (FORMATO OFICIAL) ===================== */}
      {showP1 && (() => {
        const nameParts = splitSpanishFullName(selectedWorker.workerName);
        const sexoUpper = (workerSexo || '').toUpperCase();
        const isMale = sexoUpper === 'M';
        const isFemale = sexoUpper === 'F';
        const regionByNum = new Map(FORM_EO_PHYSICAL_REGIONS.map((r) => [r.num, r]));
        const renderRegionGroup = (num: string, compact = false) => {
          const region = regionByNum.get(num);
          if (!region) return null;
          return (
            <div key={num} className="flex border-b border-slate-700 dark:border-slate-600 last:border-b-0">
              <div
                className={`w-6 shrink-0 ${PAPER_CYAN} border-r border-slate-600 flex items-center justify-center text-[9px] font-bold text-slate-900 dark:text-cyan-100`}
                style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
              >
                {region.title}
              </div>
              <div className="flex-1 divide-y divide-slate-400/70 dark:divide-slate-700">
                {region.items.map((item) => {
                  const marked = Boolean(draft.examenFisicoMarks?.[item.key]);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => togglePhysicalMark(item.key)}
                      className={`w-full flex items-stretch text-left transition-colors cursor-pointer disabled:cursor-default ${
                        compact ? 'min-h-[24px]' : 'min-h-[22px]'
                      } ${
                        marked
                          ? 'bg-rose-50 dark:bg-rose-950/40'
                          : `${PAPER_CYAN} hover:bg-cyan-100 dark:hover:bg-cyan-900/50`
                      }`}
                    >
                      <span className="flex-1 px-1.5 py-0.5 text-[10px] leading-tight flex items-center text-slate-900 dark:text-cyan-100">
                        {item.label}
                      </span>
                      <span
                        className={`w-6 shrink-0 border-l border-slate-600 bg-white dark:bg-slate-950 flex items-center justify-center font-black text-[10px] ${
                          marked ? 'text-rose-600 dark:text-rose-400' : 'text-transparent'
                        }`}
                      >
                        X
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        };

        return (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-sm p-3 sm:p-5 overflow-x-auto">
            <div className="min-w-[840px] max-w-[1000px] mx-auto space-y-2.5 text-slate-900 dark:text-slate-100">
              {/* Título principal */}
              <div className={`${PAPER_BLOCK} ${PAPER_SEC_BAR} text-center py-1.5 text-xs sm:text-sm font-extrabold border-b-2`}>
                FORMULARIO DE EVALUACIÓN MÉDICA OCUPACIONAL
              </div>

              {/* A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO */}
              <div className={PAPER_BLOCK}>
                <div className={PAPER_SEC_BAR}>A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO</div>
                {/* Fila 1: Empresa / RUC / CIIU / Establecimiento / HC / Archivo */}
                <div className="grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
                  <div className="col-span-3 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center`}>
                      INSTITUCIÓN DEL SISTEMA
                    </div>
                    <input className={`${PAPER_CELL_INPUT} uppercase`} disabled={!canEdit} value={draft.empresa || ''} onChange={(e) => patch('empresa', e.target.value)} />
                  </div>
                  <div className="col-span-2 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center`}>
                      RUC
                    </div>
                    <input className={PAPER_CELL_INPUT} disabled={!canEdit} value={draft.ruc || ''} onChange={(e) => patch('ruc', e.target.value)} />
                  </div>
                  <div className="col-span-1 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center`}>
                      CIIU
                    </div>
                    <input className={PAPER_CELL_INPUT} disabled={!canEdit} value={draft.ciiu || ''} onChange={(e) => patch('ciiu', e.target.value)} />
                  </div>
                  <div className="col-span-3 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center leading-tight`}>
                      ESTABLECIMIENTO /CENTRO DE TRABAJO
                    </div>
                    <input className={`${PAPER_CELL_INPUT} uppercase`} disabled={!canEdit} value={draft.establecimiento || ''} onChange={(e) => patch('establecimiento', e.target.value)} />
                  </div>
                  <div className="col-span-2 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center leading-tight`}>
                      NÚMERO DE HISTORIA CLÍNICA
                    </div>
                    <input className={PAPER_CELL_INPUT} disabled={!canEdit} value={draft.historiaClinica || ''} onChange={(e) => patch('historiaClinica', e.target.value)} />
                  </div>
                  <div className="col-span-1 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-0.5 py-1 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center leading-tight`}>
                      NÚMERO DE ARCHIVO
                    </div>
                    <input className={PAPER_CELL_INPUT} disabled={!canEdit} value={draft.numeroArchivo || ''} onChange={(e) => patch('numeroArchivo', e.target.value)} />
                  </div>
                </div>

                {/* Fila 2: Apellidos y Nombres (desde ficha del trabajador) */}
                <div className="grid grid-cols-4 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
                  {[
                    ['PRIMER APELLIDO', nameParts.primerApellido],
                    ['SEGUNDO APELLIDO', nameParts.segundoApellido],
                    ['PRIMER NOMBRE', nameParts.primerNombre],
                    ['SEGUNDO NOMBRE', nameParts.segundoNombre],
                  ].map(([lbl, val]) => (
                    <div key={lbl} className="flex flex-col">
                      <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[9.5px] font-semibold text-center`}>
                        {lbl}
                      </div>
                      <div className="px-2 py-1 text-[10px] font-semibold text-center uppercase min-h-[22px] flex items-center justify-center">
                        {val || '—'}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Fila 3: Atención prioritaria / Sexo / Fecha nacimiento / Edad / Grupo sanguíneo / Lateralidad */}
                <div className="grid grid-cols-12 divide-x divide-slate-700 dark:divide-slate-600">
                  <div className="col-span-5 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-0.5 text-[9.5px] font-semibold text-center`}>
                      ATENCIÓN PRIORITARIA
                    </div>
                    <div className="grid grid-cols-5 divide-x divide-slate-600 flex-1">
                      {(
                        [
                          ['priEmbarazada', 'Embarazada'],
                          ['priDiscapacidad', 'Discapacidad'],
                          ['priCatastrofica', 'E. Catastrófica'],
                          ['priLactancia', 'Lactancia'],
                          ['priAdultoMayor', 'Adulto Mayor'],
                        ] as const
                      ).map(([key, label]) => {
                        const checked = Boolean(draft[key]);
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => patch(key, !checked)}
                            className="flex flex-col items-center justify-between cursor-pointer disabled:cursor-default"
                          >
                            <span className={`${PAPER_GREEN} w-full border-b border-slate-600 px-0.5 py-0.5 text-[10px] font-semibold text-center leading-tight min-h-[22px] flex items-center justify-center`}>
                              {label}
                            </span>
                            <span className={`w-full py-1 text-xs font-black text-center ${checked ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-slate-200' : ''}`}>
                              {checked ? 'X' : '\u00A0'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="col-span-1 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-0.5 text-[9.5px] font-semibold text-center`}>
                      SEXO
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-slate-600 flex-1 text-center text-[9.5px]">
                      <button
                        type="button"
                        disabled={!canEdit}
                        title="Hombre (Masculino) — se guardará en la ficha del trabajador"
                        onClick={() => {
                          setWorkerSexo(sexoUpper === 'M' ? '' : 'M');
                          setIsDirty(true);
                        }}
                        className="flex flex-col cursor-pointer disabled:cursor-default"
                      >
                        <span className={`${PAPER_GREEN} border-b border-slate-600 py-0.5 font-semibold`}>H</span>
                        <span className={`flex-1 flex items-center justify-center font-black text-[10px] py-1 ${sexoUpper === 'M' ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-slate-200' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                          {sexoUpper === 'M' ? 'X' : '\u00A0'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit}
                        title="Mujer (Femenino) — se guardará en la ficha del trabajador"
                        onClick={() => {
                          setWorkerSexo(sexoUpper === 'F' ? '' : 'F');
                          setIsDirty(true);
                        }}
                        className="flex flex-col cursor-pointer disabled:cursor-default"
                      >
                        <span className={`${PAPER_GREEN} border-b border-slate-600 py-0.5 font-semibold`}>M</span>
                        <span className={`flex-1 flex items-center justify-center font-black text-[10px] py-1 ${sexoUpper === 'F' ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-slate-200' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                          {sexoUpper === 'F' ? 'X' : '\u00A0'}
                        </span>
                      </button>
                    </div>
                  </div>
                  <div className="col-span-2 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-0.5 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center`}>
                      FECHA DE NACIMIENTO
                    </div>
                    <input
                      type="date"
                      disabled={!canEdit}
                      value={workerBirthDate ? workerBirthDate.slice(0, 10) : ''}
                      onChange={(e) => {
                        setWorkerBirthDate(e.target.value);
                        setIsDirty(true);
                      }}
                      title="Fecha de nacimiento — se guardará en la ficha del trabajador"
                      className={`${PAPER_CELL_INPUT} flex-1 tabular-nums text-[10px]`}
                    />
                  </div>
                  <div className="col-span-1 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-0.5 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center`}>
                      EDAD
                    </div>
                    <div className="flex-1 flex items-center justify-center text-[10px] font-bold tabular-nums">
                      {workerAge || '—'}
                    </div>
                  </div>
                  <div className="col-span-1 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-0.5 py-0.5 text-[10px] font-bold text-center min-h-[22px] flex items-center justify-center leading-tight`}>
                      GRUPO SANGUÍNEO
                    </div>
                    <select
                      disabled={!canEdit}
                      value={workerBloodType}
                      onChange={(e) => {
                        setWorkerBloodType(e.target.value);
                        setIsDirty(true);
                      }}
                      title="Grupo sanguíneo — se guardará en la ficha del trabajador"
                      className={`${PAPER_CELL_INPUT} flex-1 text-[10px] font-bold cursor-pointer`}
                    >
                      <option value="">—</option>
                      {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                      {workerBloodType &&
                        !['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].includes(
                          workerBloodType
                        ) && <option value={workerBloodType}>{workerBloodType}</option>}
                    </select>
                  </div>
                  <div className="col-span-2 flex flex-col">
                    <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-0.5 text-[9.5px] font-semibold text-center min-h-[22px] flex items-center justify-center`}>
                      LATERALIDAD
                    </div>
                    <input
                      className={`${PAPER_CELL_INPUT} flex-1 uppercase`}
                      disabled={!canEdit}
                      placeholder="Diestro / Zurdo"
                      value={draft.lateralidad || ''}
                      onChange={(e) => patch('lateralidad', e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* B. MOTIVO DE CONSULTA */}
              <div className={PAPER_BLOCK}>
                <div className={PAPER_SEC_BAR}>B. MOTIVO DE CONSULTA</div>
                <div className="grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
                  <div className={`col-span-2 ${PAPER_GREEN} px-1.5 py-1 text-[9.5px] font-bold flex items-center`}>
                    Puesto de Trabajo CIUO
                  </div>
                  <div className="col-span-4">
                    <input className={`${PAPER_CELL_INPUT_LEFT} uppercase`} disabled={!canEdit} value={draft.puestoCiuo || ''} onChange={(e) => patch('puestoCiuo', e.target.value)} />
                  </div>
                  <div className={`col-span-3 ${PAPER_GREEN} px-1.5 py-1 text-[9.5px] font-bold flex items-center justify-center text-center`}>
                    Fecha de Atención aaaa/mm/dd
                  </div>
                  <div className="col-span-3">
                    <input className={PAPER_CELL_INPUT} disabled={!canEdit} placeholder="aaaa/mm/dd" value={draft.fechaAtencion || ''} onChange={(e) => patch('fechaAtencion', e.target.value)} />
                  </div>
                </div>
                <div className="grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
                  <div className="col-span-4 grid grid-cols-12 divide-x divide-slate-600">
                    <div className={`col-span-7 ${PAPER_GREEN} px-1.5 py-1 text-[9.5px] font-bold flex items-center leading-tight`}>
                      Fecha de Ingreso al trabajo aaaa/mm/dd
                    </div>
                    <input className={`${PAPER_CELL_INPUT} col-span-5`} disabled={!canEdit} placeholder="aaaa/mm/dd" value={draft.fechaIngreso || ''} onChange={(e) => patch('fechaIngreso', e.target.value)} />
                  </div>
                  <div className="col-span-4 grid grid-cols-12 divide-x divide-slate-600">
                    <div className={`col-span-7 ${PAPER_GREEN} px-1.5 py-1 text-[9.5px] font-bold flex items-center leading-tight`}>
                      Fecha de Reintegro aaaa/mm/dd
                    </div>
                    <input className={`${PAPER_CELL_INPUT} col-span-5`} disabled={!canEdit} placeholder="aaaa/mm/dd" value={draft.fechaReintegro || ''} onChange={(e) => patch('fechaReintegro', e.target.value)} />
                  </div>
                  <div className="col-span-4 grid grid-cols-12 divide-x divide-slate-600">
                    <div className={`col-span-7 ${PAPER_GREEN} px-1.5 py-1 text-[9.5px] font-bold flex items-center leading-tight`}>
                      Fecha del Último día laboral/salida aaaa/mm/dd
                    </div>
                    <input className={`${PAPER_CELL_INPUT} col-span-5`} disabled={!canEdit} placeholder="aaaa/mm/dd" value={draft.fechaRetiro || ''} onChange={(e) => patch('fechaRetiro', e.target.value)} />
                  </div>
                </div>
                <div className="grid grid-cols-4 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
                  {(
                    [
                      ['INGRESO', 'INGRESO'],
                      ['PERIODICO', 'PERIÓDICO'],
                      ['REINTEGRO', 'REINTEGRO'],
                      ['RETIRO', 'RETIRO'],
                    ] as const
                  ).map(([val, label]) => {
                    const active = draft.motivoTipo === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => patch('motivoTipo', active ? '' : val)}
                        className="flex items-stretch cursor-pointer disabled:cursor-default"
                      >
                        <span className={`flex-1 ${PAPER_GREEN} px-2 py-1 text-[10px] font-bold flex items-center justify-center border-r border-slate-700 dark:border-slate-600`}>
                          {label}
                        </span>
                        <span className={`w-10 flex items-center justify-center font-black text-xs ${active ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-slate-200' : ''}`}>
                          {active ? 'X' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-start gap-2 px-2 py-1">
                  <span className="text-[10px] font-bold pt-1 shrink-0">Observación:</span>
                  <input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={draft.motivoObs || ''} onChange={(e) => patch('motivoObs', e.target.value)} />
                </div>
              </div>

              {/* C. ANTECEDENTES PERSONALES */}
              <div className={PAPER_BLOCK}>
                <div className={PAPER_SEC_BAR}>C. ANTECEDENTES PERSONALES</div>
                <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-2 py-0.5 text-[9.5px] font-bold`}>
                  ANTECEDENTES CLÍNICOS Y QUIRÚRGICOS
                </div>
                <textarea rows={2} className={`${PAPER_CELL_INPUT_LEFT} border-b border-slate-700 dark:border-slate-600 resize-y`} disabled={!canEdit} value={draft.antClinicos || ''} onChange={(e) => patch('antClinicos', e.target.value)} />

                <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-2 py-0.5 text-[9.5px] font-bold`}>
                  ANTECEDENTES FAMILIARES
                </div>
                <textarea rows={2} className={`${PAPER_CELL_INPUT_LEFT} border-b border-slate-700 dark:border-slate-600 resize-y`} disabled={!canEdit} value={draft.antFamiliares || ''} onChange={(e) => patch('antFamiliares', e.target.value)} />

                {/* Condición especial: transfusiones / tratamiento hormonal */}
                <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-2 py-0.5 text-[9.5px] font-semibold`}>
                  Condición especial para las atenciones de urgencia, emergencia y tratamiento médico (referido por el paciente).
                </div>
                <div className="grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600 text-[10px]">
                  <div className={`col-span-3 ${PAPER_GREEN} px-2 py-1 font-semibold flex items-center`}>
                    En caso de requerir transfusiones autoriza :
                  </div>
                  <div className="col-span-2 grid grid-cols-2 divide-x divide-slate-600">
                    {(['SI', 'NO'] as const).map((opt) => {
                      const active = draft.transfusionesAutoriza === opt;
                      return (
                        <button key={opt} type="button" disabled={!canEdit} onClick={() => patch('transfusionesAutoriza', active ? '' : opt)} className="flex flex-col items-center cursor-pointer disabled:cursor-default">
                          <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-[9.5px] font-semibold text-center py-0.5`}>{opt}</span>
                          <span className="font-black py-0.5">{active ? 'X' : '\u00A0'}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className={`col-span-3 ${PAPER_GREEN} px-2 py-1 font-semibold flex items-center`}>
                    Se encuentra bajo algún tratamiento hormonal
                  </div>
                  <div className="col-span-4 grid grid-cols-12 divide-x divide-slate-600">
                    <button type="button" disabled={!canEdit} onClick={() => patch('tratamientoHormonal', draft.tratamientoHormonal === 'SI' ? '' : 'SI')} className="col-span-2 flex flex-col items-center cursor-pointer disabled:cursor-default">
                      <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-[9.5px] font-semibold text-center py-0.5`}>SI</span>
                      <span className="font-black py-0.5">{draft.tratamientoHormonal === 'SI' ? 'X' : '\u00A0'}</span>
                    </button>
                    <div className="col-span-8 flex flex-col">
                      <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-[10px] font-bold text-center py-0.5`}>¿CUÁL DESCRIBIR?</span>
                      <input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit || draft.tratamientoHormonal !== 'SI'} value={draft.tratamientoHormonalCual || ''} onChange={(e) => patch('tratamientoHormonalCual', e.target.value)} />
                    </div>
                    <button type="button" disabled={!canEdit} onClick={() => patch('tratamientoHormonal', draft.tratamientoHormonal === 'NO' ? '' : 'NO')} className="col-span-2 flex flex-col items-center cursor-pointer disabled:cursor-default">
                      <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-[9.5px] font-semibold text-center py-0.5`}>NO</span>
                      <span className="font-black py-0.5">{draft.tratamientoHormonal === 'NO' ? 'X' : '\u00A0'}</span>
                    </button>
                  </div>
                </div>

                {/* Antecedentes Gineco-obstétricos */}
                <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-2 py-0.5 text-[9.5px] font-bold flex items-center justify-between`}>
                  <span>ANTECEDENTES GINECO OBSTÉTRICOS</span>
                  {isMale && (
                    <span className="text-[9.5px] font-extrabold text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/70 px-1.5 rounded border border-slate-400">
                      N/A
                    </span>
                  )}
                </div>
                <div className={`grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600 ${isMale ? 'opacity-65 bg-slate-100/80 dark:bg-slate-800/40' : ''}`}>
                  <div className="col-span-4 flex flex-col">
                    <span className={`${PAPER_GREEN} border-b border-slate-600 px-1 py-0.5 text-[10px] font-bold text-center`}>FECHA DE LA ÚLTIMA MENSTRUACIÓN (aaaa/mm/dd)</span>
                    <input className={PAPER_CELL_INPUT} disabled={!canEdit || isMale} value={isMale ? 'N/A' : draft.gineco?.fum || ''} onChange={(e) => patchGineco('fum', e.target.value)} />
                  </div>
                  {(
                    [
                      ['gestas', 'GESTAS'],
                      ['partos', 'PARTOS'],
                      ['cesareas', 'CESÁREAS'],
                      ['abortos', 'ABORTOS'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <div key={k} className="col-span-1 flex flex-col">
                      <span className={`${PAPER_GREEN} border-b border-slate-600 px-0.5 py-0.5 text-[10px] font-bold text-center`}>{lbl}</span>
                      <input className={PAPER_CELL_INPUT} disabled={!canEdit || isMale} value={isMale ? 'N/A' : draft.gineco?.[k] || ''} onChange={(e) => patchGineco(k, e.target.value)} />
                    </div>
                  ))}
                  <div className="col-span-4 flex flex-col">
                    <span className={`${PAPER_GREEN} border-b border-slate-600 px-1 py-0.5 text-[10px] font-bold text-center`}>MÉTODO DE PLANIFICACIÓN FAMILIAR</span>
                    <div className="grid grid-cols-12 divide-x divide-slate-600 flex-1 text-[10px]">
                      <button type="button" disabled={!canEdit || isMale} onClick={() => patchGineco('mpfSi', !draft.gineco?.mpfSi)} className="col-span-2 flex flex-col items-center cursor-pointer disabled:cursor-default">
                        <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-center font-bold`}>SI</span>
                        <span className="font-black text-[10px]">{!isMale && draft.gineco?.mpfSi ? 'X' : '\u00A0'}</span>
                      </button>
                      <div className="col-span-5 flex flex-col">
                        <span className={`${PAPER_GREEN} border-b border-slate-600 text-center font-bold`}>¿CUÁL?</span>
                        <input className={PAPER_CELL_INPUT} disabled={!canEdit || isMale} value={isMale ? 'N/A' : draft.gineco?.mpfCual || ''} onChange={(e) => patchGineco('mpfCual', e.target.value)} />
                      </div>
                      <button type="button" disabled={!canEdit || isMale} onClick={() => patchGineco('mpfNo', !draft.gineco?.mpfNo)} className="col-span-2 flex flex-col items-center cursor-pointer disabled:cursor-default">
                        <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-center font-bold`}>NO</span>
                        <span className="font-black text-[10px]">{!isMale && draft.gineco?.mpfNo ? 'X' : '\u00A0'}</span>
                      </button>
                      <button type="button" disabled={!canEdit || isMale} onClick={() => patchGineco('mpfNoResponde', !draft.gineco?.mpfNoResponde)} className="col-span-3 flex flex-col items-center cursor-pointer disabled:cursor-default">
                        <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-center font-bold leading-none py-0.5`}>NO RESP.</span>
                        <span className="font-black text-[10px]">{!isMale && draft.gineco?.mpfNoResponde ? 'X' : '\u00A0'}</span>
                      </button>
                    </div>
                  </div>
                </div>
                <div className={`grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-600 text-[9.5px] ${isMale ? 'opacity-65 bg-slate-100/80 dark:bg-slate-800/40' : ''}`}>
                  <div className={`col-span-4 ${PAPER_GREEN} px-1.5 py-0.5 font-bold text-center`}>EXÁMENES REALIZADOS ¿CUÁL?</div>
                  <div className={`col-span-2 ${PAPER_GREEN} px-1.5 py-0.5 font-bold text-center`}>TIEMPO (años)</div>
                  <div className={`col-span-6 ${PAPER_GREEN} px-1.5 py-0.5 font-bold text-center`}>RESULTADO (previa autorización del titular)</div>
                  <input className={`${PAPER_CELL_INPUT_LEFT} col-span-4 border-t border-slate-600`} disabled={!canEdit || isMale} placeholder="Examen 1" value={isMale ? 'N/A' : draft.gineco?.examen1 || ''} onChange={(e) => patchGineco('examen1', e.target.value)} />
                  <input className={`${PAPER_CELL_INPUT} col-span-2 border-t border-slate-600`} disabled={!canEdit || isMale} value={isMale ? 'N/A' : draft.gineco?.examen1Tiempo || ''} onChange={(e) => patchGineco('examen1Tiempo', e.target.value)} />
                  <input className={`${PAPER_CELL_INPUT_LEFT} col-span-6 border-t border-slate-600`} disabled={!canEdit || isMale} value={isMale ? 'N/A' : draft.gineco?.examen1Resultado || ''} onChange={(e) => patchGineco('examen1Resultado', e.target.value)} />
                  <input className={`${PAPER_CELL_INPUT_LEFT} col-span-4 border-t border-slate-600`} disabled={!canEdit || isMale} placeholder="Examen 2" value={isMale ? '' : draft.gineco?.examen2 || ''} onChange={(e) => patchGineco('examen2', e.target.value)} />
                  <input className={`${PAPER_CELL_INPUT} col-span-2 border-t border-slate-600`} disabled={!canEdit || isMale} value={isMale ? '' : draft.gineco?.examen2Tiempo || ''} onChange={(e) => patchGineco('examen2Tiempo', e.target.value)} />
                  <input className={`${PAPER_CELL_INPUT_LEFT} col-span-6 border-t border-slate-600`} disabled={!canEdit || isMale} value={isMale ? '' : draft.gineco?.examen2Resultado || ''} onChange={(e) => patchGineco('examen2Resultado', e.target.value)} />
                </div>

                {/* Antecedentes Reproductivos Masculinos */}
                <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-2 py-0.5 text-[9.5px] font-bold flex items-center justify-between`}>
                  <span>ANTECEDENTES REPRODUCTIVOS MASCULINOS</span>
                  {isFemale && (
                    <span className="text-[9.5px] font-extrabold text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900/70 px-1.5 rounded border border-slate-400">
                      N/A
                    </span>
                  )}
                </div>
                <div className={`grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-600 text-[9.5px] ${isFemale ? 'opacity-65 bg-slate-100/80 dark:bg-slate-800/40' : ''}`}>
                  <div className={`col-span-3 ${PAPER_GREEN} px-1 py-1 font-bold text-center flex items-center justify-center`}>EXÁMENES REALIZADOS</div>
                  <div className={`col-span-1 ${PAPER_GREEN} px-1 py-1 font-bold text-center flex items-center justify-center`}>TIEMPO (años)</div>
                  <div className={`col-span-4 ${PAPER_GREEN} px-1 py-1 font-bold text-center flex items-center justify-center`}>RESULTADO</div>
                  <div className={`col-span-4 ${PAPER_GREEN} px-1 py-1 font-bold text-center flex items-center justify-center`}>MÉTODO DE PLANIFICACIÓN FAMILIAR</div>

                  <div className="col-span-8 divide-y divide-slate-600 border-t border-slate-600">
                    <div className="grid grid-cols-8 divide-x divide-slate-600">
                      <div className="col-span-3 px-2 py-1 font-semibold flex items-center">ANTÍGENO PROSTÁTICO</div>
                      <input className={`${PAPER_CELL_INPUT} col-span-1`} disabled={!canEdit || isFemale} value={isFemale ? 'N/A' : draft.masculino?.antigenoTiempo || ''} onChange={(e) => patchMasc('antigenoTiempo', e.target.value)} />
                      <input className={`${PAPER_CELL_INPUT_LEFT} col-span-4`} disabled={!canEdit || isFemale} value={isFemale ? 'N/A' : draft.masculino?.antigenoResultado || ''} onChange={(e) => patchMasc('antigenoResultado', e.target.value)} />
                    </div>
                    <div className="grid grid-cols-8 divide-x divide-slate-600">
                      <div className="col-span-3 px-2 py-1 font-semibold flex items-center">ECO PROSTÁTICO</div>
                      <input className={`${PAPER_CELL_INPUT} col-span-1`} disabled={!canEdit || isFemale} value={isFemale ? 'N/A' : draft.masculino?.ecoTiempo || ''} onChange={(e) => patchMasc('ecoTiempo', e.target.value)} />
                      <input className={`${PAPER_CELL_INPUT_LEFT} col-span-4`} disabled={!canEdit || isFemale} value={isFemale ? 'N/A' : draft.masculino?.ecoResultado || ''} onChange={(e) => patchMasc('ecoResultado', e.target.value)} />
                    </div>
                  </div>
                  <div className="col-span-4 grid grid-cols-12 divide-x divide-slate-600 border-t border-slate-600 text-[10px]">
                    <button type="button" disabled={!canEdit || isFemale} onClick={() => patchMasc('mpfSi', !draft.masculino?.mpfSi)} className="col-span-2 flex flex-col items-center cursor-pointer disabled:cursor-default">
                      <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-center font-bold py-0.5`}>SI</span>
                      <span className="font-black text-[10px] flex-1 flex items-center">{!isFemale && draft.masculino?.mpfSi ? 'X' : '\u00A0'}</span>
                    </button>
                    <div className="col-span-5 flex flex-col">
                      <span className={`${PAPER_GREEN} border-b border-slate-600 text-center font-bold py-0.5`}>¿CUÁL?</span>
                      <input className={`${PAPER_CELL_INPUT} flex-1`} disabled={!canEdit || isFemale} value={isFemale ? 'N/A' : draft.masculino?.mpfCual || ''} onChange={(e) => patchMasc('mpfCual', e.target.value)} />
                    </div>
                    <button type="button" disabled={!canEdit || isFemale} onClick={() => patchMasc('mpfNo', !draft.masculino?.mpfNo)} className="col-span-2 flex flex-col items-center cursor-pointer disabled:cursor-default">
                      <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-center font-bold py-0.5`}>NO</span>
                      <span className="font-black text-[10px] flex-1 flex items-center">{!isFemale && draft.masculino?.mpfNo ? 'X' : '\u00A0'}</span>
                    </button>
                    <button type="button" disabled={!canEdit || isFemale} onClick={() => patchMasc('mpfNoResponde', !draft.masculino?.mpfNoResponde)} className="col-span-3 flex flex-col items-center cursor-pointer disabled:cursor-default">
                      <span className={`${PAPER_GREEN} w-full border-b border-slate-600 text-center font-bold py-0.5`}>NO RESP.</span>
                      <span className="font-black text-[10px] flex-1 flex items-center">{!isFemale && draft.masculino?.mpfNoResponde ? 'X' : '\u00A0'}</span>
                    </button>
                  </div>
                </div>

                {/* Consumo de sustancias + Estilo de vida + Condición preexistente */}
                <div className="grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-600 text-[9.5px]">
                  <div className={`col-span-6 ${PAPER_GREEN} px-2 py-0.5 font-bold`}>CONSUMO DE SUSTANCIAS</div>
                  <div className={`col-span-3 ${PAPER_GREEN} px-2 py-0.5 font-bold text-center`}>ESTILO DE VIDA</div>
                  <div className={`col-span-3 ${PAPER_GREEN} px-2 py-0.5 font-bold text-center`}>CONDICIÓN PREEXISTENTE</div>

                  <div className="col-span-6 border-t border-slate-600">
                    <div className={`grid grid-cols-12 divide-x divide-slate-600 ${PAPER_GREEN} border-b border-slate-600 text-[10px] font-bold text-center`}>
                      <div className="col-span-4 py-0.5" />
                      <div className="col-span-2 py-0.5">TIEMPO (meses)</div>
                      <div className="col-span-2 py-0.5">EX CONS.</div>
                      <div className="col-span-2 py-0.5">ABSTIN. (meses)</div>
                      <div className="col-span-2 py-0.5">NO CONS.</div>
                    </div>
                    {(
                      [
                        ['tabaco', 'TABACO'],
                        ['alcohol', 'ALCOHOL'],
                        ['otrasSustancias', 'OTRAS'],
                      ] as const
                    ).map(([key, label]) => {
                      const row = draft[key] || {};
                      return (
                        <div key={key} className="grid grid-cols-12 divide-x divide-slate-600 border-b border-slate-600 last:border-b-0 items-center">
                          <div className="col-span-4 px-1.5 py-0.5 flex items-center gap-1 font-bold text-[9.5px]">
                            <span>{label}</span>
                            {key === 'otrasSustancias' && (
                              <input className="flex-1 min-w-0 bg-transparent border-b border-slate-400 text-[9.5px] px-1 focus:outline-none" disabled={!canEdit} placeholder="¿Cuál?" value={row.cual || ''} onChange={(e) => patchSubstance(key, { cual: e.target.value })} />
                            )}
                          </div>
                          <input className={`${PAPER_CELL_INPUT} col-span-2`} disabled={!canEdit} value={row.tiempoConsumo || ''} onChange={(e) => patchSubstance(key, { tiempoConsumo: e.target.value })} />
                          <button type="button" disabled={!canEdit} onClick={() => patchSubstance(key, { exConsumidor: !row.exConsumidor })} className="col-span-2 h-full py-1 font-black text-center cursor-pointer">{row.exConsumidor ? 'X' : '\u00A0'}</button>
                          <input className={`${PAPER_CELL_INPUT} col-span-2`} disabled={!canEdit} value={row.tiempoAbstinencia || ''} onChange={(e) => patchSubstance(key, { tiempoAbstinencia: e.target.value })} />
                          <button type="button" disabled={!canEdit} onClick={() => patchSubstance(key, { noConsume: !row.noConsume })} className="col-span-2 h-full py-1 font-black text-center cursor-pointer">{row.noConsume ? 'X' : '\u00A0'}</button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="col-span-3 border-t border-slate-600 grid grid-cols-12 divide-x divide-slate-600">
                    <div className="col-span-4 flex items-center justify-center text-center font-bold px-1 text-[10px]">ACTIVIDAD FÍSICA</div>
                    <div className="col-span-4 flex flex-col">
                      <span className={`${PAPER_GREEN} border-b border-slate-600 text-center font-bold text-[10px] py-0.5`}>¿CUÁL?</span>
                      <textarea rows={2} className={`${PAPER_CELL_INPUT} flex-1 resize-none`} disabled={!canEdit} value={draft.actividadFisicaCual || ''} onChange={(e) => patch('actividadFisicaCual', e.target.value)} />
                    </div>
                    <div className="col-span-4 flex flex-col">
                      <span className={`${PAPER_GREEN} border-b border-slate-600 text-center font-bold text-[10px] py-0.5`}>TIEMPO</span>
                      <textarea rows={2} className={`${PAPER_CELL_INPUT} flex-1 resize-none`} disabled={!canEdit} value={draft.actividadFisicaTiempo || ''} onChange={(e) => patch('actividadFisicaTiempo', e.target.value)} />
                    </div>
                  </div>

                  <div className="col-span-3 border-t border-slate-600 grid grid-cols-12 divide-x divide-slate-600">
                    <div className="col-span-4 flex items-center justify-center text-center font-bold px-1 text-[10px]">MEDICACIÓN HABITUAL</div>
                    <div className="col-span-4 flex flex-col">
                      <span className={`${PAPER_GREEN} border-b border-slate-600 text-center font-bold text-[10px] py-0.5`}>¿CUÁL?</span>
                      <textarea rows={2} className={`${PAPER_CELL_INPUT} flex-1 resize-none`} disabled={!canEdit} value={draft.medicacionHabitual || ''} onChange={(e) => patch('medicacionHabitual', e.target.value)} />
                    </div>
                    <div className="col-span-4 flex flex-col">
                      <span className={`${PAPER_GREEN} border-b border-slate-600 text-center font-bold text-[10px] py-0.5`}>CANTIDAD</span>
                      <textarea rows={2} className={`${PAPER_CELL_INPUT} flex-1 resize-none`} disabled={!canEdit} value={draft.medicacionCantidad || ''} onChange={(e) => patch('medicacionCantidad', e.target.value)} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 px-2 py-1">
                  <span className="text-[10px] font-bold shrink-0">Observación:</span>
                  <input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={draft.antecedentesObs || ''} onChange={(e) => patch('antecedentesObs', e.target.value)} />
                </div>
              </div>

              {/* D. ENFERMEDAD O PROBLEMA ACTUAL */}
              <div className={PAPER_BLOCK}>
                <div className={PAPER_SEC_BAR}>D. ENFERMEDAD O PROBLEMA ACTUAL</div>
                <textarea rows={2} className={`${PAPER_CELL_INPUT_LEFT} resize-y py-1.5`} disabled={!canEdit} value={draft.enfermedadActual || ''} onChange={(e) => patch('enfermedadActual', e.target.value)} />
              </div>

              {/* E. CONSTANTES VITALES Y ANTROPOMETRÍA */}
              <div className={PAPER_BLOCK}>
                <div className={PAPER_SEC_BAR}>E. CONSTANTES VITALES Y ANTROPOMETRÍA</div>
                <div className="grid grid-cols-9 divide-x divide-slate-700 dark:divide-slate-600">
                  {(
                    [
                      ['temperatura', 'TEMPERATURA (°C)', false],
                      ['presionArterial', 'PRESIÓN ARTERIAL (mmHg)', false],
                      ['frecuenciaCardiaca', 'FRECUENCIA CARDIACA (lat/min)', false],
                      ['frecuenciaRespiratoria', 'FRECUENCIA RESPIRATORIA (fr/min)', false],
                      ['saturacionO2', 'SATURACIÓN DE OXÍGENO (O2%)', false],
                      ['peso', 'PESO (Kg)', true],
                      ['talla', 'TALLA (cm)', true],
                      ['imc', 'ÍNDICE DE MASA CORPORAL (kg/m2)', false],
                      ['perimetroAbdominal', 'PERÍMETRO ABDOMINAL (cm)', false],
                    ] as const
                  ).map(([key, label, isImcInput]) => (
                    <div key={key} className="flex flex-col">
                      <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-1 py-1 text-[10px] font-bold text-center leading-tight min-h-[28px] flex items-center justify-center`}>
                        {label}
                      </div>
                      {key === 'imc' ? (
                        <div className="px-1 py-1.5 text-[10px] font-extrabold text-center tabular-nums bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">
                          {liveImc || '—'}
                        </div>
                      ) : (
                        <input
                          className={`${PAPER_CELL_INPUT} py-1.5 font-semibold tabular-nums`}
                          disabled={!canEdit}
                          value={draft[key] || ''}
                          onChange={(e) =>
                            isImcInput
                              ? updateVitalAndImc(key as 'peso' | 'talla', e.target.value)
                              : patch(key, e.target.value)
                          }
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* F. EXAMEN FÍSICO REGIONAL */}
              <div className={PAPER_BLOCK}>
                <div className={PAPER_SEC_BAR}>F. EXAMEN FÍSICO REGIONAL</div>
                <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 text-center text-[9.5px] font-bold py-0.5`}>
                  REGIONES
                </div>
                <div className="grid grid-cols-5 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
                  <div>
                    {renderRegionGroup('1')}
                    {renderRegionGroup('2')}
                  </div>
                  <div>
                    {renderRegionGroup('3')}
                    {renderRegionGroup('4')}
                  </div>
                  <div>
                    {renderRegionGroup('5')}
                    {renderRegionGroup('6')}
                    {renderRegionGroup('7')}
                  </div>
                  <div>
                    {renderRegionGroup('8')}
                    {renderRegionGroup('9')}
                    {renderRegionGroup('10')}
                  </div>
                  <div>
                    {renderRegionGroup('11', true)}
                    {renderRegionGroup('12', true)}
                    {renderRegionGroup('13', true)}
                  </div>
                </div>
                <div className="border-b border-slate-700 dark:border-slate-600 px-2 py-0.5 text-[10px] font-semibold">
                  SI EXISTE EVIDENCIA DE PATOLOGÍA MARCAR CON &quot;X&quot; Y DESCRIBIR EN LA SIGUIENTE SECCIÓN COLOCANDO EL NUMERAL
                </div>
                <textarea rows={3} className={`${PAPER_CELL_INPUT_LEFT} border-b border-slate-700 dark:border-slate-600 resize-y`} disabled={!canEdit} placeholder="Descripción de hallazgos patológicos..." value={draft.examenFisicoDesc || ''} onChange={(e) => patch('examenFisicoDesc', e.target.value)} />
                <div className="flex items-start gap-2 px-2 py-1">
                  <span className="text-[10px] font-bold pt-1 shrink-0">Observación:</span>
                  <input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={draft.examenFisicoObs || ''} onChange={(e) => patch('examenFisicoObs', e.target.value)} />
                </div>
              </div>

              <div className="flex justify-between text-[10px] font-bold text-slate-600 dark:text-slate-400 px-1 pt-0.5">
                <span>SNS-MSP / Form. E.O / 2025</span>
                <span>EVALUACIÓN OCUPACIONAL 1/3</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================== PÁGINA 2: SECCIÓN G (FORMATO OFICIAL) ===================== */}
      {showP2 && (
        <div className="space-y-2.5">
          {/* Controles compactos de perfiles predeterminados para la matriz G */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-indigo-800 dark:text-indigo-200">
                Perfiles predeterminados Sección G ({kpis.riskCount} casillas marcadas)
              </span>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-indigo-200 dark:border-indigo-800 overflow-hidden text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setRiskApplyMode('replace')}
                    className={`px-2 py-0.5 cursor-pointer ${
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
                    className={`px-2 py-0.5 cursor-pointer ${
                      riskApplyMode === 'merge'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Sumar
                  </button>
                </div>
                <button
                  type="button"
                  disabled={!canEdit || kpis.riskCount === 0}
                  onClick={() => patch('factoresRiesgo', {})}
                  className="px-2.5 py-1 rounded-lg border border-slate-700 dark:border-slate-600 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  Limpiar matriz
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 items-center">
              {riskPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="inline-flex items-center rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-950 overflow-hidden"
                >
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleApplyRiskPreset(preset)}
                    className="px-2.5 py-1 text-[10px] font-bold text-slate-800 dark:text-slate-100 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 disabled:opacity-50 cursor-pointer"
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
                      className="px-1.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 border-l border-indigo-100 dark:border-indigo-900 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
              {canEdit && (
                <div className="flex items-center gap-1.5 ml-auto">
                  <input
                    type="text"
                    value={riskPresetName}
                    onChange={(e) => setRiskPresetName(e.target.value)}
                    placeholder="Guardar perfil actual como..."
                    className="px-2.5 py-1 rounded-lg border border-slate-700 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-[10px] min-w-[180px]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCurrentRiskPreset}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Guardar
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-sm p-3 sm:p-5 overflow-x-auto">
            <div className="min-w-[820px] max-w-[1000px] mx-auto space-y-2 text-slate-900 dark:text-slate-100">
              <div className={PAPER_BLOCK}>
                <table className="w-full table-fixed border-collapse text-[10px]">
                  <colgroup>
                    <col style={{ width: '10.65%' }} />
                    <col style={{ width: '8.37%' }} />
                    <col style={{ width: '23.02%' }} />
                    <col style={{ width: '8.28%' }} />
                    <col style={{ width: '8.28%' }} />
                    <col style={{ width: '8.28%' }} />
                    <col style={{ width: '8.28%' }} />
                    <col style={{ width: '8.28%' }} />
                    <col style={{ width: '8.28%' }} />
                    <col style={{ width: '8.28%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th
                        colSpan={10}
                        className={`${PAPER_SEC_BAR} text-center`}
                      >
                        G. FACTORES DE RIESGO DEL TRABAJO ACTUAL
                      </th>
                    </tr>
                    <tr className="border-b border-slate-700 dark:border-slate-600">
                      <th
                        colSpan={3}
                        className={`${PAPER_SEC_BAR} border-r border-slate-700 dark:border-slate-600 text-center`}
                      >
                        PUESTO DE TRABAJO
                      </th>
                      <th
                        colSpan={7}
                        className="px-2 py-1 font-bold text-center uppercase bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 break-words"
                      >
                        {draft.puestoCiuo || selectedWorker.workerRole || '—'}
                      </th>
                    </tr>
                    <tr className="border-b border-slate-700 dark:border-slate-600">
                      <th
                        colSpan={3}
                        className={`${PAPER_GREEN} border-r border-slate-700 dark:border-slate-600 px-2 py-1 font-semibold text-center text-[9.5px] leading-snug text-slate-900 dark:text-emerald-100`}
                      >
                        ACTIVIDADES IMPORTANTES DENTRO DE LA JORNADA LABORAL
                      </th>
                      {[1, 2, 3, 4, 5, 6, 7].map((c, idx) => (
                        <th
                          key={c}
                          className={`${PAPER_GREEN} py-1 font-black text-center text-[10px] text-slate-900 dark:text-emerald-100 ${
                            idx < 6 ? 'border-r border-slate-700 dark:border-slate-600' : ''
                          }`}
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {FORM_EO_RISK_GROUPS.map((group, gIdx) =>
                      group.items.map((item, iIdx) => {
                        const prevSub = iIdx > 0 ? group.items[iIdx - 1].sub : undefined;
                        const isFirstOfSub = Boolean(item.sub && item.sub !== prevSub);
                        const subRowSpan = item.sub
                          ? group.items.slice(iIdx).findIndex((x) => x.sub !== item.sub)
                          : 0;
                        const resolvedSubSpan =
                          subRowSpan === -1 ? group.items.length - iIdx : subRowSpan;
                        const hasSubCol = group.category === 'DE SEGURIDAD';
                        const isLastRowOfGroup = iIdx === group.items.length - 1;
                        const isFirstRowOfGroup = iIdx === 0;

                        return (
                          <tr
                            key={`rg-${gIdx}-${iIdx}`}
                            className={`${
                              isFirstRowOfGroup && gIdx > 0
                                ? 'border-t border-slate-700 dark:border-slate-500'
                                : ''
                            } ${
                              isLastRowOfGroup
                                ? 'border-b border-slate-700 dark:border-slate-500'
                                : 'border-b border-slate-600/80 dark:border-slate-700'
                            }`}
                          >
                            {isFirstRowOfGroup && (
                              <td
                                rowSpan={group.items.length}
                                className={`${PAPER_GREEN} border-r border-b border-slate-700 dark:border-slate-600 px-1 py-1 font-semibold text-center text-[9.5px] leading-snug align-middle text-slate-900 dark:text-emerald-100 break-words`}
                              >
                                {group.category}
                              </td>
                            )}
                            {hasSubCol && isFirstOfSub && (
                              <td
                                rowSpan={resolvedSubSpan}
                                className={`${PAPER_GREEN} border-r ${
                                  iIdx + resolvedSubSpan === group.items.length
                                    ? 'border-b border-slate-700 dark:border-slate-600'
                                    : 'border-b border-slate-600'
                                } px-0.5 py-1 font-bold text-center text-[10px] leading-tight align-middle text-slate-900 dark:text-emerald-100`}
                              >
                                {item.sub === 'MECÁNICOS' ? (
                                  <span className="inline-block [writing-mode:vertical-rl] rotate-180 tracking-wider">
                                    {item.sub}
                                  </span>
                                ) : (
                                  item.sub
                                )}
                              </td>
                            )}
                            <td
                              colSpan={hasSubCol ? 1 : 2}
                              className={`${PAPER_GREEN} border-r border-slate-700 dark:border-slate-600 px-1.5 py-0.5 text-[9.5px] leading-tight text-center align-middle text-slate-900 dark:text-emerald-100 break-words`}
                            >
                              {item.label || '\u00A0'}
                            </td>
                            {[1, 2, 3, 4, 5, 6, 7].map((col, cIdx) => {
                              const k = formEoRiskKey(gIdx, iIdx, col);
                              const active = Boolean(draft.factoresRiesgo?.[k]);
                              return (
                                <td
                                  key={col}
                                  className={`p-0 h-[22px] align-middle text-center bg-white dark:bg-slate-950 ${
                                    cIdx < 6
                                      ? 'border-r border-slate-600/90 dark:border-slate-700'
                                      : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    disabled={!canEdit}
                                    onClick={() => toggleRiskMark(gIdx, iIdx, col)}
                                    aria-label={`${item.label || item.sub || group.category} - actividad ${col}`}
                                    className={`w-full h-full min-h-[22px] flex items-center justify-center font-black text-[10px] cursor-pointer transition-colors ${
                                      active
                                        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-slate-900 dark:text-emerald-100'
                                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-transparent'
                                    }`}
                                  >
                                    X
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })
                    )}
                    {/* Medidas Preventivas */}
                    <tr className="border-t border-slate-700 dark:border-slate-600 border-b border-slate-600">
                      <td
                        colSpan={3}
                        rowSpan={FORM_EO_PREVENTIVE_MEASURES.length}
                        className={`${PAPER_GREEN} border-r border-slate-700 dark:border-slate-600 px-2 py-2 text-center font-extrabold text-[9.5px] align-middle text-slate-900 dark:text-emerald-100`}
                      >
                        MEDIDAS PREVENTIVAS
                      </td>
                      <td
                        colSpan={7}
                        className="px-2 py-1 text-center text-[9.5px] font-semibold bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      >
                        {FORM_EO_PREVENTIVE_MEASURES[0]}
                      </td>
                    </tr>
                    {FORM_EO_PREVENTIVE_MEASURES.slice(1).map((m, mIdx) => (
                      <tr
                        key={m}
                        className={
                          mIdx < FORM_EO_PREVENTIVE_MEASURES.length - 2
                            ? 'border-b border-slate-600'
                            : ''
                        }
                      >
                        <td
                          colSpan={7}
                          className="px-2 py-1 text-center text-[9.5px] font-semibold bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        >
                          {m}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between text-[10px] font-bold text-slate-600 dark:text-slate-400 px-1 pt-0.5">
                <span>SNS-MSP / Form. E.O / 2025</span>
                <span>EVALUACIÓN OCUPACIONAL 2/3</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== PÁGINA 3: SECCIONES H–P (FORMATO OFICIAL) ===================== */}
      {showP3 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-sm p-3 sm:p-5 overflow-x-auto">
          <div className="min-w-[880px] max-w-[1000px] mx-auto space-y-2.5 text-slate-900 dark:text-slate-100">
            {/* H. ACTIVIDAD LABORAL / INCIDENTES / ACCIDENTES / ENFERMEDADES OCUPACIONALES */}
            <div className={PAPER_BLOCK}>
              <div className={PAPER_SEC_BAR}>
                H. ACTIVIDAD LABORAL / INCIDENTES / ACCIDENTES / ENFERMEDADES OCUPACIONALES
              </div>
              <div className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 px-2 py-0.5 text-[9.5px] font-bold`}>
                ANTECEDENTES DE EMPLEOS ANTERIORES Y/O TRABAJO ACTUAL
              </div>
              <table className="w-full text-[9.5px] border-collapse">
                <thead>
                  <tr className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 text-center font-bold`}>
                    <th rowSpan={2} className="border-r border-slate-700 dark:border-slate-600 px-1.5 py-1 w-[14%]">CENTRO DE TRABAJO</th>
                    <th rowSpan={2} className="border-r border-slate-700 dark:border-slate-600 px-1.5 py-1 w-[20%]">ACTIVIDADES QUE DESEMPEÑABA</th>
                    <th colSpan={3} className="border-r border-slate-700 dark:border-slate-600 px-1 py-0.5 border-b border-slate-600">TRABAJO</th>
                    <th colSpan={3} className="border-r border-slate-700 dark:border-slate-600 px-1 py-0.5 border-b border-slate-600">Accidentes / Enf. Profesionales</th>
                    <th colSpan={5} className="px-1 py-0.5 border-b border-slate-600">CALIFICADO POR IESS</th>
                  </tr>
                  <tr className={`${PAPER_GREEN} border-b border-slate-700 dark:border-slate-600 text-center font-bold text-[10px]`}>
                    <th className="border-r border-slate-600 px-0.5 py-1">ANT.</th>
                    <th className="border-r border-slate-600 px-0.5 py-1">ACT.</th>
                    <th className="border-r border-slate-700 dark:border-slate-600 px-1 py-1 w-[7%]">TIEMPO</th>
                    <th className="border-r border-slate-600 px-0.5 py-1">INC.</th>
                    <th className="border-r border-slate-600 px-0.5 py-1">ACC.</th>
                    <th className="border-r border-slate-700 dark:border-slate-600 px-0.5 py-1">ENF. P.</th>
                    <th className="border-r border-slate-600 px-0.5 py-1">SI</th>
                    <th className="border-r border-slate-600 px-0.5 py-1">NO</th>
                    <th className="border-r border-slate-600 px-1 py-1 w-[8%]">FECHA</th>
                    <th className="border-r border-slate-600 px-1 py-1 w-[12%]">ESPECIFICAR</th>
                    <th className="px-1 py-1 w-[12%]">OBSERVACIONES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-600">
                  {padArray(draft.actividadLaboral, 5, EMPTY_WORK_ROW).map((row, idx) => (
                    <tr key={idx}>
                      <td className="border-r border-slate-600 p-0"><input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={row.centro || ''} onChange={(e) => updateWorkRow(idx, { centro: e.target.value })} /></td>
                      <td className="border-r border-slate-600 p-0"><input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={row.actividades || ''} onChange={(e) => updateWorkRow(idx, { actividades: e.target.value })} /></td>
                      <td className="border-r border-slate-600 p-0 text-center"><button type="button" disabled={!canEdit} onClick={() => updateWorkRow(idx, { anterior: !row.anterior })} className="w-full py-1 font-black cursor-pointer">{row.anterior ? 'X' : '\u00A0'}</button></td>
                      <td className="border-r border-slate-600 p-0 text-center"><button type="button" disabled={!canEdit} onClick={() => updateWorkRow(idx, { actual: !row.actual })} className="w-full py-1 font-black cursor-pointer">{row.actual ? 'X' : '\u00A0'}</button></td>
                      <td className="border-r border-slate-600 p-0"><input className={PAPER_CELL_INPUT} disabled={!canEdit} value={row.tiempoTrabajo || ''} onChange={(e) => updateWorkRow(idx, { tiempoTrabajo: e.target.value })} /></td>
                      <td className="border-r border-slate-600 p-0 text-center"><button type="button" disabled={!canEdit} onClick={() => updateWorkRow(idx, { incidente: !row.incidente })} className="w-full py-1 font-black cursor-pointer">{row.incidente ? 'X' : '\u00A0'}</button></td>
                      <td className="border-r border-slate-600 p-0 text-center"><button type="button" disabled={!canEdit} onClick={() => updateWorkRow(idx, { accidente: !row.accidente })} className="w-full py-1 font-black cursor-pointer">{row.accidente ? 'X' : '\u00A0'}</button></td>
                      <td className="border-r border-slate-600 p-0 text-center"><button type="button" disabled={!canEdit} onClick={() => updateWorkRow(idx, { enfermedadProf: !row.enfermedadProf })} className="w-full py-1 font-black cursor-pointer">{row.enfermedadProf ? 'X' : '\u00A0'}</button></td>
                      <td className="border-r border-slate-600 p-0 text-center"><button type="button" disabled={!canEdit} onClick={() => updateWorkRow(idx, { calificadoSi: !row.calificadoSi })} className="w-full py-1 font-black cursor-pointer">{row.calificadoSi ? 'X' : '\u00A0'}</button></td>
                      <td className="border-r border-slate-600 p-0 text-center"><button type="button" disabled={!canEdit} onClick={() => updateWorkRow(idx, { calificadoNo: !row.calificadoNo })} className="w-full py-1 font-black cursor-pointer">{row.calificadoNo ? 'X' : '\u00A0'}</button></td>
                      <td className="border-r border-slate-600 p-0"><input className={PAPER_CELL_INPUT} disabled={!canEdit} placeholder="aaaa/mm/dd" value={row.fecha || ''} onChange={(e) => updateWorkRow(idx, { fecha: e.target.value })} /></td>
                      <td className="border-r border-slate-600 p-0"><input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={row.especificar || ''} onChange={(e) => updateWorkRow(idx, { especificar: e.target.value })} /></td>
                      <td className="p-0"><input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={row.observaciones || ''} onChange={(e) => updateWorkRow(idx, { observaciones: e.target.value })} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* I. ACTIVIDADES EXTRA LABORALES */}
            <div className={PAPER_BLOCK}>
              <div className={PAPER_SEC_BAR}>I. ACTIVIDADES EXTRA LABORALES</div>
              <div className={`grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600 ${PAPER_GREEN} text-[9.5px] font-semibold text-center`}>
                <div className="col-span-9 py-1">TIPO DE ACTIVIDAD</div>
                <div className="col-span-3 py-1">( FECHA ) aaaa/mm/dd</div>
              </div>
              {padArray(draft.actividadesExtra, 2, EMPTY_EXTRA_ROW).map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 border-b border-slate-600 last:border-b-0 divide-x divide-slate-600">
                  <input className={`${PAPER_CELL_INPUT_LEFT} col-span-9`} disabled={!canEdit} value={row.tipo || ''} onChange={(e) => updateExtraRow(idx, { tipo: e.target.value })} />
                  <input className={`${PAPER_CELL_INPUT} col-span-3`} disabled={!canEdit} placeholder="aaaa/mm/dd" value={row.fecha || ''} onChange={(e) => updateExtraRow(idx, { fecha: e.target.value })} />
                </div>
              ))}
            </div>

            {/* J. RESULTADOS DE EXÁMENES GENERALES Y ESPECÍFICOS */}
            <div className={PAPER_BLOCK}>
              <div className={`${PAPER_SEC_BAR} flex flex-wrap items-center justify-between gap-2`}>
                <span>J. RESULTADOS DE EXÁMENES GENERALES Y ESPECÍFICOS DE ACUERDO AL RIESGO Y PUESTO DE TRABAJO (IMAGEN, LABORATORIO Y OTROS)</span>
                {canEdit && (
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleImportExamsFromEmo}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] font-bold cursor-pointer"
                    >
                      <RefreshCw className="w-2.5 h-2.5" /> Importar EMO
                    </button>
                    <button
                      type="button"
                      onClick={addExamRow}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[9.5px] font-bold cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5" /> Fila
                    </button>
                  </span>
                )}
              </div>
              <div className={`grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600 ${PAPER_GREEN} text-[9.5px] font-semibold text-center`}>
                <div className="col-span-3 py-1">NOMBRE DEL EXAMEN</div>
                <div className="col-span-2 py-1">FECHA aaaa/mm/dd</div>
                <div className="col-span-7 py-1">RESULTADOS</div>
              </div>
              {(draft.examenes || [EMPTY_EXAM_ROW()]).map((ex, idx) => (
                <div key={idx} className="grid grid-cols-12 border-b border-slate-600 divide-x divide-slate-600 items-center">
                  <input className={`${PAPER_CELL_INPUT_LEFT} col-span-3`} disabled={!canEdit} value={ex.nombre || ''} onChange={(e) => updateExamRow(idx, { nombre: e.target.value })} />
                  <input className={`${PAPER_CELL_INPUT} col-span-2`} disabled={!canEdit} placeholder="aaaa/mm/dd" value={ex.fecha || ''} onChange={(e) => updateExamRow(idx, { fecha: e.target.value })} />
                  <div className="col-span-7 flex items-center">
                    <input className={`${PAPER_CELL_INPUT_LEFT} flex-1`} disabled={!canEdit} value={ex.resultado || ''} onChange={(e) => updateExamRow(idx, { resultado: e.target.value })} />
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => removeExamRow(idx)}
                        className="px-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Eliminar fila"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <div className="flex items-center gap-2 px-2 py-1">
                <span className="text-[9.5px] font-bold shrink-0">OBSERVACIONES:</span>
                <input className={PAPER_CELL_INPUT_LEFT} disabled={!canEdit} value={draft.examenesObs || ''} onChange={(e) => patch('examenesObs', e.target.value)} />
              </div>
            </div>

            {/* K. DIAGNÓSTICO */}
            <div className={PAPER_BLOCK}>
              <div className={`${PAPER_SEC_BAR} flex items-center justify-between`}>
                <span>K. DIAGNÓSTICO</span>
                <span className="text-[9.5px] font-bold">PRE: PRESUNTIVO &nbsp; DEF: DEFINITIVO</span>
              </div>
              <div className={`grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600 ${PAPER_GREEN} text-[9.5px] font-semibold text-center`}>
                <div className="col-span-2 py-1">CIE-10</div>
                <div className="col-span-8 py-1">DESCRIPCIÓN</div>
                <div className="col-span-1 py-1">PRE</div>
                <div className="col-span-1 py-1">DEF</div>
              </div>
              {padArray(draft.diagnosticos, 7, EMPTY_DX_ROW).map((dx, idx) => {
                const showCieDrop =
                  activeCieSuggest?.rowIdx === idx && activeCieSuggest.field === 'cie';
                const showDescDrop =
                  activeCieSuggest?.rowIdx === idx && activeCieSuggest.field === 'desc';
                const suggestionsCie = showCieDrop ? getCieSuggestions(dx.cie || '', 'cie') : [];
                const suggestionsDesc = showDescDrop ? getCieSuggestions(dx.desc || '', 'desc') : [];
                return (
                  <div key={idx} className="grid grid-cols-12 border-b border-slate-600 last:border-b-0 divide-x divide-slate-600 items-stretch relative">
                    <div className="col-span-2 flex items-center relative">
                      <span className="w-5 text-center text-[9.5px] font-bold text-slate-600 dark:text-slate-400 shrink-0">{idx + 1}</span>
                      <input
                        className={`${PAPER_CELL_INPUT} flex-1 uppercase`}
                        disabled={!canEdit}
                        placeholder="Ej. Z00.0"
                        value={dx.cie || ''}
                        onFocus={() => setActiveCieSuggest({ rowIdx: idx, field: 'cie' })}
                        onBlur={() => setTimeout(() => setActiveCieSuggest((cur) => (cur?.rowIdx === idx && cur.field === 'cie' ? null : cur)), 160)}
                        onChange={(e) => {
                          updateDxRow(idx, { cie: e.target.value.toUpperCase() });
                          setActiveCieSuggest({ rowIdx: idx, field: 'cie' });
                        }}
                      />
                      {showCieDrop && suggestionsCie.length > 0 && (
                        <div className="absolute left-0 top-full z-30 mt-0.5 w-80 max-h-48 overflow-y-auto rounded-lg border border-slate-300 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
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
                              <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0 text-[10px]">{s.code}</span>
                              <span className="text-[10px] text-slate-700 dark:text-slate-200 line-clamp-2">{s.desc}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="col-span-8 flex items-center relative">
                      <input
                        className={`${PAPER_CELL_INPUT_LEFT} flex-1`}
                        disabled={!canEdit}
                        placeholder="Buscar diagnóstico CIE-10 o escribir..."
                        value={dx.desc || ''}
                        onFocus={() => setActiveCieSuggest({ rowIdx: idx, field: 'desc' })}
                        onBlur={() => setTimeout(() => setActiveCieSuggest((cur) => (cur?.rowIdx === idx && cur.field === 'desc' ? null : cur)), 160)}
                        onChange={(e) => {
                          updateDxRow(idx, { desc: e.target.value });
                          setActiveCieSuggest({ rowIdx: idx, field: 'desc' });
                        }}
                      />
                      {canEdit && dx.cie?.trim() && dx.desc?.trim() && (
                        <button
                          type="button"
                          title="Guardar este CIE-10 en el catálogo"
                          onClick={() => handleSaveCustomCie(dx)}
                          className="px-1.5 text-emerald-600 hover:text-emerald-700 cursor-pointer shrink-0"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {showDescDrop && suggestionsDesc.length > 0 && (
                        <div className="absolute left-0 right-0 top-full z-30 mt-0.5 max-h-48 overflow-y-auto rounded-lg border border-slate-300 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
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
                              <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0 text-[10px]">{s.code}</span>
                              <span className="text-[10px] text-slate-700 dark:text-slate-200">{s.desc}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateDxRow(idx, { pre: !dx.pre })}
                      className={`col-span-1 flex items-center justify-center font-black text-xs cursor-pointer ${dx.pre ? 'text-rose-600 dark:text-rose-400' : 'text-transparent'}`}
                    >
                      X
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateDxRow(idx, { def: !dx.def })}
                      className={`col-span-1 flex items-center justify-center font-black text-xs cursor-pointer ${dx.def ? 'text-rose-600 dark:text-rose-400' : 'text-transparent'}`}
                    >
                      X
                    </button>
                  </div>
                );
              })}
            </div>

            {/* L. APTITUD MÉDICA PARA EL TRABAJO */}
            <div className={PAPER_BLOCK}>
              <div className={PAPER_SEC_BAR}>L. APTITUD MÉDICA PARA EL TRABAJO</div>
              <div className="grid grid-cols-4 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600">
                {(
                  [
                    ['APTO', 'APTO'],
                    ['OBSERVACION', 'APTO EN OBSERVACIÓN'],
                    ['LIMITACIONES', 'APTO CON LIMITACIONES'],
                    ['NO_APTO', 'NO APTO'],
                  ] as const
                ).map(([val, label]) => {
                  const selected = draft.aptitud === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => patch('aptitud', selected ? '' : val)}
                      className="flex items-stretch cursor-pointer disabled:cursor-default"
                    >
                      <span className={`flex-1 ${PAPER_GREEN} px-2 py-2 text-[10px] font-bold flex items-center justify-center text-center leading-tight border-r border-slate-700 dark:border-slate-600`}>
                        {label}
                      </span>
                      <span className={`w-10 flex items-center justify-center font-black text-sm ${selected ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-slate-200' : ''}`}>
                        {selected ? 'X' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="border-b border-slate-500/80 dark:border-slate-600 h-[22px]" />
              <div className="border-b border-slate-500/80 dark:border-slate-600 h-[22px]" />
              <div className="flex items-center gap-2 px-2 border-b border-slate-500/80 dark:border-slate-600 min-h-[24px]">
                <span className="text-[9.5px] font-bold shrink-0">OBSERVACIONES:</span>
                <input
                  className={`${PAPER_CELL_INPUT_LEFT} py-0.5`}
                  disabled={!canEdit}
                  value={draft.aptitudObs || ''}
                  onChange={(e) => patch('aptitudObs', e.target.value)}
                />
              </div>
              <div className="h-[22px]" />
            </div>

            {/* M. RECOMENDACIONES Y/O TRATAMIENTO */}
            <div className={PAPER_BLOCK}>
              <div className={`${PAPER_SEC_BAR} flex flex-wrap items-center justify-between gap-2`}>
                <span>M. RECOMENDACIONES Y/O TRATAMIENTO</span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewRecForm((v) => !v);
                      if (!showNewRecForm && !newRecText && draft.recomendaciones?.trim()) {
                        setNewRecText(draft.recomendaciones.trim());
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] font-bold cursor-pointer"
                  >
                    <Plus className="w-2.5 h-2.5" /> Nueva opción
                  </button>
                )}
              </div>
              <div className="px-2 py-1.5 border-b border-slate-300 dark:border-slate-700/80 flex flex-wrap items-center gap-1.5 bg-slate-50/70 dark:bg-slate-950/40">
                {recPresets.map((rp) => (
                  <div
                    key={rp.id}
                    className="inline-flex items-center rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 overflow-hidden"
                  >
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleInsertRecPreset(rp)}
                      title={rp.text}
                      className="px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 cursor-pointer"
                    >
                      + {rp.label}
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRecPreset(rp.id)}
                        className="px-1 text-emerald-600/60 hover:text-rose-600 border-l border-emerald-200 dark:border-emerald-800 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {showNewRecForm && canEdit && (
                <div className="p-2 border-b border-slate-400 bg-slate-50 dark:bg-slate-950 flex flex-wrap gap-2 items-center">
                  <input type="text" value={newRecLabel} onChange={(e) => setNewRecLabel(e.target.value)} placeholder="Nombre corto..." className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700/80 text-[10px] bg-white dark:bg-slate-900" />
                  <input type="text" value={newRecText} onChange={(e) => setNewRecText(e.target.value)} placeholder="Texto completo..." className="flex-1 min-w-[200px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700/80 text-[10px] bg-white dark:bg-slate-900" />
                  <button type="button" onClick={() => setShowNewRecForm(false)} className="px-2 py-1 rounded border border-slate-300 text-[10px] font-bold cursor-pointer">Cancelar</button>
                  <button type="button" onClick={handleAddRecPreset} className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer">Guardar</button>
                </div>
              )}
              <div className="relative">
                <div className="pointer-events-none absolute inset-0 flex flex-col">
                  <div className="flex-1 border-b border-slate-500/80 dark:border-slate-600" />
                  <div className="flex-1 border-b border-slate-500/80 dark:border-slate-600" />
                  <div className="flex-1 border-b border-slate-500/80 dark:border-slate-600" />
                  <div className="flex-1" />
                </div>
                <textarea
                  rows={4}
                  className="relative z-10 w-full bg-transparent text-slate-900 dark:text-slate-100 text-[10px] font-medium text-left px-2 py-0 leading-[24px] h-[96px] focus:outline-none focus:bg-indigo-50/30 dark:focus:bg-indigo-950/20 disabled:opacity-60 resize-none"
                  disabled={!canEdit}
                  placeholder="Escriba las recomendaciones y/o tratamiento..."
                  value={draft.recomendaciones || ''}
                  onChange={(e) => patch('recomendaciones', e.target.value)}
                />
              </div>
            </div>

            {/* N. RETIRO (evaluación) */}
            <div className={PAPER_BLOCK}>
              <div className={PAPER_SEC_BAR}>N. RETIRO (evaluación)</div>
              {(
                [
                  ['retiroRealiza', 'SE REALIZA LA EVALUACIÓN'],
                  ['retiroRelacionada', 'LA CONDICIÓN DE SALUD ESTA RELACIONADA CON EL TRABAJO'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="grid grid-cols-12 border-b border-slate-700 dark:border-slate-600 divide-x divide-slate-700 dark:divide-slate-600 text-[9.5px] items-stretch">
                  <div className={`col-span-5 ${PAPER_GREEN} px-2 py-1 font-bold flex items-center`}>
                    {label}
                  </div>
                  {(['SI', 'NO', 'NA'] as const).map((opt) => {
                    const active = draft[key] === opt;
                    const optLbl = opt === 'NA' ? 'N/A' : opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => patch(key, opt)}
                        className="col-span-2 flex items-stretch cursor-pointer disabled:cursor-default"
                        style={{ gridColumn: opt === 'NA' ? 'span 3 / span 3' : 'span 2 / span 2' }}
                      >
                        <span className={`flex-1 ${PAPER_GREEN} px-1.5 py-1 font-bold flex items-center border-r border-slate-600`}>
                          {optLbl}
                        </span>
                        <span className={`w-10 flex items-center justify-center font-black ${active ? 'bg-emerald-100 dark:bg-emerald-900/60' : ''}`}>
                          {active ? (opt === 'NA' ? 'N/A' : 'X') : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
              <div className="flex items-center gap-2 px-2 border-b border-slate-500/80 dark:border-slate-600 min-h-[24px]">
                <span className="text-[9.5px] font-bold shrink-0">Observación:</span>
                <input
                  className={`${PAPER_CELL_INPUT_LEFT} py-0.5`}
                  disabled={!canEdit}
                  value={draft.retiroObs || ''}
                  onChange={(e) => patch('retiroObs', e.target.value)}
                />
              </div>
              <div className="border-b border-slate-500/80 dark:border-slate-600 h-[22px]" />
              <div className="h-[22px]" />
            </div>

            {/* O. DATOS DEL PROFESIONAL Y P. FIRMA DEL TRABAJADOR */}
            <div className="grid grid-cols-12 gap-4">
              <div className={`col-span-9 ${PAPER_BLOCK}`}>
                <div className={PAPER_SEC_BAR}>O. DATOS DEL PROFESIONAL</div>
                <div className="grid grid-cols-12 min-h-[56px] divide-x divide-slate-700 dark:divide-slate-600">
                  <div className={`col-span-2 ${PAPER_GREEN} px-1.5 py-1 text-[9.5px] font-bold flex items-center justify-center text-center leading-tight`}>
                    NOMBRES Y APELLIDOS DEL PROFESIONAL
                  </div>
                  <div className="col-span-4 flex items-center">
                    <textarea
                      disabled={!canEdit}
                      rows={2}
                      value={draft.medicoNombre || ''}
                      onChange={(e) => patch('medicoNombre', e.target.value)}
                      className={`${PAPER_CELL_INPUT} uppercase resize-none`}
                    />
                  </div>
                  <div className={`col-span-1 ${PAPER_GREEN} px-1 py-1 text-[9.5px] font-bold flex items-center justify-center text-center leading-tight`}>
                    CÓDIGO MÉDICO
                  </div>
                  <div className="col-span-2 flex items-center">
                    <input
                      className={PAPER_CELL_INPUT}
                      disabled={!canEdit}
                      value={draft.medicoCodigo || ''}
                      onChange={(e) => patch('medicoCodigo', e.target.value)}
                    />
                  </div>
                  <div className={`col-span-1 ${PAPER_GREEN} px-1 py-1 text-[9.5px] font-bold flex items-center justify-center text-center leading-tight`}>
                    FIRMA Y SELLO
                  </div>
                  <div className="col-span-2 bg-white dark:bg-slate-950/40" />
                </div>
              </div>
              <div className={`col-span-3 ${PAPER_BLOCK} flex flex-col`}>
                <div className={PAPER_SEC_BAR}>P. FIRMA DEL TRABAJADOR</div>
                <div className="flex-1 min-h-[56px] bg-white dark:bg-slate-950/40" />
              </div>
            </div>

            <div className="flex justify-between text-[10px] font-bold text-slate-600 dark:text-slate-400 px-1 pt-0.5">
              <span>SNS-MSP / Form. E.O / 2025</span>
              <span>EVALUACIÓN OCUPACIONAL 3/3</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
