import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  ClipboardList,
  Download,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  HeartPulse,
  History,
  Image as ImageIcon,
  Pencil,
  Phone,
  RefreshCw,
  Ruler,
  Save,
  Scale,
  Search,
  ShieldAlert,
  Syringe,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  MD19_AREAS,
  normalizeBirthDateToISO,
  type AnthropometryEntry,
  type AnthropometrySource,
  type AppTab,
  type CertificateRecord,
  type Md19Record,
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
  clearSavedDirectoryHandle,
  detectLocalDocKind,
  ensureDirectoryPermission,
  formatFileSize,
  isDirectoryPickerSupported,
  loadSavedDirectoryHandle,
  matchLocalDocToWorker,
  parseExcelFilePreview,
  saveDirectoryHandleToIndexedDB,
  saveFileIntoWorkerLocalFolder,
  scanDirectoryHandle,
  scanFileListFromInput,
  type LocalFolderDocEntry,
  type ParsedExcelSheet,
} from '../utils/localFolderDocs';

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
  onUpdateWorker?: (
    worker: WorkerProfile,
    meta?: {
      source?: AnthropometrySource;
      sourceId?: string;
      fecha?: string;
      replaceHistoryOnly?: boolean;
    }
  ) => Promise<void> | void;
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
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type HistoryTabKey =
  | 'priority'
  | 'immunizations'
  | 'morbidity'
  | 'localFiles'
  | 'certificates';

const DEFAULT_CLOSED_TABS: Record<HistoryTabKey, boolean> = {
  priority: false,
  immunizations: false,
  morbidity: false,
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
  vaccineScheme,
  selectedWorkerId,
  canEdit,
  onSelectWorkerId,
  onUpdateWorker,
  onEvaluateWorker,
  onDownloadPdf,
  onOpenModuleForWorker,
  onNotify,
}: ClinicalHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeId, setActiveId] = useState<string>(
    () => selectedWorkerId || workers[0]?.workerId || ''
  );

  // Todas las pestañas clínicas inician recogidas (false); solo Datos Personales visibles
  const [openTabs, setOpenTabs] =
    useState<Record<HistoryTabKey, boolean>>(DEFAULT_CLOSED_TABS);

  // Estado del conector de carpeta local PC (Cero Firebase)
  const [rootHandle, setRootHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [savedHandleHint, setSavedHandleHint] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [connectedFolderName, setConnectedFolderName] = useState<string>('');
  const [connectionMode, setConnectionMode] = useState<'none' | 'fs-api' | 'input-tree'>(
    'none'
  );
  const [localDocs, setLocalDocs] = useState<LocalFolderDocEntry[]>([]);
  const [sessionDocsByWorker, setSessionDocsByWorker] = useState<
    Record<string, LocalFolderDocEntry[]>
  >({});
  const [scanningFolder, setScanningFolder] = useState(false);
  const [showAllFolderDocs, setShowAllFolderDocs] = useState(false);
  const [localDocFilter, setLocalDocFilter] = useState('');
  const [localStatusNote, setLocalStatusNote] = useState('');
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);

  // Previsualizador integrado (PDF / Excel / Imagen)
  const [previewDoc, setPreviewDoc] = useState<LocalFolderDocEntry | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewExcelSheets, setPreviewExcelSheets] = useState<ParsedExcelSheet[]>([]);
  const [activeExcelSheetIdx, setActiveExcelSheetIdx] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Antropometría editable inline en Historia Clínica + registro histórico unificado
  const [editingAnthro, setEditingAnthro] = useState(false);
  const [showAnthroHistory, setShowAnthroHistory] = useState(false);
  const [pesoInput, setPesoInput] = useState('');
  const [tallaInput, setTallaInput] = useState('');
  const [cinturaInput, setCinturaInput] = useState('');
  const [savingAnthro, setSavingAnthro] = useState(false);

  const fallbackDirInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedWorkerId) {
      setActiveId(selectedWorkerId);
    } else if (!activeId && workers.length > 0) {
      setActiveId(workers[0].workerId);
    }
  }, [selectedWorkerId, activeId, workers]);

  // Cargar referencia de carpeta guardada en IndexedDB (solo local, sin Firebase)
  useEffect(() => {
    let active = true;
    void loadSavedDirectoryHandle().then((h) => {
      if (active && h) {
        setSavedHandleHint(h);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Limpiar ObjectURL del previsualizador al cambiar o desmontar
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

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

  // Documentos locales filtrados por nombre/cédula del trabajador
  const workerLocalDocs = useMemo(() => {
    if (!selectedWorker) return [];
    const sessionList = sessionDocsByWorker[selectedWorker.workerId] || [];
    const matchedFromFolder: Array<
      LocalFolderDocEntry & { score: number; matchedFolder?: string }
    > = [];

    localDocs.forEach((docEntry) => {
      const m = matchLocalDocToWorker(
        docEntry,
        selectedWorker.workerName,
        selectedWorker.workerId
      );
      if (m.matched || showAllFolderDocs) {
        matchedFromFolder.push({
          ...docEntry,
          score: m.matched ? m.score : 0,
          matchedFolder: m.matchedFolder,
        });
      }
    });

    matchedFromFolder.sort(
      (a, b) => b.score - a.score || a.relativePath.localeCompare(b.relativePath)
    );

    const combined = [
      ...sessionList.map((s) => ({ ...s, score: 200, matchedFolder: 'Cargado en sesión' })),
      ...matchedFromFolder,
    ];

    const q = localDocFilter.trim().toLowerCase();
    if (!q) return combined;
    return combined.filter(
      (d) =>
        d.name.toLowerCase().includes(q) || d.relativePath.toLowerCase().includes(q)
    );
  }, [selectedWorker, localDocs, sessionDocsByWorker, showAllFolderDocs, localDocFilter]);

  const matchedCountForWorker = useMemo(() => {
    if (!selectedWorker) return 0;
    const sessionCount = (sessionDocsByWorker[selectedWorker.workerId] || []).length;
    const folderMatches = localDocs.filter(
      (d) =>
        matchLocalDocToWorker(d, selectedWorker.workerName, selectedWorker.workerId)
          .matched
    ).length;
    return sessionCount + folderMatches;
  }, [selectedWorker, localDocs, sessionDocsByWorker]);

  const handleChooseWorker = (workerId: string) => {
    setActiveId(workerId);
    setOpenTabs(DEFAULT_CLOSED_TABS);
    setEditingAnthro(false);
    handleClosePreview();
    onSelectWorkerId?.(workerId);
  };

  const toggleTab = (key: HistoryTabKey) => {
    setOpenTabs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const anyTabOpen = Object.values(openTabs).some(Boolean);
  const toggleAllTabs = () => {
    const nextVal = !anyTabOpen;
    setOpenTabs({
      priority: nextVal,
      immunizations: nextVal,
      morbidity: nextVal,
      localFiles: nextVal,
      certificates: nextVal,
    });
  };

  const notifyLocal = useCallback(
    (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
      setLocalStatusNote(msg);
      onNotify?.(msg, type);
    },
    [onNotify]
  );

  const loadFromDirectoryHandle = useCallback(
    async (handle: FileSystemDirectoryHandle) => {
      setScanningFolder(true);
      try {
        const granted = await ensureDirectoryPermission(handle, 'read');
        if (!granted) {
          notifyLocal(
            'Se necesita permiso de lectura sobre la carpeta seleccionada.',
            'error'
          );
          return false;
        }
        const docs = await scanDirectoryHandle(handle);
        setRootHandle(handle);
        setSavedHandleHint(handle);
        setConnectedFolderName(handle.name || 'Carpeta PC');
        setConnectionMode('fs-api');
        setLocalDocs(docs);
        await saveDirectoryHandleToIndexedDB(handle);
        notifyLocal(
          `Carpeta "${handle.name}" conectada (${docs.length} PDF/Excel encontrados, 0 consumo Firebase).`,
          'success'
        );
        return true;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo leer la carpeta seleccionada.';
        notifyLocal(msg, 'error');
        return false;
      } finally {
        setScanningFolder(false);
      }
    },
    [notifyLocal]
  );

  const handleConnectFolder = async () => {
    if (isDirectoryPickerSupported()) {
      try {
        const picker = (
          window as unknown as {
            showDirectoryPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
          }
        ).showDirectoryPicker;
        let handle: FileSystemDirectoryHandle;
        try {
          handle = await picker({ mode: 'readwrite' });
        } catch (err) {
          const domName = err instanceof DOMException ? err.name : '';
          if (domName === 'AbortError') return;
          if (domName === 'SecurityError') {
            // Iframe / sandbox block -> seamless fallback to directory input
            fallbackDirInputRef.current?.click();
            return;
          }
          handle = await picker({ mode: 'read' });
        }
        await loadFromDirectoryHandle(handle);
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
    if (!files || files.length === 0) return;
    setScanningFolder(true);
    try {
      const { rootFolderName, entries } = scanFileListFromInput(files);
      setRootHandle(null);
      setConnectedFolderName(rootFolderName);
      setConnectionMode('input-tree');
      setLocalDocs(entries);
      notifyLocal(
        `Carpeta "${rootFolderName}" vinculada en modo lectura (${entries.length} PDF/Excel detectados, sin usar Firebase).`,
        'success'
      );
    } finally {
      setScanningFolder(false);
      e.target.value = '';
    }
  };

  const handleRefreshConnectedFolder = async () => {
    if (!rootHandle) {
      fallbackDirInputRef.current?.click();
      return;
    }
    await loadFromDirectoryHandle(rootHandle);
  };

  const handleDisconnectFolder = async () => {
    setRootHandle(null);
    setSavedHandleHint(null);
    setConnectedFolderName('');
    setConnectionMode('none');
    setLocalDocs([]);
    setLocalStatusNote('');
    await clearSavedDirectoryHandle();
  };

  const handleOpenPreview = async (entry: LocalFolderDocEntry) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
    }
    setPreviewDoc(entry);
    setPreviewExcelSheets([]);
    setActiveExcelSheetIdx(0);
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
        const sheets = await parseExcelFilePreview(fileObj);
        setPreviewExcelSheets(sheets);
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
    setPreviewError('');
  };

  const handleDownloadLocalDoc = async (entry: LocalFolderDocEntry) => {
    try {
      if (entry.fileHandle && rootHandle) {
        await ensureDirectoryPermission(rootHandle, 'read');
      }
      const fileObj =
        entry.file || (entry.fileHandle ? await entry.fileHandle.getFile() : null);
      if (!fileObj) {
        notifyLocal(
          'No se pudo acceder al archivo local para descargarlo. Reconecta tu carpeta e intenta nuevamente.',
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

  const processUploadedLocalFiles = async (fileList: FileList | File[]) => {
    if (!selectedWorker) return;
    const files = Array.from(fileList).filter((f) => Boolean(detectLocalDocKind(f.name)));
    if (files.length === 0) {
      notifyLocal(
        'Selecciona archivos PDF, Excel (.xlsx, .xls, .csv) o imágenes válidas.',
        'error'
      );
      return;
    }

    if (rootHandle && connectionMode === 'fs-api') {
      let savedCount = 0;
      let lastPath = '';
      for (const file of files) {
        const res = await saveFileIntoWorkerLocalFolder(
          rootHandle,
          selectedWorker.workerName,
          selectedWorker.workerId,
          file
        );
        if (res.ok) {
          savedCount += 1;
          lastPath = res.savedPath;
        }
      }
      if (savedCount > 0) {
        const refreshed = await scanDirectoryHandle(rootHandle);
        setLocalDocs(refreshed);
        notifyLocal(
          `${savedCount} archivo(s) guardado(s) directamente en tu carpeta PC (${lastPath}) sin usar Firebase.`,
          'success'
        );
        if (savedCount === 1) {
          const found = refreshed.find((d) => d.relativePath === lastPath);
          if (found) void handleOpenPreview(found);
        }
        return;
      }
    }

    // Modo sesión local (sin Firebase y sin permisos de escritura directa en disco)
    const addedEntries: LocalFolderDocEntry[] = [];
    files.forEach((file, idx) => {
      const det = detectLocalDocKind(file.name);
      if (!det) return;
      addedEntries.push({
        id: `sess_${Date.now()}_${idx}_${file.name}`,
        name: file.name,
        relativePath: `${selectedWorker.workerName}/${file.name}`,
        folderPath: selectedWorker.workerName,
        kind: det.kind,
        ext: det.ext,
        size: file.size,
        lastModified: file.lastModified,
        file,
        sessionOnly: true,
      });
    });

    setSessionDocsByWorker((prev) => ({
      ...prev,
      [selectedWorker.workerId]: [
        ...addedEntries,
        ...(prev[selectedWorker.workerId] || []),
      ],
    }));

    notifyLocal(
      `${addedEntries.length} archivo(s) cargado(s) localmente para previsualización (0 recursos de Firebase). Para grabarlos directo en tu disco, conecta la carpeta con permiso de escritura desde Chrome/Edge.`,
      'info'
    );
    if (addedEntries.length === 1) {
      void handleOpenPreview(addedEntries[0]);
    }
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Selector lateral de Trabajadores */}
      <aside className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 lg:sticky lg:top-20">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Historia Clínica ({workers.length})</span>
          </h2>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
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
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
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

      {/* Panel Derecho: Datos Personales Visibles + Pestañas Recogidas */}
      <section className="lg:col-span-8 space-y-4">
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
              <div className="space-y-0.5">
                <div className="font-extrabold">
                  Riesgo cardiometabólico: {cardioRisk.title}
                  {cardioRisk.ratio !== null ? ` (${cardioRisk.ratioLabel})` : ''}
                </div>
                <p className="text-[11px] leading-relaxed font-medium">
                  {cardioRisk.description}
                </p>
              </div>
            </div>

            {showAnthroHistory && (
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
            )}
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

        {/* Pestaña 1: Vigilancia en Grupos Prioritarios */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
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
              {openTabs.priority ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {openTabs.priority && (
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
            </div>
          )}
        </div>

        {/* Pestaña 2: Control de Inmunizaciones */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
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
              {openTabs.immunizations ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {openTabs.immunizations && (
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
            </div>
          )}
        </div>

        {/* Pestaña 3: Historial de Morbilidad MD-19 */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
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
              {openTabs.morbidity ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {openTabs.morbidity && (
            <div className="p-5 space-y-3">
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
          )}
        </div>

        {/* Pestaña 4: Carpeta Local en PC (PDF y Excel sin consumir Firebase) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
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
                  Archivos de Carpeta Local en PC (PDF / Excel)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {connectionMode !== 'none'
                    ? `Conectado a "${connectedFolderName}" · ${matchedCountForWorker} archivo(s) de este trabajador (0 consumo Firebase)`
                    : 'Conecta tu carpeta local para buscar por nombre del trabajador, cargar, previsualizar y descargar sin usar Firebase'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-bold text-teal-600 dark:text-teal-400 tabular-nums">
                {matchedCountForWorker} arch.
              </span>
              {openTabs.localFiles ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {openTabs.localFiles && (
            <div className="p-5 space-y-4">
              {/* Inputs ocultos de respaldo para carpeta o archivos */}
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
                ref={uploadInputRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp"
                multiple
                onChange={handleFileInputChange}
                className="hidden"
              />

              {/* Controles de conexión local */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FolderOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span className="truncate">
                      {connectionMode !== 'none'
                        ? `Carpeta conectada: ${connectedFolderName}`
                        : 'Sin carpeta de PC conectada'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Lectura directa desde tu equipo · identifica subcarpetas o archivos por nombre/cédula · no usa Firebase.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {connectionMode === 'none' && savedHandleHint && (
                    <button
                      type="button"
                      onClick={() => void loadFromDirectoryHandle(savedHandleHint)}
                      disabled={scanningFolder}
                      className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reconectar "{savedHandleHint.name}"</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleConnectFolder()}
                    disabled={scanningFolder}
                    className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>
                      {scanningFolder
                        ? 'Escaneando...'
                        : connectionMode !== 'none'
                          ? 'Cambiar Carpeta PC'
                          : 'Conectar Carpeta de mi PC'}
                    </span>
                  </button>

                  {connectionMode !== 'none' && (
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

              {localStatusNote && (
                <div className="px-3 py-2 rounded-xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 text-xs text-teal-900 dark:text-teal-200 font-semibold">
                  {localStatusNote}
                </div>
              )}

              {/* Zona para cargar archivos hacia la carpeta local / visor sin Firebase */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingUpload(true);
                }}
                onDragLeave={() => setIsDraggingUpload(false)}
                onDrop={handleDropFiles}
                className={`p-3.5 rounded-xl border-2 border-dashed transition flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  isDraggingUpload
                    ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/20'
                }`}
              >
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    Cargar PDF o Excel para <span className="text-teal-700 dark:text-teal-400">{w.workerName}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {connectionMode === 'fs-api'
                      ? 'Se guardará directamente en la subcarpeta del trabajador en tu PC (sin Firebase).'
                      : 'Arrastra o selecciona archivos PDF/Excel para previsualizarlos aquí sin gastar Firebase.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Cargar PDF / Excel</span>
                </button>
              </div>

              {/* Filtros de archivos encontrados */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={localDocFilter}
                    onChange={(e) => setLocalDocFilter(e.target.value)}
                    placeholder="Filtrar archivos por nombre o ruta..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                {localDocs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllFolderDocs((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      showAllFolderDocs
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {showAllFolderDocs
                      ? `Viendo toda la carpeta (${localDocs.length})`
                      : `Solo coincidencias de trabajador (${matchedCountForWorker} de ${localDocs.length})`}
                  </button>
                )}
              </div>

              {/* Lista de archivos PDF / Excel del trabajador */}
              {workerLocalDocs.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-1">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {connectionMode === 'none'
                      ? 'Conecta una carpeta de tu PC o carga archivos PDF/Excel arriba para previsualizarlos.'
                      : `No se encontraron archivos PDF/Excel con el nombre "${w.workerName}" o C.I. "${w.workerId}".`}
                  </p>
                  {connectionMode !== 'none' && localDocs.length > 0 && !showAllFolderDocs && (
                    <button
                      type="button"
                      onClick={() => setShowAllFolderDocs(true)}
                      className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Mostrar todos los {localDocs.length} archivos de la carpeta →
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-72 overflow-y-auto custom-scroll">
                  {workerLocalDocs.map((docItem) => {
                    const isActivePreview = previewDoc?.id === docItem.id;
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
                          ) : (
                            <ImageIcon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white truncate">
                                {docItem.name}
                              </span>
                              {isActivePreview && (
                                <span className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-bold shrink-0">
                                  Seleccionado
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {docItem.relativePath} · {formatFileSize(docItem.size)}
                              {docItem.sessionOnly ? ' · Solo sesión local (sin Firebase)' : ' · Local PC'}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => void handleOpenPreview(docItem)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                              isActivePreview
                                ? 'bg-teal-700 text-white'
                                : 'bg-teal-600 hover:bg-teal-500 text-white'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isActivePreview ? 'En vista previa' : 'Previsualizar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadLocalDoc(docItem)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                            title="Descargar documento localmente"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Descargar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Visor integrado de PDF / Excel / Imagen */}
              {previewDoc && (
                <div className="rounded-2xl border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-950 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider font-extrabold text-teal-300">
                        Documento seleccionado para previsualizar y descargar (0 Firebase)
                      </div>
                      <div className="text-xs font-bold truncate">
                        {previewDoc.name} · {formatFileSize(previewDoc.size)}
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">
                        {previewDoc.relativePath}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDownloadLocalDoc(previewDoc)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar seleccionado</span>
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
                        Cargando vista previa local...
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
                    ) : previewDoc.kind === 'excel' ? (
                      previewExcelSheets.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500">
                          Este libro Excel no contiene hojas visibles.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {previewExcelSheets.length > 1 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {previewExcelSheets.map((sh, sIdx) => (
                                <button
                                  key={sh.name}
                                  type="button"
                                  onClick={() => setActiveExcelSheetIdx(sIdx)}
                                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                                    activeExcelSheetIdx === sIdx
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {sh.name}
                                </button>
                              ))}
                            </div>
                          )}

                          {(() => {
                            const activeSheet =
                              previewExcelSheets[activeExcelSheetIdx] ||
                              previewExcelSheets[0];
                            if (!activeSheet || activeSheet.rows.length === 0) {
                              return (
                                <div className="py-6 text-center text-xs text-slate-500">
                                  Hoja vacía.
                                </div>
                              );
                            }
                            const maxCols = activeSheet.rows.reduce(
                              (mx, r) => Math.max(mx, r.length),
                              0
                            );
                            return (
                              <div className="overflow-auto max-h-[460px] border border-slate-200 dark:border-slate-800 rounded-xl custom-scroll">
                                <table className="w-full text-left text-[11px] border-collapse">
                                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 z-10">
                                    <tr>
                                      <th className="py-1.5 px-2 border-b border-r border-slate-200 dark:border-slate-700 text-slate-400 font-mono w-10 text-center">
                                        #
                                      </th>
                                      {Array.from({ length: maxCols }, (_, ci) => (
                                        <th
                                          key={ci}
                                          className="py-1.5 px-2.5 border-b border-r border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap"
                                        >
                                          {activeSheet.rows[0]?.[ci] || `Col ${ci + 1}`}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                    {activeSheet.rows.slice(1).map((row, rIdx) => (
                                      <tr
                                        key={rIdx}
                                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                      >
                                        <td className="py-1 px-2 border-r border-slate-200 dark:border-slate-800 text-slate-400 font-mono text-center tabular-nums">
                                          {rIdx + 2}
                                        </td>
                                        {Array.from({ length: maxCols }, (_, ci) => (
                                          <td
                                            key={ci}
                                            className="py-1 px-2.5 border-r border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap"
                                          >
                                            {row[ci] ?? ''}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            );
                          })()}
                        </div>
                      )
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pestaña 5 (Al Final): Certificados Médicos de Alto Riesgo */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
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
              {openTabs.certificates ? (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </button>

          {openTabs.certificates && (
            <div className="p-5 space-y-3">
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
                          <td className="py-2 px-3 tabular-nums">
                            {formatDateDisplay(c.issueDate) || c.issueDate}
                          </td>
                          <td className="py-2 px-3 tabular-nums">
                            {formatDateDisplay(c.expiryDate) || c.expiryDate}
                          </td>
                          <td className="py-2 px-3 uppercase">{(c.risks || []).join(', ')}</td>
                          <td className="py-2 px-3">
                            {c.activityToPerform || c.projectArea || '—'}
                          </td>
                          <td className="py-2 px-3 font-bold">{c.aptitude}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
