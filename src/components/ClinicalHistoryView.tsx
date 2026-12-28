import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { EditableText } from './EditableText';
import { SegmentedTabs } from './SegmentedTabs';
import { getBrandConfig } from '../utils/brandingConfig';
import {
  Activity,
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Award,
  BarChart3,
  Bold,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDashed,
  ClipboardList,
  Copy,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  HardDrive,
  HeartPulse,
  History,
  Home,
  Image as ImageIcon,
  Italic,
  LayoutGrid,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Monitor,
  Pencil,
  Phone,
  Redo2,
  RefreshCw,
  Ruler,
  Save,
  Scale,
  Search,
  ShieldAlert,
  Stethoscope,
  Syringe,
  Trash2,
  Underline,
  Undo2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  MD19_AREAS,
  MD19_MONTHS,
  normalizeBirthDateToISO,
  type AnthropometryEntry,
  type AnthropometrySource,
  type AppTab,
  type AuditLogEntry,
  type CertificateRecord,
  type CompanyAreasItem,
  type Md19Record,
  type OccupationalExamAptitude,
  type OccupationalExamRecord,
  type OccupationalExamType,
  type PriorityWorkerRecord,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  calculateBMIValue,
  calculateWaistToHeightRisk,
  normalizeAnthropometryHistory,
  normalizeCompanyName,
  normalizeHeightToCm,
  normalizeWaistToCm,
  parseMetricNumber,
} from '../utils/clinicalCloudSync';
import { buildVaccineBreakdown } from '../utils/vaccineScheme';
import {
  Dm18CrudModal,
  Dm18OccupationalExamsPanel,
} from './Dm18OccupationalExamsPanel';
import { FormEo2025Dashboard } from './FormEo2025Dashboard';
import { AptitudCertificadoDashboard } from './AptitudCertificadoDashboard';
import {
  buildWorkerUpdateFromDm18Row,
  workerAndEmoToDm18Row,
  type Dm18Row,
} from '../utils/dm18Matrix';
import {
  buildWordDocxBlobFromHtml,
  clearMasterDirectoryHandle,
  clearSavedDirectoryHandle,
  clearWorkerLocalCacheFromIDB,
  createSubfolderInDirectory,
  deleteLocalFileFromDirectory,
  detectLocalDocKind,
  ensureDirectoryPermission,
  ensureDirectoryPermissionDetailed,
  extractSubfoldersFromEntries,
  extractWorkerDocsFromMasterTree,
  findWorkerSubfolderInMaster,
  formatFileSize,
  isDirectoryPickerSupported,
  loadLastFolderNameFromLocal,
  loadMasterDirectoryHandle,
  loadMasterFolderName,
  loadSavedDirectoryHandle,
  loadWorkerLocalCacheFromIDB,
  overwriteLocalFileOnDisk,
  parseFormattedExcelWorkbook,
  parseWordFilePreview,
  parseWordXmlBlocks,
  patchOriginalDocxWithBlocks,
  queryDirectoryPermission,
  renderDocxExactPreview,
  sanitizeWordHtml,
  saveDirectoryHandleToIndexedDB,
  saveFileDirectlyIntoDirectory,
  saveLastFolderNameToLocal,
  saveMasterDirectoryHandleToIDB,
  saveMasterFolderName,
  saveWorkerLocalCacheToIDB,
  scanDirectoryFolders,
  scanDirectoryTree,
  scanFileListFromInput,
  type LocalFolderDocEntry,
  type StyledExcelSheet,
  type WordXmlBlock,
} from '../utils/localFolderDocs';

interface WorkerFolderState {
  rootHandle: FileSystemDirectoryHandle | null;
  savedHandleHint: FileSystemDirectoryHandle | null;
  savedFolderNameHint: string;
  connectedFolderName: string;
  connectionMode: 'none' | 'fs-api' | 'input-tree';
  sourceMode?: 'individual' | 'master';
  detectedArea?: string;
  localDocs: LocalFolderDocEntry[];
  folders: string[];
  skippedFolders?: string[];
  statusNote: string;
}

const EMPTY_WORKER_FOLDER_STATE: WorkerFolderState = {
  rootHandle: null,
  savedHandleHint: null,
  savedFolderNameHint: '',
  connectedFolderName: '',
  connectionMode: 'none',
  localDocs: [],
  folders: [],
  statusNote: '',
};

interface ClinicalHistoryViewProps {
  workers: WorkerProfile[];
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  operationalAreas: string[];
  companyAreas?: CompanyAreasItem[];
  vaccineScheme?: VaccineCatalogItem[];
  diagnosisCatalog?: string[];
  selectedWorkerId?: string | null;
  workspaceModeRequest?: {
    key: number;
    mode: 'individual' | 'dm18' | 'eo2025' | 'certificado_aptitud';
  } | null;
  canEdit: boolean;
  onSelectWorkerId?: (workerId: string) => void;
  onUpdateWorker?: (
    worker: WorkerProfile,
    meta?: {
      source?: AnthropometrySource;
      sourceId?: string;
      fecha?: string;
      replaceHistoryOnly?: boolean;
    }
  ) => Promise<void> | void;
  onSaveMorbidityRecords?: (next: Md19Record[]) => Promise<void> | void;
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
  onOpenAnnualStats?: (worker: WorkerProfile) => void;
  onOpenCertificatePreview?: (cert: CertificateRecord) => void;
  onDownloadCertificatePdf?: (cert: CertificateRecord) => void;
  onEditCertificate?: (cert: CertificateRecord) => void;
  onDeleteCertificate?: (id: string) => void;
  onRequestConfirm?: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onAuditLog?: (
    module: string,
    action: AuditLogEntry['action'],
    detail: string
  ) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type HistoryTabKey =
  | 'priority'
  | 'immunizations'
  | 'morbidity'
  | 'emo'
  | 'localFiles'
  | 'certificates';

const DEFAULT_CLOSED_TABS: Record<HistoryTabKey, boolean> = {
  priority: false,
  immunizations: false,
  morbidity: false,
  emo: false,
  localFiles: false,
  certificates: false,
};

const ANTHROPOMETRY_SOURCE_META: Record<
  AnthropometrySource,
  { label: string; badgeClass: string }
> = {
  'historia-clinica': {
    label: 'Historia Clínica',
    badgeClass:
      'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
  },
  atenciones: {
    label: 'Atenciones MD-19',
    badgeClass:
      'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300',
  },
  'grupos-prioritarios': {
    label: 'Grupos Prioritarios',
    badgeClass:
      'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
  },
  certificados: {
    label: 'Certificados',
    badgeClass:
      'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
  },
};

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
  companyAreas = [],
  vaccineScheme,
  diagnosisCatalog = [],
  selectedWorkerId,
  workspaceModeRequest,
  canEdit,
  onSelectWorkerId,
  onUpdateWorker,
  onSaveMorbidityRecords,
  onEvaluateWorker,
  onDownloadPdf,
  onOpenModuleForWorker,
  onOpenAnnualStats,
  onOpenCertificatePreview,
  onDownloadCertificatePdf,
  onEditCertificate,
  onDeleteCertificate,
  onRequestConfirm,
  onAuditLog,
  onNotify,
}: ClinicalHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeId, setActiveId] = useState<string>(
    () => selectedWorkerId || workers[0]?.workerId || ''
  );
  const [isWorkerListMinimized, setIsWorkerListMinimized] = useState<boolean>(
    () => Boolean(selectedWorkerId)
  );
  const [selectionAnimTick, setSelectionAnimTick] = useState(0);
  const [historyWorkspaceMode, setHistoryWorkspaceMode] = useState<
    'individual' | 'dm18' | 'eo2025' | 'certificado_aptitud'
  >(() => workspaceModeRequest?.mode || 'individual');
  useEffect(() => {
    if (workspaceModeRequest?.mode) {
      setHistoryWorkspaceMode(workspaceModeRequest.mode);
    }
  }, [workspaceModeRequest]);
  const [workerDm18ModalOpen, setWorkerDm18ModalOpen] = useState(false);
  const [workerDm18InitialRow, setWorkerDm18InitialRow] = useState<Dm18Row | null>(null);
  const [savingWorkerDm18, setSavingWorkerDm18] = useState(false);

  // Todas las pestañas clínicas inician recogidas (false); solo Datos Personales visibles
  const [openTabs, setOpenTabs] =
    useState<Record<HistoryTabKey, boolean>>(DEFAULT_CLOSED_TABS);

  // Estado del conector de carpeta local individual y Carpeta Maestra (Cero Firebase)
  const [folderByWorker, setFolderByWorker] = useState<
    Record<string, WorkerFolderState>
  >({});
  const [sessionDocsByWorker, setSessionDocsByWorker] = useState<
    Record<string, LocalFolderDocEntry[]>
  >({});
  const [masterHandle, setMasterHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [masterHintHandle, setMasterHintHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [masterFolderName, setMasterFolderName] = useState<string>(() =>
    loadMasterFolderName()
  );
  const [masterFallbackTree, setMasterFallbackTree] = useState<{
    rootFolderName: string;
    entries: LocalFolderDocEntry[];
    folders: string[];
  } | null>(null);
  const [individualOverrideByWorker, setIndividualOverrideByWorker] = useState<
    Record<string, boolean>
  >({});
  const [scanningFolder, setScanningFolder] = useState(false);
  const [localDocFilter, setLocalDocFilter] = useState('');
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [currentFolderPathByWorker, setCurrentFolderPathByWorker] = useState<
    Record<string, string>
  >({});
  const [explorerViewMode, setExplorerViewMode] = useState<'grid' | 'list'>('grid');
  const [isExplorerExpanded, setIsExplorerExpanded] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderNameInput, setNewFolderNameInput] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [expandedSidebarFolders, setExpandedSidebarFolders] = useState<
    Record<string, boolean>
  >({});
  const [showExplorerFoldersSection, setShowExplorerFoldersSection] = useState(true);
  const [showExplorerDocsSection, setShowExplorerDocsSection] = useState(true);
  const [includeSubfolderDocs, setIncludeSubfolderDocs] = useState(true);

  // Previsualizador y Editor integrado con formato original (PDF / Word / Excel / Imagen)
  const [previewDoc, setPreviewDoc] = useState<LocalFolderDocEntry | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewExcelSheets, setPreviewExcelSheets] = useState<StyledExcelSheet[]>([]);
  const [activeExcelSheetIdx, setActiveExcelSheetIdx] = useState(0);
  const [previewWordBlocks, setPreviewWordBlocks] = useState<WordXmlBlock[]>([]);
  const [editedWordBlocks, setEditedWordBlocks] = useState<WordXmlBlock[]>([]);
  const [previewWordHtml, setPreviewWordHtml] = useState<string>('');
  const [previewWordWarnings, setPreviewWordWarnings] = useState<string[]>([]);
  const [previewWordIsLegacy, setPreviewWordIsLegacy] = useState(false);
  const [wordRenderVersion, setWordRenderVersion] = useState(0);
  const [isEditingDoc, setIsEditingDoc] = useState(false);
  const [savingDocEdit, setSavingDocEdit] = useState(false);
  const [hasUnsavedDocEdits, setHasUnsavedDocEdits] = useState(false);
  const [docDeleteCandidate, setDocDeleteCandidate] =
    useState<LocalFolderDocEntry | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [desktopOpenDoc, setDesktopOpenDoc] =
    useState<LocalFolderDocEntry | null>(null);
  const [desktopBlobUrl, setDesktopBlobUrl] = useState('');
  const [syncingExcelDoc, setSyncingExcelDoc] = useState(false);

  // Antropometría editable inline en Historia Clínica + registro histórico unificado
  const [editingAnthro, setEditingAnthro] = useState(false);
  const [showAnthroHistory, setShowAnthroHistory] = useState(false);
  const [pesoInput, setPesoInput] = useState('');
  const [tallaInput, setTallaInput] = useState('');
  const [cinturaInput, setCinturaInput] = useState('');
  const [savingAnthro, setSavingAnthro] = useState(false);

  // Modal de Exámenes Médicos Ocupacionales (EMO)
  const [emoModalOpen, setEmoModalOpen] = useState(false);
  const [emoEditId, setEmoEditId] = useState<string | null>(null);
  const [emoType, setEmoType] = useState<OccupationalExamType>('Periódico');
  const [emoDate, setEmoDate] = useState('');
  const [emoNextDate, setEmoNextDate] = useState('');
  const [emoEntity, setEmoEntity] = useState('');
  const [emoPhysician, setEmoPhysician] = useState('');
  const [emoAptitude, setEmoAptitude] = useState<OccupationalExamAptitude>('Apto');
  const [emoFindings, setEmoFindings] = useState('');
  const [emoRestrictions, setEmoRestrictions] = useState('');
  const [savingEmo, setSavingEmo] = useState(false);

  // Modal de edición inline de Atención MD-19 desde Historia Clínica
  const [morbEditRec, setMorbEditRec] = useState<Md19Record | null>(null);
  const [morbFecha, setMorbFecha] = useState('');
  const [morbAreaIdx, setMorbAreaIdx] = useState(0);
  const [morbDx, setMorbDx] = useState('');
  const [morbMed, setMorbMed] = useState('');
  const [morbReposo, setMorbReposo] = useState('0');
  const [morbTipo, setMorbTipo] = useState<
    'consulta' | 'enfComun' | 'enfOcup' | 'accidente' | 'incidente'
  >('enfComun');
  const [savingMorb, setSavingMorb] = useState(false);

  const fallbackDirInputRef = useRef<HTMLInputElement | null>(null);
  const fallbackMasterDirInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const wordEditorRef = useRef<HTMLDivElement | null>(null);
  const docxPreviewContainerRef = useRef<HTMLDivElement | null>(null);
  const workerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const loadedIdbWorkersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (selectedWorkerId) {
      setActiveId(selectedWorkerId);
      setIsWorkerListMinimized(true);
    } else if (!activeId && workers.length > 0) {
      setActiveId(workers[0].workerId);
    }
  }, [selectedWorkerId, activeId, workers]);

  // Limpiar ObjectURL del previsualizador al cambiar o desmontar
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Renderizar vista previa exacta 1:1 de Word (.docx) mediante docx-preview
  useEffect(() => {
    if (
      !previewDoc ||
      previewDoc.kind !== 'word' ||
      previewWordIsLegacy ||
      isEditingDoc ||
      previewLoading ||
      previewError
    ) {
      return;
    }
    const container = docxPreviewContainerRef.current;
    if (!container) return;

    let cancelled = false;
    void (async () => {
      try {
        const fileObj =
          previewDoc.file ||
          (previewDoc.fileHandle ? await previewDoc.fileHandle.getFile() : null);
        if (!fileObj || cancelled) return;
        await renderDocxExactPreview(fileObj, container);
      } catch (err) {
        if (!cancelled) {
          setPreviewError(
            err instanceof Error
              ? err.message
              : 'No se pudo renderizar el documento Word con formato original.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    previewDoc,
    isEditingDoc,
    previewWordIsLegacy,
    previewLoading,
    previewError,
    wordRenderVersion,
  ]);

  // Poblar editor Word clásico solo para archivos .doc antiguos o sin bloques XML
  useEffect(() => {
    if (
      isEditingDoc &&
      previewDoc?.kind === 'word' &&
      (previewWordIsLegacy || editedWordBlocks.length === 0) &&
      wordEditorRef.current
    ) {
      wordEditorRef.current.innerHTML = sanitizeWordHtml(previewWordHtml || '<p><br></p>');
    }
  }, [
    isEditingDoc,
    previewDoc?.id,
    previewDoc?.kind,
    previewWordIsLegacy,
    editedWordBlocks.length,
    previewWordHtml,
  ]);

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

  // Registro cronológico unificado de antropometría sin duplicados (fuente principal + respaldo sin repetir sourceId/fecha+medidas)
  const dedupedAnthropometryLog = useMemo<
    Array<AnthropometryEntry & { persistedInWorker: boolean }>
  >(() => {
    if (!selectedWorker) return [];
    const persisted = normalizeAnthropometryHistory(
      selectedWorker.anthropometryHistory
    );
    const seenSourceIds = new Set<string>();
    const seenFingerprints = new Set<string>();

    const rows: Array<AnthropometryEntry & { persistedInWorker: boolean }> =
      persisted.map((entry) => {
        if (entry.sourceId) seenSourceIds.add(entry.sourceId);
        const p = parseMetricNumber(entry.peso);
        const t = normalizeHeightToCm(entry.talla);
        const c = normalizeWaistToCm(entry.cintura);
        seenFingerprints.add(`${entry.fecha}|${p ?? ''}|${t ?? ''}|${c ?? ''}`);
        return { ...entry, persistedInWorker: true };
      });

    const appendIfUnique = (
      source: AnthropometrySource,
      sourceId: string,
      fechaRaw: string | undefined,
      pesoRaw: string | number | null | undefined,
      tallaRaw: string | number | null | undefined,
      cinturaRaw: string | number | null | undefined
    ) => {
      const peso = parseMetricNumber(pesoRaw);
      const talla = normalizeHeightToCm(tallaRaw);
      const cintura = normalizeWaistToCm(cinturaRaw);
      if (peso === null && talla === null && cintura === null) return;
      if (sourceId && seenSourceIds.has(sourceId)) return;
      const fecha =
        normalizeBirthDateToISO(fechaRaw) ||
        (fechaRaw || '').slice(0, 10) ||
        new Date().toISOString().slice(0, 10);
      const fp = `${fecha}|${peso ?? ''}|${talla ?? ''}|${cintura ?? ''}`;
      if (seenFingerprints.has(fp)) return;
      if (sourceId) seenSourceIds.add(sourceId);
      seenFingerprints.add(fp);

      const bmi = calculateBMIValue(peso, talla);
      const risk = calculateWaistToHeightRisk(cintura, talla);
      rows.push({
        id: `LEGACY_${sourceId || rows.length}`,
        sourceId,
        fecha,
        source,
        peso: peso ?? '',
        talla: talla ?? '',
        cintura: cintura ?? '',
        imc: bmi.label || '',
        ratio: risk.ratio !== null ? risk.ratioLabel : '',
        riskTitle: risk.ratio !== null ? risk.title : '',
        updatedAt: fecha,
        persistedInWorker: false,
      });
    };

    consolidated.morbidityRecords.forEach((r) => {
      appendIfUnique('atenciones', r.id, r.fecha, r.peso, r.talla, r.cintura);
    });

    if (consolidated.priorityRecord) {
      const pr = consolidated.priorityRecord;
      pr.evoluciones.forEach((ev) => {
        appendIfUnique(
          'grupos-prioritarios',
          ev.id,
          ev.fecha,
          ev.peso,
          ev.talla,
          ev.cintura
        );
      });
      if (pr.evoluciones.length === 0) {
        appendIfUnique(
          'grupos-prioritarios',
          `PG_BASE_${pr.id}`,
          selectedWorker.updatedAt,
          pr.peso,
          pr.talla,
          pr.cintura
        );
      }
    }

    consolidated.certificates.forEach((c) => {
      appendIfUnique(
        'certificados',
        c.id,
        c.issueDate,
        c.vitals?.weight,
        c.vitals?.height,
        c.vitals?.waist
      );
    });

    return rows.sort((a, b) =>
      `${b.fecha}|${b.updatedAt}`.localeCompare(`${a.fecha}|${a.updatedAt}`)
    );
  }, [selectedWorker, consolidated]);

  const activeWorkerId = selectedWorker?.workerId || '';

  const currentFolderState = useMemo<WorkerFolderState>(() => {
    if (!activeWorkerId) return EMPTY_WORKER_FOLDER_STATE;
    const saved = folderByWorker[activeWorkerId];
    if (saved) return saved;
    return {
      ...EMPTY_WORKER_FOLDER_STATE,
      savedFolderNameHint: loadLastFolderNameFromLocal(activeWorkerId),
    };
  }, [activeWorkerId, folderByWorker]);

  const folderByWorkerRef = useRef(folderByWorker);
  folderByWorkerRef.current = folderByWorker;
  const masterLinkedKeyByWorkerRef = useRef<Record<string, string>>({});

  const updateWorkerFolderState = useCallback(
    (workerId: string, patch: Partial<WorkerFolderState>) => {
      if (!workerId) return;
      setFolderByWorker((prev) => {
        const current = prev[workerId] || {
          ...EMPTY_WORKER_FOLDER_STATE,
          savedFolderNameHint: loadLastFolderNameFromLocal(workerId),
        };
        return {
          ...prev,
          [workerId]: {
            ...current,
            ...patch,
          },
        };
      });
    },
    []
  );

  const isInsideIframe = useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const persistWorkerCacheToIDB = useCallback(
    (
      workerId: string,
      overrides?: {
        folderName?: string;
        connectionMode?: 'none' | 'input-tree' | 'fs-api';
        folders?: string[];
        localDocs?: LocalFolderDocEntry[];
        sessionDocs?: LocalFolderDocEntry[];
      }
    ) => {
      if (!workerId) return;
      const folderState = folderByWorker[workerId] || EMPTY_WORKER_FOLDER_STATE;
      const mode = overrides?.connectionMode ?? folderState.connectionMode;
      const folderName =
        overrides?.folderName ?? folderState.connectedFolderName ?? '';
      const folders = overrides?.folders ?? folderState.folders ?? [];
      const localDocs =
        mode === 'fs-api'
          ? []
          : overrides?.localDocs ?? folderState.localDocs ?? [];
      const sessDocs =
        overrides?.sessionDocs ?? sessionDocsByWorker[workerId] ?? [];
      const combined = [...sessDocs, ...localDocs];
      void saveWorkerLocalCacheToIDB(workerId, {
        folderName,
        connectionMode: mode,
        folders,
        entries: combined,
      });
    },
    [folderByWorker, sessionDocsByWorker]
  );

  // Cargar carpeta individual y caché local guardada en IndexedDB al seleccionar cada historia clínica (0 Firebase)
  useEffect(() => {
    if (!activeWorkerId) return;
    if (loadedIdbWorkersRef.current.has(activeWorkerId)) return;
    loadedIdbWorkersRef.current.add(activeWorkerId);

    let active = true;
    const storedName = loadLastFolderNameFromLocal(activeWorkerId);
    if (storedName) {
      updateWorkerFolderState(activeWorkerId, { savedFolderNameHint: storedName });
    }

    void (async () => {
      const [cached, h] = await Promise.all([
        loadWorkerLocalCacheFromIDB(activeWorkerId),
        loadSavedDirectoryHandle(activeWorkerId),
      ]);
      if (!active) return;

      if (cached) {
        const cachedSess = cached.entries.filter((d) => d.sessionOnly);
        const cachedTreeDocs = cached.entries.filter((d) => !d.sessionOnly);
        if (cachedSess.length > 0) {
          setSessionDocsByWorker((prev) => {
            const existing = prev[activeWorkerId] || [];
            if (existing.length > 0) return prev;
            return { ...prev, [activeWorkerId]: cachedSess };
          });
        }
        if (
          cached.connectionMode === 'input-tree' ||
          cachedTreeDocs.length > 0 ||
          cached.folders.length > 0
        ) {
          const restoredName =
            cached.folderName || storedName || 'Carpeta local';
          if (restoredName) {
            saveLastFolderNameToLocal(activeWorkerId, restoredName);
          }
          updateWorkerFolderState(activeWorkerId, {
            connectedFolderName:
              cached.connectionMode === 'input-tree' ? restoredName : '',
            savedFolderNameHint: restoredName,
            connectionMode:
              cached.connectionMode === 'input-tree' ? 'input-tree' : 'none',
            localDocs: cachedTreeDocs,
            folders: cached.folders,
          });
        }
      }

      if (!h) return;
      const folderLabel = h.name || storedName || 'Carpeta PC';
      saveLastFolderNameToLocal(activeWorkerId, folderLabel);
      updateWorkerFolderState(activeWorkerId, {
        savedHandleHint: h,
        savedFolderNameHint: folderLabel,
        sourceMode: 'individual',
      });

      const alreadyGranted = await queryDirectoryPermission(h, 'read');
      if (!active || !alreadyGranted) return;
      setScanningFolder(true);
      try {
        const scanned = await scanDirectoryTree(h);
        if (!active) return;
        updateWorkerFolderState(activeWorkerId, {
          rootHandle: h,
          savedHandleHint: h,
          savedFolderNameHint: folderLabel,
          connectedFolderName: folderLabel,
          connectionMode: 'fs-api',
          sourceMode: 'individual',
          localDocs: scanned.docs,
          folders: scanned.folders,
          skippedFolders: scanned.skippedFolders,
        });
      } catch {
        // Esperar clic del usuario si la lectura silenciosa no estuvo disponible
      } finally {
        if (active) setScanningFolder(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [activeWorkerId, updateWorkerFolderState]);

  // Cargar Carpeta Maestra guardada en IndexedDB al montar (0 Firebase)
  useEffect(() => {
    let active = true;
    void (async () => {
      const mh = await loadMasterDirectoryHandle();
      if (!active || !mh) return;
      const label = mh.name || loadMasterFolderName() || 'Carpeta Maestra';
      saveMasterFolderName(label);
      setMasterHintHandle(mh);
      setMasterFolderName(label);
      const granted = await queryDirectoryPermission(mh, 'read');
      if (active && granted) {
        setMasterHandle(mh);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Auto-vincular subcarpeta del trabajador dentro de la Carpeta Maestra (Áreas / Trabajador)
  const selectedWorkerNameForMaster = selectedWorker?.workerName || '';
  const selectedWorkerAreaForMaster = selectedWorker
    ? getWorkAreaLabel(selectedWorker)
    : '';
  const isIndividualOverrideForActive = Boolean(
    activeWorkerId && individualOverrideByWorker[activeWorkerId]
  );

  useEffect(() => {
    if (!activeWorkerId || !selectedWorkerNameForMaster) return;
    if (!masterHandle && !masterFallbackTree) return;
    if (isIndividualOverrideForActive) return;

    const existing = folderByWorkerRef.current[activeWorkerId];
    if (
      existing &&
      existing.connectionMode !== 'none' &&
      existing.sourceMode === 'individual'
    ) {
      return;
    }

    const masterSourceKey = masterHandle
      ? `fs:${masterHandle.name}`
      : masterFallbackTree
        ? `tree:${masterFallbackTree.rootFolderName}`
        : '';
    if (
      masterSourceKey &&
      masterLinkedKeyByWorkerRef.current[activeWorkerId] === masterSourceKey &&
      existing &&
      existing.sourceMode === 'master'
    ) {
      return;
    }

    let cancelled = false;
    const wid = activeWorkerId;

    if (masterHandle) {
      masterLinkedKeyByWorkerRef.current[wid] = masterSourceKey;
      void (async () => {
        setScanningFolder(true);
        try {
          const match = await findWorkerSubfolderInMaster(
            masterHandle,
            selectedWorkerNameForMaster,
            wid,
            selectedWorkerAreaForMaster
          );
          if (cancelled) return;
          if (match) {
            const scanned = await scanDirectoryTree(match.dirHandle);
            if (cancelled) return;
            const skippedNote =
              scanned.skippedFolders.length > 0
                ? ` · ${scanned.skippedFolders.length} subcarpeta(s) no accesible(s)`
                : '';
            updateWorkerFolderState(wid, {
              rootHandle: match.dirHandle,
              connectedFolderName: match.folderName,
              savedFolderNameHint: match.folderName,
              connectionMode: 'fs-api',
              sourceMode: 'master',
              detectedArea: match.detectedArea,
              localDocs: scanned.docs,
              folders: scanned.folders,
              skippedFolders: scanned.skippedFolders,
              statusNote: match.detectedArea
                ? `Carpeta vinculada automáticamente desde "${masterHandle.name} / ${match.detectedArea} / ${match.folderName}" (${scanned.docs.length} archivo(s) · ${scanned.folders.length} subcarpeta(s)${skippedNote} · 0 Firebase).`
                : `Carpeta vinculada automáticamente desde Carpeta Maestra "${match.folderName}" (${scanned.docs.length} archivo(s) · ${scanned.folders.length} subcarpeta(s)${skippedNote} · 0 Firebase).`,
            });
          } else {
            updateWorkerFolderState(wid, {
              sourceMode: 'master',
              statusNote: `Carpeta Maestra "${masterHandle.name}" activa: no se encontró subcarpeta para ${selectedWorkerNameForMaster}. Puedes conectarla manualmente si lo deseas.`,
            });
          }
        } catch (err) {
          if (!cancelled) {
            const msg =
              err instanceof Error
                ? err.message
                : 'No se pudo leer la subcarpeta desde la Carpeta Maestra.';
            updateWorkerFolderState(wid, {
              sourceMode: 'master',
              statusNote: `Error al leer la Carpeta Maestra "${masterHandle.name}": ${msg}`,
            });
          }
        } finally {
          if (!cancelled) setScanningFolder(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    if (masterFallbackTree) {
      masterLinkedKeyByWorkerRef.current[wid] = masterSourceKey;
      const match = extractWorkerDocsFromMasterTree(
        masterFallbackTree.entries,
        masterFallbackTree.folders,
        selectedWorkerNameForMaster,
        wid,
        selectedWorkerAreaForMaster
      );
      if (match) {
        updateWorkerFolderState(wid, {
          rootHandle: null,
          connectedFolderName: match.folderName,
          savedFolderNameHint: match.folderName,
          connectionMode: 'input-tree',
          sourceMode: 'master',
          detectedArea: match.detectedArea,
          localDocs: match.entries,
          folders: match.folders,
          statusNote: match.detectedArea
            ? `Carpeta vinculada desde "${masterFallbackTree.rootFolderName} / ${match.detectedArea} / ${match.folderName}" (${match.entries.length} archivo(s) · 0 Firebase).`
            : `Carpeta vinculada desde "${masterFallbackTree.rootFolderName} / ${match.folderName}" (${match.entries.length} archivo(s) · 0 Firebase).`,
        });
      } else {
        updateWorkerFolderState(wid, {
          sourceMode: 'master',
          statusNote: `Carpeta Maestra "${masterFallbackTree.rootFolderName}" activa: no se encontró subcarpeta para ${selectedWorkerNameForMaster}. Puedes conectarla manualmente si lo deseas.`,
        });
      }
    }
  }, [
    activeWorkerId,
    selectedWorkerNameForMaster,
    selectedWorkerAreaForMaster,
    masterHandle,
    masterFallbackTree,
    isIndividualOverrideForActive,
    updateWorkerFolderState,
  ]);

  const currentBrowsePath = activeWorkerId
    ? currentFolderPathByWorker[activeWorkerId] || ''
    : '';

  // Todos los archivos y subcarpetas visibles en la mini ventana del trabajador
  const explorerView = useMemo(() => {
    if (!selectedWorker) {
      return {
        allDocs: [] as LocalFolderDocEntry[],
        allFolders: [] as Array<{
          name: string;
          fullPath: string;
          parentPath: string;
          depth: number;
          itemCount: number;
          hasChildren: boolean;
        }>,
        subFolders: [] as Array<{
          name: string;
          fullPath: string;
          itemCount: number;
          childFolderCount: number;
        }>,
        files: [] as LocalFolderDocEntry[],
        breadcrumbs: [] as Array<{ name: string; path: string }>,
      };
    }

    const sessionList = sessionDocsByWorker[selectedWorker.workerId] || [];
    const allDocs: LocalFolderDocEntry[] = [
      ...sessionList,
      ...currentFolderState.localDocs,
    ];

    const folderSet = new Set<string>();
    const addFolderWithAncestors = (rawPath: string) => {
      const parts = (rawPath || '')
        .replace(/\\/g, '/')
        .replace(/^\/+|\/+$/g, '')
        .split('/')
        .filter(Boolean);
      for (let i = 0; i < parts.length; i++) {
        folderSet.add(parts.slice(0, i + 1).join('/'));
      }
    };
    (currentFolderState.folders || []).forEach(addFolderWithAncestors);
    allDocs.forEach((d) => addFolderWithAncestors(d.folderPath));

    const sortedFolderPaths = Array.from(folderSet).sort((a, b) => a.localeCompare(b));
    const allFolders = sortedFolderPaths.map((fullPath) => {
      const parts = fullPath.split('/');
      const name = parts[parts.length - 1] || fullPath;
      const parentPath = parts.slice(0, -1).join('/');
      const depth = Math.max(0, parts.length - 1);
      const itemCount = allDocs.filter((d) => {
        const dfp = (d.folderPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        return dfp === fullPath || dfp.startsWith(`${fullPath}/`);
      }).length;
      const childFolderCount = sortedFolderPaths.filter((p) => {
        if (!p.startsWith(`${fullPath}/`)) return false;
        const rest = p.slice(fullPath.length + 1);
        return Boolean(rest && !rest.includes('/'));
      }).length;
      const hasChildren = childFolderCount > 0;
      return { name, fullPath, parentPath, depth, itemCount, hasChildren, childFolderCount };
    });

    const q = localDocFilter.trim().toLowerCase();
    const childFolderMap = new Map<
      string,
      { name: string; fullPath: string; itemCount: number; childFolderCount: number }
    >();

    allFolders.forEach((folderObj) => {
      const cleanFp = folderObj.fullPath;

      if (q) {
        if (
          cleanFp.toLowerCase().includes(q) ||
          folderObj.name.toLowerCase().includes(q)
        ) {
          childFolderMap.set(cleanFp, {
            name: folderObj.name,
            fullPath: cleanFp,
            itemCount: folderObj.itemCount,
            childFolderCount: folderObj.childFolderCount,
          });
        }
        return;
      }

      if (currentBrowsePath) {
        if (!cleanFp.startsWith(`${currentBrowsePath}/`)) return;
        const remainder = cleanFp.slice(currentBrowsePath.length + 1);
        if (!remainder || remainder.includes('/')) return;
        childFolderMap.set(cleanFp, {
          name: remainder,
          fullPath: cleanFp,
          itemCount: folderObj.itemCount,
          childFolderCount: folderObj.childFolderCount,
        });
      } else {
        if (cleanFp.includes('/')) return;
        childFolderMap.set(cleanFp, {
          name: cleanFp,
          fullPath: cleanFp,
          itemCount: folderObj.itemCount,
          childFolderCount: folderObj.childFolderCount,
        });
      }
    });

    const files = q
      ? allDocs.filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            d.relativePath.toLowerCase().includes(q)
        )
      : includeSubfolderDocs
        ? currentBrowsePath
          ? allDocs.filter((d) => {
              const dfp = (d.folderPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
              return (
                dfp === currentBrowsePath ||
                dfp.startsWith(`${currentBrowsePath}/`)
              );
            })
          : allDocs
        : allDocs.filter((d) => {
            const dfp = (d.folderPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
            return dfp === currentBrowsePath;
          });

    const crumbsRaw = currentBrowsePath.split('/').filter(Boolean);
    const breadcrumbs = crumbsRaw.map((seg, idx) => ({
      name: seg,
      path: crumbsRaw.slice(0, idx + 1).join('/'),
    }));

    return {
      allDocs,
      allFolders,
      subFolders: Array.from(childFolderMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name)
      ),
      files,
      breadcrumbs,
    };
  }, [
    selectedWorker,
    currentFolderState.localDocs,
    currentFolderState.folders,
    sessionDocsByWorker,
    localDocFilter,
    currentBrowsePath,
    includeSubfolderDocs,
  ]);

  const matchedCountForWorker = explorerView.allDocs.length;

  const handleChooseWorker = (workerId: string) => {
    setActiveId(workerId);
    setSelectionAnimTick((t) => t + 1);
    setOpenTabs(DEFAULT_CLOSED_TABS);
    setEditingAnthro(false);
    setLocalDocFilter('');
    setDocDeleteCandidate(null);
    setShowNewFolderInput(false);
    setNewFolderNameInput('');
    setIsWorkerListMinimized(true);
    handleClosePreview();
    onSelectWorkerId?.(workerId);
  };

  const handleMaximizeWorkerList = () => {
    setIsWorkerListMinimized(false);
    window.setTimeout(() => {
      workerSearchInputRef.current?.focus({ preventScroll: true });
      workerSearchInputRef.current?.select();
    }, 180);
  };

  const notifyLocal = useCallback(
    (msg: string, type: 'success' | 'error' | 'info' = 'info', targetWorkerId?: string) => {
      const wid = targetWorkerId || activeWorkerId;
      if (wid) {
        updateWorkerFolderState(wid, { statusNote: msg });
      }
      onNotify?.(msg, type);
    },
    [activeWorkerId, onNotify, updateWorkerFolderState]
  );

  const loadFromDirectoryHandle = useCallback(
    async (
      handle: FileSystemDirectoryHandle,
      workerId: string,
      options?: {
        requestWrite?: boolean;
        silent?: boolean;
        preserveMaster?: boolean;
        detectedArea?: string;
        keepBrowsePath?: boolean;
      }
    ): Promise<FileSystemDirectoryHandle | null> => {
      if (!workerId) return null;
      setScanningFolder(true);
      try {
        const mode: 'read' | 'readwrite' = options?.requestWrite ? 'readwrite' : 'read';
        let granted = await ensureDirectoryPermission(handle, mode);
        if (!granted && mode === 'readwrite') {
          granted = await ensureDirectoryPermission(handle, 'read');
        }
        if (!granted) {
          notifyLocal(
            'Se necesita permiso de lectura sobre la carpeta seleccionada.',
            'error',
            workerId
          );
          return null;
        }
        const scanned = await scanDirectoryTree(handle);
        const folderLabel = handle.name || 'Carpeta PC';
        if (!options?.preserveMaster) {
          saveLastFolderNameToLocal(workerId, folderLabel);
        }
        updateWorkerFolderState(workerId, {
          rootHandle: handle,
          savedHandleHint: options?.preserveMaster ? null : handle,
          savedFolderNameHint: folderLabel,
          connectedFolderName: folderLabel,
          connectionMode: 'fs-api',
          sourceMode: options?.preserveMaster ? 'master' : 'individual',
          detectedArea: options?.preserveMaster ? options.detectedArea : undefined,
          localDocs: scanned.docs,
          folders: scanned.folders,
          skippedFolders: scanned.skippedFolders,
        });
        if (!options?.preserveMaster) {
          setIndividualOverrideByWorker((prev) => ({ ...prev, [workerId]: true }));
          await saveDirectoryHandleToIndexedDB(handle, workerId);
        }
        if (!options?.keepBrowsePath) {
          setCurrentFolderPathByWorker((prev) => ({ ...prev, [workerId]: '' }));
        }
        if (!options?.silent) {
          const skippedMsg =
            scanned.skippedFolders.length > 0
              ? ` · ${scanned.skippedFolders.length} subcarpeta(s) no accesible(s)`
              : '';
          notifyLocal(
            options?.preserveMaster
              ? `Carpeta "${folderLabel}" actualizada (${scanned.docs.length} archivo(s) · ${scanned.folders.length} subcarpeta(s)${skippedMsg} · 0 Firebase).`
              : `Carpeta individual "${folderLabel}" conectada (${scanned.docs.length} archivo(s) · ${scanned.folders.length} subcarpeta(s)${skippedMsg} · 0 consumo Firebase).`,
            'success',
            workerId
          );
        }
        return handle;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo leer la carpeta seleccionada.';
        notifyLocal(msg, 'error', workerId);
        return null;
      } finally {
        setScanningFolder(false);
      }
    },
    [notifyLocal, updateWorkerFolderState]
  );

  const handleLoadSavedMasterHandle = async (handle: FileSystemDirectoryHandle) => {
    setScanningFolder(true);
    try {
      let granted = await ensureDirectoryPermission(handle, 'readwrite');
      if (!granted) {
        granted = await ensureDirectoryPermission(handle, 'read');
      }
      if (!granted) {
        onNotify?.('Se necesita permiso de lectura sobre la Carpeta Maestra.', 'error');
        return;
      }
      const label = handle.name || 'Carpeta Maestra';
      saveMasterFolderName(label);
      masterLinkedKeyByWorkerRef.current = {};
      await saveMasterDirectoryHandleToIDB(handle);
      setMasterHintHandle(handle);
      setMasterHandle(handle);
      setMasterFolderName(label);
      setMasterFallbackTree(null);
      onNotify?.(
        `Carpeta Maestra "${label}" conectada (busca automáticamente por Área y Trabajador · 0 Firebase).`,
        'success'
      );
    } finally {
      setScanningFolder(false);
    }
  };

  const handleConnectMasterFolder = async () => {
    if (isDirectoryPickerSupported()) {
      try {
        const picker = (
          window as unknown as {
            showDirectoryPicker: (opts?: {
              mode?: string;
              startIn?: FileSystemHandle | string;
            }) => Promise<FileSystemDirectoryHandle>;
          }
        ).showDirectoryPicker;
        const startIn = masterHandle || masterHintHandle || 'documents';
        let handle: FileSystemDirectoryHandle;
        try {
          handle = await picker({ mode: 'readwrite', startIn });
        } catch (err) {
          const domName = err instanceof DOMException ? err.name : '';
          if (domName === 'AbortError') return;
          if (domName === 'SecurityError') {
            fallbackMasterDirInputRef.current?.click();
            return;
          }
          try {
            handle = await picker({ mode: 'read', startIn });
          } catch (innerErr) {
            const innerName = innerErr instanceof DOMException ? innerErr.name : '';
            if (innerName === 'AbortError') return;
            handle = await picker({ mode: 'read' });
          }
        }
        await handleLoadSavedMasterHandle(handle);
        return;
      } catch (err) {
        const domName = err instanceof DOMException ? err.name : '';
        if (domName === 'AbortError') return;
      }
    }
    fallbackMasterDirInputRef.current?.click();
  };

  const handleFallbackMasterSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setScanningFolder(true);
    try {
      const { rootFolderName, entries, folders: scannedFolders } =
        scanFileListFromInput(files);
      const dirs = Array.from(
        new Set([...scannedFolders, ...extractSubfoldersFromEntries(entries)])
      ).sort((a, b) => a.localeCompare(b));
      saveMasterFolderName(rootFolderName);
      masterLinkedKeyByWorkerRef.current = {};
      setMasterHandle(null);
      setMasterFolderName(rootFolderName);
      setMasterFallbackTree({ rootFolderName, entries, folders: dirs });
      onNotify?.(
        `Carpeta Maestra "${rootFolderName}" cargada en modo solo lectura (${dirs.length} subcarpetas, ${entries.length} archivos). Para guardar archivos automáticamente en disco, abre la app directamente en Chrome o Edge.`,
        'info'
      );
    } finally {
      setScanningFolder(false);
      e.target.value = '';
    }
  };

  const handleDisconnectMasterFolder = async () => {
    saveMasterFolderName('');
    masterLinkedKeyByWorkerRef.current = {};
    setMasterHandle(null);
    setMasterHintHandle(null);
    setMasterFolderName('');
    setMasterFallbackTree(null);
    setFolderByWorker((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((wid) => {
        if (next[wid]?.sourceMode === 'master') {
          next[wid] = { ...EMPTY_WORKER_FOLDER_STATE };
        }
      });
      return next;
    });
    await clearMasterDirectoryHandle();
    onNotify?.('Carpeta Maestra desconectada.', 'info');
  };

  const toggleTab = (key: HistoryTabKey) => {
    const willOpen = !openTabs[key];
    setOpenTabs((prev) => ({ ...prev, [key]: willOpen }));
    if (
      key === 'localFiles' &&
      willOpen &&
      activeWorkerId &&
      currentFolderState.connectionMode === 'none' &&
      currentFolderState.savedHandleHint
    ) {
      void loadFromDirectoryHandle(currentFolderState.savedHandleHint, activeWorkerId, {
        silent: true,
      });
    }
  };

  const anyTabOpen = Object.values(openTabs).some(Boolean);
  const toggleAllTabs = () => {
    const nextVal = !anyTabOpen;
    setOpenTabs({
      priority: nextVal,
      immunizations: nextVal,
      morbidity: nextVal,
      emo: nextVal,
      localFiles: nextVal,
      certificates: nextVal,
    });
    if (
      nextVal &&
      activeWorkerId &&
      currentFolderState.connectionMode === 'none' &&
      currentFolderState.savedHandleHint
    ) {
      void loadFromDirectoryHandle(currentFolderState.savedHandleHint, activeWorkerId, {
        silent: true,
      });
    }
  };

  const getWorkerFolderLabel = useCallback(
    (workerId: string): string => {
      const masterName =
        masterHandle?.name ||
        masterHintHandle?.name ||
        (masterFallbackTree ? masterFallbackTree.rootFolderName : '') ||
        masterFolderName ||
        loadMasterFolderName() ||
        '';
      const st = folderByWorker[workerId];
      // Priorizar mostrar la Carpeta Maestra cuando existe un handle escribible
      if (masterHandle || masterHintHandle) {
        if (st?.sourceMode === 'master' && st.connectedFolderName) {
          return `${masterName} / ${st.connectedFolderName}`;
        }
        return masterName ? `Maestra: ${masterName}` : '';
      }
      // Carpeta individual con handle directo (solo si no hay Carpeta Maestra)
      if (st?.rootHandle && st.connectedFolderName) {
        return st.connectedFolderName;
      }
      // Fallback de solo lectura (webkitdirectory / iframe)
      if (masterFallbackTree) {
        return `Solo lectura: ${masterFallbackTree.rootFolderName}`;
      }
      const own =
        st?.connectedFolderName ||
        st?.savedFolderNameHint ||
        loadLastFolderNameFromLocal(workerId) ||
        '';
      return own || (masterName ? `Maestra: ${masterName}` : '');
    },
    [folderByWorker, masterHandle, masterHintHandle, masterFallbackTree, masterFolderName]
  );

  const isFolderReadOnlyForWorker = useCallback(
    (workerId: string): boolean => {
      if (masterHandle || masterHintHandle) return false;
      const st = folderByWorker[workerId];
      if (st?.rootHandle) return false;
      if (masterFallbackTree) return true;
      return false;
    },
    [folderByWorker, masterHandle, masterHintHandle, masterFallbackTree]
  );

  const handleConnectFolderForWorker = useCallback(
    async (_targetWorker: WorkerProfile): Promise<boolean> => {
      if (!isDirectoryPickerSupported()) {
        onNotify?.(
          'Tu navegador no permite escritura directa en carpetas locales. Usa Chrome o Edge.',
          'info'
        );
        return false;
      }
      try {
        const picker = (
          window as unknown as {
            showDirectoryPicker: (opts?: {
              mode?: string;
              startIn?: FileSystemHandle | string;
            }) => Promise<FileSystemDirectoryHandle>;
          }
        ).showDirectoryPicker;
        const startIn = masterHandle || masterHintHandle || 'documents';
        let handle: FileSystemDirectoryHandle;
        try {
          handle = await picker({ mode: 'readwrite', startIn });
        } catch (err) {
          const domName = err instanceof DOMException ? err.name : '';
          if (domName === 'AbortError') return false;
          if (domName === 'SecurityError') {
            onNotify?.(
              'La vista integrada bloqueó el acceso de escritura a la carpeta. Abre la app en una pestaña directa de Chrome o Edge para guardar en la Carpeta Maestra.',
              'error'
            );
            return false;
          }
          handle = await picker({ mode: 'readwrite' });
        }
        await handleLoadSavedMasterHandle(handle);
        return true;
      } catch (err) {
        const domName = err instanceof DOMException ? err.name : '';
        if (domName === 'AbortError') return false;
        onNotify?.(
          err instanceof Error
            ? err.message
            : 'No se pudo conectar la Carpeta Maestra.',
          'error'
        );
        return false;
      }
    },
    [masterHandle, masterHintHandle, onNotify]
  );

  // IMPORTANTE: Se invoca al INICIO del clic (antes de await de red o generación PDF/Excel)
  // para que Chrome/Edge conserve el gesto del usuario y permita mostrar el aviso "Editar archivos".
  const ensureWritePermissionForWorker = useCallback(
    async (
      targetWorker: WorkerProfile
    ): Promise<{ ok: boolean; error?: string; readOnlyFallback?: boolean }> => {
      const activeMaster = masterHandle || masterHintHandle;
      if (activeMaster) {
        const perm = await ensureDirectoryPermissionDetailed(activeMaster, 'readwrite');
        if (!perm.granted) {
          return { ok: false, error: perm.message };
        }
        if (!masterHandle) {
          const label = activeMaster.name || loadMasterFolderName() || 'Carpeta Maestra';
          saveMasterFolderName(label);
          setMasterHintHandle(activeMaster);
          setMasterHandle(activeMaster);
          setMasterFolderName(label);
        }
        return { ok: true };
      }

      const wid = targetWorker.workerId;
      const st = folderByWorkerRef.current[wid];
      if (st?.rootHandle) {
        const perm = await ensureDirectoryPermissionDetailed(st.rootHandle, 'readwrite');
        if (!perm.granted) {
          return { ok: false, error: perm.message };
        }
        return { ok: true };
      }

      if (masterFallbackTree) {
        return {
          ok: false,
          readOnlyFallback: true,
          error: `La Carpeta Maestra "${masterFallbackTree.rootFolderName}" está en modo solo lectura (sin permiso de escritura). Abre la app en Chrome/Edge directamente y vuelve a conectarla.`,
        };
      }

      return {
        ok: false,
        error:
          'No hay Carpeta Maestra conectada. Haz clic en "Conectar Carpeta Maestra" para definir la ruta de guardado.',
      };
    },
    [masterHandle, masterHintHandle, masterFallbackTree]
  );

  const handleSaveFilesForWorker = useCallback(
    async (
      targetWorker: WorkerProfile,
      files: File[],
      options?: { silent?: boolean }
    ): Promise<{
      ok: boolean;
      savedPath?: string;
      error?: string;
      readOnlyFallback?: boolean;
      permissionDenied?: boolean;
    }> => {
      const wid = targetWorker.workerId;
      const st = folderByWorkerRef.current[wid];
      let targetRoot: FileSystemDirectoryHandle | null = null;
      let targetSubfolder = '';
      let displayPrefix = '';

      // 1) PRIORIDAD: Carpeta Maestra (en memoria o recuperada desde IndexedDB) como ruta oficial de guardado
      let activeMaster: FileSystemDirectoryHandle | null =
        masterHandle || masterHintHandle || (await loadMasterDirectoryHandle());

      if (activeMaster) {
        const perm = await ensureDirectoryPermissionDetailed(activeMaster, 'readwrite');
        if (!perm.granted) {
          return {
            ok: false,
            permissionDenied: true,
            error: perm.message,
          };
        }
        if (!masterHandle) {
          const label = activeMaster.name || loadMasterFolderName() || 'Carpeta Maestra';
          saveMasterFolderName(label);
          setMasterHintHandle(activeMaster);
          setMasterHandle(activeMaster);
          setMasterFolderName(label);
        }

        const match = await findWorkerSubfolderInMaster(
          activeMaster,
          targetWorker.workerName || '',
          wid,
          getWorkAreaLabel(targetWorker)
        );

        if (match) {
          targetRoot = match.dirHandle;
          displayPrefix = `${activeMaster.name}/${match.relativePath}`;
          updateWorkerFolderState(wid, {
            rootHandle: match.dirHandle,
            connectedFolderName: match.folderName,
            savedFolderNameHint: match.folderName,
            connectionMode: 'fs-api',
            sourceMode: 'master',
            detectedArea: match.detectedArea,
          });
        } else {
          // Si aún no existe subcarpeta para este trabajador dentro de la Carpeta Maestra, se crea automáticamente
          const safeFolderName = (targetWorker.workerName || wid || 'TRABAJADOR')
            .replace(/[\\/:*?"<>|]+/g, '')
            .trim();
          const safeArea = getWorkAreaLabel(targetWorker)
            .replace(/[\\/:*?"<>|]+/g, '')
            .trim();
          let useAreaPrefix = '';
          if (safeArea) {
            try {
              await activeMaster.getDirectoryHandle(safeArea, { create: false });
              useAreaPrefix = safeArea;
            } catch {
              // La carpeta de área no existe en la raíz de la maestra; se creará directo en la raíz
            }
          }
          targetRoot = activeMaster;
          targetSubfolder = useAreaPrefix
            ? `${useAreaPrefix}/${safeFolderName}`
            : safeFolderName;
          displayPrefix = `${activeMaster.name}/${targetSubfolder}`;
        }
      }

      // 2) Fallback: si NO hay Carpeta Maestra configurada, intentar con la carpeta individual vinculada
      if (!targetRoot) {
        if (st?.rootHandle) {
          const perm = await ensureDirectoryPermissionDetailed(st.rootHandle, 'readwrite');
          if (!perm.granted) {
            return {
              ok: false,
              permissionDenied: true,
              error: perm.message,
            };
          }
          targetRoot = st.rootHandle;
          displayPrefix = st.rootHandle.name || st.connectedFolderName || 'Carpeta';
        } else {
          const hint = st?.savedHandleHint || (await loadSavedDirectoryHandle(wid));
          if (hint) {
            targetRoot = await loadFromDirectoryHandle(hint, wid, {
              requestWrite: true,
              silent: Boolean(options?.silent),
            });
            if (targetRoot) {
              displayPrefix = targetRoot.name || 'Carpeta';
            }
          }
        }
      }

      if (!targetRoot) {
        if (masterFallbackTree) {
          return {
            ok: false,
            readOnlyFallback: true,
            error: `La Carpeta Maestra "${masterFallbackTree.rootFolderName}" se cargó en modo solo lectura (sin permiso de escritura). Abre la app directamente en Chrome o Edge y vuelve a conectarla.`,
          };
        }
        return {
          ok: false,
          error:
            'No hay Carpeta Maestra conectada. Haz clic en "Conectar Carpeta Maestra" para definir la ruta de guardado.',
        };
      }

      let lastPath = '';
      let lastError = '';
      let savedCount = 0;
      for (const file of files) {
        const res = await saveFileDirectlyIntoDirectory(
          targetRoot,
          file,
          targetSubfolder
        );
        if (res.ok) {
          savedCount += 1;
          lastPath = displayPrefix ? `${displayPrefix}/${file.name}` : res.savedPath;
        } else if (res.error) {
          lastError = res.error;
        }
      }

      if (savedCount > 0) {
        try {
          let scanTarget: FileSystemDirectoryHandle = targetRoot;
          if (targetSubfolder) {
            let cur = targetRoot;
            for (const seg of targetSubfolder.split('/').filter(Boolean)) {
              cur = await cur.getDirectoryHandle(seg, { create: false });
            }
            scanTarget = cur;
            updateWorkerFolderState(wid, {
              rootHandle: scanTarget,
              connectedFolderName: scanTarget.name,
              savedFolderNameHint: scanTarget.name,
              connectionMode: 'fs-api',
              sourceMode: 'master',
            });
          }
          const scanned = await scanDirectoryTree(scanTarget);
          updateWorkerFolderState(wid, {
            localDocs: scanned.docs,
            folders: scanned.folders,
            skippedFolders: scanned.skippedFolders,
          });
        } catch {
          // non-blocking
        }
        return { ok: true, savedPath: lastPath };
      }

      return {
        ok: false,
        error: lastError || 'No se pudieron guardar los archivos en la Carpeta Maestra.',
      };
    },
    [masterHandle, masterHintHandle, masterFallbackTree, loadFromDirectoryHandle, updateWorkerFolderState]
  );

  const handleConnectFolder = async () => {
    if (!selectedWorker) return;
    const wid = selectedWorker.workerId;
    if (isDirectoryPickerSupported()) {
      try {
        const picker = (
          window as unknown as {
            showDirectoryPicker: (opts?: {
              mode?: string;
              startIn?: FileSystemHandle | string;
            }) => Promise<FileSystemDirectoryHandle>;
          }
        ).showDirectoryPicker;
        const startIn =
          currentFolderState.rootHandle ||
          currentFolderState.savedHandleHint ||
          'documents';
        let handle: FileSystemDirectoryHandle;
        try {
          handle = await picker({ mode: 'readwrite', startIn });
        } catch (err) {
          const domName = err instanceof DOMException ? err.name : '';
          if (domName === 'AbortError') return;
          if (domName === 'SecurityError') {
            fallbackDirInputRef.current?.click();
            return;
          }
          try {
            handle = await picker({ mode: 'read', startIn });
          } catch (innerErr) {
            const innerName = innerErr instanceof DOMException ? innerErr.name : '';
            if (innerName === 'AbortError') return;
            handle = await picker({ mode: 'read' });
          }
        }
        await loadFromDirectoryHandle(handle, wid);
        return;
      } catch (err) {
        const domName = err instanceof DOMException ? err.name : '';
        if (domName === 'AbortError') return;
      }
    }
    fallbackDirInputRef.current?.click();
  };

  const handleFallbackDirectorySelected = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !selectedWorker) return;
    const wid = selectedWorker.workerId;
    setScanningFolder(true);
    try {
      const { rootFolderName, entries, folders: scannedFolders } =
        scanFileListFromInput(files);
      const dirs = Array.from(
        new Set([...scannedFolders, ...extractSubfoldersFromEntries(entries)])
      ).sort((a, b) => a.localeCompare(b));
      saveLastFolderNameToLocal(wid, rootFolderName);
      setIndividualOverrideByWorker((prev) => ({ ...prev, [wid]: true }));
      updateWorkerFolderState(wid, {
        rootHandle: null,
        connectedFolderName: rootFolderName,
        savedFolderNameHint: rootFolderName,
        connectionMode: 'input-tree',
        sourceMode: 'individual',
        detectedArea: undefined,
        localDocs: entries,
        folders: dirs,
      });
      persistWorkerCacheToIDB(wid, {
        folderName: rootFolderName,
        connectionMode: 'input-tree',
        folders: dirs,
        localDocs: entries,
      });
      setCurrentFolderPathByWorker((prev) => ({ ...prev, [wid]: '' }));
      notifyLocal(
        `Carpeta "${rootFolderName}" guardada localmente para ${selectedWorker.workerName} (${dirs.length} subcarpeta(s), ${entries.length} PDF/Word/Excel · 0 Firebase).`,
        'success',
        wid
      );
    } finally {
      setScanningFolder(false);
      e.target.value = '';
    }
  };

  const handleRefreshConnectedFolder = async () => {
    if (!selectedWorker) return;
    const target = currentFolderState.rootHandle || currentFolderState.savedHandleHint;
    if (!target) {
      fallbackDirInputRef.current?.click();
      return;
    }
    const isMaster = currentFolderState.sourceMode === 'master';
    await loadFromDirectoryHandle(target, selectedWorker.workerId, {
      preserveMaster: isMaster,
      detectedArea: currentFolderState.detectedArea,
      keepBrowsePath: true,
    });
  };

  const handleDisconnectFolder = async () => {
    if (!selectedWorker) return;
    const wid = selectedWorker.workerId;
    saveLastFolderNameToLocal(wid, '');
    setIndividualOverrideByWorker((prev) => ({ ...prev, [wid]: true }));
    setFolderByWorker((prev) => ({
      ...prev,
      [wid]: { ...EMPTY_WORKER_FOLDER_STATE },
    }));
    setSessionDocsByWorker((prev) => {
      if (!prev[wid]) return prev;
      const next = { ...prev };
      delete next[wid];
      return next;
    });
    setCurrentFolderPathByWorker((prev) => ({ ...prev, [wid]: '' }));
    handleClosePreview();
    await Promise.all([
      clearSavedDirectoryHandle(wid),
      clearWorkerLocalCacheFromIDB(wid),
    ]);
  };

  const handleUseMasterForWorker = () => {
    if (!selectedWorker) return;
    const wid = selectedWorker.workerId;
    delete masterLinkedKeyByWorkerRef.current[wid];
    setIndividualOverrideByWorker((prev) => {
      const next = { ...prev };
      delete next[wid];
      return next;
    });
    setFolderByWorker((prev) => ({
      ...prev,
      [wid]: { ...EMPTY_WORKER_FOLDER_STATE },
    }));
  };

  const cloneWordBlocks = (blocks: WordXmlBlock[]): WordXmlBlock[] =>
    blocks.map((b) =>
      b.kind === 'paragraph'
        ? { kind: 'paragraph', paragraph: { ...b.paragraph, path: [...b.paragraph.path] } }
        : {
            kind: 'table',
            id: b.id,
            rows: b.rows.map((r) =>
              r.map((cell) => ({
                ...cell,
                paragraphs: cell.paragraphs.map((p) => ({
                  ...p,
                  path: [...p.path],
                })),
              }))
            ),
          }
    );

  const handleOpenPreview = async (
    entry: LocalFolderDocEntry,
    options?: { startEdit?: boolean }
  ) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
    }
    setPreviewDoc(entry);
    setPreviewExcelSheets([]);
    setActiveExcelSheetIdx(0);
    setPreviewWordBlocks([]);
    setEditedWordBlocks([]);
    setPreviewWordHtml('');
    setPreviewWordWarnings([]);
    setPreviewWordIsLegacy(false);
    setIsEditingDoc(false);
    setHasUnsavedDocEdits(false);
    setPreviewError('');
    setPreviewLoading(true);

    try {
      const fileObj = entry.file || (entry.fileHandle ? await entry.fileHandle.getFile() : null);
      if (!fileObj) {
        setPreviewError('No se pudo acceder al contenido del archivo local.');
        return;
      }
      if (entry.kind === 'pdf' || entry.kind === 'image') {
        const objUrl = URL.createObjectURL(fileObj);
        setPreviewUrl(objUrl);
      } else if (entry.kind === 'excel') {
        const sheets = await parseFormattedExcelWorkbook(fileObj);
        setPreviewExcelSheets(sheets);
      } else if (entry.kind === 'word') {
        const xmlRes = await parseWordXmlBlocks(fileObj);
        if (xmlRes.isLegacyDoc || xmlRes.blocks.length === 0) {
          const wordRes = await parseWordFilePreview(fileObj);
          setPreviewWordHtml(wordRes.html);
          setPreviewWordWarnings(wordRes.warnings);
          setPreviewWordIsLegacy(wordRes.isLegacyDoc || xmlRes.blocks.length === 0);
          setPreviewWordBlocks([]);
        } else {
          setPreviewWordBlocks(xmlRes.blocks);
          setPreviewWordIsLegacy(false);
          setPreviewWordWarnings([]);
          setWordRenderVersion((v) => v + 1);
        }
        if (options?.startEdit) {
          setEditedWordBlocks(cloneWordBlocks(xmlRes.blocks));
          setIsEditingDoc(true);
        }
      }
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : 'Error al generar vista previa del archivo.'
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleClosePreview = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewDoc(null);
    setPreviewUrl('');
    setPreviewExcelSheets([]);
    setPreviewWordBlocks([]);
    setEditedWordBlocks([]);
    setPreviewWordHtml('');
    setPreviewWordWarnings([]);
    setPreviewWordIsLegacy(false);
    setIsEditingDoc(false);
    setHasUnsavedDocEdits(false);
    setPreviewError('');
    setDesktopOpenDoc(null);
  };

  const handleEnterEditMode = () => {
    if (!previewDoc || previewDoc.kind !== 'word') return;
    setEditedWordBlocks(cloneWordBlocks(previewWordBlocks));
    setHasUnsavedDocEdits(false);
    setIsEditingDoc(true);
  };

  const handleCancelEditMode = () => {
    setIsEditingDoc(false);
    setHasUnsavedDocEdits(false);
    setEditedWordBlocks([]);
  };

  const handleWordParagraphChange = (paragraphId: string, nextText: string) => {
    setEditedWordBlocks((prev) =>
      prev.map((block) => {
        if (block.kind === 'paragraph') {
          if (block.paragraph.id !== paragraphId) return block;
          return {
            ...block,
            paragraph: { ...block.paragraph, text: nextText },
          };
        }
        return {
          ...block,
          rows: block.rows.map((row) =>
            row.map((cell) => ({
              ...cell,
              paragraphs: cell.paragraphs.map((p) =>
                p.id === paragraphId ? { ...p, text: nextText } : p
              ),
            }))
          ),
        };
      })
    );
    setHasUnsavedDocEdits(true);
  };

  const execWordCommand = (command: string, value?: string) => {
    if (!wordEditorRef.current) return;
    wordEditorRef.current.focus();
    try {
      document.execCommand(command, false, value);
      setHasUnsavedDocEdits(true);
    } catch {
      // ignore unsupported command
    }
  };

  const handleSaveEditedDoc = async () => {
    if (!previewDoc || !selectedWorker) return;
    const wid = selectedWorker.workerId;
    setSavingDocEdit(true);

    try {
      const originalFile =
        previewDoc.file ||
        (previewDoc.fileHandle ? await previewDoc.fileHandle.getFile() : undefined);

      let blob: Blob;
      let targetFileName = previewDoc.name;
      let nextWordHtml = previewWordHtml;

      if (previewDoc.kind === 'word') {
        if (!previewWordIsLegacy && editedWordBlocks.length > 0 && originalFile) {
          blob = await patchOriginalDocxWithBlocks(originalFile, editedWordBlocks);
        } else {
          const rawHtml = wordEditorRef.current?.innerHTML ?? previewWordHtml;
          nextWordHtml = sanitizeWordHtml(rawHtml);
          blob = await buildWordDocxBlobFromHtml(nextWordHtml);
          if (previewDoc.ext === 'doc') {
            targetFileName = previewDoc.name.replace(/\.doc$/i, '.docx');
          }
        }
      } else {
        return;
      }

      const writeRes = await overwriteLocalFileOnDisk(
        previewDoc,
        currentFolderState.rootHandle,
        blob,
        targetFileName
      );
      if (!writeRes.ok || !writeRes.file) {
        notifyLocal(
          writeRes.error || 'No se pudieron guardar los cambios en el documento.',
          'error',
          wid
        );
        return;
      }

      const updatedFile = writeRes.file;
      const updatedExt =
        targetFileName.split('.').pop()?.toLowerCase() || previewDoc.ext;
      const updatedRelPath = previewDoc.folderPath
        ? `${previewDoc.folderPath}/${targetFileName}`
        : targetFileName;

      if (writeRes.writtenToDisk && currentFolderState.rootHandle) {
        const scanned = await scanDirectoryTree(currentFolderState.rootHandle);
        updateWorkerFolderState(wid, {
          localDocs: scanned.docs,
          folders: scanned.folders,
          skippedFolders: scanned.skippedFolders,
        });
        const matched =
          scanned.docs.find((d) => d.relativePath === updatedRelPath) ||
          scanned.docs.find((d) => d.name === targetFileName);
        if (matched) {
          setPreviewDoc(matched);
        }
      } else if (previewDoc.sessionOnly) {
        const updatedEntry: LocalFolderDocEntry = {
          ...previewDoc,
          name: targetFileName,
          ext: updatedExt,
          relativePath: updatedRelPath,
          file: updatedFile,
          size: updatedFile.size,
          lastModified: updatedFile.lastModified,
        };
        const nextSessList = (sessionDocsByWorker[wid] || []).map((item) =>
          item.id === previewDoc.id ? updatedEntry : item
        );
        setSessionDocsByWorker((prev) => ({
          ...prev,
          [wid]: nextSessList,
        }));
        persistWorkerCacheToIDB(wid, { sessionDocs: nextSessList });
        setPreviewDoc(updatedEntry);
      } else {
        const updatedEntry: LocalFolderDocEntry = {
          ...previewDoc,
          name: targetFileName,
          ext: updatedExt,
          relativePath: updatedRelPath,
          file: updatedFile,
          fileHandle: writeRes.fileHandle ?? previewDoc.fileHandle,
          size: updatedFile.size,
          lastModified: updatedFile.lastModified,
        };
        const nextLocalDocs = currentFolderState.localDocs.map((item) =>
          item.id === previewDoc.id ? updatedEntry : item
        );
        updateWorkerFolderState(wid, {
          localDocs: nextLocalDocs,
        });
        persistWorkerCacheToIDB(wid, { localDocs: nextLocalDocs });
        setPreviewDoc(updatedEntry);
      }

      if (previewDoc.kind === 'word') {
        const xmlRes = await parseWordXmlBlocks(updatedFile);
        if (!xmlRes.isLegacyDoc && xmlRes.blocks.length > 0) {
          setPreviewWordBlocks(xmlRes.blocks);
          setEditedWordBlocks([]);
          setPreviewWordIsLegacy(false);
          setPreviewWordWarnings([]);
          setWordRenderVersion((v) => v + 1);
        } else {
          setPreviewWordHtml(nextWordHtml);
          setPreviewWordIsLegacy(false);
          setPreviewWordWarnings([]);
        }
      }

      setIsEditingDoc(false);
      setHasUnsavedDocEdits(false);
      notifyLocal(
        writeRes.writtenToDisk
          ? `Cambios guardados en "${targetFileName}" manteniendo el formato original.`
          : `Cambios guardados localmente en "${targetFileName}" con el formato original (0 Firebase). Usa Descargar si deseas guardar una copia en tu equipo.`,
        'success',
        wid
      );
    } catch (err) {
      notifyLocal(
        err instanceof Error ? err.message : 'Error al guardar cambios del documento.',
        'error',
        wid
      );
    } finally {
      setSavingDocEdit(false);
    }
  };

  const handleConfirmDeleteDoc = async (entry: LocalFolderDocEntry) => {
    if (!selectedWorker) return;
    const wid = selectedWorker.workerId;
    setDeletingDoc(true);
    try {
      if (entry.sessionOnly) {
        const nextSessList = (sessionDocsByWorker[wid] || []).filter(
          (d) => d.id !== entry.id
        );
        setSessionDocsByWorker((prev) => ({
          ...prev,
          [wid]: nextSessList,
        }));
        persistWorkerCacheToIDB(wid, { sessionDocs: nextSessList });
        if (previewDoc?.id === entry.id) {
          handleClosePreview();
        }
        setDocDeleteCandidate(null);
        notifyLocal(`Documento "${entry.name}" eliminado de la lista local.`, 'info', wid);
        return;
      }

      if (currentFolderState.connectionMode === 'fs-api' && currentFolderState.rootHandle) {
        const delRes = await deleteLocalFileFromDirectory(
          currentFolderState.rootHandle,
          entry
        );
        if (!delRes.ok) {
          notifyLocal(
            delRes.error || `No se pudo eliminar "${entry.name}" de la carpeta.`,
            'error',
            wid
          );
          return;
        }
        const scanned = await scanDirectoryTree(currentFolderState.rootHandle);
        updateWorkerFolderState(wid, {
          localDocs: scanned.docs,
          folders: scanned.folders,
          skippedFolders: scanned.skippedFolders,
        });
        if (previewDoc?.id === entry.id) {
          handleClosePreview();
        }
        setDocDeleteCandidate(null);
        notifyLocal(
          `Documento "${entry.name}" eliminado de la carpeta local de ${selectedWorker.workerName}.`,
          'success',
          wid
        );
        return;
      }

      // Modo input-tree (almacenado en IndexedDB local, 0 Firebase)
      const nextLocalDocs = currentFolderState.localDocs.filter(
        (d) => d.id !== entry.id
      );
      updateWorkerFolderState(wid, {
        localDocs: nextLocalDocs,
      });
      persistWorkerCacheToIDB(wid, { localDocs: nextLocalDocs });
      if (previewDoc?.id === entry.id) {
        handleClosePreview();
      }
      setDocDeleteCandidate(null);
      notifyLocal(`Documento "${entry.name}" quitado de la lista local.`, 'info', wid);
    } finally {
      setDeletingDoc(false);
    }
  };

  const handleDownloadLocalDoc = async (entry: LocalFolderDocEntry) => {
    try {
      if (entry.fileHandle && currentFolderState.rootHandle) {
        await ensureDirectoryPermission(currentFolderState.rootHandle, 'read');
      }
      const fileObj =
        entry.file || (entry.fileHandle ? await entry.fileHandle.getFile() : null);
      if (!fileObj) {
        notifyLocal(
          'No se pudo acceder al archivo local para descargarlo. Reconecta la carpeta de este trabajador e intenta nuevamente.',
          'error'
        );
        return;
      }
      const url = URL.createObjectURL(fileObj);
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      notifyLocal(
        `Documento "${entry.name}" descargado localmente (0 recursos de Firebase).`,
        'success'
      );
    } catch {
      notifyLocal('No se pudo descargar el archivo local.', 'error');
    }
  };

  useEffect(() => {
    if (!desktopOpenDoc) {
      setDesktopBlobUrl('');
      return;
    }
    let cancelled = false;
    let createdUrl = '';

    const buildUrl = async () => {
      try {
        const fileObj =
          desktopOpenDoc.file ||
          (desktopOpenDoc.fileHandle ? await desktopOpenDoc.fileHandle.getFile() : null);
        if (!fileObj || cancelled) return;
        createdUrl = URL.createObjectURL(fileObj);
        setDesktopBlobUrl(createdUrl);
      } catch {
        if (!cancelled) setDesktopBlobUrl('');
      }
    };

    void buildUrl();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [desktopOpenDoc]);

  const handleOpenDocOnDesktop = async (
    entry: LocalFolderDocEntry,
    options?: { forcePicker?: boolean }
  ) => {
    setDesktopOpenDoc(entry);

    const activeRoot =
      currentFolderState.rootHandle || currentFolderState.savedHandleHint;
    const folderLabel =
      currentFolderState.connectedFolderName ||
      currentFolderState.savedFolderNameHint ||
      activeRoot?.name ||
      '';

    const openFilePicker = (
      window as unknown as {
        showOpenFilePicker?: (opts?: {
          multiple?: boolean;
          excludeAcceptAllOption?: boolean;
          startIn?: FileSystemHandle | string;
          types?: Array<{
            description?: string;
            accept: Record<string, string[]>;
          }>;
        }) => Promise<FileSystemFileHandle[]>;
      }
    ).showOpenFilePicker;

    const pickerTypeByKind: Record<
      LocalFolderDocEntry['kind'],
      { description: string; accept: Record<string, string[]> }
    > = {
      excel: {
        description: 'Hojas de cálculo Excel',
        accept: {
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
          'application/vnd.ms-excel': ['.xls'],
          'text/csv': ['.csv'],
        },
      },
      word: {
        description: 'Documentos Word',
        accept: {
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
          'application/msword': ['.doc'],
        },
      },
      pdf: {
        description: 'Documentos PDF',
        accept: {
          'application/pdf': ['.pdf'],
        },
      },
      image: {
        description: 'Imágenes',
        accept: {
          'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.heic'],
        },
      },
      other: {
        description: 'Documentos',
        accept: {
          'application/octet-stream': [],
        },
      },
    };

    const shouldTryPicker =
      !isInsideIframe &&
      typeof openFilePicker === 'function' &&
      (Boolean(activeRoot || entry.fileHandle) || options?.forcePicker);

    if (shouldTryPicker) {
      try {
        const picked = await openFilePicker({
          multiple: false,
          excludeAcceptAllOption: false,
          startIn: activeRoot || entry.fileHandle || 'documents',
          ...(entry.kind !== 'other' ? { types: [pickerTypeByKind[entry.kind]] } : {}),
        });
        if (picked && picked[0]) {
          const pickedFile = await picked[0].getFile();
          if (pickedFile) {
            if (previewDoc?.id === entry.id && entry.kind === 'excel') {
              const sheets = await parseFormattedExcelWorkbook(pickedFile);
              setPreviewExcelSheets(sheets);
            }
            notifyLocal(
              `Archivo "${pickedFile.name}" abierto desde tu carpeta${folderLabel ? ` (${folderLabel})` : ''} · 0 Firebase.`,
              'success'
            );
          }
        }
        return;
      } catch (err) {
        const domName = err instanceof DOMException ? err.name : '';
        if (domName === 'AbortError') return;
      }
    }

    if (currentFolderState.connectionMode === 'input-tree' && folderLabel) {
      notifyLocal(
        isInsideIframe
          ? `Carpeta conectada: "${folderLabel}/${entry.relativePath}". Usa la barra superior de la mini ventana para abrirlo en tu PC o en pestaña completa (0 Firebase).`
          : `Archivo "${entry.name}" listo para abrir en escritorio desde la barra superior de la mini ventana (0 Firebase).`,
        'info'
      );
      return;
    }

    if (isInsideIframe) {
      notifyLocal(
        `"${entry.name}" listo en la barra «Abrir en escritorio» de la mini ventana (0 Firebase).`,
        'info'
      );
      return;
    }

    notifyLocal(
      `"${entry.name}" listo en la barra «Abrir en escritorio» de la mini ventana (0 Firebase).`,
      'info'
    );
  };

  const handleCopySourceFolderPath = async (entry: LocalFolderDocEntry) => {
    const folderName =
      currentFolderState.connectedFolderName ||
      currentFolderState.savedFolderNameHint ||
      '';
    const textToCopy = folderName
      ? `${folderName}/${entry.relativePath}`
      : entry.relativePath || entry.name;
    try {
      await navigator.clipboard.writeText(textToCopy);
      notifyLocal(`Ruta copiada: "${textToCopy}".`, 'success');
    } catch {
      notifyLocal(`Archivo en carpeta de origen: "${textToCopy}".`, 'info');
    }
  };

  const handleReloadActiveDocFromFolder = useCallback(
    async (silentIfUnchanged = false) => {
      if (
        !selectedWorker ||
        currentFolderState.connectionMode !== 'fs-api' ||
        !currentFolderState.rootHandle
      ) {
        return;
      }
      const wid = selectedWorker.workerId;
      setSyncingExcelDoc(true);
      try {
        const scanned = await scanDirectoryTree(currentFolderState.rootHandle);
        updateWorkerFolderState(wid, {
          localDocs: scanned.docs,
          folders: scanned.folders,
          skippedFolders: scanned.skippedFolders,
        });

        if (previewDoc && !previewDoc.sessionOnly) {
          const matched =
            scanned.docs.find((d) => d.relativePath === previewDoc.relativePath) ||
            scanned.docs.find((d) => d.name === previewDoc.name);
          if (matched) {
            const changed =
              matched.lastModified !== previewDoc.lastModified ||
              matched.size !== previewDoc.size;
            if (changed || !silentIfUnchanged) {
              setPreviewDoc(matched);
              const freshFile =
                matched.file ||
                (matched.fileHandle ? await matched.fileHandle.getFile() : null);
              if (freshFile && matched.kind === 'excel') {
                const sheets = await parseFormattedExcelWorkbook(freshFile);
                setPreviewExcelSheets(sheets);
              }
              if (changed) {
                notifyLocal(
                  `"${matched.name}" actualizado automáticamente desde su carpeta de origen.`,
                  'success',
                  wid
                );
              }
            }
          }
        }
      } catch {
        // Ignorar errores transitorios mientras Excel guarda o bloquea el archivo
      } finally {
        setSyncingExcelDoc(false);
      }
    },
    [
      selectedWorker,
      currentFolderState.connectionMode,
      currentFolderState.rootHandle,
      previewDoc,
      updateWorkerFolderState,
      notifyLocal,
    ]
  );

  // Al regresar al navegador después de abrir/editar el Excel en su carpeta de origen, recargar cambios
  useEffect(() => {
    if (
      currentFolderState.connectionMode !== 'fs-api' ||
      !currentFolderState.rootHandle ||
      previewDoc?.kind !== 'excel'
    ) {
      return;
    }
    const onFocus = () => {
      void handleReloadActiveDocFromFolder(true);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [
    currentFolderState.connectionMode,
    currentFolderState.rootHandle,
    previewDoc?.kind,
    handleReloadActiveDocFromFolder,
  ]);

  const handleNavigateFolder = (nextPath: string) => {
    if (!selectedWorker) return;
    setCurrentFolderPathByWorker((prev) => ({
      ...prev,
      [selectedWorker.workerId]: nextPath,
    }));
    setLocalDocFilter('');
    setShowNewFolderInput(false);

    if (nextPath) {
      const parts = nextPath.split('/').filter(Boolean);
      setExpandedSidebarFolders((prev) => {
        const next = { ...prev };
        for (let i = 0; i < parts.length; i++) {
          next[parts.slice(0, i + 1).join('/')] = true;
        }
        return next;
      });
    } else {
      // Al salir a la carpeta raíz, recoger todas las subcarpetas expandidas en el árbol
      setExpandedSidebarFolders({});
    }
  };

  const handleGoUpFolder = () => {
    if (!currentBrowsePath) return;
    const exitedPath = currentBrowsePath;
    const parts = currentBrowsePath.split('/').filter(Boolean);
    parts.pop();
    const parentPath = parts.join('/');

    // Recoger la rama de la carpeta de la que acabamos de salir
    setExpandedSidebarFolders((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (k === exitedPath || k.startsWith(`${exitedPath}/`)) {
          delete next[k];
        }
      });
      return next;
    });

    if (selectedWorker) {
      setCurrentFolderPathByWorker((prev) => ({
        ...prev,
        [selectedWorker.workerId]: parentPath,
      }));
    }
    setLocalDocFilter('');
    setShowNewFolderInput(false);
  };

  const toggleSidebarFolderExpanded = (folderPath: string) => {
    setExpandedSidebarFolders((prev) => ({
      ...prev,
      [folderPath]: !prev[folderPath],
    }));
  };

  const handleCollapseAllTabs = () => {
    setOpenTabs(DEFAULT_CLOSED_TABS);
    setExpandedSidebarFolders({});
    handleClosePreview();
  };

  const handleCreateSubfolder = async () => {
    if (!selectedWorker) return;
    const wid = selectedWorker.workerId;
    const rawName = newFolderNameInput.trim();
    if (!rawName) return;

    setCreatingFolder(true);
    try {
      if (currentFolderState.rootHandle) {
        const res = await createSubfolderInDirectory(
          currentFolderState.rootHandle,
          currentBrowsePath,
          rawName
        );
        if (!res.ok) {
          notifyLocal(
            res.error || 'No se pudo crear la subcarpeta.',
            'error',
            wid
          );
          return;
        }
        const dirs = await scanDirectoryFolders(currentFolderState.rootHandle);
        updateWorkerFolderState(wid, { folders: dirs });
        setShowNewFolderInput(false);
        setNewFolderNameInput('');
        handleNavigateFolder(res.folderPath);
        notifyLocal(
          `Carpeta "${res.folderPath}" creada directamente en tu PC (0 Firebase).`,
          'success',
          wid
        );
      } else {
        const cleanName = rawName.replace(/[<>:"/\\|?*]/g, ' ').trim();
        if (!cleanName) return;
        const fullPath = currentBrowsePath
          ? `${currentBrowsePath}/${cleanName}`
          : cleanName;
        const nextFolders = Array.from(
          new Set([...(currentFolderState.folders || []), fullPath])
        ).sort((a, b) => a.localeCompare(b));
        updateWorkerFolderState(wid, { folders: nextFolders });
        persistWorkerCacheToIDB(wid, { folders: nextFolders });
        setShowNewFolderInput(false);
        setNewFolderNameInput('');
        handleNavigateFolder(fullPath);
        notifyLocal(
          `Subcarpeta "${fullPath}" guardada localmente en la mini ventana (0 Firebase).`,
          'info',
          wid
        );
      }
    } finally {
      setCreatingFolder(false);
    }
  };

  const processUploadedLocalFiles = async (
    fileList: FileList | File[],
    overrideRootHandle?: FileSystemDirectoryHandle | null,
    pickedHandles?: FileSystemFileHandle[]
  ) => {
    if (!selectedWorker) return;
    const wid = selectedWorker.workerId;
    const targetSubfolder = currentFolderPathByWorker[wid] || '';
    const rawFiles = Array.from(fileList);
    const validPairs: Array<{ file: File; handle?: FileSystemFileHandle }> = [];
    rawFiles.forEach((file, i) => {
      if (detectLocalDocKind(file.name)) {
        validPairs.push({ file, handle: pickedHandles?.[i] });
      }
    });

    if (validPairs.length === 0) {
      notifyLocal(
        'Selecciona archivos PDF, Word (.docx, .doc), Excel (.xlsx, .xls, .csv) o imágenes válidas.',
        'error',
        wid
      );
      return;
    }

    let activeRoot = overrideRootHandle || currentFolderState.rootHandle;
    if (!activeRoot && currentFolderState.savedHandleHint) {
      activeRoot = await loadFromDirectoryHandle(
        currentFolderState.savedHandleHint,
        wid,
        { requestWrite: true, silent: true }
      );
    }

    if (activeRoot) {
      let savedCount = 0;
      let existingCount = 0;
      let lastFileName = '';
      let lastPath = '';
      let lastError = '';
      for (const { file } of validPairs) {
        const res = await saveFileDirectlyIntoDirectory(
          activeRoot,
          file,
          targetSubfolder
        );
        if (res.ok) {
          savedCount += 1;
          if (res.alreadyExisted) existingCount += 1;
          lastFileName = file.name;
          lastPath = res.savedPath;
        } else if (res.error) {
          lastError = res.error;
        }
      }
      if (savedCount > 0) {
        const scanned = await scanDirectoryTree(activeRoot);
        updateWorkerFolderState(wid, {
          localDocs: scanned.docs,
          folders: scanned.folders,
          skippedFolders: scanned.skippedFolders,
        });
        if (existingCount === savedCount) {
          notifyLocal(
            `Archivo(s) ya disponible(s) en la carpeta de ${selectedWorker.workerName} (${lastPath}).`,
            'success',
            wid
          );
        } else {
          notifyLocal(
            `${savedCount} archivo(s) guardado(s) directamente en "${lastPath}" sin usar Firebase.`,
            'success',
            wid
          );
        }
        if (savedCount === 1) {
          const targetRel = targetSubfolder
            ? `${targetSubfolder}/${lastFileName}`
            : lastFileName;
          const found =
            scanned.docs.find((d) => d.relativePath === targetRel) ||
            scanned.docs.find((d) => d.name === lastFileName);
          if (found) void handleOpenPreview(found);
        }
        return;
      }
      if (lastError) {
        notifyLocal(
          `${lastError} El archivo quedó guardado en el navegador (0 Firebase).`,
          'info',
          wid
        );
      }
    }

    // Guardar en caché local del navegador (IndexedDB, 0 Firebase)
    const addedEntries: LocalFolderDocEntry[] = [];
    validPairs.forEach(({ file, handle }, idx) => {
      const det = detectLocalDocKind(file.name);
      if (!det) return;
      const rel = targetSubfolder ? `${targetSubfolder}/${file.name}` : file.name;
      addedEntries.push({
        id: `sess_${Date.now()}_${idx}_${file.name}`,
        name: file.name,
        relativePath: rel,
        folderPath: targetSubfolder,
        kind: det.kind,
        ext: det.ext,
        size: file.size,
        lastModified: file.lastModified,
        file,
        fileHandle: handle,
        sessionOnly: true,
      });
    });

    const nextSessList = [...addedEntries, ...(sessionDocsByWorker[wid] || [])];
    setSessionDocsByWorker((prev) => ({
      ...prev,
      [wid]: nextSessList,
    }));
    persistWorkerCacheToIDB(wid, { sessionDocs: nextSessList });

    if (!activeRoot) {
      notifyLocal(
        `${addedEntries.length} archivo(s) guardado(s) localmente en la mini ventana (0 consumo de Firebase).`,
        'success',
        wid
      );
    }
    if (addedEntries.length === 1) {
      void handleOpenPreview(addedEntries[0]);
    }
  };

  const handleTriggerUploadFiles = async () => {
    if (!selectedWorker) return;
    const wid = selectedWorker.workerId;
    let activeRoot = currentFolderState.rootHandle;
    if (!activeRoot && currentFolderState.savedHandleHint) {
      activeRoot = await loadFromDirectoryHandle(
        currentFolderState.savedHandleHint,
        wid,
        { requestWrite: true, silent: true }
      );
    }

    const openFilePicker = (
      window as unknown as {
        showOpenFilePicker?: (opts?: {
          multiple?: boolean;
          startIn?: FileSystemHandle | string;
          types?: Array<{
            description?: string;
            accept: Record<string, string[]>;
          }>;
        }) => Promise<FileSystemFileHandle[]>;
      }
    ).showOpenFilePicker;

    if (typeof openFilePicker === 'function') {
      try {
        const handles = await openFilePicker({
          multiple: true,
          startIn: activeRoot || 'documents',
          types: [
            {
              description: 'Documentos Clínicos (PDF, Word, Excel, Imágenes)',
              accept: {
                'application/pdf': ['.pdf'],
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
                'application/msword': ['.doc'],
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
                'application/vnd.ms-excel': ['.xls'],
                'text/csv': ['.csv'],
                'image/png': ['.png'],
                'image/jpeg': ['.jpg', '.jpeg'],
                'image/webp': ['.webp'],
              },
            },
          ],
        });
        if (handles.length > 0) {
          const pickedFiles = await Promise.all(handles.map((fh) => fh.getFile()));
          await processUploadedLocalFiles(pickedFiles, activeRoot, handles);
        }
        return;
      } catch (err) {
        const domName = err instanceof DOMException ? err.name : '';
        if (domName === 'AbortError') return;
        // SecurityError (iframe) u otro bloqueo -> respaldo transparente con input estándar
      }
    }

    uploadInputRef.current?.click();
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void processUploadedLocalFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDropFiles = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingUpload(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processUploadedLocalFiles(e.dataTransfer.files);
    }
  };

  if (workers.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
        <ClipboardList className="w-10 h-10 text-slate-400 mx-auto" />
        <EditableText
          id="clinicalHistory.emptyTitle"
          defaultText="No hay trabajadores en el Directorio"
          as="h2"
          className="text-base font-bold text-slate-900 dark:text-white"
        />
        <EditableText
          id="clinicalHistory.emptySubtitle"
          defaultText="Registra personal en el Directorio de Trabajadores para visualizar su historia clínica individual y descargar su reporte PDF."
          as="p"
          className="text-xs text-slate-500 dark:text-slate-400"
        />
      </div>
    );
  }

  const w = selectedWorker!;
  const wCompany = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
  const wArea = getWorkAreaLabel(w) || 'Sin área asignada';
  const wAge = calculateAgeFromBirthDate(w.birthDate) || w.workerAge || '—';
  const wBirth = formatDateDisplay(w.birthDate) || 'Sin registrar';
  const wIngreso = formatDateDisplay(w.fechaInicio) || 'Sin registrar';
  const wSexoLabel =
    w.sexo === 'F' ? 'Femenino' : w.sexo === 'M' ? 'Masculino' : 'No especificado';

  const latestCertVitals = consolidated.certificates[0]?.vitals;
  const savedPesoKg =
    parseMetricNumber(w.peso) ??
    parseMetricNumber(consolidated.priorityRecord?.peso) ??
    parseMetricNumber(latestCertVitals?.weight);
  const savedTallaCm =
    normalizeHeightToCm(w.talla) ??
    normalizeHeightToCm(consolidated.priorityRecord?.talla) ??
    normalizeHeightToCm(latestCertVitals?.height);
  const savedCinturaCm =
    normalizeWaistToCm(w.cintura) ??
    normalizeWaistToCm(consolidated.priorityRecord?.cintura) ??
    normalizeWaistToCm(latestCertVitals?.waist);

  const displayedPesoKg = editingAnthro ? parseMetricNumber(pesoInput) : savedPesoKg;
  const displayedTallaCm = editingAnthro
    ? normalizeHeightToCm(tallaInput)
    : savedTallaCm;
  const displayedCinturaCm = editingAnthro
    ? normalizeWaistToCm(cinturaInput)
    : savedCinturaCm;

  const bmiSummary = calculateBMIValue(displayedPesoKg, displayedTallaCm);
  const cardioRisk = calculateWaistToHeightRisk(
    displayedCinturaCm,
    displayedTallaCm
  );

  const handleStartEditAnthro = () => {
    setPesoInput(savedPesoKg !== null ? String(savedPesoKg) : '');
    setTallaInput(savedTallaCm !== null ? String(savedTallaCm) : '');
    setCinturaInput(savedCinturaCm !== null ? String(savedCinturaCm) : '');
    setEditingAnthro(true);
  };

  const handleSaveAnthro = async () => {
    if (!onUpdateWorker) return;
    const nextPeso = parseMetricNumber(pesoInput);
    const nextTallaCm = normalizeHeightToCm(tallaInput);
    const nextCinturaCm = normalizeWaistToCm(cinturaInput);

    if (
      (pesoInput.trim() !== '' && nextPeso === null) ||
      (tallaInput.trim() !== '' && nextTallaCm === null) ||
      (cinturaInput.trim() !== '' && nextCinturaCm === null)
    ) {
      onNotify?.(
        'Ingresa valores numéricos positivos válidos para peso, talla o cintura abdominal.',
        'error'
      );
      return;
    }

    setSavingAnthro(true);
    try {
      await onUpdateWorker(
        {
          ...w,
          peso: nextPeso ?? '',
          talla: nextTallaCm ?? '',
          cintura: nextCinturaCm ?? '',
          updatedAt: new Date().toISOString(),
        },
        {
          source: 'historia-clinica',
          fecha: new Date().toISOString().slice(0, 10),
        }
      );
      setEditingAnthro(false);
      onNotify?.(
        `Medidas antropométricas actualizadas y sincronizadas para ${w.workerName}.`,
        'success'
      );
    } finally {
      setSavingAnthro(false);
    }
  };

  const handleDeleteAnthroEntry = async (entryId: string) => {
    if (!onUpdateWorker) return;
    const nextHist = normalizeAnthropometryHistory(w.anthropometryHistory).filter(
      (item) => item.id !== entryId
    );
    await onUpdateWorker(
      {
        ...w,
        anthropometryHistory: nextHist,
        updatedAt: new Date().toISOString(),
      },
      { replaceHistoryOnly: true }
    );
    onNotify?.('Registro eliminado del historial antropométrico.', 'info');
  };

  // --- Gestión CRUD de Exámenes Médicos Ocupacionales (EMO) ---
  const sortedEmoRecords = useMemo(() => {
    const list = Array.isArray(w.emoRecords) ? [...w.emoRecords] : [];
    return list.sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''));
  }, [w.emoRecords]);

  const openEmoModal = (existing?: OccupationalExamRecord) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (existing) {
      setEmoEditId(existing.id);
      setEmoType(existing.examType);
      setEmoDate(existing.examDate || todayIso);
      setEmoNextDate(existing.nextExamDate || '');
      setEmoEntity(existing.entity || '');
      setEmoPhysician(existing.physician || '');
      setEmoAptitude(existing.aptitude || 'Apto');
      setEmoFindings(existing.findings || '');
      setEmoRestrictions(existing.restrictions || '');
    } else {
      setEmoEditId(null);
      setEmoType('Periódico');
      setEmoDate(todayIso);
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      setEmoNextDate(nextYear.toISOString().slice(0, 10));
      setEmoEntity('');
      setEmoPhysician('');
      setEmoAptitude('Apto');
      setEmoFindings('');
      setEmoRestrictions('');
    }
    setEmoModalOpen(true);
  };

  const openWorkerDm18Modal = (existing?: OccupationalExamRecord) => {
    const baseRow = workerAndEmoToDm18Row(w, existing, 0);
    if (!existing) {
      baseRow._emoId = undefined;
      baseRow['FECHA REALIZADA'] = new Date().toISOString().slice(0, 10);
      baseRow['TIPO DE EXÁMEN'] = 'PERIÓDICO';
    }
    setWorkerDm18InitialRow(baseRow);
    setWorkerDm18ModalOpen(true);
  };

  const handleSaveWorkerDm18 = async (row: Dm18Row) => {
    if (!onUpdateWorker) return;
    setSavingWorkerDm18(true);
    try {
      const updated = buildWorkerUpdateFromDm18Row(row, w);
      await onUpdateWorker(updated, { replaceHistoryOnly: true });
      onAuditLog?.(
        'Exámenes Ocupacionales',
        row._emoId ? 'update' : 'create',
        `${row._emoId ? 'Actualizó' : 'Registró'} examen ocupacional de ${w.workerName}`
      );
      setWorkerDm18ModalOpen(false);
      onNotify?.(
        `Examen ocupacional guardado en la Historia Clínica de ${w.workerName}.`,
        'success'
      );
    } finally {
      setSavingWorkerDm18(false);
    }
  };

  const handleSaveEmo = async () => {
    if (!onUpdateWorker || !emoDate) {
      onNotify?.('Ingresa la fecha del examen médico ocupacional.', 'error');
      return;
    }
    setSavingEmo(true);
    try {
      const nowIso = new Date().toISOString();
      const recordId =
        emoEditId ||
        `EMO_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const combinedDoctorOrEntity = [emoEntity.trim(), emoPhysician.trim()]
        .filter(Boolean)
        .join(' · ');
      const entry: OccupationalExamRecord = {
        id: recordId,
        examType: emoType,
        examDate: emoDate,
        ...(emoNextDate ? { nextExamDate: emoNextDate } : {}),
        ...(combinedDoctorOrEntity ? { doctorOrEntity: combinedDoctorOrEntity } : {}),
        ...(emoEntity.trim() ? { entity: emoEntity.trim() } : {}),
        ...(emoPhysician.trim() ? { physician: emoPhysician.trim() } : {}),
        aptitude: emoAptitude,
        ...(emoFindings.trim() ? { findings: emoFindings.trim() } : {}),
        ...(emoRestrictions.trim() ? { restrictions: emoRestrictions.trim() } : {}),
        updatedAt: nowIso,
      };
      const prevList = Array.isArray(w.emoRecords) ? w.emoRecords : [];
      const nextList = emoEditId
        ? prevList.map((r) => (r.id === emoEditId ? entry : r))
        : [entry, ...prevList];

      await onUpdateWorker(
        {
          ...w,
          emoRecords: nextList,
          updatedAt: nowIso,
        },
        { replaceHistoryOnly: true }
      );
      onAuditLog?.(
        'Historia Clínica (EMO)',
        emoEditId ? 'update' : 'create',
        `${emoEditId ? 'Editó' : 'Registró'} EMO ${entry.examType} (${entry.examDate}) de ${w.workerName}`
      );
      setEmoModalOpen(false);
      onNotify?.(
        `Examen Médico Ocupacional ${emoEditId ? 'actualizado' : 'registrado'} para ${w.workerName}.`,
        'success'
      );
    } finally {
      setSavingEmo(false);
    }
  };

  const handleDeleteEmo = (emo: OccupationalExamRecord) => {
    if (!onUpdateWorker) return;
    const executeDelete = async () => {
      const nextList = (w.emoRecords || []).filter((r) => r.id !== emo.id);
      await onUpdateWorker(
        {
          ...w,
          emoRecords: nextList,
          updatedAt: new Date().toISOString(),
        },
        { replaceHistoryOnly: true }
      );
      onAuditLog?.(
        'Historia Clínica (EMO)',
        'delete',
        `Eliminó EMO ${emo.examType} (${emo.examDate}) de ${w.workerName}`
      );
      onNotify?.('Examen médico ocupacional eliminado.', 'info');
    };

    if (onRequestConfirm) {
      onRequestConfirm(
        'Eliminar Examen Médico (EMO)',
        `¿Deseas eliminar el examen ${emo.examType} del ${formatDateDisplay(emo.examDate) || emo.examDate} de ${w.workerName}?`,
        () => {
          void executeDelete();
        },
        'Sí, eliminar'
      );
    } else {
      void executeDelete();
    }
  };

  // --- Edición y Eliminación inline de Atenciones de Morbilidad MD-19 ---
  const openMorbEditModal = (rec: Md19Record) => {
    setMorbEditRec(rec);
    setMorbFecha(normalizeBirthDateToISO(rec.fecha) || rec.fecha || '');
    setMorbAreaIdx(rec.areaIdx ?? 0);
    setMorbDx(rec.dx || '');
    setMorbMed(rec.med || '');
    const rep = (rec.enf?.[2] || 0) + (rec.acc?.[2] || 0);
    setMorbReposo(String(rep || 0));
    if ((rec.acc?.[0] || 0) > 0) setMorbTipo('accidente');
    else if ((rec.acc?.[1] || 0) > 0) setMorbTipo('incidente');
    else if ((rec.enf?.[1] || 0) > 0) setMorbTipo('enfOcup');
    else if ((rec.enf?.[0] || 0) > 0) setMorbTipo('enfComun');
    else setMorbTipo('consulta');
  };

  const handleSaveMorbEdit = async () => {
    if (!morbEditRec || !onSaveMorbidityRecords) return;
    setSavingMorb(true);
    try {
      const parsedDate = morbFecha ? new Date(`${morbFecha}T00:00:00`) : null;
      const monthName =
        parsedDate && !Number.isNaN(parsedDate.getTime())
          ? MD19_MONTHS[parsedDate.getMonth()] || morbEditRec.mes
          : morbEditRec.mes;
      const areaLabel =
        operationalAreas[morbAreaIdx] ||
        MD19_AREAS[morbAreaIdx] ||
        morbEditRec.area ||
        '';
      const reposoVal = Math.max(0, Math.round(Number(morbReposo) || 0));

      const nextEnf: [number, number, number] = [
        morbTipo === 'enfComun' ? 1 : 0,
        morbTipo === 'enfOcup' ? 1 : 0,
        morbTipo === 'enfComun' || morbTipo === 'enfOcup' || morbTipo === 'consulta'
          ? reposoVal
          : 0,
      ];
      const nextAcc: [number, number, number] = [
        morbTipo === 'accidente' ? 1 : 0,
        morbTipo === 'incidente' ? 1 : 0,
        morbTipo === 'accidente' || morbTipo === 'incidente' ? reposoVal : 0,
      ];

      const updated: Md19Record = {
        ...morbEditRec,
        fecha: morbFecha || morbEditRec.fecha,
        mes: monthName,
        areaIdx: morbAreaIdx,
        area: areaLabel,
        dx: morbDx.trim(),
        med: morbMed.trim(),
        enf: nextEnf,
        acc: nextAcc,
      };

      const nextList = morbidityRecords.map((r) =>
        r.id === morbEditRec.id ? updated : r
      );
      await onSaveMorbidityRecords(nextList);
      onAuditLog?.(
        'Historia Clínica (MD-19)',
        'update',
        `Editó atención MD-19 (${updated.fecha}) de ${w.workerName}: ${updated.dx || 'Consulta'}`
      );
      setMorbEditRec(null);
      onNotify?.('Atención de Morbilidad MD-19 actualizada.', 'success');
    } finally {
      setSavingMorb(false);
    }
  };

  const handleDeleteMorbRecord = (rec: Md19Record) => {
    if (!onSaveMorbidityRecords) return;
    const executeDelete = async () => {
      const nextList = morbidityRecords.filter((r) => r.id !== rec.id);
      await onSaveMorbidityRecords(nextList);
      onAuditLog?.(
        'Historia Clínica (MD-19)',
        'delete',
        `Eliminó atención MD-19 (${rec.fecha || rec.mes}) de ${w.workerName}`
      );
      onNotify?.('Atención de Morbilidad MD-19 eliminada.', 'info');
    };

    if (onRequestConfirm) {
      onRequestConfirm(
        'Eliminar Atención MD-19',
        `¿Deseas eliminar la atención del ${formatDateDisplay(rec.fecha) || rec.fecha || rec.mes} (${rec.dx || 'Consulta'}) de ${w.workerName}?`,
        () => {
          void executeDelete();
        },
        'Sí, eliminar'
      );
    } else {
      void executeDelete();
    }
  };

  const totalWorkersWithEmo = useMemo(
    () =>
      workers.filter(
        (item) => Array.isArray(item.emoRecords) && item.emoRecords.length > 0
      ).length,
    [workers]
  );

  const totalWorkersWithEo2025 = useMemo(
    () => workers.filter((item) => Boolean(item.formEo2025?.updatedAt)).length,
    [workers]
  );

  const totalWorkersWithCertAptitud = useMemo(
    () =>
      workers.filter((item) => Boolean(item.certificadoAptitud?.updatedAt))
        .length,
    [workers]
  );

  return (
    <div className="history-view-enter space-y-4">
      {/* Selector superior de Vista en Historia Clínica: Ficha Individual vs Exámenes Ocupacionales vs F.E.M.O. vs Certificado de Aptitud Médica */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-2 flex flex-col xl:flex-row xl:items-center justify-between gap-2 no-print">
        <SegmentedTabs
          ariaLabel="Modo de Historia Clínica"
          value={historyWorkspaceMode}
          onChange={setHistoryWorkspaceMode}
          gridClassName="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
          className="w-full xl:w-auto xl:min-w-[880px]"
          items={[
            {
              id: 'individual',
              label: 'Ficha Clínica Individual',
              icon: <ClipboardList className="w-4 h-4" />,
            },
            {
              id: 'dm18',
              label: 'Exámenes Ocupacionales',
              count: totalWorkersWithEmo,
              icon: <FileSpreadsheet className="w-4 h-4" />,
            },
            {
              id: 'eo2025',
              label: 'F.E.M.O.',
              count: totalWorkersWithEo2025,
              icon: <FileText className="w-4 h-4" />,
            },
            {
              id: 'certificado_aptitud',
              label: 'Certificado de Aptitud Médica',
              count: totalWorkersWithCertAptitud,
              icon: <Award className="w-4 h-4" />,
            },
          ]}
        />

        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1.5 hidden 2xl:inline">
          {historyWorkspaceMode === 'dm18'
            ? 'Exámenes ocupacionales, gráficos y carga de plantilla Excel'
            : historyWorkspaceMode === 'eo2025'
              ? 'F.E.M.O. · SNS-MSP Form. E.O / 2025 (A–O) con autoguardado PDF y Excel'
              : historyWorkspaceMode === 'certificado_aptitud'
                ? 'Certificado oficial de Evaluación Médica Ocupacional (A–F) con autoguardado PDF y Excel'
                : 'Expediente individual, carpeta y seguimiento clínico'}
        </span>
      </div>

      {historyWorkspaceMode === 'dm18' ? (
        <div className="history-worker-content-enter">
          <Dm18OccupationalExamsPanel
            workers={workers}
            companyAreas={companyAreas}
            canEdit={canEdit}
            onUpdateWorker={onUpdateWorker}
            onOpenWorkerHistory={(workerId) => {
              setHistoryWorkspaceMode('individual');
              handleChooseWorker(workerId);
            }}
            onAuditLog={onAuditLog}
            onNotify={onNotify}
            onRequestConfirm={onRequestConfirm}
          />
        </div>
      ) : historyWorkspaceMode === 'eo2025' ? (
        <div className="history-worker-content-enter">
          <FormEo2025Dashboard
            workers={workers}
            certificates={certificates}
            morbidityRecords={morbidityRecords}
            immunizationWorkers={immunizationWorkers}
            priorityWorkers={priorityWorkers}
            operationalAreas={operationalAreas}
            vaccineScheme={vaccineScheme}
            diagnosisCatalog={diagnosisCatalog}
            initialWorkerId={selectedWorker?.workerId}
            canEdit={canEdit}
            getWorkerFolderLabel={getWorkerFolderLabel}
            isWorkerFolderReadOnly={isFolderReadOnlyForWorker}
            onEnsureFolderWritePermission={ensureWritePermissionForWorker}
            onSaveFilesToWorkerFolder={handleSaveFilesForWorker}
            onConnectWorkerFolder={handleConnectFolderForWorker}
            onUpdateWorker={onUpdateWorker}
            onNotify={onNotify}
          />
        </div>
      ) : historyWorkspaceMode === 'certificado_aptitud' ? (
        <div className="history-worker-content-enter">
          <AptitudCertificadoDashboard
            workers={workers}
            certificates={certificates}
            morbidityRecords={morbidityRecords}
            initialWorkerId={selectedWorker?.workerId}
            canEdit={canEdit}
            getWorkerFolderLabel={getWorkerFolderLabel}
            isWorkerFolderReadOnly={isFolderReadOnlyForWorker}
            onEnsureFolderWritePermission={ensureWritePermissionForWorker}
            onSaveFilesToWorkerFolder={handleSaveFilesForWorker}
            onConnectWorkerFolder={handleConnectFolderForWorker}
            onUpdateWorker={onUpdateWorker}
            onNotify={onNotify}
          />
        </div>
      ) : (
        <div>
      {/* Navegador en barra superior con transición suave al seleccionar historia clínica */}
      <div
        className="history-top-nav-shell"
        data-open={isWorkerListMinimized ? 'true' : 'false'}
        aria-hidden={!isWorkerListMinimized}
      >
        <div className="history-top-nav-inner">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-shadow duration-300">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  Historia Clínica activa ({workers.length} trabajadores)
                </div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {w.workerName} · <span className="font-mono">{w.workerId}</span> · {wCompany}
                </div>
              </div>
            </div>

            <button
              type="button"
              tabIndex={isWorkerListMinimized ? 0 : -1}
              onClick={handleMaximizeWorkerList}
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 active:scale-[0.98] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all duration-200 shrink-0 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Buscar otra historia clínica</span>
              <Maximize2 className="w-3.5 h-3.5 opacity-80" />
            </button>
          </div>
        </div>
      </div>

      {/* Contenedor dividido con transición fluida entre navegador lateral y vista completa */}
      <div
        className="history-split-grid"
        data-minimized={isWorkerListMinimized ? 'true' : 'false'}
      >
        <div
          className="history-sidebar-shell lg:sticky lg:top-20"
          data-minimized={isWorkerListMinimized ? 'true' : 'false'}
          aria-hidden={isWorkerListMinimized}
        >
          <div className="history-sidebar-inner">
            <aside className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Historia Clínica ({workers.length})</span>
                </h2>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                    {filteredWorkers.length} coinc.
                  </span>
                  <button
                    type="button"
                    tabIndex={isWorkerListMinimized ? -1 : 0}
                    onClick={() => setIsWorkerListMinimized(true)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 cursor-pointer transition"
                    title="Mover navegador arriba"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={workerSearchInputRef}
                  type="text"
                  tabIndex={isWorkerListMinimized ? -1 : 0}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar trabajador, cédula, empresa..."
                  className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    tabIndex={isWorkerListMinimized ? -1 : 0}
                    onClick={() => {
                      setSearchQuery('');
                      workerSearchInputRef.current?.focus({ preventScroll: true });
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition cursor-pointer"
                    title="Limpiar búsqueda"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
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
                        tabIndex={isWorkerListMinimized ? -1 : 0}
                        onClick={() => handleChooseWorker(item.workerId)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all duration-200 cursor-pointer active:scale-[0.99] ${
                          isSelected
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/30 shadow-xs'
                            : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700/70 hover:bg-white dark:hover:bg-slate-800/70'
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
                        <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="font-mono font-bold tabular-nums">{item.workerId}</span>
                          <span className="truncate font-bold">{comp}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>
          </div>
        </div>

        {/* Panel Derecho: Datos Personales Visibles + Pestañas Recogidas */}
        <section className="min-w-0">
          <div
            key={`${w.workerId}-${selectionAnimTick}`}
            className="history-worker-content-enter space-y-4"
          >
        {/* Cabecera del Trabajador + Datos Personales (siempre visibles, identificación en negrita) */}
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
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-bold">
                  C.I. <span className="font-mono text-slate-900 dark:text-white">{w.workerId}</span> ·{' '}
                  <span className="text-slate-900 dark:text-white">{wCompany}</span> ·{' '}
                  <span className="text-slate-900 dark:text-white">{wArea}</span> ·{' '}
                  <span className="text-slate-900 dark:text-white">{w.workerRole}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenAnnualStats && (
                <button
                  type="button"
                  onClick={() => onOpenAnnualStats(w)}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Estadística Anual</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  void import('../utils/formEo2025ClinicalHistory')
                    .then(({ generateFormEo2025Excel }) =>
                      generateFormEo2025Excel(w, {
                        ...consolidated,
                        operationalAreas,
                        vaccineScheme,
                      })
                    )
                    .then(() => {
                      onNotify?.(
                        `Excel Form. E.O / 2025 (3 hojas) descargado para ${w.workerName}.`,
                        'success'
                      );
                    })
                    .catch(() => {
                      onNotify?.(
                        'No se pudo generar el Excel Form. E.O / 2025.',
                        'error'
                      );
                    });
                }}
                className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Descargar Excel</span>
              </button>
              <button
                type="button"
                onClick={() => onDownloadPdf(w, consolidated)}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>Descargar PDF</span>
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

          {/* Ficha Demográfica y Clínica Básica — Todos los datos de identificación en negrita */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                Edad / Nacimiento
              </span>
              <strong className="font-bold text-slate-900 dark:text-white tabular-nums block">
                {wAge} años
              </strong>
              <strong className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                {wBirth}
              </strong>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                Sangre / Sexo
              </span>
              <strong className="font-bold text-rose-700 dark:text-rose-300 font-mono block">
                {w.bloodType || 'Sin registro'}
              </strong>
              <strong className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                {wSexoLabel}
              </strong>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                Fecha de Ingreso
              </span>
              <strong className="font-bold text-slate-900 dark:text-white tabular-nums block">
                {wIngreso}
              </strong>
              <strong className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                {wCompany}
              </strong>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Phone className="w-3 h-3" /> Contacto
              </span>
              <strong className="font-bold text-slate-900 dark:text-white font-mono block">
                {w.phone || 'Sin registrar'}
              </strong>
              <strong className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                Emergencia
              </strong>
            </div>
          </div>

          {/* Antropometría y Riesgo Cardiometabólico (Cintura / Talla) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ruler className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wide">
                    Antropometría y Riesgo Cardiometabólico
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Cálculo automático mediante índice Cintura Abdominal ÷ Talla
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAnthroHistory((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    showAnthroHistory
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>
                    Registro ({dedupedAnthropometryLog.length})
                  </span>
                </button>

                {canEdit && onUpdateWorker && !editingAnthro && (
                  <button
                    type="button"
                    onClick={handleStartEditAnthro}
                    className="px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>
                      {savedPesoKg || savedTallaCm || savedCinturaCm
                        ? 'Editar Medidas'
                        : 'Registrar Medidas'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {editingAnthro && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Peso (kg)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pesoInput}
                    onChange={(e) => setPesoInput(e.target.value)}
                    placeholder="Ej. 74.5"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Talla (cm o m)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={tallaInput}
                    onChange={(e) => setTallaInput(e.target.value)}
                    placeholder="Ej. 170 o 1.70"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Cintura abdominal (cm)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={cinturaInput}
                    onChange={(e) => setCinturaInput(e.target.value)}
                    placeholder="Ej. 84"
                    className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-semibold tabular-nums"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    disabled={savingAnthro}
                    onClick={() => void handleSaveAnthro()}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingAnthro ? 'Guardando...' : 'Guardar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingAnthro(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/70">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Scale className="w-3 h-3 text-sky-600 dark:text-sky-400" /> Peso
                </span>
                <strong className="font-extrabold text-sm text-slate-900 dark:text-white tabular-nums block mt-0.5">
                  {displayedPesoKg !== null ? `${displayedPesoKg} kg` : 'Sin registrar'}
                </strong>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                  {bmiSummary.label ? `IMC: ${bmiSummary.label}` : 'Masa corporal'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/70">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  Talla (Estatura)
                </span>
                <strong className="font-extrabold text-sm text-slate-900 dark:text-white tabular-nums block mt-0.5">
                  {displayedTallaCm !== null ? `${displayedTallaCm} cm` : 'Sin registrar'}
                </strong>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums block">
                  {displayedTallaCm !== null
                    ? `${(displayedTallaCm / 100).toFixed(2)} m`
                    : 'Altura corporal'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/70">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  Cintura Abdominal
                </span>
                <strong className="font-extrabold text-sm text-slate-900 dark:text-white tabular-nums block mt-0.5">
                  {displayedCinturaCm !== null
                    ? `${displayedCinturaCm} cm`
                    : 'Sin registrar'}
                </strong>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  Perímetro abdominal
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/70">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  Cintura / Talla
                </span>
                <strong
                  className={`font-extrabold text-sm tabular-nums block mt-0.5 ${
                    cardioRisk.riskLevel === 'low'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : cardioRisk.riskLevel === 'elevated'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {cardioRisk.ratioLabel}
                </strong>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums block">
                  {cardioRisk.cinturaCm !== null && cardioRisk.tallaCm !== null
                    ? `${cardioRisk.cinturaCm} ÷ ${cardioRisk.tallaCm}`
                    : 'Ref. < 0,50'}
                </span>
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                cardioRisk.riskLevel === 'low'
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                  : cardioRisk.riskLevel === 'elevated'
                    ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                    : 'bg-slate-100/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {cardioRisk.riskLevel === 'low' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : cardioRisk.riskLevel === 'elevated' ? (
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <CircleDashed className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
              )}
              <div className="font-extrabold">
                Riesgo cardiometabólico: {cardioRisk.title}
                {cardioRisk.ratio !== null ? ` (${cardioRisk.ratioLabel})` : ''}
              </div>
            </div>

            <div
              className="collapsible-panel-shell"
              data-open={showAnthroHistory}
              aria-hidden={!showAnthroHistory}
            >
              <div className="collapsible-panel-inner">
                <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-100/90 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white">
                    <History className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>
                      Registro Cronológico de Antropometría ({dedupedAnthropometryLog.length})
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sincronizado sin duplicados con Atenciones, Grupos Prioritarios y Certificados
                  </span>
                </div>

                {dedupedAnthropometryLog.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                    Aún no existen mediciones antropométricas registradas para este trabajador.
                  </p>
                ) : (
                  <div className="overflow-x-auto max-h-64 overflow-y-auto custom-scroll">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                          <th className="py-2 px-3 font-bold">Fecha</th>
                          <th className="py-2 px-3 font-bold">Origen</th>
                          <th className="py-2 px-3 font-bold">Peso</th>
                          <th className="py-2 px-3 font-bold">Talla</th>
                          <th className="py-2 px-3 font-bold">IMC</th>
                          <th className="py-2 px-3 font-bold">Cintura</th>
                          <th className="py-2 px-3 font-bold">Cint./Talla</th>
                          <th className="py-2 px-3 font-bold">Riesgo CM</th>
                          {canEdit && onUpdateWorker && (
                            <th className="py-2 px-2 font-bold text-right">Acción</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {dedupedAnthropometryLog.map((entry) => {
                          const srcMeta =
                            ANTHROPOMETRY_SOURCE_META[entry.source] ||
                            ANTHROPOMETRY_SOURCE_META['historia-clinica'];
                          const rowPeso = parseMetricNumber(entry.peso);
                          const rowTalla = normalizeHeightToCm(entry.talla);
                          const rowCintura = normalizeWaistToCm(entry.cintura);
                          const rowBmi = calculateBMIValue(rowPeso, rowTalla);
                          const rowRisk = calculateWaistToHeightRisk(
                            rowCintura,
                            rowTalla
                          );
                          return (
                            <tr
                              key={entry.id}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2 px-3 tabular-nums whitespace-nowrap font-semibold text-slate-800 dark:text-slate-200">
                                {formatDateDisplay(entry.fecha) || entry.fecha}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${srcMeta.badgeClass}`}
                                >
                                  {srcMeta.label}
                                </span>
                              </td>
                              <td className="py-2 px-3 tabular-nums whitespace-nowrap font-bold">
                                {rowPeso !== null ? `${rowPeso} kg` : '—'}
                              </td>
                              <td className="py-2 px-3 tabular-nums whitespace-nowrap font-bold">
                                {rowTalla !== null ? `${rowTalla} cm` : '—'}
                              </td>
                              <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                                {rowBmi.label || entry.imc || '—'}
                              </td>
                              <td className="py-2 px-3 tabular-nums whitespace-nowrap font-bold">
                                {rowCintura !== null ? `${rowCintura} cm` : '—'}
                              </td>
                              <td
                                className={`py-2 px-3 tabular-nums whitespace-nowrap font-extrabold ${
                                  rowRisk.riskLevel === 'low'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : rowRisk.riskLevel === 'elevated'
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : 'text-slate-500'
                                }`}
                              >
                                {rowRisk.ratio !== null
                                  ? rowRisk.ratioLabel
                                  : entry.ratio || '—'}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                {rowRisk.ratio !== null ? (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      rowRisk.riskLevel === 'low'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                    }`}
                                  >
                                    {rowRisk.title}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">
                                    Pendiente
                                  </span>
                                )}
                              </td>
                              {canEdit && onUpdateWorker && (
                                <td className="py-2 px-2 text-right">
                                  {entry.persistedInWorker ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleDeleteAnthroEntry(entry.id)
                                      }
                                      className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition"
                                      title="Eliminar este registro del historial"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-slate-400">
                                      Módulo
                                    </span>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                </div>
              </div>
            </div>
          </div>

          {w.allergies && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-bold">
                Alergias registradas: {w.allergies}
              </span>
            </div>
          )}

          {/* KPI Resumen de Historia */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-1">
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
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-3">
              <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                Exámenes EMO
              </span>
              <p className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {sortedEmoRecords.length}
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
            <div className="col-span-2 sm:col-span-1 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-3">
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                Esquema Vacunación
              </span>
              <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                {consolidated.immunizationRecord?.estadoDoc || 'Sin ficha'}
              </p>
            </div>
          </div>
        </div>

        {/* Barra de control rápido de pestañas */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
            Secciones de Historia Clínica (haz clic para desplegar o recoger)
          </span>
          <button
            type="button"
            onClick={toggleAllTabs}
            className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            {anyTabOpen ? 'Recoger todas las pestañas' : 'Expandir todas las pestañas'}
          </button>
        </div>

        {(() => {
          const priorityTabCard = (
            <div
              key="priority"
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <button
                type="button"
                data-collapsible-tab="true"
                aria-expanded={openTabs.priority}
                onClick={() => toggleTab('priority')}
                className={`collapsible-tab-trigger ${
                  !openTabs.priority ? 'collapsible-tab-collapsed' : ''
                } w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer border-b border-transparent ${
                  openTabs.priority
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    : 'hover:bg-emerald-50/40 dark:hover:bg-emerald-950/25'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <HeartPulse className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Vigilancia en Grupos Prioritarios
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {consolidated.priorityRecord
                        ? `${consolidated.priorityRecord.grupos.join(', ') || 'Registrado'} · ${consolidated.priorityRecord.evoluciones.length} evoluciones`
                        : 'Sin registro en Grupos Prioritarios'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                    {consolidated.priorityRecord
                      ? `${consolidated.priorityRecord.evoluciones.length} evol.`
                      : '0'}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      openTabs.priority ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              <div
                className="collapsible-panel-shell"
                data-open={openTabs.priority}
                aria-hidden={!openTabs.priority}
              >
                <div className="collapsible-panel-inner">
                  <div className="p-5 space-y-3">
              {consolidated.priorityRecord && onOpenModuleForWorker && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => onOpenModuleForWorker('priority-groups', w)}
                    className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Abrir ficha completa →
                  </button>
                </div>
              )}

              {!consolidated.priorityRecord ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No se encuentra registrado en Grupos Prioritarios.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Grupos:</span>{' '}
                      <strong className="font-bold text-slate-900 dark:text-white">
                        {consolidated.priorityRecord.grupos.join(', ') || 'Sin asignar'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Prioridad:</span>{' '}
                      <strong className="font-bold text-rose-600 dark:text-rose-400">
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
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => toggleTab('priority')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Recoger pestaña</span>
                </button>
              </div>
                </div>
              </div>
            </div>
            </div>
          );

          const immunizationsTabCard = (
            <div
              key="immunizations"
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <button
                type="button"
                data-collapsible-tab="true"
                aria-expanded={openTabs.immunizations}
                onClick={() => toggleTab('immunizations')}
                className={`collapsible-tab-trigger ${
                  !openTabs.immunizations ? 'collapsible-tab-collapsed' : ''
                } w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer border-b border-transparent ${
                  openTabs.immunizations
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    : 'hover:bg-amber-50/40 dark:hover:bg-amber-950/20'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Syringe className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Control de Inmunizaciones
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {consolidated.immunizationRecord?.estadoDoc
                        ? `Estado de esquema: ${consolidated.immunizationRecord.estadoDoc}`
                        : 'Sin ficha registrada en Inmunizaciones'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                    {consolidated.immunizationRecord?.estadoDoc || 'Sin ficha'}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      openTabs.immunizations ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              <div
                className="collapsible-panel-shell"
                data-open={openTabs.immunizations}
                aria-hidden={!openTabs.immunizations}
              >
                <div className="collapsible-panel-inner">
                  <div className="p-5 space-y-3.5">
              {consolidated.immunizationRecord && (
                <div className="flex flex-wrap items-center justify-end gap-3">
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
                  {onOpenModuleForWorker && (
                    <button
                      type="button"
                      onClick={() => onOpenModuleForWorker('immunizations', w)}
                      className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      Abrir carné de vacunas →
                    </button>
                  )}
                </div>
              )}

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
                          const noneStarted =
                            vac.appliedCount === 0 && vac.scheduledCount === 0;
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
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => toggleTab('immunizations')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Recoger pestaña</span>
                </button>
              </div>
                </div>
              </div>
            </div>
            </div>
          );

          const morbidityTabCard = (
            <div
              key="morbidity"
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <button
                type="button"
                data-collapsible-tab="true"
                aria-expanded={openTabs.morbidity}
                onClick={() => toggleTab('morbidity')}
                className={`collapsible-tab-trigger ${
                  !openTabs.morbidity ? 'collapsible-tab-collapsed' : ''
                } w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer border-b border-transparent ${
                  openTabs.morbidity
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    : 'hover:bg-blue-50/40 dark:hover:bg-blue-950/20'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Atenciones de Morbilidad MD-19 ({consolidated.morbidityRecords.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Consultas médicas ocupacionales, diagnósticos CIE-10 y reposos
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                    {consolidated.morbidityRecords.length} reg.
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      openTabs.morbidity ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              <div
                className="collapsible-panel-shell"
                data-open={openTabs.morbidity}
                aria-hidden={!openTabs.morbidity}
              >
                <div className="collapsible-panel-inner">
                  <div className="p-5 space-y-3">
              {consolidated.morbidityRecords.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No registra atenciones médicas en Morbilidad MD-19.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full min-w-[640px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2 px-3 font-bold">Fecha</th>
                        <th className="py-2 px-3 font-bold">Mes</th>
                        <th className="py-2 px-3 font-bold">Área</th>
                        <th className="py-2 px-3 font-bold">Diagnóstico CIE-10</th>
                        <th className="py-2 px-3 font-bold">Reposo</th>
                        <th className="py-2 px-3 font-bold">Medicación</th>
                        {canEdit && onSaveMorbidityRecords && (
                          <th className="py-2 px-3 font-bold text-right">Acciones</th>
                        )}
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
                          <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                              {formatDateDisplay(r.fecha) || r.fecha || '—'}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">{r.mes}</td>
                            <td className="py-2 px-3 whitespace-nowrap">{areaStr}</td>
                            <td className="py-2 px-3 font-semibold">{r.dx || '—'}</td>
                            <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                              {reposo > 0 ? `${reposo}d` : '—'}
                            </td>
                            <td className="py-2 px-3">{r.med || '—'}</td>
                            {canEdit && onSaveMorbidityRecords && (
                              <td className="py-2 px-3 text-right space-x-1 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openMorbEditModal(r)}
                                  className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400 cursor-pointer"
                                  title="Editar atención MD-19"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMorbRecord(r)}
                                  className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400 cursor-pointer"
                                  title="Eliminar atención MD-19"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => toggleTab('morbidity')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Recoger pestaña</span>
                </button>
              </div>
                </div>
              </div>
            </div>
            </div>
          );

          const localFilesTabCard = (
            <div
              key="localFiles"
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <button
                type="button"
                data-collapsible-tab="true"
                aria-expanded={openTabs.localFiles}
                onClick={() => toggleTab('localFiles')}
                className={`collapsible-tab-trigger ${
                  !openTabs.localFiles ? 'collapsible-tab-collapsed' : ''
                } w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer border-b border-transparent ${
                  openTabs.localFiles
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    : 'hover:bg-teal-50/40 dark:hover:bg-teal-950/20'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <HardDrive className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Carpeta de {w.workerName}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {currentFolderState.connectionMode !== 'none'
                        ? `Carpeta conectada: "${currentFolderState.connectedFolderName}" · ${matchedCountForWorker} archivo(s) (0 consumo Firebase)`
                        : `Conecta la carpeta de ${w.workerName} para cargar, previsualizar, editar, descargar o eliminar sin usar Firebase`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                    {matchedCountForWorker} arch.
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      openTabs.localFiles ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              <div
                className="collapsible-panel-shell"
                data-open={openTabs.localFiles}
                aria-hidden={!openTabs.localFiles}
              >
                <div className="collapsible-panel-inner">
                  <div className="p-5 space-y-4">
              {/* Inputs ocultos de respaldo para carpeta individual, carpeta maestra o archivos */}
              <input
                ref={(el) => {
                  fallbackDirInputRef.current = el;
                  if (el) {
                    el.setAttribute('webkitdirectory', '');
                    el.setAttribute('directory', '');
                  }
                }}
                type="file"
                multiple
                onChange={handleFallbackDirectorySelected}
                className="hidden"
              />
              <input
                ref={(el) => {
                  fallbackMasterDirInputRef.current = el;
                  if (el) {
                    el.setAttribute('webkitdirectory', '');
                    el.setAttribute('directory', '');
                  }
                }}
                type="file"
                multiple
                onChange={handleFallbackMasterSelected}
                className="hidden"
              />
              <input
                ref={uploadInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />

              {/* Conexión global de Carpeta Maestra (Áreas / Trabajadores · 0% Firebase) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/70">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                    <FolderTree className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">
                      {masterHandle || masterFallbackTree
                        ? `Carpeta Maestra activa: ${masterFolderName}`
                        : masterHintHandle
                          ? `Carpeta Maestra guardada: ${masterHintHandle.name}`
                          : 'Carpeta Maestra por Áreas (conexión única para todos · 0% Firebase)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                    Compatible con estructura Carpeta Maestra / Área / Trabajador. Detecta automáticamente la carpeta de cada trabajador sin subir archivos a la nube.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!masterHandle && !masterFallbackTree && masterHintHandle && (
                    <button
                      type="button"
                      onClick={() => void handleLoadSavedMasterHandle(masterHintHandle)}
                      disabled={scanningFolder}
                      className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reabrir "{masterHintHandle.name}"</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleConnectMasterFolder()}
                    disabled={scanningFolder}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <FolderTree className="w-3.5 h-3.5" />
                    <span>
                      {masterHandle || masterFallbackTree
                        ? 'Cambiar Carpeta Maestra'
                        : 'Conectar Carpeta Maestra'}
                    </span>
                  </button>

                  {(masterHandle || masterFallbackTree || masterHintHandle) && (
                    <button
                      type="button"
                      onClick={() => void handleDisconnectMasterFolder()}
                      className="px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold cursor-pointer transition"
                    >
                      Quitar Maestra
                    </button>
                  )}
                </div>
              </div>

              {/* Controles de conexión local individual */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80">
                <div className="space-y-0.5 min-w-[220px] flex-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                    <FolderOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span className="truncate">
                      {currentFolderState.connectionMode !== 'none'
                        ? `Carpeta de ${w.workerName}: ${currentFolderState.connectedFolderName}`
                        : `Sin carpeta conectada para ${w.workerName}`}
                    </span>
                    {currentFolderState.detectedArea && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                        <Building2 className="w-3 h-3" />
                        <span>Área: {currentFolderState.detectedArea}</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {currentFolderState.sourceMode === 'master'
                      ? 'Vinculada automáticamente desde la Carpeta Maestra (puedes conectar una carpeta individual si lo prefieres).'
                      : 'Cada historia clínica conserva su propia carpeta independiente en tu PC · no usa Firebase.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(masterHandle || masterFallbackTree) &&
                    individualOverrideByWorker[w.workerId] && (
                      <button
                        type="button"
                        onClick={handleUseMasterForWorker}
                        className="px-2.5 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <FolderTree className="w-3.5 h-3.5" />
                        <span>Buscar en Maestra</span>
                      </button>
                    )}

                  {currentFolderState.connectionMode === 'none' &&
                    currentFolderState.savedHandleHint && (
                      <button
                        type="button"
                        onClick={() =>
                          currentFolderState.savedHandleHint &&
                          void loadFromDirectoryHandle(
                            currentFolderState.savedHandleHint,
                            w.workerId
                          )
                        }
                        disabled={scanningFolder}
                        className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>
                          Abrir carpeta guardada "{currentFolderState.savedHandleHint.name}"
                        </span>
                      </button>
                    )}

                  {currentFolderState.connectionMode === 'none' &&
                    !currentFolderState.savedHandleHint &&
                    currentFolderState.savedFolderNameHint && (
                      <button
                        type="button"
                        onClick={() => void handleConnectFolder()}
                        disabled={scanningFolder}
                        className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Reabrir "{currentFolderState.savedFolderNameHint}"</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => void handleConnectFolder()}
                    disabled={scanningFolder}
                    className="min-w-[146px] justify-center px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {scanningFolder
                        ? 'Escaneando...'
                        : currentFolderState.connectionMode !== 'none'
                          ? 'Carpeta Individual'
                          : 'Conectar Carpeta'}
                    </span>
                  </button>

                  {isInsideIframe && currentFolderState.connectionMode !== 'fs-api' && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1 transition"
                      title="Abrir fuera de la vista previa integrada para conectar carpetas de tu PC en vivo sin restricciones del navegador"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir en pestaña completa</span>
                    </a>
                  )}

                  {currentFolderState.connectionMode !== 'none' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRefreshConnectedFolder()}
                        disabled={scanningFolder}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
                        title="Actualizar archivos de la carpeta"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Actualizar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisconnectFolder()}
                        className="px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold cursor-pointer transition"
                      >
                        Desconectar
                      </button>
                    </>
                  )}
                </div>
              </div>

              {currentFolderState.statusNote && (
                <div className="px-3 py-2 rounded-xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 text-xs text-teal-900 dark:text-teal-200 font-semibold">
                  {currentFolderState.statusNote}
                </div>
              )}

              {/* Mini Ventana Exploradora de Carpeta (Navegación, Apertura y Subida Local sin Firebase) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingUpload(true);
                }}
                onDragLeave={() => setIsDraggingUpload(false)}
                onDrop={handleDropFiles}
                className={`rounded-2xl border overflow-hidden shadow-sm transition bg-white dark:bg-slate-950 ${
                  isDraggingUpload
                    ? 'border-teal-500 ring-2 ring-teal-500/30'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                {/* Barra de título estilo mini ventana */}
                <div className="px-3.5 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    </div>
                    <FolderOpen className="w-4 h-4 text-teal-400 shrink-0" />
                    <span className="text-xs font-extrabold truncate">
                      {currentFolderState.connectionMode !== 'none'
                        ? currentFolderState.connectedFolderName
                        : `Carpeta de ${w.workerName}`}
                    </span>
                    <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold shrink-0">
                      0% Firebase · Solo PC
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {currentFolderState.connectionMode !== 'none' && (
                      <button
                        type="button"
                        onClick={() => void handleRefreshConnectedFolder()}
                        disabled={scanningFolder}
                        className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
                        title="Volver a escanear la carpeta y sus subcarpetas"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${scanningFolder ? 'animate-spin' : ''}`}
                        />
                        <span className="hidden sm:inline">
                          {scanningFolder ? 'Escaneando...' : 'Actualizar'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExplorerViewMode('grid')}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        explorerViewMode === 'grid'
                          ? 'bg-teal-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                      title="Vista de íconos"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplorerViewMode('list')}
                      className={`p-1.5 rounded-lg transition cursor-pointer ${
                        explorerViewMode === 'list'
                          ? 'bg-teal-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                      title="Vista de lista"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsExplorerExpanded((prev) => !prev)}
                      className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition cursor-pointer"
                      title={
                        isExplorerExpanded
                          ? 'Reducir altura de ventana'
                          : 'Ampliar mini ventana'
                      }
                    >
                      {isExplorerExpanded ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTab('localFiles')}
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                      title="Recoger esta pestaña"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Recoger</span>
                    </button>
                  </div>
                </div>

                {/* Barra de navegación, ruta (breadcrumbs), filtro y subida en carpeta actual */}
                <div className="px-3 py-2.5 bg-slate-100/90 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {currentBrowsePath && (
                      <button
                        type="button"
                        onClick={handleGoUpFolder}
                        className="px-2 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition shrink-0"
                        title="Salir de esta carpeta y recoger su rama"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Salir</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleNavigateFolder('')}
                      className={`p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer transition shrink-0 ${
                        !currentBrowsePath
                          ? 'bg-teal-600 border-teal-600 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                      title="Ir a la carpeta raíz y recoger subcarpetas"
                    >
                      <Home className="w-3.5 h-3.5" />
                    </button>

                    {/* Barra de dirección clicable */}
                    <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-[11px] overflow-x-auto min-w-[160px] flex-1">
                      <button
                        type="button"
                        onClick={() => handleNavigateFolder('')}
                        className={`font-bold whitespace-nowrap cursor-pointer hover:text-teal-600 dark:hover:text-teal-400 ${
                          !currentBrowsePath
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {currentFolderState.connectedFolderName || 'Raíz'}
                      </button>
                      {explorerView.breadcrumbs.map((crumb, cIdx) => {
                        const isLast = cIdx === explorerView.breadcrumbs.length - 1;
                        return (
                          <div key={crumb.path} className="flex items-center gap-1 shrink-0">
                            <ChevronRight className="w-3 h-3 text-slate-400" />
                            <button
                              type="button"
                              onClick={() => handleNavigateFolder(crumb.path)}
                              className={`font-bold whitespace-nowrap cursor-pointer hover:text-teal-600 dark:hover:text-teal-400 ${
                                isLast
                                  ? 'text-teal-700 dark:text-teal-400'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {crumb.name}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <div className="relative w-44 sm:w-48">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={localDocFilter}
                        onChange={(e) => setLocalDocFilter(e.target.value)}
                        placeholder="Buscar en carpeta..."
                        className="w-full pl-7 pr-2.5 py-1.5 text-[11px] bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setIncludeSubfolderDocs((prev) => !prev)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                        includeSubfolderDocs
                          ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                      title={
                        includeSubfolderDocs
                          ? 'Mostrando también archivos dentro de subcarpetas. Clic para ver solo la carpeta actual.'
                          : 'Mostrando solo archivos directos de la carpeta actual. Clic para incluir subcarpetas.'
                      }
                    >
                      <FolderTree className="w-3.5 h-3.5" />
                      <span>
                        {includeSubfolderDocs ? 'Con subcarpetas' : 'Solo aquí'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowNewFolderInput((prev) => !prev);
                        setNewFolderNameInput('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                      title="Crear subcarpeta aquí"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Nueva carpeta</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleTriggerUploadFiles()}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                      title="Subir PDF, Word, Excel o imágenes dentro de esta carpeta (sin usar Firebase)"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Subir aquí</span>
                    </button>
                  </div>
                </div>

                {/* Creador rápido de subcarpeta */}
                {showNewFolderInput && (
                  <div className="px-3.5 py-2.5 bg-amber-50/70 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center gap-2">
                    <FolderPlus className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <input
                      type="text"
                      value={newFolderNameInput}
                      onChange={(e) => setNewFolderNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateSubfolder();
                        } else if (e.key === 'Escape') {
                          setShowNewFolderInput(false);
                        }
                      }}
                      placeholder={`Nombre de subcarpeta dentro de ${currentBrowsePath || 'Raíz'}...`}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={creatingFolder || !newFolderNameInput.trim()}
                      onClick={() => void handleCreateSubfolder()}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {creatingFolder ? 'Creando...' : 'Crear carpeta'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewFolderInput(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}

                {/* Confirmación segura de eliminación */}
                {docDeleteCandidate && (
                  <div className="m-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-extrabold">
                          ¿Eliminar "{docDeleteCandidate.name}"?
                        </div>
                        <p className="text-[11px] text-rose-700 dark:text-rose-300">
                          {currentFolderState.connectionMode === 'fs-api' &&
                          !docDeleteCandidate.sessionOnly
                            ? 'Esta acción eliminará el archivo de la carpeta conectada en tu PC.'
                            : 'Se quitará el documento de los archivos cargados en esta historia clínica.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={deletingDoc}
                        onClick={() => setDocDeleteCandidate(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={deletingDoc}
                        onClick={() => void handleConfirmDeleteDoc(docDeleteCandidate)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{deletingDoc ? 'Eliminando...' : 'Confirmar eliminación'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Barra integrada en la mini ventana para abrir cualquier documento en escritorio (0 Firebase) */}
                {desktopOpenDoc && (
                  <div className="m-3 p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="text-xs text-emerald-950 dark:text-emerald-100 space-y-0.5 min-w-0 flex-1">
                      <div className="font-extrabold flex items-center gap-1.5">
                        <Monitor className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">
                          Abrir en escritorio: {desktopOpenDoc.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-800 dark:text-emerald-200">
                        {currentFolderState.connectionMode === 'fs-api' &&
                        !desktopOpenDoc.sessionOnly
                          ? `Carpeta vinculada: "${currentFolderState.connectedFolderName}/${desktopOpenDoc.relativePath}". Ábrelo directo con la app de tu escritorio sin crear copias; los cambios guardados se recargan al volver.`
                          : currentFolderState.connectionMode === 'input-tree' &&
                              !desktopOpenDoc.sessionOnly
                            ? `Carpeta: "${currentFolderState.connectedFolderName}/${desktopOpenDoc.relativePath}". Puedes abrirlo en tu aplicación de escritorio o copiar la ruta directa de tu PC (0 Firebase).`
                            : `Guardado localmente en el navegador (${desktopOpenDoc.relativePath} · 0 Firebase). Puedes abrirlo con la aplicación de tu PC o conectar su carpeta original.`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {desktopBlobUrl && (
                        <a
                          href={desktopBlobUrl}
                          download={desktopOpenDoc.name}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 transition"
                          title="Abrir este documento en la aplicación instalada en tu escritorio (Excel, Word, PDF o visor de imágenes)"
                        >
                          <Monitor className="w-3.5 h-3.5" />
                          <span>Abrir en app del PC</span>
                        </a>
                      )}

                      {desktopBlobUrl &&
                        (desktopOpenDoc.kind === 'pdf' ||
                          desktopOpenDoc.kind === 'image') && (
                          <a
                            href={desktopBlobUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-bold inline-flex items-center gap-1 transition"
                            title="Abrir en ventana independiente para imprimir o guardar"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Ver en ventana</span>
                          </a>
                        )}

                      {!isInsideIframe && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleOpenDocOnDesktop(desktopOpenDoc, { forcePicker: true })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Abrir explorador de carpetas de Windows/Mac directo en tu carpeta"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Explorar en PC</span>
                        </button>
                      )}

                      {isInsideIframe &&
                        (!currentFolderState.rootHandle || desktopOpenDoc.sessionOnly) && (
                          <a
                            href={typeof window !== 'undefined' ? window.location.href : '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold inline-flex items-center gap-1 transition"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Abrir en pestaña completa</span>
                          </a>
                        )}

                      <button
                        type="button"
                        onClick={() => void handleCopySourceFolderPath(desktopOpenDoc)}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar ruta</span>
                      </button>

                      {currentFolderState.connectionMode === 'fs-api' &&
                        !desktopOpenDoc.sessionOnly && (
                          <button
                            type="button"
                            disabled={syncingExcelDoc}
                            onClick={() => void handleReloadActiveDocFromFolder(false)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Recargar cambios</span>
                          </button>
                        )}

                      {(!currentFolderState.rootHandle || desktopOpenDoc.sessionOnly) && (
                        <button
                          type="button"
                          onClick={() => void handleConnectFolder()}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Conectar carpeta</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDesktopOpenDoc(null)}
                        className="p-1 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                        title="Cerrar barra"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Lienzo interior de la mini ventana: panel izquierdo de Carpetas + contenido derecho */}
                <div className="flex flex-col md:flex-row">
                  {/* Panel lateral persistente de Carpetas */}
                  <aside
                    className={`w-full md:w-60 lg:w-64 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 p-2.5 overflow-y-auto custom-scroll ${
                      isExplorerExpanded
                        ? 'max-h-[200px] md:max-h-[540px]'
                        : 'max-h-[160px] md:max-h-[360px]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 px-1.5 pb-2 mb-1.5 border-b border-slate-200 dark:border-slate-800">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Carpetas ({explorerView.allFolders.length})
                      </span>
                      <div className="flex items-center gap-1">
                        {Object.values(expandedSidebarFolders).some(Boolean) && (
                          <button
                            type="button"
                            onClick={() => setExpandedSidebarFolders({})}
                            className="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-800 inline-flex items-center gap-0.5 cursor-pointer transition"
                            title="Recoger subcarpetas abiertas"
                          >
                            <ChevronUp className="w-3 h-3" />
                            <span>Recoger</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewFolderInput(true);
                            setNewFolderNameInput('');
                          }}
                          className="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-950/40 inline-flex items-center gap-1 cursor-pointer transition"
                          title="Crear nueva subcarpeta"
                        >
                          <FolderPlus className="w-3 h-3" />
                          <span>Nueva</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => handleNavigateFolder('')}
                        className={`w-full px-2 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition ${
                          !currentBrowsePath
                            ? 'bg-teal-600 text-white font-bold shadow-xs'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 font-semibold'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <FolderOpen
                            className={`w-3.5 h-3.5 shrink-0 ${
                              !currentBrowsePath
                                ? 'text-white'
                                : 'text-teal-600 dark:text-teal-400'
                            }`}
                          />
                          <span className="truncate">
                            {currentFolderState.connectedFolderName || 'Carpeta Raíz'}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded tabular-nums shrink-0 ${
                            !currentBrowsePath
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {explorerView.allDocs.length}
                        </span>
                      </button>

                      {explorerView.allFolders
                        .filter((folderItem) => {
                          if (!folderItem.parentPath) return true;
                          const parts = folderItem.parentPath.split('/').filter(Boolean);
                          for (let i = 0; i < parts.length; i++) {
                            const anc = parts.slice(0, i + 1).join('/');
                            if (!expandedSidebarFolders[anc]) return false;
                          }
                          return true;
                        })
                        .map((folderItem) => {
                          const isActiveFolder = currentBrowsePath === folderItem.fullPath;
                          const isBranchExpanded = Boolean(
                            expandedSidebarFolders[folderItem.fullPath]
                          );
                          const indentClasses = ['pl-1', 'pl-4', 'pl-7', 'pl-10', 'pl-12'];
                          const indentCls =
                            indentClasses[Math.min(folderItem.depth, indentClasses.length - 1)];
                          return (
                            <div
                              key={folderItem.fullPath}
                              className={`w-full ${indentCls} pr-1.5 py-1 rounded-lg flex items-center justify-between gap-1 transition ${
                                isActiveFolder
                                  ? 'bg-amber-500/20 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 font-extrabold ring-1 ring-amber-400/50'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 font-medium'
                              }`}
                            >
                              <div className="flex items-center gap-1 min-w-0 flex-1">
                                {folderItem.hasChildren ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleSidebarFolderExpanded(folderItem.fullPath);
                                    }}
                                    className="p-0.5 rounded hover:bg-slate-300/70 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 shrink-0 cursor-pointer"
                                    title={
                                      isBranchExpanded
                                        ? 'Recoger subcarpetas'
                                        : 'Desplegar subcarpetas'
                                    }
                                  >
                                    {isBranchExpanded ? (
                                      <ChevronDown className="w-3 h-3" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3" />
                                    )}
                                  </button>
                                ) : (
                                  <span className="w-4 shrink-0" />
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleNavigateFolder(folderItem.fullPath)}
                                  title={folderItem.fullPath}
                                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-xs py-0.5 cursor-pointer"
                                >
                                  {isActiveFolder ? (
                                    <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  ) : (
                                    <Folder className="w-3.5 h-3.5 text-amber-500 fill-amber-400/30 shrink-0" />
                                  )}
                                  <span className="truncate">{folderItem.name}</span>
                                </button>
                              </div>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                                {folderItem.itemCount}
                              </span>
                            </div>
                          );
                        })}

                      {explorerView.allFolders.length === 0 && (
                        <p className="px-2 py-2 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          Sin subcarpetas aún. Conecta una carpeta con subcarpetas o crea una nueva arriba.
                        </p>
                      )}
                    </div>
                  </aside>

                  {/* Panel derecho: primero Carpetas y luego Documentos dentro de la carpeta actual */}
                  <div
                    className={`flex-1 min-w-0 p-3.5 overflow-y-auto custom-scroll transition ${
                      isExplorerExpanded
                        ? 'min-h-[380px] max-h-[540px]'
                        : 'min-h-[240px] max-h-[360px]'
                    } ${
                      isDraggingUpload
                        ? 'bg-teal-50/70 dark:bg-teal-950/30'
                        : 'bg-slate-50/50 dark:bg-slate-950'
                    }`}
                  >
                    {isDraggingUpload && (
                      <div className="mb-3 p-3 rounded-xl border-2 border-dashed border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-center text-xs font-bold text-teal-800 dark:text-teal-200">
                        Suelta los archivos aquí para guardarlos en "{currentBrowsePath || currentFolderState.connectedFolderName || 'Carpeta'}" (0 Firebase)
                      </div>
                    )}

                    {currentFolderState.skippedFolders &&
                      currentFolderState.skippedFolders.length > 0 && (
                        <div className="mb-3 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>
                            No se pudieron leer {currentFolderState.skippedFolders.length}{' '}
                            subcarpeta(s) ({currentFolderState.skippedFolders.slice(0, 3).join(', ')}
                            {currentFolderState.skippedFolders.length > 3 ? '...' : ''}). Si están en
                            OneDrive/nube, ábrelas primero en tu PC y pulsa Actualizar.
                          </span>
                        </div>
                      )}

                  {explorerView.subFolders.length === 0 &&
                  explorerView.files.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-3">
                      <FolderOpen className="w-10 h-10 text-slate-400 mx-auto" />
                      <div className="space-y-1">
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          {localDocFilter.trim()
                            ? `No se encontraron archivos ni carpetas que coincidan con "${localDocFilter}".`
                            : currentFolderState.connectionMode === 'none'
                              ? `Conecta la carpeta de ${w.workerName} o sube documentos aquí directamente.`
                              : `Esta carpeta (${currentBrowsePath || currentFolderState.connectedFolderName}) está vacía.`}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Puedes arrastrar y soltar PDF, Word, Excel o imágenes dentro de esta ventana sin gastar datos de Firebase.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {currentFolderState.connectionMode === 'none' && (
                          <button
                            type="button"
                            onClick={() => void handleConnectFolder()}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>Conectar Carpeta PC</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleTriggerUploadFiles()}
                          className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Subir documentos aquí</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* 1. CARPETAS PRIMERO */}
                      {explorerView.subFolders.length > 0 && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => setShowExplorerFoldersSection((prev) => !prev)}
                            className="w-full flex items-center justify-between gap-2 px-1 py-0.5 text-left cursor-pointer group"
                          >
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                              <Folder className="w-3.5 h-3.5 text-amber-500 fill-amber-400/30" />
                              <span>Carpetas ({explorerView.subFolders.length})</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200 inline-flex items-center gap-0.5">
                              {showExplorerFoldersSection ? (
                                <>
                                  <ChevronUp className="w-3.5 h-3.5" />
                                  <span>Recoger</span>
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                  <span>Desplegar</span>
                                </>
                              )}
                            </span>
                          </button>

                          <div
                            className="collapsible-panel-shell"
                            data-open={showExplorerFoldersSection}
                            aria-hidden={!showExplorerFoldersSection}
                          >
                            <div className="collapsible-panel-inner">
                              {explorerViewMode === 'grid' ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                  {explorerView.subFolders.map((sub) => (
                                    <button
                                      key={sub.fullPath}
                                      type="button"
                                      onClick={() => handleNavigateFolder(sub.fullPath)}
                                      className="group p-3 rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-100/70 dark:hover:bg-amber-950/40 text-left flex items-center gap-3 cursor-pointer transition"
                                    >
                                      <Folder className="w-8 h-8 text-amber-500 fill-amber-400/30 shrink-0" />
                                      <div className="min-w-0 flex-1">
                                        <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate group-hover:text-amber-800 dark:group-hover:text-amber-300">
                                          {sub.name}
                                        </div>
                                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                          {sub.childFolderCount > 0
                                            ? `${sub.childFolderCount} subcarpeta(s) · ${sub.itemCount} archivo(s)`
                                            : `${sub.itemCount} archivo(s) · Abrir carpeta`}
                                        </div>
                                      </div>
                                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-amber-200/80 dark:border-amber-900/50 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
                                  {explorerView.subFolders.map((sub) => (
                                    <button
                                      key={sub.fullPath}
                                      type="button"
                                      onClick={() => handleNavigateFolder(sub.fullPath)}
                                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-amber-50/70 dark:hover:bg-amber-950/25 cursor-pointer transition text-left"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <Folder className="w-4 h-4 text-amber-500 fill-amber-400/30 shrink-0" />
                                        <span className="font-extrabold text-slate-900 dark:text-white truncate">
                                          {sub.name}
                                        </span>
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                          {sub.childFolderCount > 0
                                            ? `${sub.childFolderCount} subcarp. · ${sub.itemCount} arch.`
                                            : `Carpeta · ${sub.itemCount} arch.`}
                                        </span>
                                      </div>
                                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 2. DOCUMENTOS DESPUÉS */}
                      {explorerView.files.length > 0 && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => setShowExplorerDocsSection((prev) => !prev)}
                            className="w-full flex items-center justify-between gap-2 px-1 py-0.5 text-left cursor-pointer group"
                          >
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                              <span>Documentos ({explorerView.files.length})</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200 inline-flex items-center gap-0.5">
                              {showExplorerDocsSection ? (
                                <>
                                  <ChevronUp className="w-3.5 h-3.5" />
                                  <span>Recoger</span>
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                  <span>Desplegar</span>
                                </>
                              )}
                            </span>
                          </button>

                          <div
                            className="collapsible-panel-shell"
                            data-open={showExplorerDocsSection}
                            aria-hidden={!showExplorerDocsSection}
                          >
                            <div className="collapsible-panel-inner">
                              {explorerViewMode === 'grid' ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                {explorerView.files.map((docItem) => {
                                  const isActivePreview = previewDoc?.id === docItem.id;
                                  const canEditDoc = docItem.kind === 'word';
                                  return (
                                    <div
                                      key={docItem.id}
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => void handleOpenPreview(docItem)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          void handleOpenPreview(docItem);
                                        }
                                      }}
                                      className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition cursor-pointer ${
                                        isActivePreview
                                          ? 'border-teal-500 bg-teal-50/80 dark:bg-teal-950/40 ring-1 ring-teal-500/40'
                                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-400/70 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                      }`}
                                    >
                                      <div className="flex items-start gap-2.5 min-w-0">
                                        <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
                                          {docItem.kind === 'pdf' ? (
                                            <FileText className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                                          ) : docItem.kind === 'excel' ? (
                                            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                                          ) : docItem.kind === 'word' ? (
                                            <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                                          ) : docItem.kind === 'image' ? (
                                            <ImageIcon className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                                          ) : (
                                            <FileText className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div
                                            className="text-xs font-bold text-slate-900 dark:text-white truncate"
                                            title={docItem.name}
                                          >
                                            {docItem.name}
                                          </div>
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            {docItem.ext.toUpperCase()} · {formatFileSize(docItem.size)}
                                          </div>
                                          {docItem.folderPath &&
                                            (localDocFilter.trim() ||
                                              (includeSubfolderDocs &&
                                                docItem.folderPath !== currentBrowsePath)) && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleNavigateFolder(docItem.folderPath);
                                                }}
                                                title={`Abrir carpeta: ${docItem.folderPath}`}
                                                className="mt-0.5 max-w-full inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400 hover:underline truncate cursor-pointer"
                                              >
                                                <Folder className="w-3 h-3 shrink-0" />
                                                <span className="truncate">{docItem.folderPath}</span>
                                              </button>
                                            )}
                                        </div>
                                      </div>

                                      <div
                                        className="flex flex-wrap items-center gap-1 pt-2 border-t border-slate-100 dark:border-slate-800"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => void handleOpenPreview(docItem)}
                                          className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                                            isActivePreview && !isEditingDoc
                                              ? 'bg-teal-700 text-white'
                                              : 'bg-teal-600 hover:bg-teal-500 text-white'
                                          }`}
                                        >
                                          <Eye className="w-3 h-3" />
                                          <span>Abrir</span>
                                        </button>

                                        {canEditDoc && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleOpenPreview(docItem, { startEdit: true })
                                            }
                                            className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                                            title="Editar Word"
                                          >
                                            <Pencil className="w-3 h-3" />
                                            <span>Editar</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => void handleOpenDocOnDesktop(docItem)}
                                          className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                                            desktopOpenDoc?.id === docItem.id
                                              ? 'bg-emerald-800 text-white ring-1 ring-emerald-400'
                                              : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                                          }`}
                                          title="Abrir este documento en el escritorio (PC)"
                                        >
                                          <Monitor className="w-3 h-3" />
                                          <span>Escritorio</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => void handleDownloadLocalDoc(docItem)}
                                          className="p-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer transition"
                                          title="Descargar copia local"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => setDocDeleteCandidate(docItem)}
                                          className="ml-auto p-1 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition"
                                          title="Eliminar documento"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
                                {explorerView.files.map((docItem) => {
                                  const isActivePreview = previewDoc?.id === docItem.id;
                                  const canEditDoc = docItem.kind === 'word';
                                  return (
                                    <div
                                      key={docItem.id}
                                      role="button"
                                      tabIndex={0}
                                      onClick={() => void handleOpenPreview(docItem)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          void handleOpenPreview(docItem);
                                        }
                                      }}
                                      className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs transition cursor-pointer ${
                                        isActivePreview
                                          ? 'bg-teal-50/90 dark:bg-teal-950/45 ring-1 ring-inset ring-teal-400/60'
                                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                        {docItem.kind === 'pdf' ? (
                                          <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                                        ) : docItem.kind === 'excel' ? (
                                          <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                        ) : docItem.kind === 'word' ? (
                                          <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                        ) : docItem.kind === 'image' ? (
                                          <ImageIcon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                                        ) : (
                                          <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                                        )}
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2">
                                            <span className="font-bold text-slate-900 dark:text-white truncate">
                                              {docItem.name}
                                            </span>
                                            {isActivePreview && (
                                              <span className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-bold shrink-0">
                                                Abierto
                                              </span>
                                            )}
                                          </div>
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            {docItem.relativePath} · {formatFileSize(docItem.size)}
                                            {docItem.sessionOnly
                                              ? ' · Solo sesión local (sin Firebase)'
                                              : ' · Local PC'}
                                          </div>
                                        </div>
                                      </div>

                                      <div
                                        className="flex flex-wrap items-center gap-1.5 shrink-0"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => void handleOpenPreview(docItem)}
                                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                                            isActivePreview && !isEditingDoc
                                              ? 'bg-teal-700 text-white'
                                              : 'bg-teal-600 hover:bg-teal-500 text-white'
                                          }`}
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                          <span>
                                            {isActivePreview && !isEditingDoc
                                              ? 'Abierto'
                                              : 'Abrir'}
                                          </span>
                                        </button>

                                        {canEditDoc && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleOpenPreview(docItem, { startEdit: true })
                                            }
                                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                                              isActivePreview && isEditingDoc
                                                ? 'bg-blue-700 text-white'
                                                : 'bg-blue-600 hover:bg-blue-500 text-white'
                                            }`}
                                            title="Editar Word directamente"
                                          >
                                            <Pencil className="w-3.5 h-3.5" />
                                            <span>Editar</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => void handleOpenDocOnDesktop(docItem)}
                                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                                            desktopOpenDoc?.id === docItem.id
                                              ? 'bg-emerald-800 text-white ring-1 ring-emerald-400'
                                              : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                                          }`}
                                          title="Abrir este documento en tu escritorio (PC)"
                                        >
                                          <Monitor className="w-3.5 h-3.5" />
                                          <span>Abrir en escritorio</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => void handleDownloadLocalDoc(docItem)}
                                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                                          title="Descargar documento localmente"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                          <span>Descargar</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => setDocDeleteCandidate(docItem)}
                                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition"
                                          title="Eliminar documento"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  </div>
                </div>

                {/* Barra de estado inferior de la mini ventana */}
                <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <span className="truncate">
                    {explorerView.subFolders.length} carpeta(s) · {explorerView.files.length}{' '}
                    archivo(s) en /{currentBrowsePath || ''}
                    {includeSubfolderDocs && !localDocFilter.trim()
                      ? ' (incl. subcarpetas)'
                      : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      Arrastra archivos aquí (0 Firebase)
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleTab('localFiles')}
                      className="px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <ChevronUp className="w-3 h-3" />
                      <span>Recoger pestaña</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCollapseAllTabs}
                      className="px-2 py-0.5 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <ChevronUp className="w-3 h-3" />
                      <span>Recoger todas</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Visor / Editor integrado en la misma vista (formato original Word / Excel / PDF / Imagen) */}
              {previewDoc && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] uppercase tracking-wider font-extrabold text-teal-300">
                        {isEditingDoc
                          ? `Editando ${previewDoc.kind === 'word' ? 'documento Word' : 'hoja Excel'} (0 Firebase)`
                          : 'Vista previa integrada (conservando formato original · 0 Firebase)'}
                      </div>
                      <div className="text-xs font-bold truncate">
                        {previewDoc.name} · {formatFileSize(previewDoc.size)}
                        {hasUnsavedDocEdits ? ' · Cambios sin guardar' : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {previewDoc.kind === 'word' &&
                        !previewLoading &&
                        !previewError &&
                        (isEditingDoc ? (
                          <>
                            <button
                              type="button"
                              disabled={savingDocEdit}
                              onClick={() => void handleSaveEditedDoc()}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-60 whitespace-nowrap"
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>
                                {savingDocEdit ? 'Guardando...' : 'Guardar cambios'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={savingDocEdit}
                              onClick={handleCancelEditMode}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 text-[11px] font-bold cursor-pointer transition whitespace-nowrap"
                            >
                              Cancelar edición
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={handleEnterEditMode}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        ))}

                      {!previewLoading && !previewError && (
                        <button
                          type="button"
                          onClick={() => void handleOpenDocOnDesktop(previewDoc)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                          title="Abrir este documento en tu escritorio (PC)"
                        >
                          <Monitor className="w-3.5 h-3.5" />
                          <span>Abrir en escritorio</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDownloadLocalDoc(previewDoc)}
                        className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDocDeleteCandidate(previewDoc)}
                        className="px-2 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                        title="Eliminar este documento"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClosePreview}
                        className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                        title="Cerrar vista previa"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="p-3">
                    {previewLoading ? (
                      <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                        Cargando documento local...
                      </div>
                    ) : previewError ? (
                      <div className="py-8 text-center text-xs text-rose-600 dark:text-rose-400 font-semibold">
                        {previewError}
                      </div>
                    ) : previewDoc.kind === 'pdf' && previewUrl ? (
                      <iframe
                        src={previewUrl}
                        title={previewDoc.name}
                        className="w-full h-[540px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                      />
                    ) : previewDoc.kind === 'image' && previewUrl ? (
                      <div className="flex justify-center bg-slate-100 dark:bg-slate-900 rounded-xl p-3">
                        <img
                          src={previewUrl}
                          alt={previewDoc.name}
                          className="max-h-[520px] object-contain rounded-lg"
                        />
                      </div>
                    ) : previewDoc.kind === 'word' ? (
                      <div className="space-y-3">
                        {previewWordWarnings.length > 0 && (
                          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200">
                            {previewWordWarnings[0]}
                          </div>
                        )}

                        {isEditingDoc ? (
                          !previewWordIsLegacy && editedWordBlocks.length > 0 ? (
                            <div className="space-y-2.5">
                              <div className="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 text-[11px] text-blue-900 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
                                <span>
                                  Modo edición conservando el formato original: modifica cualquier campo, tabla o párrafo y presiona <strong>Guardar cambios</strong> para mantener logos, encabezados, márgenes y bordes intactos.
                                </span>
                              </div>

                              <div className="bg-slate-200/80 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 max-h-[540px] overflow-y-auto custom-scroll">
                                <div className="bg-white text-slate-900 rounded-lg shadow-sm border border-slate-300 p-5 sm:p-7 max-w-4xl mx-auto space-y-2.5">
                                  {editedWordBlocks.map((block) => {
                                    if (block.kind === 'paragraph') {
                                      const p = block.paragraph;
                                      const isEmptySpacer =
                                        !p.text.trim() && !p.originalText.trim();
                                      const lineCount = Math.max(
                                        1,
                                        p.text.split('\n').length
                                      );
                                      return (
                                        <div
                                          key={p.id}
                                          className={`flex items-start gap-2 ${
                                            p.isBullet ? 'pl-4' : ''
                                          }`}
                                        >
                                          {p.isBullet && (
                                            <span className="mt-1.5 text-slate-600 select-none">
                                              •
                                            </span>
                                          )}
                                          <textarea
                                            rows={lineCount}
                                            value={p.text}
                                            onChange={(e) =>
                                              handleWordParagraphChange(p.id, e.target.value)
                                            }
                                            placeholder={
                                              isEmptySpacer ? 'Espacio / línea vacía' : 'Escribir texto...'
                                            }
                                            style={{
                                              textAlign: p.align || 'left',
                                              color: p.color || '#0f172a',
                                              fontSize: p.fontSize
                                                ? `${Math.max(11, Math.min(20, p.fontSize))}px`
                                                : p.isHeading
                                                  ? '15px'
                                                  : '12px',
                                              fontWeight:
                                                p.bold || p.isHeading ? 700 : 400,
                                            }}
                                            className={`w-full rounded px-2 py-1 border resize-y focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                              isEmptySpacer
                                                ? 'border-dashed border-slate-200 bg-slate-50/50 text-[11px] min-h-[26px]'
                                                : 'border-slate-200 hover:border-blue-300 bg-white focus:border-blue-500'
                                            }`}
                                          />
                                        </div>
                                      );
                                    }

                                    return (
                                      <div
                                        key={block.id}
                                        className="overflow-x-auto border border-slate-300 rounded-lg"
                                      >
                                        <table className="w-full border-collapse text-xs">
                                          <tbody>
                                            {block.rows.map((row, rIdx) => (
                                              <tr key={rIdx}>
                                                {row.map((cell, cIdx) => {
                                                  if (cell.hiddenByMerge) return null;
                                                  return (
                                                    <td
                                                      key={cIdx}
                                                      colSpan={
                                                        cell.colSpan > 1
                                                          ? cell.colSpan
                                                          : undefined
                                                      }
                                                      rowSpan={
                                                        cell.rowSpan > 1
                                                          ? cell.rowSpan
                                                          : undefined
                                                      }
                                                      style={{
                                                        backgroundColor:
                                                          cell.bgColor || '#ffffff',
                                                      }}
                                                      className="border border-slate-300 p-1.5 align-top min-w-[90px]"
                                                    >
                                                      <div className="space-y-1">
                                                        {cell.paragraphs.map((cp) => (
                                                          <textarea
                                                            key={cp.id}
                                                            rows={Math.max(
                                                              1,
                                                              cp.text.split('\n').length
                                                            )}
                                                            value={cp.text}
                                                            onChange={(e) =>
                                                              handleWordParagraphChange(
                                                                cp.id,
                                                                e.target.value
                                                              )
                                                            }
                                                            style={{
                                                              textAlign: cp.align || 'left',
                                                              color: cp.color || '#0f172a',
                                                              fontWeight: cp.bold ? 700 : 400,
                                                            }}
                                                            className="w-full px-1.5 py-0.5 text-[11px] rounded border border-transparent hover:border-slate-300 focus:border-blue-500 bg-transparent focus:bg-white resize-y focus:outline-none"
                                                          />
                                                        ))}
                                                      </div>
                                                    </td>
                                                  );
                                                })}
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {/* Barra de formato tipo Word para .doc antiguos o documentos nuevos */}
                              <div className="flex flex-wrap items-center gap-1 p-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('bold');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Negrita"
                                >
                                  <Bold className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('italic');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Cursiva"
                                >
                                  <Italic className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('underline');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Subrayado"
                                >
                                  <Underline className="w-4 h-4" />
                                </button>

                                <span className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('formatBlock', 'H1');
                                  }}
                                  className="px-2 py-1 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Título principal"
                                >
                                  H1
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('formatBlock', 'H2');
                                  }}
                                  className="px-2 py-1 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Subtítulo"
                                >
                                  H2
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('formatBlock', 'P');
                                  }}
                                  className="px-2 py-1 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Párrafo normal"
                                >
                                  Párrafo
                                </button>

                                <span className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('insertUnorderedList');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Lista con viñetas"
                                >
                                  <List className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('insertOrderedList');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Lista numerada"
                                >
                                  <ListOrdered className="w-4 h-4" />
                                </button>

                                <span className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('justifyLeft');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Alinear izquierda"
                                >
                                  <AlignLeft className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('justifyCenter');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Centrar"
                                >
                                  <AlignCenter className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('justifyRight');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Alinear derecha"
                                >
                                  <AlignRight className="w-4 h-4" />
                                </button>

                                <span className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('undo');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Deshacer"
                                >
                                  <Undo2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    execWordCommand('redo');
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  title="Rehacer"
                                >
                                  <Redo2 className="w-4 h-4" />
                                </button>
                              </div>

                              <div className="bg-slate-100 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 max-h-[520px] overflow-y-auto custom-scroll">
                                <div
                                  ref={wordEditorRef}
                                  contentEditable
                                  suppressContentEditableWarning
                                  onInput={() => setHasUnsavedDocEdits(true)}
                                  className="bg-white text-slate-900 rounded-lg shadow-sm border border-slate-200 p-6 sm:p-8 min-h-[380px] max-w-3xl mx-auto text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/40 [&_h1]:text-xl [&_h1]:font-extrabold [&_h1]:mb-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-bold [&_h3]:mb-1.5 [&_p]:mb-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-2.5 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5"
                                />
                              </div>
                            </div>
                          )
                        ) : !previewWordIsLegacy && previewWordBlocks.length > 0 ? (
                          <div className="bg-slate-200/80 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[560px] custom-scroll p-2 sm:p-4">
                            <div
                              ref={docxPreviewContainerRef}
                              className="min-w-fit mx-auto [&_.docx-wrapper]:!bg-transparent [&_.docx-wrapper]:!p-0 [&_section.docx]:!shadow-md [&_section.docx]:!mx-auto"
                            />
                          </div>
                        ) : (
                          <div className="bg-slate-100 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 max-h-[520px] overflow-y-auto custom-scroll">
                            <div
                              className="bg-white text-slate-900 rounded-lg shadow-sm border border-slate-200 p-6 sm:p-8 min-h-[260px] max-w-3xl mx-auto text-sm leading-relaxed [&_h1]:text-xl [&_h1]:font-extrabold [&_h1]:mb-3 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-bold [&_h3]:mb-1.5 [&_p]:mb-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-2.5 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2.5 [&_td]:py-1.5"
                              dangerouslySetInnerHTML={{
                                __html: sanitizeWordHtml(previewWordHtml),
                              }}
                            />
                          </div>
                        )}
                      </div>
                    ) : previewDoc.kind === 'excel' ? (
                      (() => {
                        const sheetsList = previewExcelSheets;

                        if (sheetsList.length === 0) {
                          return (
                            <div className="py-8 text-center text-xs text-slate-500">
                              Este libro Excel no contiene hojas visibles.
                            </div>
                          );
                        }

                        const safeSheetIdx = Math.min(
                          activeExcelSheetIdx,
                          sheetsList.length - 1
                        );
                        const activeSheet = sheetsList[safeSheetIdx] || sheetsList[0];

                        return (
                          <div className="space-y-2.5">

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {sheetsList.map((sh, sIdx) => (
                                  <button
                                    key={`${sh.name}_${sIdx}`}
                                    type="button"
                                    onClick={() => setActiveExcelSheetIdx(sIdx)}
                                    className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                                      safeSheetIdx === sIdx
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                    }`}
                                  >
                                    {sh.name}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {!activeSheet || activeSheet.grid.length === 0 ? (
                              <div className="py-6 text-center text-xs text-slate-500">
                                Hoja vacía.
                              </div>
                            ) : (
                              <div className="overflow-auto max-h-[540px] border border-slate-300 dark:border-slate-700 rounded-xl bg-white custom-scroll">
                                <table className="border-collapse text-slate-900 bg-white">
                                  <colgroup>
                                    <col style={{ width: '38px' }} />
                                    {activeSheet.colWidths.map((wPx, ci) => (
                                      <col key={ci} style={{ width: `${wPx}px` }} />
                                    ))}
                                  </colgroup>
                                  <tbody>
                                    {activeSheet.grid.map((row, rIdx) => (
                                      <tr
                                        key={rIdx}
                                        style={{
                                          height: `${activeSheet.rowHeights[rIdx] || 28}px`,
                                        }}
                                      >
                                        <td className="px-1.5 bg-slate-100 border border-slate-300 text-slate-500 font-mono text-[10px] text-center tabular-nums select-none">
                                          {rIdx + 1}
                                        </td>
                                        {row.map((cell, cIdx) => {
                                          if (cell.hiddenByMerge) return null;
                                          const cellStyle: React.CSSProperties = {
                                            backgroundColor: cell.bgColor || '#ffffff',
                                            color: cell.textColor || '#0f172a',
                                            fontWeight: cell.bold ? 700 : 400,
                                            fontStyle: cell.italic ? 'italic' : 'normal',
                                            textDecoration: cell.underline
                                              ? 'underline'
                                              : 'none',
                                            fontSize: cell.fontSize
                                              ? `${Math.max(10, Math.min(18, cell.fontSize))}px`
                                              : '11px',
                                            textAlign: cell.align || 'left',
                                            verticalAlign: cell.vAlign || 'middle',
                                            borderTop: cell.borderTop
                                              ? '1px solid #64748b'
                                              : '1px solid #e2e8f0',
                                            borderRight: cell.borderRight
                                              ? '1px solid #64748b'
                                              : '1px solid #e2e8f0',
                                            borderBottom: cell.borderBottom
                                              ? '1px solid #64748b'
                                              : '1px solid #e2e8f0',
                                            borderLeft: cell.borderLeft
                                              ? '1px solid #64748b'
                                              : '1px solid #e2e8f0',
                                          };
                                          return (
                                            <td
                                              key={cIdx}
                                              colSpan={
                                                cell.colSpan && cell.colSpan > 1
                                                  ? cell.colSpan
                                                  : undefined
                                              }
                                              rowSpan={
                                                cell.rowSpan && cell.rowSpan > 1
                                                  ? cell.rowSpan
                                                  : undefined
                                              }
                                              style={cellStyle}
                                              className="p-0"
                                            >
                                              <div
                                                className={`px-2 py-1 ${
                                                  cell.wrapText
                                                    ? 'whitespace-pre-wrap break-words'
                                                    : 'whitespace-nowrap'
                                                }`}
                                              >
                                                {cell.value}
                                              </div>
                                            </td>
                                          );
                                        })}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div className="py-10 px-4 text-center space-y-3 bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                        <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                            {previewDoc.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            El formato .{previewDoc.ext.toUpperCase()} no tiene vista previa integrada.
                            Puedes abrirlo en tu PC o descargarlo directamente.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleOpenDocOnDesktop(previewDoc)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Monitor className="w-3.5 h-3.5" />
                            <span>Abrir en escritorio</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadLocalDoc(previewDoc)}
                            className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Descargar</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
                  </div>
                </div>
              </div>
            </div>
          );

          const emoTabCard = (
            <div
              key="emo"
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <button
                type="button"
                data-collapsible-tab="true"
                aria-expanded={openTabs.emo}
                onClick={() => toggleTab('emo')}
                className={`collapsible-tab-trigger ${
                  !openTabs.emo ? 'collapsible-tab-collapsed' : ''
                } w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer border-b border-transparent ${
                  openTabs.emo
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    : 'hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Stethoscope className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Exámenes Médicos Ocupacionales — EMO ({sortedEmoRecords.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Preocupacionales, periódicos, de retiro y reintegro con control de próxima fecha
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {sortedEmoRecords.length} EMO
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      openTabs.emo ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              <div
                className="collapsible-panel-shell"
                data-open={openTabs.emo}
                aria-hidden={!openTabs.emo}
              >
                <div className="collapsible-panel-inner">
                  <div className="p-5 space-y-3">
                    {sortedEmoRecords.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No registra Exámenes Médicos Ocupacionales (EMO) guardados en su ficha.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setHistoryWorkspaceMode('dm18')}
                            className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer transition inline-flex items-center gap-1.5"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Exámenes Ocupacionales</span>
                          </button>
                          {canEdit && onUpdateWorker && (
                            <>
                              <button
                                type="button"
                                onClick={() => openWorkerDm18Modal()}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition"
                              >
                                + Registrar Examen Ocupacional
                              </button>
                              <button
                                type="button"
                                onClick={() => openEmoModal()}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer transition"
                              >
                                + Registro rápido
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                        <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                              <th className="py-2 px-3 font-bold">Tipo EMO</th>
                              <th className="py-2 px-3 font-bold">Fecha</th>
                              <th className="py-2 px-3 font-bold">Próx. EMO</th>
                              <th className="py-2 px-3 font-bold">Entidad / Médico</th>
                              <th className="py-2 px-3 font-bold">Aptitud</th>
                              <th className="py-2 px-3 font-bold">Hallazgos / Exámenes Ocupacionales</th>
                              {canEdit && onUpdateWorker && (
                                <th className="py-2 px-3 font-bold text-right">Acciones</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {sortedEmoRecords.map((emo) => {
                              const nextIso = normalizeBirthDateToISO(emo.nextExamDate);
                              let nextBadgeClass = 'text-slate-600 dark:text-slate-300';
                              if (nextIso) {
                                const diffDays = Math.round(
                                  (new Date(`${nextIso}T00:00:00`).getTime() -
                                    new Date().setHours(0, 0, 0, 0)) /
                                    86400000
                                );
                                if (diffDays < 0) {
                                  nextBadgeClass =
                                    'text-rose-600 dark:text-rose-400 font-extrabold';
                                } else if (diffDays <= 30) {
                                  nextBadgeClass =
                                    'text-amber-600 dark:text-amber-400 font-extrabold';
                                } else {
                                  nextBadgeClass =
                                    'text-emerald-700 dark:text-emerald-400 font-semibold';
                                }
                              }
                              const notesParts = [
                                emo.findings ? `Hallazgos: ${emo.findings}` : '',
                                emo.restrictions ? `Restr.: ${emo.restrictions}` : '',
                              ].filter(Boolean);
                              const dm18Chips = emo.dm18Data
                                ? [
                                    emo.dm18Data['IMC']
                                      ? `IMC ${emo.dm18Data['IMC']} (${emo.dm18Data['VALORACIÓN NUTRICIONAL'] || '-'})`
                                      : '',
                                    emo.dm18Data['GLUCOSA']
                                      ? `Glucosa: ${emo.dm18Data['GLUCOSA']}`
                                      : '',
                                    emo.dm18Data['COLESTEROL']
                                      ? `Colest.: ${emo.dm18Data['COLESTEROL']}`
                                      : '',
                                    emo.dm18Data['AUDIOMETRÍA']
                                      ? `Audio: ${emo.dm18Data['AUDIOMETRÍA']}`
                                      : '',
                                    emo.dm18Data['AGUDEZA VISUAL']
                                      ? `Visual: ${emo.dm18Data['AGUDEZA VISUAL']}`
                                      : '',
                                  ].filter(Boolean)
                                : [];

                              return (
                                <tr
                                  key={emo.id}
                                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                                >
                                  <td className="py-2 px-3 font-bold whitespace-nowrap">
                                    {emo.examType}
                                  </td>
                                  <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                                    {formatDateDisplay(emo.examDate) || emo.examDate}
                                  </td>
                                  <td
                                    className={`py-2 px-3 tabular-nums whitespace-nowrap ${nextBadgeClass}`}
                                  >
                                    {emo.nextExamDate
                                      ? formatDateDisplay(emo.nextExamDate) || emo.nextExamDate
                                      : '—'}
                                  </td>
                                  <td className="py-2 px-3">
                                    {[emo.entity, emo.physician].filter(Boolean).join(' · ') ||
                                      '—'}
                                  </td>
                                  <td className="py-2 px-3 font-bold whitespace-nowrap">
                                    {emo.aptitude}
                                  </td>
                                  <td className="py-2 px-3 space-y-1">
                                    <div>
                                      {notesParts.length > 0 ? notesParts.join(' | ') : '—'}
                                    </div>
                                    {dm18Chips.length > 0 && (
                                      <div className="flex flex-wrap gap-1">
                                        {dm18Chips.map((chip) => (
                                          <span
                                            key={chip}
                                            className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                                          >
                                            {chip}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </td>
                                  {canEdit && onUpdateWorker && (
                                    <td className="py-2 px-3 text-right space-x-1 whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => openWorkerDm18Modal(emo)}
                                        className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                                        title="Editar ficha de Exámenes Ocupacionales"
                                      >
                                        Ficha completa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEmoModal(emo)}
                                        className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400 cursor-pointer"
                                        title="Edición rápida EMO"
                                      >
                                        <Edit2 className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteEmo(emo)}
                                        className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400 cursor-pointer"
                                        title="Eliminar EMO"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {sortedEmoRecords.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setHistoryWorkspaceMode('dm18')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 inline-flex items-center gap-1 cursor-pointer transition"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Exámenes Ocupacionales</span>
                          </button>
                        )}
                        {canEdit && onUpdateWorker && sortedEmoRecords.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => openWorkerDm18Modal()}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer transition"
                            >
                              + Nuevo Examen Ocupacional
                            </button>
                            <button
                              type="button"
                              onClick={() => openEmoModal()}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer transition"
                            >
                              + Registro rápido
                            </button>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleTab('emo')}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Recoger pestaña</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );

          const certificatesTabCard = (
            <div
              key="certificates"
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <button
                type="button"
                data-collapsible-tab="true"
                aria-expanded={openTabs.certificates}
                onClick={() => toggleTab('certificates')}
                className={`collapsible-tab-trigger ${
                  !openTabs.certificates ? 'collapsible-tab-collapsed' : ''
                } w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer border-b border-transparent ${
                  openTabs.certificates
                    ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    : 'hover:bg-emerald-50/40 dark:hover:bg-emerald-950/25'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Certificados Médicos de Alto Riesgo ({consolidated.certificates.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Historial de certificados emitidos, riesgos autorizados y vigencias
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {consolidated.certificates.length} cert.
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      openTabs.certificates ? 'rotate-90' : ''
                    }`}
                  />
                </div>
              </button>

              <div
                className="collapsible-panel-shell"
                data-open={openTabs.certificates}
                aria-hidden={!openTabs.certificates}
              >
                <div className="collapsible-panel-inner">
                  <div className="p-5 space-y-3">
              {consolidated.certificates.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No registra certificados de alto riesgo emitidos.
                  </p>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEvaluateWorker(w)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition"
                    >
                      + Emitir Certificado
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full min-w-[660px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2 px-3 font-bold">N° Reg.</th>
                        <th className="py-2 px-3 font-bold">Emisión</th>
                        <th className="py-2 px-3 font-bold">Vigencia</th>
                        <th className="py-2 px-3 font-bold">Riesgos</th>
                        <th className="py-2 px-3 font-bold">Actividad</th>
                        <th className="py-2 px-3 font-bold">Aptitud</th>
                        {(onOpenCertificatePreview ||
                          onDownloadCertificatePdf ||
                          (canEdit && (onEditCertificate || onDeleteCertificate))) && (
                          <th className="py-2 px-3 font-bold text-right">Acciones</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {consolidated.certificates.map((c) => (
                        <tr
                          key={c.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                        >
                          <td className="py-2 px-3 font-mono font-bold whitespace-nowrap">
                            {c.regNumber}
                          </td>
                          <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                            {formatDateDisplay(c.issueDate) || c.issueDate}
                          </td>
                          <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                            {formatDateDisplay(c.expiryDate) || c.expiryDate}
                          </td>
                          <td className="py-2 px-3 uppercase">{(c.risks || []).join(', ')}</td>
                          <td className="py-2 px-3">
                            {c.activityToPerform || c.projectArea || '—'}
                          </td>
                          <td className="py-2 px-3 font-bold">{c.aptitude}</td>
                          {(onOpenCertificatePreview ||
                            onDownloadCertificatePdf ||
                            (canEdit && (onEditCertificate || onDeleteCertificate))) && (
                            <td className="py-2 px-3 text-right space-x-1 whitespace-nowrap">
                              {onOpenCertificatePreview && (
                                <button
                                  type="button"
                                  onClick={() => onOpenCertificatePreview(c)}
                                  className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                  title="Vista previa"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                              )}
                              {onDownloadCertificatePdf && (
                                <button
                                  type="button"
                                  onClick={() => onDownloadCertificatePdf(c)}
                                  className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                                  title="Descargar PDF A4"
                                >
                                  <FileDown className="w-4 h-4" />
                                </button>
                              )}
                              {canEdit && onEditCertificate && (
                                <button
                                  type="button"
                                  onClick={() => onEditCertificate(c)}
                                  className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400 cursor-pointer"
                                  title="Editar certificado"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                              )}
                              {canEdit && onDeleteCertificate && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteCertificate(c.id)}
                                  className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400 cursor-pointer"
                                  title="Eliminar certificado"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                {canEdit && consolidated.certificates.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onEvaluateWorker(w)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer transition"
                  >
                    + Nuevo Certificado
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => toggleTab('certificates')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Recoger pestaña</span>
                </button>
              </div>
                  </div>
                </div>
              </div>
            </div>
          );

          const hasPriorityGroup = Boolean(consolidated.priorityRecord);

          return (
            <>
              {localFilesTabCard}
              {emoTabCard}
              {hasPriorityGroup ? priorityTabCard : null}
              {immunizationsTabCard}
              {morbidityTabCard}
              {!hasPriorityGroup ? priorityTabCard : null}
              {certificatesTabCard}
            </>
          );
        })()}
          </div>
        </section>
      </div>
        </div>
      )}

      {/* Modal EMO (Exámenes Médicos Ocupacionales) */}
      {emoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEmoModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>
                  {emoEditId
                    ? 'Editar Examen Médico Ocupacional'
                    : 'Registrar Examen Médico Ocupacional (EMO)'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setEmoModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Examen *
                  </label>
                  <select
                    value={emoType}
                    onChange={(e) => setEmoType(e.target.value as OccupationalExamType)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="Preocupacional">Preocupacional (Ingreso)</option>
                    <option value="Periódico">Periódico</option>
                    <option value="Retiro">Retiro</option>
                    <option value="Reintegro">Reintegro</option>
                    <option value="Especial">Especial</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Aptitud Ocupacional *
                  </label>
                  <select
                    value={emoAptitude}
                    onChange={(e) =>
                      setEmoAptitude(e.target.value as OccupationalExamAptitude)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="Apto">Apto</option>
                    <option value="Apto en observación">Apto en observación</option>
                    <option value="Apto con limitaciones">Apto con limitaciones</option>
                    <option value="No apto">No apto</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha del Examen *
                  </label>
                  <input
                    type="date"
                    value={emoDate}
                    onChange={(e) => setEmoDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Próximo EMO (opcional)
                  </label>
                  <input
                    type="date"
                    value={emoNextDate}
                    onChange={(e) => setEmoNextDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Entidad / Centro Médico
                  </label>
                  <input
                    type="text"
                    value={emoEntity}
                    onChange={(e) => setEmoEntity(e.target.value)}
                    placeholder="Ej. Dispensario Médico PECSAMBIENTE"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Médico Ocupacional
                  </label>
                  <input
                    type="text"
                    value={emoPhysician}
                    onChange={(e) => setEmoPhysician(e.target.value)}
                    placeholder="Ej. Dra. Evelyn Villafuerte"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Hallazgos Clínicos
                </label>
                <textarea
                  rows={2}
                  value={emoFindings}
                  onChange={(e) => setEmoFindings(e.target.value)}
                  placeholder="Resumen de laboratorio, audiometría, espirometría u otros resultados..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Restricciones / Recomendaciones
                </label>
                <textarea
                  rows={2}
                  value={emoRestrictions}
                  onChange={(e) => setEmoRestrictions(e.target.value)}
                  placeholder="Ej. Control visual anual, evitar cargas > 20 kg..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEmoModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingEmo}
                  onClick={() => void handleSaveEmo()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingEmo ? 'Guardando...' : 'Guardar EMO'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edición rápida de Atención MD-19 desde Historia Clínica */}
      {morbEditRec && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setMorbEditRec(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Editar Atención de Morbilidad MD-19</span>
              </h3>
              <button
                type="button"
                onClick={() => setMorbEditRec(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Fecha *
                  </label>
                  <input
                    type="date"
                    value={morbFecha}
                    onChange={(e) => setMorbFecha(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Área Operativa
                  </label>
                  <select
                    value={morbAreaIdx}
                    onChange={(e) => setMorbAreaIdx(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    {(operationalAreas.length > 0 ? operationalAreas : MD19_AREAS).map(
                      (area, idx) => (
                        <option key={`${area}-${idx}`} value={idx}>
                          {area}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Atención
                  </label>
                  <select
                    value={morbTipo}
                    onChange={(e) =>
                      setMorbTipo(
                        e.target.value as
                          | 'consulta'
                          | 'enfComun'
                          | 'enfOcup'
                          | 'accidente'
                          | 'incidente'
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="enfComun">Enfermedad Común</option>
                    <option value="enfOcup">Enfermedad Ocupacional</option>
                    <option value="accidente">Accidente de Trabajo</option>
                    <option value="incidente">Incidente</option>
                    <option value="consulta">Consulta General</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Días de Reposo
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={morbReposo}
                    onChange={(e) => setMorbReposo(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Diagnóstico CIE-10
                </label>
                <input
                  type="text"
                  value={morbDx}
                  onChange={(e) => setMorbDx(e.target.value)}
                  placeholder="Ej. J00 - Rinofaringitis aguda"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Medicación / Tratamiento
                </label>
                <textarea
                  rows={2}
                  value={morbMed}
                  onChange={(e) => setMorbMed(e.target.value)}
                  placeholder="Tratamiento prescrito..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMorbEditRec(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingMorb}
                  onClick={() => void handleSaveMorbEdit()}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingMorb ? 'Guardando...' : 'Guardar Atención'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {workerDm18InitialRow && (
        <Dm18CrudModal
          open={workerDm18ModalOpen}
          title={`Exámenes Ocupacionales — ${w.workerName}`}
          initialRecord={workerDm18InitialRow}
          workers={workers}
          saving={savingWorkerDm18}
          onClose={() => setWorkerDm18ModalOpen(false)}
          onSave={handleSaveWorkerDm18}
        />
      )}
    </div>
  );
}
