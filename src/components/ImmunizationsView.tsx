import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import { CalendarClock, CheckCircle2, CircleDashed, LayoutGrid, List, Users, X, Zap } from 'lucide-react';
import { EditableText } from './EditableText';
import {
  getBrandConfig,
  sanitizeFilenameToken,
} from '../utils/brandingConfig';
import {
  getWorkAreaLabel,
  MONTHS,
  isValidCedula10,
  normalizeCedulaInput,
  sanitizeCedulaDigits,
  type OpenWorkerTarget,
  type VaccineCatalogItem,
  type VaccineDoseConfig,
  type VaccineDoseDetail,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  normalizeCompanyName,
  normalizeVaccineWorker,
} from '../utils/clinicalCloudSync';
import {
  cloneDefaultVaccineScheme,
  DEFAULT_VACCINE_SCHEME,
  getWorkerVaccineDoseDetails,
  getWorkerVaccineDoses,
  isBoosterDoseConfig,
  isBoosterDoseLabel,
  setWorkerVaccineDoseDetails,
  setWorkerVaccineDoses,
} from '../utils/vaccineScheme';
import {
  evaluateWorkerImmunizationSummary,
  saveLastImmDefaults,
  type WorkerImmOverallSummary,
} from '../utils/immunizationUxHelpers';
import { ImmunizationQuickVaccineModal } from './ImmunizationQuickVaccineModal';
import { ImmunizationQuickBatchModal } from './ImmunizationQuickBatchModal';
import { AutocompleteInput } from './AutocompleteInput';
import {
  loadFieldHistory,
  mergeUniquePhrases,
  recordFieldPhrases,
  removeFieldPhrase,
} from '../utils/fieldSuggestions';
import { buildRetiredPersonnelLookup } from '../utils/clinicalReminders';

Chart.register(...registerables);

export type { VaccineWorkerRecord };

const TEMPLATE_B64_KEY = 'pecs_ssa_dm16_template_b64_v2';
const TEMPLATE_META_KEY = 'pecs_ssa_dm16_template_meta_v2';

interface TemplateSheetMeta {
  startRow1Based: number;
  colOffset: number;
}

interface UpcomingVaccineItem {
  workerId: string;
  vacKey?: string;
  doseIdx?: number;
  isBooster?: boolean;
  fecha: Date;
  fechaStr: string;
  dias: number;
  empresa: string;
  nombre: string;
  cedula: string;
  cargo: string;
  area: string;
  vacuna: string;
  dosis: string;
}

interface OverdueVaccineItem {
  workerId: string;
  vacKey?: string;
  doseIdx?: number;
  isBooster?: boolean;
  tipo: 'VENCIDA' | 'SIN_INICIAR';
  fecha: Date | null;
  fechaStr: string;
  dias: number | null;
  empresa: string;
  nombre: string;
  cedula: string;
  cargo: string;
  area: string;
  vacuna: string;
  dosis: string;
}

interface ImmunizationsViewProps {
  workers: VaccineWorkerRecord[];
  sharedWorkers: WorkerProfile[];
  operationalAreas: string[];
  registeredCompanies?: string[];
  vaccineScheme?: VaccineCatalogItem[];
  openWorkerTarget?: OpenWorkerTarget | null;
  onClearWorkerTarget?: () => void;
  canEdit: boolean;
  isDark: boolean;
  onSaveWorkers: (nextWorkers: VaccineWorkerRecord[]) => Promise<void> | void;
  onSaveVaccineScheme?: (nextScheme: VaccineCatalogItem[]) => Promise<void> | void;
  onSyncWorkerProfile?: (worker: WorkerProfile) => Promise<void>;
  onBatchSyncWorkers?: (workers: WorkerProfile[]) => Promise<void>;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function getTodayLocal(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDateISO(d: Date | null): string {
  if (!d || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const res = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  res.setDate(res.getDate() + days);
  return res;
}

function addMonths(d: Date, months: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + months, d.getDate());
}

function addYears(d: Date, years: number): Date {
  return new Date(d.getFullYear() + years, d.getMonth(), d.getDate());
}

function parseSmartDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    let y = raw.getFullYear();
    if (y >= 1930 && y <= 1939) y += 100;
    return new Date(y, raw.getMonth(), raw.getDate());
  }
  if (typeof raw === 'number' && raw > 10000 && raw < 90000) {
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    let y = d.getUTCFullYear();
    if (y >= 1930 && y <= 1939) y += 100;
    return new Date(y, d.getUTCMonth(), d.getUTCDate());
  }
  const s = String(raw).trim();
  if (!s) return null;

  const isoMatch = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    let y = parseInt(isoMatch[1], 10);
    if (y >= 1930 && y <= 1939) y += 100;
    return new Date(y, parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10));
  }

  const dmyMatch = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const mon = parseInt(dmyMatch[2], 10);
    let y = parseInt(dmyMatch[3], 10);
    if (y < 100) y += y >= 30 && y <= 99 ? 1900 : 2000;
    if (y >= 1930 && y <= 1939) y += 100;
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return new Date(y, mon - 1, day);
    }
  }

  const monthsMap: Record<string, number> = {
    jan: 0,
    ene: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    abr: 4,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    ago: 7,
    sep: 8,
    set: 8,
    oct: 9,
    nov: 10,
    dec: 11,
    dic: 11,
  };
  const textMonthMatch = s.match(/(\d{1,2})[-/\s]([a-zA-Z]{3})[-/\s](\d{2,4})/);
  if (textMonthMatch) {
    const day = parseInt(textMonthMatch[1], 10);
    const mKey = textMonthMatch[2].toLowerCase();
    let y = parseInt(textMonthMatch[3], 10);
    if (y < 100) y += y >= 40 ? 1900 : 2000;
    if (y >= 1930 && y <= 1939) y += 100;
    if (monthsMap[mKey] !== undefined) {
      return new Date(y, monthsMap[mKey], day);
    }
  }
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = window.atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function formatCellOutputValue(val: string | undefined | null): Date | string | null {
  if (val === null || val === undefined || val === '') return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  return s;
}

function deepCloneStyle<T>(obj: T): T | undefined {
  return obj ? (JSON.parse(JSON.stringify(obj)) as T) : undefined;
}



function loadInitialTemplate(): string | null {
  try {
    return localStorage.getItem(TEMPLATE_B64_KEY) || null;
  } catch {
    return null;
  }
}

function loadInitialMeta(): Record<string, TemplateSheetMeta> {
  try {
    const raw = localStorage.getItem(TEMPLATE_META_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, TemplateSheetMeta>;
  } catch {
    return {};
  }
}

interface WorkerFormState {
  id: string;
  empresa: string;
  nombre: string;
  cedula: string;
  cargo: string;
  area: string;
  fechaRetiro: string;
  dosesByVac: Record<string, string[]>;
  doseDetailsByVac: Record<string, VaccineDoseDetail[]>;
}

function createEmptyWorkerForm(scheme: VaccineCatalogItem[]): WorkerFormState {
  const dosesByVac: Record<string, string[]> = {};
  const doseDetailsByVac: Record<string, VaccineDoseDetail[]> = {};
  scheme.forEach((vac) => {
    dosesByVac[vac.key] = vac.doses.map(() => '');
    doseDetailsByVac[vac.key] = vac.doses.map(() => ({
      lote: '',
      aplicadoPor: '',
      institucion: '',
    }));
  });
  return {
    id: '',
    empresa: 'PECSAMBIENTE',
    nombre: '',
    cedula: '',
    cargo: '',
    area: '',
    fechaRetiro: '',
    dosesByVac,
    doseDetailsByVac,
  };
}

function buildFormStateFromWorker(
  w: VaccineWorkerRecord,
  scheme: VaccineCatalogItem[]
): WorkerFormState {
  const dosesByVac: Record<string, string[]> = {};
  const doseDetailsByVac: Record<string, VaccineDoseDetail[]> = {};
  scheme.forEach((vac) => {
    dosesByVac[vac.key] = getWorkerVaccineDoses(w, vac);
    doseDetailsByVac[vac.key] = getWorkerVaccineDoseDetails(w, vac);
  });
  return {
    id: w.id,
    empresa: w.empresa,
    nombre: w.nombre,
    cedula: w.cedula,
    cargo: w.cargo,
    area: w.area,
    fechaRetiro: w.fechaRetiro || '',
    dosesByVac,
    doseDetailsByVac,
  };
}

function addOffsetToDate(
  base: Date,
  amount: number,
  unit: VaccineDoseConfig['offsetUnit']
): Date {
  if (!amount || amount <= 0) return new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (unit === 'days') return addDays(base, amount);
  if (unit === 'years') return addYears(base, amount);
  return addMonths(base, amount);
}

export function ImmunizationsView({
  workers,
  sharedWorkers,
  operationalAreas,
  registeredCompanies = ['PECSAMBIENTE', 'PECSAGRO'],
  vaccineScheme,
  openWorkerTarget,
  onClearWorkerTarget,
  canEdit,
  isDark,
  onSaveWorkers,
  onSaveVaccineScheme,
  onSyncWorkerProfile,
  onBatchSyncWorkers,
  onRequestConfirm,
  onNotify,
}: ImmunizationsViewProps) {
  const activeScheme = useMemo(
    () => (vaccineScheme && vaccineScheme.length > 0 ? vaccineScheme : DEFAULT_VACCINE_SCHEME),
    [vaccineScheme]
  );

  const alertVaccines = useMemo(() => {
    const flagged = activeScheme.filter((v) => v.includeInAlerts);
    return flagged.length > 0 ? flagged : activeScheme;
  }, [activeScheme]);

  const directoryVaccines = useMemo(
    () => activeScheme.filter((v) => v.includeInAlerts || !v.isBuiltIn),
    [activeScheme]
  );

  const [templateWorkbookBase64, setTemplateWorkbookBase64] = useState<string | null>(() =>
    loadInitialTemplate()
  );
  const [templateSheetMeta, setTemplateSheetMeta] = useState<Record<string, TemplateSheetMeta>>(
    () => loadInitialMeta()
  );

  const [windowDays, setWindowDays] = useState<number>(30);
  const [companyFilter, setCompanyFilter] = useState<string>('ACTIVOS');
  const [activeSubTab, setActiveSubTab] = useState<
    'pedido' | 'vencidas' | 'directorio' | 'lotes' | 'esquema'
  >('pedido');
  const lastHandledTargetKeyRef = useRef<number | null>(null);

  // Filtros de sub-pestañas
  const [orderSearch, setOrderSearch] = useState('');
  const [orderVacFilter, setOrderVacFilter] = useState('ALL');
  const [orderAreaFilter, setOrderAreaFilter] = useState('ALL');
  const [orderMonthFilter, setOrderMonthFilter] = useState('ALL');

  const [overdueSearch, setOverdueSearch] = useState('');
  const [overdueTypeFilter, setOverdueTypeFilter] = useState('ALL');
  const [overdueVacFilter, setOverdueVacFilter] = useState('ALL');
  const [overduePriorityFilter, setOverduePriorityFilter] = useState<'ALL' | 'REQUIRED' | 'BOOSTERS'>('ALL');

  const [dirSearch, setDirSearch] = useState('');
  const [dirStatusFilter, setDirStatusFilter] = useState('ACTIVOS');
  const [dirViewMode, setDirViewMode] = useState<'table' | 'cards'>('table');
  const [dirProgressFilter, setDirProgressFilter] = useState<
    'ALL' | 'COMPLETE' | 'PENDING' | 'OVERDUE' | 'UNSTARTED'
  >('ALL');

  const [quickBatchOpen, setQuickBatchOpen] = useState(false);
  const [quickEditTarget, setQuickEditTarget] = useState<{
    workerId: string;
    vacKey: string;
    prefillTodayDoseIdx?: number | null;
  } | null>(null);

  const [lotSearch, setLotSearch] = useState('');
  const [lotVacFilter, setLotVacFilter] = useState('ALL');

  const [copyFeedbackVisible, setCopyFeedbackVisible] = useState(false);

  // Estado editable del esquema y catálogo de vacunas
  const [schemeDraft, setSchemeDraft] = useState<VaccineCatalogItem[]>(() =>
    activeScheme.map((v) => ({ ...v, doses: v.doses.map((d) => ({ ...d })) }))
  );
  const [schemeDirty, setSchemeDirty] = useState(false);
  const [newVacName, setNewVacName] = useState('');
  const [newVacShortName, setNewVacShortName] = useState('');
  const [newVacDosesCount, setNewVacDosesCount] = useState(2);
  const [newVacIncludeInAlerts, setNewVacIncludeInAlerts] = useState(true);

  useEffect(() => {
    setSchemeDraft(
      activeScheme.map((v) => ({ ...v, doses: v.doses.map((d) => ({ ...d })) }))
    );
    setSchemeDirty(false);
  }, [activeScheme]);

  // Modal ficha trabajador
  const [modalOpen, setModalOpen] = useState(false);
  const [modalSubTab, setModalSubTab] = useState<'dosis' | 'lotes'>('dosis');
  const [expandedDoseKeys, setExpandedDoseKeys] = useState<Record<string, boolean>>({});
  const [modalLotOnlyWithDate, setModalLotOnlyWithDate] = useState(true);
  const [formState, setFormState] = useState<WorkerFormState>(() =>
    createEmptyWorkerForm(activeScheme)
  );
  const [editingWorkerSnapshot, setEditingWorkerSnapshot] =
    useState<VaccineWorkerRecord | null>(null);
  const [fieldHistory, setFieldHistory] = useState<Record<string, string[]>>(() =>
    loadFieldHistory()
  );

  const vaccineCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const areaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const vaccineChartRef = useRef<Chart | null>(null);
  const areaChartRef = useRef<Chart | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const todayISO = useMemo(() => formatDateISO(getTodayLocal()), []);

  const persistWorkers = (nextWorkers: VaccineWorkerRecord[]) => {
    void onSaveWorkers(nextWorkers);
  };

  const persistTemplate = (b64: string | null, meta: Record<string, TemplateSheetMeta>) => {
    setTemplateWorkbookBase64(b64);
    setTemplateSheetMeta(meta);
    try {
      localStorage.setItem(TEMPLATE_META_KEY, JSON.stringify(meta));
      if (b64) localStorage.setItem(TEMPLATE_B64_KEY, b64);
      else localStorage.removeItem(TEMPLATE_B64_KEY);
    } catch {
      // keep in memory if exceeds localStorage limit
    }
  };

  useEffect(() => {
    return () => {
      if (vaccineChartRef.current) vaccineChartRef.current.destroy();
      if (areaChartRef.current) areaChartRef.current.destroy();
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Lista de áreas activas + Áreas Operativas compartidas
  const activeAreas = useMemo(() => {
    const set = new Set<string>(operationalAreas);
    workers.forEach((w) => {
      if (w.activo && w.area) set.add(w.area.toUpperCase());
    });
    return Array.from(set).sort();
  }, [workers, operationalAreas]);

  const companyFilterOptions = useMemo(() => {
    const set = new Set<string>(registeredCompanies);
    workers.forEach((w) => {
      if (w.empresa && w.empresa !== 'RETIRADOS') set.add(w.empresa.toUpperCase());
      if (w.empresaOrigen && w.empresaOrigen !== 'RETIRADOS') {
        set.add(w.empresaOrigen.toUpperCase());
      }
    });
    sharedWorkers.forEach((sw) => {
      if (sw.company) set.add(sw.company.toUpperCase());
    });
    return Array.from(set);
  }, [registeredCompanies, workers, sharedWorkers]);

  // Motor principal de evaluación clínica
  const analysis = useMemo(() => {
    const today = getTodayLocal();
    const windowEnd = addDays(today, windowDays);
    const retiredLookup = buildRetiredPersonnelLookup(sharedWorkers, [], workers);

    const isWorkerRetired = (w: VaccineWorkerRecord) =>
      !w.activo ||
      w.empresa === 'RETIRADOS' ||
      retiredLookup.isPersonRetired(w.nombre, w.cedula);

    const retiredCount = workers.filter(isWorkerRetired).length;
    const activeWorkers = workers.filter((w) => {
      if (isWorkerRetired(w)) return false;
      if (companyFilter !== 'ACTIVOS') {
        return (w.empresa || '').toUpperCase() === companyFilter.toUpperCase();
      }
      return true;
    });

    const upcomingItems: UpcomingVaccineItem[] = [];
    const overdueItems: OverdueVaccineItem[] = [];
    const totalEvaluatedSlots = activeWorkers.length * Math.max(1, alertVaccines.length);
    let compliantSlots = 0;

    activeWorkers.forEach((w) => {
      alertVaccines.forEach((vac) => {
        const arr = getWorkerVaccineDoses(w, vac);
        const parsed = arr.map((v) => parseSmartDate(v));
        const hasAnyEntry = arr.some((v) => v && String(v).trim() !== '');

        if (!hasAnyEntry) {
          const firstDoseCfg = vac.doses[0];
          const firstDoseLabel = firstDoseCfg?.label || '1ra Dosis';
          overdueItems.push({
            workerId: w.id,
            vacKey: vac.key,
            doseIdx: 0,
            isBooster: isBoosterDoseConfig(firstDoseCfg || { label: firstDoseLabel }),
            tipo: 'SIN_INICIAR',
            fecha: null,
            fechaStr: 'Sin registro',
            dias: null,
            empresa: w.empresa,
            nombre: w.nombre,
            cedula: w.cedula,
            cargo: w.cargo,
            area: w.area,
            vacuna: vac.name,
            dosis: `${firstDoseLabel} (Iniciar esquema)`,
          });
          return;
        }

        let workerHasIssueInThisVac = false;

        for (let i = 0; i < arr.length; i++) {
          const d = parsed[i];
          if (!d) continue;

          const diffDays = Math.round((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          const doseCfg = vac.doses[i];
          const doseLabel = doseCfg?.label || `Dosis ${i + 1}`;
          const isBooster = isBoosterDoseConfig(doseCfg || { label: doseLabel });
          if (d >= today && d <= windowEnd) {
            upcomingItems.push({
              workerId: w.id,
              vacKey: vac.key,
              doseIdx: i,
              isBooster,
              fecha: d,
              fechaStr: formatDateISO(d),
              dias: diffDays,
              empresa: w.empresa,
              nombre: w.nombre,
              cedula: w.cedula,
              cargo: w.cargo,
              area: w.area,
              vacuna: vac.name,
              dosis: doseLabel,
            });
            workerHasIssueInThisVac = true;
          } else if (d < today && i > 0) {
            const hasLater = arr.slice(i + 1).some((v) => v && String(v).trim() !== '');
            if (!hasLater) {
              overdueItems.push({
                workerId: w.id,
                vacKey: vac.key,
                doseIdx: i,
                isBooster,
                tipo: 'VENCIDA',
                fecha: d,
                fechaStr: formatDateISO(d),
                dias: diffDays,
                empresa: w.empresa,
                nombre: w.nombre,
                cedula: w.cedula,
                cargo: w.cargo,
                area: w.area,
                vacuna: vac.name,
                dosis: doseLabel,
              });
              workerHasIssueInThisVac = true;
            }
          }
        }

        if (!workerHasIssueInThisVac) {
          compliantSlots++;
        }
      });
    });

    upcomingItems.sort(
      (a, b) => a.fecha.getTime() - b.fecha.getTime() || a.nombre.localeCompare(b.nombre)
    );
    overdueItems.sort((a, b) => {
      if (a.tipo !== b.tipo) return a.tipo === 'VENCIDA' ? -1 : 1;
      if (a.fecha && b.fecha) return b.fecha.getTime() - a.fecha.getTime();
      return a.nombre.localeCompare(b.nombre);
    });

    const uniqueUpcomingWorkers = new Set(upcomingItems.map((x) => x.workerId)).size;
    const uniqueOverdueWorkers = new Set(overdueItems.map((x) => x.workerId)).size;
    const compliancePct =
      totalEvaluatedSlots > 0 ? Math.round((compliantSlots / totalEvaluatedSlots) * 100) : 0;

    const countsByVac: Record<string, number> = {};
    alertVaccines.forEach((v) => {
      countsByVac[v.name] = upcomingItems.filter((x) => x.vacuna === v.name).length;
    });

    return {
      retiredCount,
      activeWorkers,
      upcomingItems,
      overdueItems,
      uniqueUpcomingWorkers,
      uniqueOverdueWorkers,
      compliancePct,
      countsByVac,
    };
  }, [workers, sharedWorkers, windowDays, companyFilter, alertVaccines]);

  const filteredOrderItems = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return analysis.upcomingItems.filter((it) => {
      if (orderVacFilter !== 'ALL' && it.vacuna !== orderVacFilter) return false;
      if (orderAreaFilter !== 'ALL' && it.area !== orderAreaFilter) return false;
      if (orderMonthFilter !== 'ALL' && it.fechaStr.slice(5, 7) !== orderMonthFilter) return false;
      if (
        q &&
        !(
          it.nombre.toLowerCase().includes(q) ||
          it.cedula.toLowerCase().includes(q) ||
          it.cargo.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [analysis.upcomingItems, orderSearch, orderVacFilter, orderAreaFilter, orderMonthFilter]);

  const overduePriorityCounts = useMemo(() => {
    let required = 0;
    let boosters = 0;
    analysis.overdueItems.forEach((it) => {
      if (it.isBooster) boosters += 1;
      else required += 1;
    });
    return { all: analysis.overdueItems.length, required, boosters };
  }, [analysis.overdueItems]);

  const filteredOverdueItems = useMemo(() => {
    const q = overdueSearch.trim().toLowerCase();
    return analysis.overdueItems.filter((it) => {
      if (overduePriorityFilter === 'REQUIRED' && it.isBooster) return false;
      if (overduePriorityFilter === 'BOOSTERS' && !it.isBooster) return false;
      if (overdueTypeFilter !== 'ALL' && it.tipo !== overdueTypeFilter) return false;
      if (overdueVacFilter !== 'ALL' && it.vacuna !== overdueVacFilter) return false;
      if (
        q &&
        !(
          it.nombre.toLowerCase().includes(q) ||
          it.cedula.toLowerCase().includes(q) ||
          it.area.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [
    analysis.overdueItems,
    overdueSearch,
    overdueTypeFilter,
    overdueVacFilter,
    overduePriorityFilter,
  ]);

  const workerSummariesMap = useMemo(() => {
    const map = new Map<string, WorkerImmOverallSummary>();
    workers.forEach((w) => {
      map.set(w.id, evaluateWorkerImmunizationSummary(w, activeScheme, todayISO, windowDays));
    });
    return map;
  }, [workers, activeScheme, todayISO, windowDays]);

  const baseDirectoryWorkers = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    return workers.filter((w) => {
      if (dirStatusFilter === 'ACTIVOS' && (!w.activo || w.empresa === 'RETIRADOS')) return false;
      if (dirStatusFilter === 'RETIRADOS' && w.activo && w.empresa !== 'RETIRADOS') return false;
      if (
        q &&
        !(
          w.nombre.toLowerCase().includes(q) ||
          w.cedula.toLowerCase().includes(q) ||
          w.cargo.toLowerCase().includes(q) ||
          w.area.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [workers, dirSearch, dirStatusFilter]);

  const dirProgressCounts = useMemo(() => {
    let complete = 0;
    let pending = 0;
    let overdue = 0;
    let unstarted = 0;
    baseDirectoryWorkers.forEach((w) => {
      const s = workerSummariesMap.get(w.id);
      if (!s) return;
      if (s.status === 'complete') complete += 1;
      else if (s.status === 'unstarted') unstarted += 1;
      else {
        pending += 1;
        if (s.status === 'overdue') overdue += 1;
      }
    });
    return {
      all: baseDirectoryWorkers.length,
      complete,
      pending,
      overdue,
      unstarted,
    };
  }, [baseDirectoryWorkers, workerSummariesMap]);

  const filteredDirectoryWorkers = useMemo(() => {
    if (dirProgressFilter === 'ALL') return baseDirectoryWorkers;
    return baseDirectoryWorkers.filter((w) => {
      const s = workerSummariesMap.get(w.id);
      if (!s) return false;
      if (dirProgressFilter === 'COMPLETE') return s.status === 'complete';
      if (dirProgressFilter === 'UNSTARTED') return s.status === 'unstarted';
      if (dirProgressFilter === 'OVERDUE') return s.status === 'overdue';
      if (dirProgressFilter === 'PENDING') {
        return s.status !== 'complete' && s.status !== 'unstarted';
      }
      return true;
    });
  }, [baseDirectoryWorkers, dirProgressFilter, workerSummariesMap]);

  const lotTraceabilityRows = useMemo(() => {
    const q = lotSearch.trim().toLowerCase();
    const rows: Array<{
      workerId: string;
      nombre: string;
      cedula: string;
      empresa: string;
      vacKey: string;
      vacName: string;
      doseLabel: string;
      fecha: string;
      lote: string;
      aplicadoPor: string;
      institucion: string;
    }> = [];

    workers.forEach((w) => {
      activeScheme.forEach((vac) => {
        if (lotVacFilter !== 'ALL' && vac.key !== lotVacFilter) return;
        const dates = getWorkerVaccineDoses(w, vac);
        const details = getWorkerVaccineDoseDetails(w, vac);
        const len = Math.max(vac.doses.length, dates.length, details.length);
        for (let i = 0; i < len; i++) {
          const fecha = String(dates[i] || '').trim();
          const det = details[i] || {};
          const lote = String(det.lote || '').trim();
          const aplicadoPor = String(det.aplicadoPor || '').trim();
          const institucion = String(det.institucion || '').trim();
          if (!fecha && !lote && !aplicadoPor && !institucion) continue;
          const doseLabel = vac.doses[i]?.label || `Dosis ${i + 1}`;
          if (
            q &&
            !(
              w.nombre.toLowerCase().includes(q) ||
              w.cedula.toLowerCase().includes(q) ||
              vac.name.toLowerCase().includes(q) ||
              lote.toLowerCase().includes(q) ||
              aplicadoPor.toLowerCase().includes(q) ||
              institucion.toLowerCase().includes(q)
            )
          ) {
            continue;
          }
          rows.push({
            workerId: w.id,
            nombre: w.nombre,
            cedula: w.cedula,
            empresa: w.activo ? w.empresa : 'RETIRADO',
            vacKey: vac.key,
            vacName: vac.name,
            doseLabel,
            fecha,
            lote,
            aplicadoPor,
            institucion,
          });
        }
      });
    });

    return rows.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || a.nombre.localeCompare(b.nombre));
  }, [workers, activeScheme, lotSearch, lotVacFilter]);

  // Gráficos Chart.js
  useEffect(() => {
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    if (vaccineCanvasRef.current) {
      if (vaccineChartRef.current) vaccineChartRef.current.destroy();
      const chartNames = alertVaccines.map((v) => v.name);
      const proxData = chartNames.map((v) => analysis.countsByVac[v] || 0);
      const vencData = chartNames.map(
        (v) =>
          analysis.overdueItems.filter((x) => x.vacuna === v && x.tipo === 'VENCIDA').length
      );

      vaccineChartRef.current = new Chart(vaccineCanvasRef.current, {
        type: 'bar',
        data: {
          labels: alertVaccines.map((v) => v.shortName || v.name),
          datasets: [
            {
              label: 'Próximas (Ventana Pedido)',
              data: proxData,
              backgroundColor: '#f59e0b',
              borderRadius: 6,
            },
            {
              label: 'Dosis Vencidas',
              data: vencData,
              backgroundColor: '#f43f5e',
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: textColor, font: { size: 11 } } } },
          scales: {
            x: { ticks: { color: textColor, font: { size: 10 } }, grid: { display: false } },
            y: {
              beginAtZero: true,
              ticks: { color: textColor, precision: 0 },
              grid: { color: gridColor },
            },
          },
        },
      });
    }

    if (areaCanvasRef.current) {
      if (areaChartRef.current) areaChartRef.current.destroy();

      const areaStats: Record<string, { prox: number; venc: number; total: number }> = {};
      analysis.activeWorkers.forEach((w) => {
        const a = w.area || 'SIN ÁREA';
        if (!areaStats[a]) areaStats[a] = { prox: 0, venc: 0, total: 0 };
        areaStats[a].total++;
      });
      analysis.upcomingItems.forEach((it) => {
        const a = it.area || 'SIN ÁREA';
        if (areaStats[a]) areaStats[a].prox++;
      });
      analysis.overdueItems
        .filter((x) => x.tipo === 'VENCIDA')
        .forEach((it) => {
          const a = it.area || 'SIN ÁREA';
          if (areaStats[a]) areaStats[a].venc++;
        });

      const topAreas = Object.entries(areaStats)
        .sort((a, b) => b[1].prox + b[1].venc - (a[1].prox + a[1].venc))
        .slice(0, 10);

      areaChartRef.current = new Chart(areaCanvasRef.current, {
        type: 'bar',
        data: {
          labels: topAreas.length ? topAreas.map((x) => x[0]) : ['Sin datos'],
          datasets: [
            {
              label: 'Próximas a Pedir',
              data: topAreas.length ? topAreas.map((x) => x[1].prox) : [0],
              backgroundColor: '#10b981',
              borderRadius: 4,
            },
            {
              label: 'Dosis Vencidas',
              data: topAreas.length ? topAreas.map((x) => x[1].venc) : [0],
              backgroundColor: '#fb7185',
              borderRadius: 4,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { labels: { color: textColor, font: { size: 11 } } } },
          scales: {
            x: {
              stacked: true,
              beginAtZero: true,
              ticks: { color: textColor, precision: 0 },
              grid: { color: gridColor },
            },
            y: {
              stacked: true,
              ticks: { color: textColor, font: { size: 10 } },
              grid: { display: false },
            },
          },
        },
      });
    }
  }, [analysis, isDark, alertVaccines]);

  // Sugerencias autocompletables para modal
  const sharedWorkersMap = useMemo(() => {
    const map = new Map<
      string,
      { cedula: string; cargo: string; area: string; empresa: string }
    >();
    sharedWorkers.forEach((w) => {
      const key = (w.workerName || '').trim().toUpperCase();
      if (!key) return;
      map.set(key, {
        cedula: (w.workerId || '').trim(),
        cargo: (w.workerRole || '').trim().toUpperCase(),
        area: getWorkAreaLabel(w).toUpperCase(),
        empresa: (w.company || 'PECSAMBIENTE').trim().toUpperCase(),
      });
    });
    workers.forEach((w) => {
      const key = (w.nombre || '').trim().toUpperCase();
      if (!key) return;
      const prev = map.get(key);
      map.set(key, {
        cedula: w.cedula || prev?.cedula || '',
        cargo: w.cargo || prev?.cargo || '',
        area: w.area || prev?.area || '',
        empresa:
          prev?.empresa ||
          (w.empresa !== 'RETIRADOS' ? w.empresa : w.empresaOrigen) ||
          'PECSAMBIENTE',
      });
    });
    return map;
  }, [sharedWorkers, workers]);

  const workerNameSuggestions = useMemo(
    () => Array.from(sharedWorkersMap.keys()).sort(),
    [sharedWorkersMap]
  );

  const missingSharedWorkers = useMemo(() => {
    const existingIds = new Set(
      workers.map((w) => (w.cedula || '').trim()).filter(Boolean)
    );
    const existingNames = new Set(
      workers.map((w) => (w.nombre || '').trim().toUpperCase()).filter(Boolean)
    );
    return sharedWorkers.filter((sw) => {
      const id = (sw.workerId || '').trim();
      const name = (sw.workerName || '').trim().toUpperCase();
      if (!name) return false;
      if (id && existingIds.has(id)) return false;
      if (existingNames.has(name)) return false;
      return true;
    });
  }, [sharedWorkers, workers]);

  const handleImportFromSharedDirectory = () => {
    if (!missingSharedWorkers.length) {
      onNotify('Todos los trabajadores del Directorio ya están en Inmunizaciones.', 'info');
      return;
    }
    const todayIso = formatDateISO(getTodayLocal());
    const added: VaccineWorkerRecord[] = missingSharedWorkers.map((sw, idx) => {
      const isRet = sw.estado === 'Retirado';
      const fRet = isRet ? sw.fechaRetiro || todayIso : '';
      const swComp = (sw.company || 'PECSAMBIENTE').trim().toUpperCase();
      return {
        id: `W-${Date.now()}-${idx}`,
        empresa: isRet ? 'RETIRADOS' : swComp,
        empresaOrigen: swComp,
        activo: !isRet,
        fechaRetiro: fRet,
        nombre: (sw.workerName || '').trim().toUpperCase(),
        cedula: (sw.workerId || '').trim(),
        cargo: (sw.workerRole || '').trim().toUpperCase(),
        area: getWorkAreaLabel(sw).toUpperCase(),
        estadoDoc: isRet ? `RETIRADO (${fRet})` : 'EN ESQUEMA',
        fa: ['', ''],
        tif: ['', ''],
        hep: ['', '', '', '', '', ''],
        tet: ['', '', '', '', '', '', ''],
        cov: ['', '', '', ''],
        inf: '',
        sar: '',
        extraCols: {},
      };
    });
    persistWorkers([...added, ...workers]);
    onNotify(
      `${added.length} trabajador(es) vinculados desde el Directorio General.`,
      'success'
    );
  };

  const cargoSuggestions = useMemo(
    () =>
      mergeUniquePhrases(
        fieldHistory['imm.cargo'] || [],
        workers.map((w) => w.cargo),
        sharedWorkers.map((w) => w.workerRole)
      ),
    [fieldHistory, workers, sharedWorkers]
  );

  const areaSuggestions = useMemo(
    () =>
      mergeUniquePhrases(
        operationalAreas,
        fieldHistory['imm.area'] || [],
        workers.map((w) => w.area),
        sharedWorkers.map((w) => getWorkAreaLabel(w))
      ),
    [operationalAreas, fieldHistory, workers, sharedWorkers]
  );

  const loteSuggestions = useMemo(() => {
    const fromWorkers: string[] = [];
    workers.forEach((w) => {
      if (!w.doseDetails) return;
      Object.values(w.doseDetails).forEach((arr) => {
        arr?.forEach((d) => {
          if (d?.lote) fromWorkers.push(d.lote);
        });
      });
    });
    return mergeUniquePhrases(fieldHistory['imm.lote'] || [], fromWorkers);
  }, [fieldHistory, workers]);

  const aplicadorSuggestions = useMemo(() => {
    const fromWorkers: string[] = [];
    workers.forEach((w) => {
      if (!w.doseDetails) return;
      Object.values(w.doseDetails).forEach((arr) => {
        arr?.forEach((d) => {
          if (d?.aplicadoPor) fromWorkers.push(d.aplicadoPor);
        });
      });
    });
    return mergeUniquePhrases(fieldHistory['imm.aplicadoPor'] || [], fromWorkers);
  }, [fieldHistory, workers]);

  const institucionSuggestions = useMemo(() => {
    const fromWorkers: string[] = [];
    workers.forEach((w) => {
      if (!w.doseDetails) return;
      Object.values(w.doseDetails).forEach((arr) => {
        arr?.forEach((d) => {
          if (d?.institucion) fromWorkers.push(d.institucion);
        });
      });
    });
    return mergeUniquePhrases(
      ['MINISTERIO DE SALUD PÚBLICA (MSP)', 'IESS', 'CRUZ ROJA ECUATORIANA'],
      fieldHistory['imm.institucion'] || [],
      fromWorkers
    );
  }, [fieldHistory, workers]);

  // Mover trabajador entre activos y retirados (sincroniza bidireccionalmente con Directorio)
  const handleMoveWorkerToRetired = (w: VaccineWorkerRecord) => {
    onRequestConfirm(
      'Pasar trabajador a RETIRADOS',
      `¿Pasar a "${w.nombre}" a RETIRADOS? Se actualizará automáticamente en el Directorio de Trabajadores y dejará de contar en alertas activas.`,
      () => {
        const fRet = formatDateISO(getTodayLocal());
        const next = workers.map((x) =>
          x.id === w.id
            ? {
                ...x,
                empresaOrigen: x.empresa !== 'RETIRADOS' ? x.empresa : x.empresaOrigen,
                empresa: 'RETIRADOS',
                activo: false,
                fechaRetiro: fRet,
                estadoDoc: `RETIRADO (${fRet})`,
              }
            : x
        );
        persistWorkers(next);
        if (onSyncWorkerProfile && (w.cedula || w.nombre)) {
          void onSyncWorkerProfile({
            workerId: (w.cedula || '').trim(),
            workerName: (w.nombre || '').trim().toUpperCase(),
            workerAge: '',
            workerRole: w.cargo || '',
            workArea: w.area || '',
            estado: 'Retirado',
            fechaRetiro: fRet,
            updatedAt: new Date().toISOString(),
          });
        }
        onNotify(`${w.nombre} fue trasladado a RETIRADOS y actualizado en el Directorio.`, 'info');
      },
      'Pasar a Retirados'
    );
  };

  const handleReactivateWorker = (w: VaccineWorkerRecord, targetCompany?: string) => {
    const dest = targetCompany || w.empresaOrigen || 'PECSAMBIENTE';
    onRequestConfirm(
      'Reactivar trabajador',
      `¿Reactivar a "${w.nombre}" en ${dest}? Se actualizará a Activo en el Directorio de Trabajadores.`,
      () => {
        const next = workers.map((x) =>
          x.id === w.id
            ? {
                ...x,
                empresa: dest,
                empresaOrigen: dest,
                activo: true,
                fechaRetiro: '',
                estadoDoc: 'EN ESQUEMA',
              }
            : x
        );
        persistWorkers(next);
        if (onSyncWorkerProfile && (w.cedula || w.nombre)) {
          void onSyncWorkerProfile({
            workerId: (w.cedula || '').trim(),
            workerName: (w.nombre || '').trim().toUpperCase(),
            workerAge: '',
            workerRole: w.cargo || '',
            workArea: w.area || '',
            estado: 'Activo',
            fechaRetiro: '',
            updatedAt: new Date().toISOString(),
          });
        }
        onNotify(`${w.nombre} reactivado en ${dest} y actualizado en el Directorio.`, 'success');
      },
      'Reactivar'
    );
  };

  // Exportar Excel con formato idéntico al PDF (Orden de Pedido)
  const handleExportOrderExcel = async () => {
    try {
      const ExcelJSModule = await import('exceljs');
      const ExcelJS = (ExcelJSModule.default || ExcelJSModule) as typeof import('exceljs');
      const wb = new ExcelJS.Workbook();
      const brand = getBrandConfig();
      const list = filteredOrderItems;
      const todayStr = formatDateISO(getTodayLocal());

      wb.creator = brand.companyName;
      wb.created = new Date();

      const ws = wb.addWorksheet('Orden de Pedido', {
        views: [{ showGridLines: false }],
        pageSetup: {
          paperSize: 9,
          orientation: 'landscape',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: { left: 0.3, right: 0.3, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
        },
      });

      ws.columns = [
        { width: 14 }, // Fecha Prog.
        { width: 10 }, // Plazo
        { width: 18 }, // Empresa
        { width: 32 }, // Apellidos y Nombres
        { width: 14 }, // Cédula
        { width: 22 }, // Cargo
        { width: 20 }, // Área
        { width: 24 }, // Vacuna
        { width: 20 }, // Dosis
      ];

      const thin = { style: 'thin' as const, color: { argb: 'FFCBD5E1' } };
      const allBorders = { top: thin, bottom: thin, left: thin, right: thin };

      // Banner superior (igual al PDF: fondo #0F172A, texto blanco)
      ws.mergeCells('A1:I1');
      const titleCell = ws.getCell('A1');
      titleCell.value = `ORDEN DE PEDIDO Y SEGUIMIENTO DE VACUNACIÓN (${brand.codes.dm16})`;
      titleCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
      titleCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      ws.getRow(1).height = 24;

      ws.mergeCells('A2:I2');
      const subCell = ws.getCell('A2');
      subCell.value = `${brand.companyName} · Fecha de emisión: ${todayStr} · Ventana de proyección: ${windowDays} días`;
      subCell.font = { name: 'Arial', size: 9, color: { argb: 'FFE2E8F0' } };
      subCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      ws.getRow(2).height = 17;

      ws.getRow(3).height = 10;

      // Tabla resumen (igual al PDF: encabezado esmeralda #10B981)
      let r = 4;
      ws.mergeCells(r, 1, r, 3);
      const sumH1 = ws.getCell(r, 1);
      sumH1.value = 'Vacuna Requerida';
      const sumH2 = ws.getCell(r, 4);
      sumH2.value = 'Cantidad de Dosis';
      [sumH1, sumH2].forEach((c) => {
        c.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF10B981' } };
        c.alignment = { horizontal: c === sumH1 ? 'left' : 'center', vertical: 'middle', indent: c === sumH1 ? 1 : 0 };
        c.border = allBorders;
      });
      for (let col = 1; col <= 4; col++) ws.getCell(r, col).border = allBorders;
      ws.getRow(r).height = 19;
      r++;

      const summaryRows: Array<[string, number]> = alertVaccines.map((v) => [
        v.name,
        list.filter((x) => x.vacuna === v.name).length,
      ]);
      summaryRows.push(['TOTAL DOSIS A SOLICITAR', list.length]);

      summaryRows.forEach(([label, count], idx) => {
        const isTotal = idx === summaryRows.length - 1;
        ws.mergeCells(r, 1, r, 3);
        const cLabel = ws.getCell(r, 1);
        const cVal = ws.getCell(r, 4);
        cLabel.value = label;
        cVal.value = count;
        cLabel.font = { name: 'Arial', size: 9, bold: isTotal, color: { argb: 'FF0F172A' } };
        cVal.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF0F172A' } };
        cLabel.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
        cVal.alignment = { horizontal: 'center', vertical: 'middle' };
        const bg = isTotal ? 'FFECFDF5' : idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
        for (let col = 1; col <= 4; col++) {
          const cell = ws.getCell(r, col);
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
          cell.border = allBorders;
        }
        ws.getRow(r).height = 18;
        r++;
      });

      ws.getRow(r).height = 12;
      r++;

      // Tabla detalle (igual al PDF: encabezado pizarra oscura #1E293B)
      const detailHeaders = [
        'Fecha Prog.',
        'Plazo',
        'Empresa',
        'Apellidos y Nombres',
        'Cédula',
        'Cargo',
        'Área',
        'Vacuna',
        'Dosis',
      ];
      detailHeaders.forEach((h, i) => {
        const cell = ws.getCell(r, i + 1);
        cell.value = h;
        cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = {
          horizontal: i === 0 || i === 1 || i === 4 ? 'center' : 'left',
          vertical: 'middle',
          wrapText: true,
        };
        cell.border = allBorders;
      });
      ws.getRow(r).height = 20;
      r++;

      list.forEach((it, idx) => {
        const vals: Array<string | number> = [
          it.fechaStr,
          `${it.dias} d`,
          it.empresa,
          it.nombre,
          it.cedula,
          it.cargo,
          it.area,
          it.vacuna,
          it.dosis,
        ];
        const bg = idx % 2 === 1 ? 'FFF1F5F9' : 'FFFFFFFF';
        vals.forEach((v, i) => {
          const cell = ws.getCell(r, i + 1);
          cell.value = v;
          cell.font = { name: 'Arial', size: 8, color: { argb: 'FF0F172A' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
          cell.alignment = {
            horizontal: i === 0 || i === 1 || i === 4 ? 'center' : 'left',
            vertical: 'middle',
            wrapText: true,
          };
          cell.border = allBorders;
        });
        ws.getRow(r).height = 17;
        r++;
      });

      ws.pageSetup.printArea = `A1:I${Math.max(1, r - 1)}`;

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Orden_Pedido_Vacunas_${sanitizeFilenameToken(brand.codes.dm16)}_${todayStr}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);

      setCopyFeedbackVisible(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopyFeedbackVisible(false), 4500);
      onNotify(`Orden de pedido Excel generada (${list.length} dosis).`, 'success');
    } catch {
      onNotify('No se pudo generar la orden de pedido en Excel.', 'error');
    }
  };

  const handleCopyOverdueTSV = async () => {
    const clean = (s: string | number | null | undefined) =>
      String(s ?? '')
        .replace(/[\r\n\t]+/g, ' ')
        .trim();
    const header = [
      'Estado',
      'Fecha Vencida',
      'Empresa',
      'Apellidos y Nombres',
      'Cédula',
      'Área',
      'Vacuna',
      'Dosis Pendiente',
    ].join('\t');
    const rows = analysis.overdueItems.map((it) =>
      [
        it.tipo,
        clean(it.fechaStr),
        clean(it.empresa),
        clean(it.nombre),
        clean(it.cedula),
        clean(it.area),
        clean(it.vacuna),
        clean(it.dosis),
      ].join('\t')
    );

    try {
      await navigator.clipboard.writeText([header, ...rows].join('\n'));
      onNotify(
        `Copiados ${analysis.overdueItems.length} registros vencidos/incompletos en TSV.`,
        'success'
      );
    } catch {
      onNotify('No se pudo acceder al portapapeles.', 'error');
    }
  };

  // Exportar PDF
  const handleExportOrderPDF = async () => {
    const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const list = filteredOrderItems;
    const todayStr = formatDateISO(getTodayLocal());

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 297, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    const brand = getBrandConfig();
    doc.text(`ORDEN DE PEDIDO Y SEGUIMIENTO DE VACUNACIÓN (${brand.codes.dm16})`, 14, 10);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `${brand.companyName} · Fecha de emisión: ${todayStr} · Ventana de proyección: ${windowDays} días`,
      14,
      16
    );

    const summaryRows: Array<[string, number]> = alertVaccines.map((v) => [
      v.name,
      list.filter((x) => x.vacuna === v.name).length,
    ]);
    summaryRows.push(['TOTAL DOSIS A SOLICITAR', list.length]);

    autoTable(doc, {
      startY: 26,
      head: [['Vacuna Requerida', 'Cantidad de Dosis']],
      body: summaryRows,
      theme: 'grid',
      tableWidth: 110,
      styles: { fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [16, 185, 129] },
    });

    const lastY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 60;

    autoTable(doc, {
      startY: lastY + 6,
      head: [
        [
          'Fecha Prog.',
          'Plazo',
          'Empresa',
          'Apellidos y Nombres',
          'Cédula',
          'Cargo',
          'Área',
          'Vacuna',
          'Dosis',
        ],
      ],
      body: list.map((it) => [
        it.fechaStr,
        `${it.dias} d`,
        it.empresa,
        it.nombre,
        it.cedula,
        it.cargo,
        it.area,
        it.vacuna,
        it.dosis,
      ]),
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [30, 41, 59] },
    });

    doc.save(`Orden_Pedido_Vacunas_${sanitizeFilenameToken(brand.codes.dm16)}_${todayStr}.pdf`);
    onNotify('Orden de pedido PDF generada.', 'success');
  };

  // Exportar Excel conservando plantilla con ExcelJS o respaldo SheetJS
  const handleExportFullExcel = async () => {
    const todayStr = formatDateISO(getTodayLocal());

    if (templateWorkbookBase64) {
      try {
        const ExcelJSModule = await import('exceljs');
        const ExcelJS = (ExcelJSModule.default || ExcelJSModule) as typeof import('exceljs');
        const wb = new ExcelJS.Workbook();
        const bytes = base64ToUint8Array(templateWorkbookBase64);
        await wb.xlsx.load(bytes.buffer as ArrayBuffer);

        const targetSheets = ['PECSAMBIENTE', 'PECSAGRO', 'RETIRADOS'] as const;
        const todayLocal = getTodayLocal();
        const windowEndExport = addDays(todayLocal, windowDays);

        targetSheets.forEach((sname) => {
          const ws = wb.getWorksheet(sname);
          if (!ws) return;

          const meta = templateSheetMeta[sname] || {
            startRow1Based: 7,
            colOffset: sname === 'PECSAGRO' ? 1 : 0,
          };
          const startRow = meta.startRow1Based || 7;
          const off = meta.colOffset || 0;

          const styleTemplateRow = ws.getRow(startRow);
          const rowHeight = styleTemplateRow.height || 20;
          const colStyles: Record<
            number,
            {
              font?: unknown;
              alignment?: unknown;
              border?: unknown;
              fill?: unknown;
              numFmt?: string;
            }
          > = {};
          const maxCol = Math.max(ws.columnCount || 30, 30 + off);
          for (let c = 1; c <= maxCol; c++) {
            const cell = styleTemplateRow.getCell(c);
            colStyles[c] = {
              font: deepCloneStyle(cell.font),
              alignment: deepCloneStyle(cell.alignment),
              border: deepCloneStyle(cell.border),
              fill: deepCloneStyle(cell.fill),
              numFmt: cell.numFmt,
            };
          }

          if (ws.rowCount >= startRow) {
            ws.spliceRows(startRow, ws.rowCount - startRow + 1);
          }

          const sheetWorkers = workers.filter((w) => {
            if (sname === 'RETIRADOS') return !w.activo || w.empresa === 'RETIRADOS';
            return w.activo && w.empresa === sname;
          });

          sheetWorkers.forEach((w, idx) => {
            const rNum = startRow + idx;
            const row = ws.getRow(rNum);
            row.height = rowHeight;

            for (let c = 1; c <= maxCol; c++) {
              const cell = row.getCell(c);
              const st = colStyles[c];
              if (st) {
                if (st.font) cell.font = deepCloneStyle(st.font) as typeof cell.font;
                if (st.alignment) {
                  cell.alignment = deepCloneStyle(st.alignment) as typeof cell.alignment;
                }
                if (st.border) cell.border = deepCloneStyle(st.border) as typeof cell.border;
                if (st.fill) cell.fill = deepCloneStyle(st.fill) as typeof cell.fill;
                if (st.numFmt) cell.numFmt = st.numFmt;
              }
            }

            if (w.extraCols) {
              Object.entries(w.extraCols).forEach(([colIdx1Based, rawVal]) => {
                const cIdx = parseInt(colIdx1Based, 10);
                if (!Number.isNaN(cIdx)) {
                  row.getCell(cIdx).value = rawVal as string | number | null;
                }
              });
            }

            row.getCell(1 + off).value = idx + 1;
            row.getCell(2 + off).value = w.nombre || '';
            row.getCell(3 + off).value = w.cedula || '';
            row.getCell(4 + off).value = w.cargo || '';
            row.getCell(5 + off).value = w.area || '';

            const setVacCell = (col1Based: number, val: string | undefined) => {
              const cell = row.getCell(col1Based);
              const parsedVal = formatCellOutputValue(val);
              cell.value = parsedVal;
              if (parsedVal instanceof Date) {
                if (!cell.numFmt) cell.numFmt = 'dd/mm/yyyy';
                const dLocal = new Date(
                  parsedVal.getUTCFullYear(),
                  parsedVal.getUTCMonth(),
                  parsedVal.getUTCDate()
                );
                if (sname !== 'RETIRADOS' && dLocal >= todayLocal && dLocal <= windowEndExport) {
                  cell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFFFC7CE' },
                  };
                  cell.font = Object.assign({}, cell.font || {}, {
                    color: { argb: 'FF9C0006' },
                    bold: true,
                  });
                }
              }
            };

            setVacCell(6 + off, w.fa[0]);
            setVacCell(7 + off, w.fa[1]);
            setVacCell(8 + off, w.tif[0]);
            setVacCell(9 + off, w.tif[1]);

            for (let i = 0; i < 6; i++) setVacCell(10 + off + i, w.hep[i]);
            for (let i = 0; i < 7; i++) setVacCell(16 + off + i, w.tet[i]);
            for (let i = 0; i < 4; i++) setVacCell(23 + off + i, (w.cov || [])[i]);

            setVacCell(27 + off, w.inf);
            setVacCell(28 + off, w.sar);
            row.getCell(29 + off).value =
              w.estadoDoc ||
              (sname === 'RETIRADOS'
                ? w.fechaRetiro
                  ? `RETIRADO (${w.fechaRetiro})`
                  : 'RETIRADO'
                : 'EN ESQUEMA');

            row.commit();
          });
        });

        const outBuffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([outBuffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        const dm16Code = getBrandConfig().codes.dm16;
        a.download = `${sanitizeFilenameToken(dm16Code)}_Actualizado_${todayStr}.xlsx`;
        a.click();
        onNotify(`Excel ${dm16Code} exportado preservando estilos originales.`, 'success');
        return;
      } catch (err) {
        console.error('Error exportando con ExcelJS, usando respaldo estructural SheetJS:', err);
      }
    }

    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const mapSheet = (list: VaccineWorkerRecord[], isRetiredSheet: boolean) =>
      list.map((w, idx) => ({
        'N°': idx + 1,
        'APELLIDOS Y NOMBRES': w.nombre,
        'N° DE CÉDULA': w.cedula,
        CARGO: w.cargo,
        'ÁREA DE TRABAJO': w.area,
        'F. AMARILLA ÚNICA': w.fa[0] || '',
        'F. AMARILLA REFUERZO (10A)': w.fa[1] || '',
        'TIFOIDEA ÚNICA': w.tif[0] || '',
        'TIFOIDEA REFUERZO (3A)': w.tif[1] || '',
        'HEPATITIS 1RA': w.hep[0] || '',
        'HEPATITIS 2DA (+1M)': w.hep[1] || '',
        'HEPATITIS 3RA (+6M)': w.hep[2] || '',
        'HEPATITIS REF 1 (5A)': w.hep[3] || '',
        'HEPATITIS REF 2 (5A)': w.hep[4] || '',
        'HEPATITIS REF 3 (5A)': w.hep[5] || '',
        'TÉTANOS 1RA': w.tet[0] || '',
        'TÉTANOS 2DA (+1M)': w.tet[1] || '',
        'TÉTANOS 3RA (+6M)': w.tet[2] || '',
        'TÉTANOS 4TA (+1A)': w.tet[3] || '',
        'TÉTANOS 5TA (+1A)': w.tet[4] || '',
        'TÉTANOS REF 1 (10A)': w.tet[5] || '',
        'TÉTANOS REF 2 (10A)': w.tet[6] || '',
        ESTADO: w.estadoDoc || (isRetiredSheet ? 'RETIRADO' : 'EN ESQUEMA'),
      }));

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        mapSheet(
          workers.filter((w) => w.activo && w.empresa === 'PECSAMBIENTE'),
          false
        )
      ),
      'PECSAMBIENTE'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        mapSheet(
          workers.filter((w) => w.activo && w.empresa === 'PECSAGRO'),
          false
        )
      ),
      'PECSAGRO'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        mapSheet(
          workers.filter((w) => !w.activo || w.empresa === 'RETIRADOS'),
          true
        )
      ),
      'RETIRADOS'
    );

    const dm16FallbackCode = getBrandConfig().codes.dm16;
    XLSX.writeFile(wb, `${sanitizeFilenameToken(dm16FallbackCode)}_Actualizado_${todayStr}.xlsx`);
    onNotify(`Excel ${dm16FallbackCode} exportado.`, 'success');
  };

  // Importar Excel (.xlsx / .xls)
  const handleExcelUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const XLSX = await import('xlsx');
      const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array', cellDates: true });
      const imported: VaccineWorkerRecord[] = [];
      const targetSheets = Array.from(
        new Set([
          'PECSAMBIENTE',
          'PECSAGRO',
          'RETIRADOS',
          ...companyFilterOptions
            .map((c) => normalizeCompanyName(c))
            .filter(Boolean),
        ])
      );
      const detectedMeta: Record<string, TemplateSheetMeta> = {};

      targetSheets.forEach((sname) => {
        if (!wb.Sheets[sname]) return;
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sname], {
          header: 1,
          defval: '',
        });

        let headerRowIdx0 = 5;
        let off = sname === 'PECSAGRO' ? 1 : 0;

        for (let h = 0; h < Math.min(rows.length, 12); h++) {
          if (!rows[h]) continue;
          const nameColIdx = rows[h].findIndex((c) =>
            String(c).toUpperCase().includes('APELLIDOS')
          );
          if (nameColIdx >= 1) {
            headerRowIdx0 = h;
            off = nameColIdx - 1;
            break;
          }
        }

        const startRow0 = headerRowIdx0 + 1;
        detectedMeta[sname] = {
          startRow1Based: startRow0 + 1,
          colOffset: off,
        };

        for (let r = startRow0; r < rows.length; r++) {
          const row = rows[r];
          if (!row) continue;
          const rawName = String(row[1 + off] || '').trim();
          if (
            !rawName ||
            rawName.toUpperCase().includes('APELLIDOS') ||
            rawName.toUpperCase().includes('TOTAL')
          ) {
            continue;
          }

          const normCell = (val: unknown) => {
            if (!val) return '';
            const d = parseSmartDate(val);
            return d ? formatDateISO(d) : String(val).trim();
          };

          const extraCols: Record<string, unknown> = {};
          for (let c = 0; c < row.length; c++) {
            if (c < off || c > 28 + off) {
              const rawCell = row[c];
              if (rawCell !== '' && rawCell !== null && rawCell !== undefined) {
                extraCols[String(c + 1)] =
                  rawCell instanceof Date && !Number.isNaN(rawCell.getTime())
                    ? formatDateISO(rawCell)
                    : typeof rawCell === 'object'
                      ? String(rawCell)
                      : rawCell;
              }
            }
          }

          const isRetiredSheet = sname === 'RETIRADOS';
          imported.push({
            id: `${sname.slice(0, 3)}-${r}-${Date.now().toString(36).slice(-3)}`,
            empresa: sname,
            empresaOrigen: isRetiredSheet ? 'PECSAMBIENTE' : sname,
            activo: !isRetiredSheet,
            fechaRetiro: '',
            nombre: rawName.replace(/\s+/g, ' ').toUpperCase(),
            cedula: normalizeCedulaInput(row[2 + off] || ''),
            cargo: String(row[3 + off] || '')
              .replace(/\s+/g, ' ')
              .trim()
              .toUpperCase(),
            area: String(row[4 + off] || '')
              .replace(/\s+/g, ' ')
              .trim()
              .toUpperCase(),
            estadoDoc: String(row[28 + off] || '').trim(),
            fa: [normCell(row[5 + off]), normCell(row[6 + off])],
            tif: [normCell(row[7 + off]), normCell(row[8 + off])],
            hep: [
              normCell(row[9 + off]),
              normCell(row[10 + off]),
              normCell(row[11 + off]),
              normCell(row[12 + off]),
              normCell(row[13 + off]),
              normCell(row[14 + off]),
            ],
            tet: [
              normCell(row[15 + off]),
              normCell(row[16 + off]),
              normCell(row[17 + off]),
              normCell(row[18 + off]),
              normCell(row[19 + off]),
              normCell(row[20 + off]),
              normCell(row[21 + off]),
            ],
            cov: [
              normCell(row[22 + off]),
              normCell(row[23 + off]),
              normCell(row[24 + off]),
              normCell(row[25 + off]),
            ],
            inf: normCell(row[26 + off]),
            sar: normCell(row[27 + off]),
            extraCols,
          });
        }
      });

      if (imported.length > 0) {
        persistWorkers(imported);
        if (onBatchSyncWorkers) {
          const sharedPayload: WorkerProfile[] = imported
            .filter((w) => isValidCedula10(w.cedula) && w.nombre)
            .map((w) => ({
              workerId: normalizeCedulaInput(w.cedula),
              workerName: w.nombre,
              company:
                w.activo && w.empresa !== 'RETIRADOS'
                  ? normalizeCompanyName(w.empresa)
                  : normalizeCompanyName(w.empresaOrigen) || undefined,
              workerAge: '',
              workerRole: w.cargo,
              workArea: w.area,
              estado: w.activo ? 'Activo' : 'Retirado',
              fechaRetiro: w.fechaRetiro || '',
              updatedAt: new Date().toISOString(),
            }));
          if (sharedPayload.length > 0) {
            void onBatchSyncWorkers(sharedPayload);
          }
        }
        if (file.name.toLowerCase().endsWith('.xlsx')) {
          const b64 = arrayBufferToBase64(arrayBuffer);
          persistTemplate(b64, detectedMeta);
        } else {
          persistTemplate(null, detectedMeta);
        }
        const invalidCedulaCount = imported.filter((w) => !isValidCedula10(w.cedula)).length;
        onNotify(
          invalidCedulaCount > 0
            ? `Matriz cargada: ${imported.length} trabajadores (${invalidCedulaCount} sin cédula válida de 10 dígitos no se agregaron al Directorio). Los demás se sincronizaron sin duplicados.`
            : `Matriz cargada exitosamente: ${imported.length} trabajadores importados y sincronizados con el Directorio sin duplicados.`,
          'success'
        );
      } else {
        onNotify(
          'No se encontraron filas válidas en las hojas PECSAMBIENTE, PECSAGRO o RETIRADOS.',
          'error'
        );
      }
    } catch {
      onNotify('Error al procesar el archivo Excel.', 'error');
    }
  };

  // Respaldo / Restauración JSON
  const handleExportJSON = () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      workers,
      templateSheetMeta,
      templateWorkbookBase64,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Respaldo_Vacunas_PECS-SSA-DM-16_${formatDateISO(getTodayLocal())}.json`;
    a.click();
    onNotify('Respaldo JSON de inmunizaciones descargado.', 'success');
  };

  const handleJsonUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || ''));
        const syncListToDirectory = (list: VaccineWorkerRecord[]) => {
          if (!onBatchSyncWorkers) return;
          const sharedPayload: WorkerProfile[] = list
            .filter((w) => isValidCedula10(w.cedula) && w.nombre)
            .map((w) => ({
              workerId: normalizeCedulaInput(w.cedula),
              workerName: w.nombre,
              company:
                w.activo && w.empresa !== 'RETIRADOS'
                  ? normalizeCompanyName(w.empresa)
                  : normalizeCompanyName(w.empresaOrigen) || undefined,
              workerAge: '',
              workerRole: w.cargo,
              workArea: w.area,
              estado: w.activo ? 'Activo' : 'Retirado',
              fechaRetiro: w.fechaRetiro || '',
              updatedAt: new Date().toISOString(),
            }));
          if (sharedPayload.length > 0) {
            void onBatchSyncWorkers(sharedPayload);
          }
        };
        if (Array.isArray(parsed)) {
          const list = parsed.map((item, i) => normalizeVaccineWorker(item, i));
          persistWorkers(list);
          syncListToDirectory(list);
          onNotify(`Respaldo JSON restaurado (${list.length} trabajadores) y sincronizado con el Directorio.`, 'success');
        } else if (parsed && Array.isArray(parsed.workers)) {
          const list = parsed.workers.map((item: unknown, i: number) =>
            normalizeVaccineWorker(item, i)
          );
          persistWorkers(list);
          syncListToDirectory(list);
          if (parsed.templateWorkbookBase64) {
            persistTemplate(parsed.templateWorkbookBase64, parsed.templateSheetMeta || {});
          }
          onNotify(`Respaldo JSON restaurado (${list.length} trabajadores) y sincronizado con el Directorio.`, 'success');
        } else {
          onNotify('Formato JSON no reconocido.', 'error');
        }
      } catch {
        onNotify('Error al leer el archivo JSON.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleResetToEmbedded = () => {
    onRequestConfirm(
      'Limpiar base de Inmunizaciones',
      '¿Limpiar los registros actuales de Inmunizaciones? Si tienes una plantilla Excel local también se desvinculará.',
      () => {
        persistWorkers([]);
        persistTemplate(null, {});
        try {
          localStorage.removeItem(TEMPLATE_B64_KEY);
          localStorage.removeItem(TEMPLATE_META_KEY);
        } catch {
          // ignore
        }
        onNotify('Base de inmunizaciones limpiada.', 'info');
      },
      'Limpiar Base'
    );
  };

  // Modal apertura / edición (solo personal existente o alimentado desde Directorio de Trabajadores)
  const openEditWorkerModal = (workerId: string) => {
    const w = workers.find((x) => x.id === workerId);
    if (!w) return;
    setEditingWorkerSnapshot(w);
    setFormState(buildFormStateFromWorker(w, activeScheme));
    setModalSubTab('dosis');
    setExpandedDoseKeys({});
    setModalOpen(true);
  };

  const findMatchedSharedProfile = (workerRecord: VaccineWorkerRecord) => {
    const cleanCed = (workerRecord.cedula || '').trim();
    const cleanName = (workerRecord.nombre || '').trim().toUpperCase();
    return (
      sharedWorkers.find(
        (sw) =>
          (cleanCed && (sw.workerId || '').trim() === cleanCed) ||
          (cleanName && (sw.workerName || '').trim().toUpperCase() === cleanName)
      ) || null
    );
  };

  const handleDownloadWorkerVaccinationPdf = async (workerRecord: VaccineWorkerRecord) => {
    const matchedProfile = findMatchedSharedProfile(workerRecord);
    try {
      const { generateWorkerVaccinationPdf } = await import('../utils/pdfGenerators');
      await generateWorkerVaccinationPdf(workerRecord, {
        workerProfile: matchedProfile,
        vaccineScheme: activeScheme,
      });
      onNotify(`Ficha HCU. 083 PDF descargada para ${workerRecord.nombre}.`, 'success');
    } catch {
      onNotify('No se pudo generar el PDF de vacunación.', 'error');
    }
  };

  const handleDownloadWorkerVaccinationExcel = async (workerRecord: VaccineWorkerRecord) => {
    const matchedProfile = findMatchedSharedProfile(workerRecord);
    try {
      const { generateHcu083VaccinationExcel } = await import('../utils/hcu083VaccinationForm');
      await generateHcu083VaccinationExcel(workerRecord, {
        workerProfile: matchedProfile,
        vaccineScheme: activeScheme,
      });
      onNotify(`Ficha HCU. 083 Excel descargada para ${workerRecord.nombre}.`, 'success');
    } catch {
      onNotify('No se pudo generar el archivo Excel de vacunación.', 'error');
    }
  };

  useEffect(() => {
    if (!openWorkerTarget || openWorkerTarget.tab !== 'immunizations') return;
    if (lastHandledTargetKeyRef.current === openWorkerTarget.key) return;

    const cleanCedula = (openWorkerTarget.cedula || '').trim();
    const cleanName = (openWorkerTarget.workerName || '').trim().toUpperCase();
    const matched = workers.find(
      (w) =>
        (openWorkerTarget.workerId && w.id === openWorkerTarget.workerId) ||
        (cleanCedula && (w.cedula || '').trim() === cleanCedula) ||
        (cleanName && (w.nombre || '').trim().toUpperCase() === cleanName)
    );

    lastHandledTargetKeyRef.current = openWorkerTarget.key;
    if (matched) {
      setActiveSubTab('directorio');
      setEditingWorkerSnapshot(matched);
      setFormState(buildFormStateFromWorker(matched, activeScheme));
      setModalSubTab('dosis');
      setExpandedDoseKeys({});
      setModalOpen(true);
    }
    onClearWorkerTarget?.();
  }, [openWorkerTarget, workers, onClearWorkerTarget, activeScheme]);

  const handleModalNameChange = (val: string) => {
    const key = val.trim().toUpperCase();
    const match = sharedWorkersMap.get(key);
    if (match && !formState.id) {
      setFormState((p) => ({
        ...p,
        nombre: val,
        cedula: p.cedula || match.cedula,
        cargo: p.cargo || match.cargo,
        area: p.area || match.area,
        empresa: match.empresa || p.empresa,
      }));
    } else {
      setFormState((p) => ({ ...p, nombre: val }));
    }
  };

  const handleAutoCalculateProtocolDates = () => {
    setFormState((prev) => {
      const nextByVac: Record<string, string[]> = { ...prev.dosesByVac };
      activeScheme.forEach((vac) => {
        const arr = [...(nextByVac[vac.key] || vac.doses.map(() => ''))];
        for (let i = 1; i < vac.doses.length; i++) {
          if (arr[i] && arr[i].trim() !== '') continue;
          const prevDate = parseSmartDate(arr[i - 1]);
          if (prevDate) {
            const cfg = vac.doses[i];
            arr[i] = formatDateISO(addOffsetToDate(prevDate, cfg.offsetAmount, cfg.offsetUnit));
          } else if (vac.doses[i]?.fixedDate) {
            arr[i] = vac.doses[i].fixedDate || '';
          }
        }
        nextByVac[vac.key] = arr;
      });
      return { ...prev, dosesByVac: nextByVac };
    });
    onNotify('Fechas futuras calculadas según el esquema de vacunación configurado.', 'info');
  };

  const handleApplySchemeFixedDates = () => {
    let appliedCount = 0;
    setFormState((prev) => {
      const nextByVac: Record<string, string[]> = { ...prev.dosesByVac };
      activeScheme.forEach((vac) => {
        const arr = [...(nextByVac[vac.key] || vac.doses.map(() => ''))];
        vac.doses.forEach((cfg, idx) => {
          if (cfg.fixedDate && (!arr[idx] || arr[idx].trim() === '')) {
            arr[idx] = cfg.fixedDate;
            appliedCount++;
          }
        });
        nextByVac[vac.key] = arr;
      });
      return { ...prev, dosesByVac: nextByVac };
    });
    onNotify(
      appliedCount > 0
        ? `Se aplicaron ${appliedCount} fecha(s) programada(s) desde el esquema de vacunación.`
        : 'No había dosis vacías con fecha fija configurada en el esquema.',
      appliedCount > 0 ? 'success' : 'info'
    );
  };

  // Manejadores del Catálogo y Esquema de Vacunación
  const handleAddCustomVaccine = () => {
    const cleanName = newVacName.trim();
    if (!cleanName) {
      onNotify('Ingresa el nombre de la nueva vacuna.', 'error');
      return;
    }
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 18);
    const key = `vac_${slug || 'custom'}_${Date.now().toString(36).slice(-4)}`;
    const count = Math.max(1, Math.min(8, newVacDosesCount || 1));
    const doses: VaccineDoseConfig[] = Array.from({ length: count }, (_, idx) => ({
      label: idx === 0 ? '1ra Dosis' : idx === count - 1 && count > 2 ? 'Refuerzo' : `Dosis ${idx + 1}`,
      offsetAmount: idx === 0 ? 0 : idx === 1 ? 1 : 6,
      offsetUnit: idx === 0 ? 'days' : 'months',
      fixedDate: '',
    }));

    const newItem: VaccineCatalogItem = {
      key,
      name: cleanName,
      shortName: newVacShortName.trim() || cleanName.slice(0, 16),
      isBuiltIn: false,
      includeInAlerts: newVacIncludeInAlerts,
      doses,
    };
    setSchemeDraft((prev) => [...prev, newItem]);
    setSchemeDirty(true);
    setNewVacName('');
    setNewVacShortName('');
    setNewVacDosesCount(2);
    onNotify(`Vacuna "${cleanName}" añadida al borrador. Pulsa Guardar Esquema para aplicarla.`, 'info');
  };

  const handleSaveSchemeDraft = async () => {
    const sanitized = schemeDraft.map((v) => ({
      ...v,
      name: v.name.trim() || 'Vacuna',
      shortName: v.shortName.trim() || v.name.trim() || 'Vacuna',
      doses: (v.doses.length > 0 ? v.doses : [{ label: '1ra Dosis', offsetAmount: 0, offsetUnit: 'days' as const, fixedDate: '' }]).map(
        (d, idx) => ({
          ...d,
          label: d.label.trim() || `Dosis ${idx + 1}`,
          offsetAmount: Math.max(0, Number(d.offsetAmount) || 0),
        })
      ),
    }));
    await onSaveVaccineScheme?.(sanitized);
    setSchemeDirty(false);
    onNotify('Esquema y catálogo de vacunas guardados y sincronizados.', 'success');
  };

  const handleRestoreDefaultScheme = () => {
    onRequestConfirm(
      'Restaurar esquema de vacunación base',
      '¿Restaurar las 7 vacunas e intervalos originales PECS-SSA-DM-16? Las vacunas personalizadas creadas por ti se quitarán del catálogo.',
      () => {
        const defaults = cloneDefaultVaccineScheme();
        setSchemeDraft(defaults);
        setSchemeDirty(false);
        void onSaveVaccineScheme?.(defaults);
        onNotify('Esquema de vacunación restaurado a valores base.', 'info');
      },
      'Restaurar Esquema'
    );
  };

  const handleSaveWorkerForm = (e: FormEvent) => {
    e.preventDefault();
    const normMatch = (val: string | undefined | null) =>
      String(val || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();

    const cleanName = formState.nombre.trim().toUpperCase();
    const normName = normMatch(cleanName);
    const cleanCed = normalizeCedulaInput(formState.cedula);
    if (!cleanName) {
      onNotify('Debe ingresar apellidos y nombres.', 'error');
      return;
    }

    const dupInImm = workers.find(
      (w) =>
        w.id !== formState.id &&
        ((cleanCed && normalizeCedulaInput(w.cedula) === cleanCed) ||
          normMatch(w.nombre) === normName)
    );
    if (dupInImm) {
      onNotify(
        `Ya existe un registro en Inmunizaciones para "${dupInImm.nombre}"${dupInImm.cedula ? ` (C.I. ${dupInImm.cedula})` : ''}. Edita esa ficha para evitar duplicados.`,
        'error'
      );
      return;
    }

    const existingInDir = sharedWorkers.find(
      (sw) =>
        (cleanCed && normalizeCedulaInput(sw.workerId) === cleanCed) ||
        normMatch(sw.workerName) === normName
    );
    const resolvedCedula =
      cleanCed || (existingInDir ? normalizeCedulaInput(existingInDir.workerId) : '');

    if (!formState.id && !existingInDir && !resolvedCedula) {
      onNotify(
        'Ingresa el número de cédula (10 dígitos sin guiones) para crear automáticamente al nuevo trabajador en el Directorio.',
        'error'
      );
      return;
    }
    if (resolvedCedula && !isValidCedula10(resolvedCedula)) {
      onNotify(
        'La cédula debe tener exactamente 10 dígitos numéricos sin guiones (-).',
        'error'
      );
      return;
    }

    const emp = formState.empresa;
    const isRetired = emp === 'RETIRADOS';
    const fRet = isRetired
      ? formState.fechaRetiro.trim() || formatDateISO(getTodayLocal())
      : '';
    const origen = !isRetired
      ? emp
      : editingWorkerSnapshot?.empresaOrigen || 'PECSAMBIENTE';

    const cleanCargo = formState.cargo.trim().toUpperCase();
    const cleanArea = formState.area.trim().toUpperCase();

    let payload: VaccineWorkerRecord = {
      id: formState.id || `W-${Date.now()}`,
      empresa: emp,
      empresaOrigen: origen,
      activo: !isRetired,
      fechaRetiro: fRet,
      nombre: cleanName,
      cedula: resolvedCedula,
      cargo: cleanCargo,
      area: cleanArea,
      estadoDoc: isRetired ? `RETIRADO (${fRet})` : 'EN ESQUEMA',
      hep: editingWorkerSnapshot?.hep || ['', '', '', '', '', ''],
      tet: editingWorkerSnapshot?.tet || ['', '', '', '', '', '', ''],
      tif: editingWorkerSnapshot?.tif || ['', ''],
      fa: editingWorkerSnapshot?.fa || ['', ''],
      cov: editingWorkerSnapshot?.cov || ['', '', '', ''],
      inf: editingWorkerSnapshot?.inf || '',
      sar: editingWorkerSnapshot?.sar || '',
      customVaccines: editingWorkerSnapshot?.customVaccines ? { ...editingWorkerSnapshot.customVaccines } : {},
      doseDetails: editingWorkerSnapshot?.doseDetails ? { ...editingWorkerSnapshot.doseDetails } : {},
      extraCols: editingWorkerSnapshot ? editingWorkerSnapshot.extraCols || {} : {},
    };

    const recordedDetails: Array<{ key: string; value: string }> = [
      { key: 'imm.cargo', value: cleanCargo },
      { key: 'imm.area', value: cleanArea },
    ];

    let latestLote = '';
    let latestResp = '';
    let latestInst = '';

    activeScheme.forEach((vac) => {
      payload = setWorkerVaccineDoses(payload, vac.key, formState.dosesByVac[vac.key] || []);
      const vacDetails = formState.doseDetailsByVac[vac.key] || [];
      payload = setWorkerVaccineDoseDetails(payload, vac.key, vacDetails);
      vacDetails.forEach((det) => {
        if (det.lote) {
          latestLote = det.lote;
          recordedDetails.push({ key: 'imm.lote', value: det.lote });
        }
        if (det.aplicadoPor) {
          latestResp = det.aplicadoPor;
          recordedDetails.push({ key: 'imm.aplicadoPor', value: det.aplicadoPor });
        }
        if (det.institucion) {
          latestInst = det.institucion;
          recordedDetails.push({ key: 'imm.institucion', value: det.institucion });
        }
      });
    });

    if (latestLote || latestResp || latestInst) {
      saveLastImmDefaults({
        lote: latestLote,
        aplicadoPor: latestResp,
        institucion: latestInst,
      });
    }

    const next = formState.id
      ? workers.map((x) => (x.id === formState.id ? payload : x))
      : [payload, ...workers];

    persistWorkers(next);
    if (onSyncWorkerProfile && resolvedCedula) {
      void onSyncWorkerProfile({
        workerId: resolvedCedula,
        workerName: cleanName,
        workerAge: '',
        workerRole: cleanCargo,
        workArea: cleanArea,
        company: origen,
        estado: isRetired ? 'Retirado' : 'Activo',
        fechaRetiro: fRet,
        updatedAt: new Date().toISOString(),
      });
    }
    setFieldHistory(recordFieldPhrases(recordedDetails));
    setModalOpen(false);
    onNotify(
      formState.id
        ? `Ficha de vacunación de ${cleanName} actualizada y sincronizada.`
        : existingInDir
          ? `Trabajador ${cleanName} agregado y vinculado a su ficha existente en el Directorio.`
          : `Trabajador ${cleanName} agregado en Inmunizaciones y creado en el Directorio.`,
      'success'
    );
  };

  const renderVacBadge = (arr: string[]) => {
    const today = getTodayLocal();
    const windowEnd = addDays(today, windowDays);
    const hasAny = arr.some((v) => v && String(v).trim() !== '');
    if (!hasAny) {
      return (
        <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-500/20 text-slate-500 dark:text-slate-400">
          Sin datos
        </span>
      );
    }

    for (let i = 0; i < arr.length; i++) {
      const d = parseSmartDate(arr[i]);
      if (!d) continue;
      if (d >= today && d <= windowEnd) {
        const iso = formatDateISO(d);
        return (
          <span
            className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold"
            title={iso}
          >
            Próx: {iso}
          </span>
        );
      }
      if (d < today && i > 0) {
        const hasLater = arr.slice(i + 1).some((v) => v && String(v).trim() !== '');
        if (!hasLater) {
          const iso = formatDateISO(d);
          return (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold"
              title={iso}
            >
              Venc: {iso}
            </span>
          );
        }
      }
    }

    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold">
        Al día
      </span>
    );
  };

  return (
    <div className="space-y-3">
      {/* HEADER COMPACTO */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-lg shrink-0">
              💉
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <EditableText
                  id="immunizations.title"
                  defaultText="Control de Inmunizaciones SSO"
                  as="h2"
                  className="text-sm sm:text-base font-bold tracking-tight leading-none text-slate-900 dark:text-slate-100"
                />
                <EditableText
                  id="immunizations.subtitle"
                  defaultText="PECS-SSA-DM-16"
                  as="span"
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-semibold"
                />
                {templateWorkbookBase64 && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30 font-semibold"
                    title="Plantilla original de Excel guardada localmente para preservar estilos y estructura"
                  >
                    📑 Plantilla Original Activa (
                    {(() => {
                      const kb = Math.round((templateWorkbookBase64.length * 0.75) / 1024);
                      return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb} KB`;
                    })()}
                    )
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                PECSAMBIENTE S.A. &amp; PECSAGRO · Fecha corte:{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {todayISO}
                </span>
              </p>
            </div>
          </div>

          {/* ACCIONES PRINCIPALES */}
          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setQuickBatchOpen(true)}
                  className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition"
                  title="Aplicar la misma vacuna y lote a varios trabajadores en una sola acción"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Jornada rápida</span>
                </button>
                <button
                  type="button"
                  onClick={() => excelInputRef.current?.click()}
                  className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition"
                >
                  <span>📥 Cargar Excel</span>
                </button>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleExcelUpload}
                  className="hidden"
                />

                {missingSharedWorkers.length > 0 && (
                  <button
                    type="button"
                    onClick={handleImportFromSharedDirectory}
                    className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition"
                    title="Alimentar Inmunizaciones desde el Directorio de Trabajadores"
                  >
                    <span>🔗 Alimentar desde Directorio ({missingSharedWorkers.length})</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => void handleExportFullExcel()}
              className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 transition"
              title="Exportar Matriz Completa XLSX conservando formato original"
            >
              <span>📊 XLSX Original</span>
            </button>

            <button
              type="button"
              onClick={handleExportJSON}
              className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 transition"
              title="Respaldo JSON"
            >
              <span>💾 JSON</span>
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="cursor-pointer inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 transition"
                  title="Restaurar JSON"
                >
                  <span>📂 Restaurar</span>
                </button>
                <input
                  ref={jsonInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleJsonUpload}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={handleResetToEmbedded}
                  className="cursor-pointer inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 transition"
                  title="Limpiar base local"
                >
                  <span>🔄</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* BANNER DE ALERTA INMEDIATA */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="text-lg">🔔</span>
          <div className="text-xs">
            <span className="font-bold text-amber-600 dark:text-amber-400">
              Alerta de Pedido de Vacunas:{' '}
            </span>
            <span className="text-slate-700 dark:text-slate-200">
              En los próximos <strong>{windowDays} días</strong> debes solicitar{' '}
              <strong>{analysis.upcomingItems.length} dosis</strong> para{' '}
              <strong>{analysis.uniqueUpcomingWorkers} trabajadores</strong>:{' '}
              {alertVaccines.map((v, idx) => (
                <span key={v.key}>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {analysis.countsByVac[v.name] || 0} {v.shortName || v.name}
                  </span>
                  {idx < alertVaccines.length - 1 ? ', ' : '.'}
                </span>
              ))}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Ventana alerta:</span>
          <select
            value={windowDays}
            onChange={(e) => setWindowDays(parseInt(e.target.value, 10) || 30)}
            className="text-xs rounded-lg px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
          >
            <option value={15}>15 días</option>
            <option value={30}>30 días (1 Mes)</option>
            <option value={60}>60 días (2 Meses)</option>
            <option value={90}>90 días (Trimestre)</option>
          </select>
          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className="text-xs rounded-lg px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
          >
            <option value="ACTIVOS">Todas las Empresas (Activos)</option>
            {companyFilterOptions.map((c) => (
              <option key={c} value={c}>
                Solo {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* NAVEGACIÓN DE PESTAÑAS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 px-3 bg-slate-50/60 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveSubTab('pedido')}
            className={`cursor-pointer px-3.5 py-2.5 text-xs flex items-center gap-1.5 transition border-b-2 ${
              activeSubTab === 'pedido'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>📋 Pedido de Vacunas (Próximas)</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold">
              {analysis.upcomingItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('vencidas')}
            className={`cursor-pointer px-3.5 py-2.5 text-xs flex items-center gap-1.5 transition border-b-2 ${
              activeSubTab === 'vencidas'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>🚨 Alertas Vencidas / Sin Esquema</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold">
              {analysis.overdueItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('directorio')}
            className={`cursor-pointer px-3.5 py-2.5 text-xs flex items-center gap-1.5 transition border-b-2 ${
              activeSubTab === 'directorio'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>👥 Matriz Completa del Personal</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-500/20 text-slate-600 dark:text-slate-300 font-bold">
              {workers.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('lotes')}
            className={`cursor-pointer px-3.5 py-2.5 text-xs flex items-center gap-1.5 transition border-b-2 ${
              activeSubTab === 'lotes'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>🏷️ Lotes y Aplicación</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-sky-500/20 text-sky-700 dark:text-sky-300 font-bold tabular-nums">
              {lotTraceabilityRows.filter((r) => r.lote || r.aplicadoPor || r.institucion).length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('esquema')}
            className={`cursor-pointer px-3.5 py-2.5 text-xs flex items-center gap-1.5 transition border-b-2 ${
              activeSubTab === 'esquema'
                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>💉 Esquema y Vacunas</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold">
              {activeScheme.length}
            </span>
          </button>
        </div>

        {/* TAB 1: PEDIDO DE VACUNAS */}
        {activeSubTab === 'pedido' && (
          <div className="p-3 space-y-3">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
              <div className="xl:col-span-7 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Vacuna (Enfoque SSO)</th>
                      <th className="px-3 py-2 text-center">Dosis a Pedir</th>
                      <th className="px-3 py-2">Desglose por Tipo de Dosis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {alertVaccines.map((vacObj) => {
                      const vac = vacObj.name;
                      const items = analysis.upcomingItems.filter((x) => x.vacuna === vac);
                      const count = items.length;
                      const doseBreakdown: Record<string, number> = {};
                      items.forEach((it) => {
                        doseBreakdown[it.dosis] = (doseBreakdown[it.dosis] || 0) + 1;
                      });
                      const breakdownStr =
                        Object.entries(doseBreakdown)
                          .map(([k, v]) => `${v} × ${k}`)
                          .join(' · ') || 'Sin dosis programadas en esta ventana';
                      return (
                        <tr key={vacObj.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2 font-semibold">{vac}</td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                count > 0
                                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                              }`}
                            >
                              {count}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                            {breakdownStr}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-100/80 dark:bg-slate-800/60 font-bold">
                      <td className="px-3 py-2">TOTAL VACUNAS A SOLICITAR</td>
                      <td className="px-3 py-2 text-center text-emerald-600 dark:text-emerald-400 text-sm">
                        {analysis.upcomingItems.length}
                      </td>
                      <td className="px-3 py-2 text-slate-500 dark:text-slate-400 font-normal">
                        Para {analysis.uniqueUpcomingWorkers} trabajadores activos
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="xl:col-span-5 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-lg p-3 space-y-2.5">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Exportar Orden de Compra / Requerimiento Médico
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Descarga el listado consolidado para farmacia/proveedor en Excel (con el mismo
                  formato del PDF) o directamente en PDF.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExportOrderExcel()}
                    className="cursor-pointer flex-1 min-w-[160px] px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition flex items-center justify-center gap-1.5"
                  >
                    <span>📊 Orden de Pedido Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportOrderPDF()}
                    className="cursor-pointer flex-1 min-w-[160px] px-3 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-sm transition flex items-center justify-center gap-1.5"
                  >
                    <span>📄 Orden de Pedido PDF</span>
                  </button>
                </div>
                {copyFeedbackVisible && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    ✅ Archivo Excel de Orden de Pedido generado con el formato del PDF.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Buscar por nombre, cédula o cargo..."
                className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 w-60 max-w-full"
              />
              <select
                value={orderVacFilter}
                onChange={(e) => setOrderVacFilter(e.target.value)}
                className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
              >
                <option value="ALL">Todas las vacunas ({alertVaccines.length})</option>
                {alertVaccines.map((v) => (
                  <option key={v.key} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
              <select
                value={orderAreaFilter}
                onChange={(e) => setOrderAreaFilter(e.target.value)}
                className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
              >
                <option value="ALL">Todas las áreas</option>
                {activeAreas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <select
                value={orderMonthFilter}
                onChange={(e) => setOrderMonthFilter(e.target.value)}
                aria-label="Filtrar por mes de registro"
                className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
              >
                <option value="ALL">Todos los meses</option>
                {MONTHS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[480px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2">Fecha Prog.</th>
                    <th className="px-2.5 py-2 text-center">Plazo</th>
                    <th className="px-2.5 py-2">Empresa</th>
                    <th className="px-2.5 py-2">Apellidos y Nombres</th>
                    <th className="px-2.5 py-2">Cédula</th>
                    <th className="px-2.5 py-2">Cargo</th>
                    <th className="px-2.5 py-2">Área</th>
                    <th className="px-2.5 py-2">Vacuna a Pedir</th>
                    <th className="px-2.5 py-2">Dosis / Esquema</th>
                    <th className="px-2.5 py-2 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredOrderItems.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
                        No hay dosis próximas que coincidan con los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    filteredOrderItems.map((it, idx) => {
                      const badgeClass =
                        it.dias <= 7
                          ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                          : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30';
                      const plazoTxt = it.dias === 0 ? 'HOY' : `En ${it.dias} d`;
                      return (
                        <tr
                          key={`${it.workerId}-${it.vacuna}-${it.dosis}-${idx}`}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-2.5 py-2 font-mono font-semibold whitespace-nowrap">
                            {it.fechaStr}
                          </td>
                          <td className="px-2.5 py-2 text-center whitespace-nowrap">
                            <span
                              className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass}`}
                            >
                              {plazoTxt}
                            </span>
                          </td>
                          <td className="px-2.5 py-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {it.empresa}
                          </td>
                          <td className="px-2.5 py-2 font-semibold">{it.nombre}</td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">{it.cedula}</td>
                          <td className="px-2.5 py-2 text-[11px]">{it.cargo}</td>
                          <td className="px-2.5 py-2 text-[11px]">{it.area}</td>
                          <td className="px-2.5 py-2 font-bold text-emerald-600 dark:text-emerald-400">
                            {it.vacuna}
                          </td>
                          <td className="px-2.5 py-2 text-[11px]">{it.dosis}</td>
                          <td className="px-2.5 py-2 text-center whitespace-nowrap">
                            {canEdit ? (
                              <div className="inline-flex items-center gap-1">
                                {it.vacKey && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuickEditTarget({
                                        workerId: it.workerId,
                                        vacKey: it.vacKey!,
                                        prefillTodayDoseIdx: it.doseIdx ?? 0,
                                      })
                                    }
                                    className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition"
                                    title="Registrar esta dosis con fecha de hoy"
                                  >
                                    <Zap className="w-3 h-3" />
                                    Registrar hoy
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditWorkerModal(it.workerId)}
                                  className="cursor-pointer px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-[11px] font-medium transition"
                                >
                                  Editar
                                </button>
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400">Lectura</span>
                            )}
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

        {/* TAB 2: ALERTAS VENCIDAS / SIN ESQUEMA */}
        {activeSubTab === 'vencidas' && (
          <div className="p-3 space-y-3">
            {/* Separación clara: Obligatorias / Atrasadas vs Recomendaciones (Refuerzos) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOverduePriorityFilter('ALL')}
                className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  overduePriorityFilter === 'ALL'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                }`}
              >
                Todas ({overduePriorityCounts.all})
              </button>
              <button
                type="button"
                onClick={() => setOverduePriorityFilter('REQUIRED')}
                className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  overduePriorityFilter === 'REQUIRED'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60 hover:bg-rose-100'
                }`}
              >
                Obligatorias / Atrasadas ({overduePriorityCounts.required})
              </button>
              <button
                type="button"
                onClick={() => setOverduePriorityFilter('BOOSTERS')}
                className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  overduePriorityFilter === 'BOOSTERS'
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/60 hover:bg-teal-100'
                }`}
              >
                Recomendaciones / Refuerzos ({overduePriorityCounts.boosters})
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={overdueSearch}
                  onChange={(e) => setOverdueSearch(e.target.value)}
                  placeholder="Buscar trabajador o área..."
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 w-60 max-w-full"
                />
                <select
                  value={overdueTypeFilter}
                  onChange={(e) => setOverdueTypeFilter(e.target.value)}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                >
                  <option value="ALL">Todas las alertas (Vencidas + Sin 1ra dosis)</option>
                  <option value="VENCIDA">Solo Dosis Programadas Vencidas</option>
                  <option value="SIN_INICIAR">Solo Sin 1ra Dosis Registrada</option>
                </select>
                <select
                  value={overdueVacFilter}
                  onChange={(e) => setOverdueVacFilter(e.target.value)}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                >
                  <option value="ALL">Todas las vacunas</option>
                  {alertVaccines.map((v) => (
                    <option key={v.key} value={v.name}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyOverdueTSV()}
                className="cursor-pointer px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition"
              >
                📋 Copiar Vencidas TSV
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[500px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2">Estado</th>
                    <th className="px-2.5 py-2">Fecha Vencida</th>
                    <th className="px-2.5 py-2">Empresa</th>
                    <th className="px-2.5 py-2">Apellidos y Nombres</th>
                    <th className="px-2.5 py-2">Cédula</th>
                    <th className="px-2.5 py-2">Área</th>
                    <th className="px-2.5 py-2">Vacuna</th>
                    <th className="px-2.5 py-2">Dosis Pendiente</th>
                    <th className="px-2.5 py-2 text-center">Registrar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredOverdueItems.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-3 py-6 text-center text-slate-500">
                        Sin registros pendientes bajo este filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredOverdueItems.slice(0, 250).map((it, idx) => {
                      const isVenc = it.tipo === 'VENCIDA';
                      return (
                        <tr
                          key={`${it.workerId}-${it.vacuna}-${it.tipo}-${idx}`}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            {it.isBooster ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30">
                                REFUERZO · NO URGENTE
                              </span>
                            ) : isVenc ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-500 border border-rose-500/30">
                                VENCIDA ({Math.abs(it.dias || 0)}d)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/20 text-slate-500 dark:text-slate-400 border border-slate-500/30">
                                SIN 1RA DOSIS
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">{it.fechaStr}</td>
                          <td className="px-2.5 py-2 text-[11px]">{it.empresa}</td>
                          <td className="px-2.5 py-2 font-semibold">{it.nombre}</td>
                          <td className="px-2.5 py-2 font-mono text-[11px]">{it.cedula}</td>
                          <td className="px-2.5 py-2 text-[11px]">{it.area}</td>
                          <td className="px-2.5 py-2 font-semibold">{it.vacuna}</td>
                          <td className="px-2.5 py-2 text-[11px]">{it.dosis}</td>
                          <td className="px-2.5 py-2 text-center whitespace-nowrap">
                            {canEdit ? (
                              <div className="inline-flex items-center gap-1">
                                {it.vacKey && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuickEditTarget({
                                        workerId: it.workerId,
                                        vacKey: it.vacKey!,
                                        prefillTodayDoseIdx: it.doseIdx ?? 0,
                                      })
                                    }
                                    className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition"
                                    title="Abrir esta vacuna con fecha de hoy prellenada"
                                  >
                                    <Zap className="w-3 h-3" />
                                    Registrar hoy
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditWorkerModal(it.workerId)}
                                  className="cursor-pointer px-2 py-1 rounded bg-blue-600/20 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-[11px] font-medium transition"
                                >
                                  Actualizar
                                </button>
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400">Lectura</span>
                            )}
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

        {/* TAB 3: MATRIZ COMPLETA / CARNETS DEL PERSONAL */}
        {activeSubTab === 'directorio' && (
          <div className="p-3 space-y-3">
            {/* Filtros rápidos de estado del esquema en un clic */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: 'Todos', count: dirProgressCounts.all, activeCls: 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white' },
                    { id: 'COMPLETE', label: 'Esquema completo', count: dirProgressCounts.complete, activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                    { id: 'PENDING', label: 'Con pendientes', count: dirProgressCounts.pending, activeCls: 'bg-amber-500 text-white border-amber-500' },
                    { id: 'OVERDUE', label: 'Atrasados', count: dirProgressCounts.overdue, activeCls: 'bg-rose-600 text-white border-rose-600' },
                    { id: 'UNSTARTED', label: 'Sin iniciar', count: dirProgressCounts.unstarted, activeCls: 'bg-slate-600 text-white border-slate-600' },
                  ] as const
                ).map((chip) => {
                  const isActive = dirProgressFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setDirProgressFilter(chip.id)}
                      className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                        isActive
                          ? chip.activeCls
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {chip.label} ({chip.count})
                    </button>
                  );
                })}
              </div>

              {/* Selector Tabla / Carnets */}
              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setDirViewMode('table')}
                  className={`cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    dirViewMode === 'table'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  Tabla
                </button>
                <button
                  type="button"
                  onClick={() => setDirViewMode('cards')}
                  className={`cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    dirViewMode === 'cards'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Carnets
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="Buscar por nombre, cédula, cargo o área..."
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 w-64 max-w-full"
                />
                <select
                  value={dirStatusFilter}
                  onChange={(e) => setDirStatusFilter(e.target.value)}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                >
                  <option value="ACTIVOS">Activos (PECSAMBIENTE / PECSAGRO)</option>
                  <option value="RETIRADOS">Solo Retirados</option>
                  <option value="ALL">Todos (Activos + Retirados)</option>
                </select>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Mostrando {filteredDirectoryWorkers.length} de {workers.length} trabajadores
                {canEdit && (
                  <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-medium hidden sm:inline">
                    · Haz clic en cualquier vacuna para editarla rápido
                  </span>
                )}
              </span>
            </div>

            {dirViewMode === 'cards' ? (
              filteredDirectoryWorkers.length === 0 ? (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center text-xs text-slate-500 space-y-2">
                  <div>
                    No hay trabajadores que coincidan con los filtros seleccionados.
                  </div>
                  {canEdit && missingSharedWorkers.length > 0 && workers.length === 0 && (
                    <button
                      type="button"
                      onClick={handleImportFromSharedDirectory}
                      className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition"
                    >
                      <span>🔗 Alimentar desde Directorio ({missingSharedWorkers.length})</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[600px] overflow-y-auto pr-1">
                  {filteredDirectoryWorkers.map((w) => {
                    const isRetired = !w.activo || w.empresa === 'RETIRADOS';
                    const sum = workerSummariesMap.get(w.id);
                    const pct = sum?.pct ?? 0;
                    const barColor =
                      sum?.status === 'complete'
                        ? 'bg-emerald-500'
                        : sum?.status === 'overdue'
                          ? 'bg-rose-500'
                          : sum?.status === 'unstarted'
                            ? 'bg-slate-400'
                            : 'bg-amber-500';
                    const statusBadge =
                      sum?.status === 'complete'
                        ? { label: 'Al día', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' }
                        : sum?.status === 'overdue'
                          ? { label: 'Atrasado', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' }
                          : sum?.status === 'unstarted'
                            ? { label: 'Sin iniciar', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30' }
                            : { label: 'Próxima', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' };

                    return (
                      <div
                        key={w.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-sm flex flex-col gap-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                              {w.nombre}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {w.cedula ? `C.I. ${w.cedula}` : 'Sin cédula'} · {w.cargo || 'Sin cargo'}
                            </div>
                            {w.area && (
                              <div className="text-[10px] text-slate-400 truncate">{w.area}</div>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            {isRetired ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-600 dark:text-rose-300 font-bold">
                                RETIRADO
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-500/15 text-blue-600 dark:text-blue-400 font-bold">
                                {w.empresa}
                              </span>
                            )}
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${statusBadge.cls}`}>
                              {statusBadge.label}
                            </span>
                          </div>
                        </div>

                        {/* Barra de progreso del esquema */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              Esquema primario: {sum?.appliedPrimary ?? 0}/{sum?.totalPrimary ?? 0} dosis
                            </span>
                            <span className="font-extrabold tabular-nums text-slate-800 dark:text-slate-100">
                              {pct}%
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          {sum?.nextLabel && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              Próxima: <strong className="text-slate-700 dark:text-slate-200">{sum.nextLabel}</strong>
                              {sum.nextDate ? ` (${sum.nextDate})` : ''}
                            </div>
                          )}
                        </div>

                        {/* Mini chips clicables por vacuna */}
                        <div className="flex flex-wrap gap-1.5">
                          {directoryVaccines.map((vac) => {
                            const vSum = sum?.perVaccine.find((p) => p.vacKey === vac.key);
                            const chipCls =
                              vSum?.status === 'complete'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : vSum?.status === 'overdue'
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                  : vSum?.status === 'booster'
                                    ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30'
                                    : vSum?.status === 'upcoming'
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700';

                            return canEdit ? (
                              <button
                                key={vac.key}
                                type="button"
                                onClick={() => setQuickEditTarget({ workerId: w.id, vacKey: vac.key })}
                                title={`Clic para editar solo ${vac.name}`}
                                className={`cursor-pointer px-2 py-0.5 rounded-md border text-[10px] font-bold transition hover:ring-2 hover:ring-emerald-400/60 ${chipCls}`}
                              >
                                {vac.shortName || vac.name}
                                {vSum && vSum.totalPrimary > 0
                                  ? ` ${vSum.appliedPrimary}/${vSum.totalPrimary}`
                                  : ''}
                              </button>
                            ) : (
                              <span
                                key={vac.key}
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${chipCls}`}
                              >
                                {vac.shortName || vac.name}
                              </span>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDownloadWorkerVaccinationPdf(w)}
                              className="cursor-pointer px-2 py-1 rounded-lg bg-sky-600/15 text-sky-700 dark:text-sky-300 hover:bg-sky-600 hover:text-white text-[11px] font-semibold transition"
                              title="Descargar Ficha HCU. 083 en PDF"
                            >
                              📄 PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadWorkerVaccinationExcel(w)}
                              className="cursor-pointer px-2 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition"
                              title="Descargar Ficha HCU. 083 en Excel"
                            >
                              📊 Excel
                            </button>
                          </div>
                          {canEdit && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditWorkerModal(w.id)}
                                className="cursor-pointer px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition"
                              >
                                Ficha
                              </button>
                              {isRetired ? (
                                <button
                                  type="button"
                                  onClick={() => handleReactivateWorker(w)}
                                  className="cursor-pointer px-2 py-1 rounded-lg bg-blue-600/15 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-[11px] font-semibold transition"
                                >
                                  ↩
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleMoveWorkerToRetired(w)}
                                  className="cursor-pointer px-2 py-1 rounded-lg bg-rose-600/15 text-rose-500 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-[11px] font-semibold transition"
                                  title="Mover trabajador a hoja RETIRADOS"
                                >
                                  🚪
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[520px]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] sticky top-0 z-10">
                    <tr>
                      <th className="px-2.5 py-2">Empresa</th>
                      <th className="px-2.5 py-2">Apellidos y Nombres</th>
                      <th className="px-2.5 py-2">Cédula</th>
                      <th className="px-2.5 py-2">Cargo / Área</th>
                      <th className="px-2.5 py-2 min-w-[140px]">Esquema</th>
                      {directoryVaccines.map((vac) => (
                        <th key={vac.key} className="px-2.5 py-2 text-center whitespace-nowrap">
                          {vac.shortName || vac.name}
                        </th>
                      ))}
                      <th className="px-2.5 py-2 text-center">Gestión / Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredDirectoryWorkers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6 + directoryVaccines.length}
                          className="px-3 py-8 text-center text-slate-500 space-y-2"
                        >
                          <div>
                            No hay trabajadores que coincidan con este filtro. Los trabajadores nuevos solo se agregan desde el Directorio de Trabajadores; usa &laquo;Alimentar desde Directorio&raquo; para vincularlos aquí.
                          </div>
                          {canEdit && missingSharedWorkers.length > 0 && workers.length === 0 && (
                            <button
                              type="button"
                              onClick={handleImportFromSharedDirectory}
                              className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition"
                            >
                              <span>🔗 Alimentar desde Directorio ({missingSharedWorkers.length})</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredDirectoryWorkers.map((w) => {
                        const isRetired = !w.activo || w.empresa === 'RETIRADOS';
                        const sum = workerSummariesMap.get(w.id);
                        const pct = sum?.pct ?? 0;
                        const barColor =
                          sum?.status === 'complete'
                            ? 'bg-emerald-500'
                            : sum?.status === 'overdue'
                              ? 'bg-rose-500'
                              : sum?.status === 'unstarted'
                                ? 'bg-slate-400'
                                : 'bg-amber-500';
                        const statusTxt =
                          sum?.status === 'complete'
                            ? 'Al día'
                            : sum?.status === 'overdue'
                              ? 'Atrasado'
                              : sum?.status === 'unstarted'
                                ? 'Sin iniciar'
                                : 'Próxima';
                        const statusCls =
                          sum?.status === 'complete'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : sum?.status === 'overdue'
                              ? 'text-rose-600 dark:text-rose-400'
                              : sum?.status === 'unstarted'
                                ? 'text-slate-500 dark:text-slate-400'
                                : 'text-amber-600 dark:text-amber-400';

                        return (
                          <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-2.5 py-2">
                              {isRetired ? (
                                <div>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-500 dark:text-rose-400 font-semibold">
                                    RETIRADO
                                  </span>
                                  {w.fechaRetiro && (
                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                      {w.fechaRetiro}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-500/15 text-blue-600 dark:text-blue-400 font-semibold">
                                  {w.empresa}
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 font-semibold">{w.nombre}</td>
                            <td className="px-2.5 py-2 font-mono text-[11px]">{w.cedula}</td>
                            <td className="px-2.5 py-2 text-[11px]">
                              <div>{w.cargo}</div>
                              <div className="text-slate-400">{w.area}</div>
                            </td>
                            <td className="px-2.5 py-2">
                              <div className="flex items-center justify-between text-[10px] font-bold mb-1">
                                <span className={statusCls}>{statusTxt}</span>
                                <span className="tabular-nums text-slate-600 dark:text-slate-300">
                                  {pct}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${barColor}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              {sum?.nextLabel && (
                                <div
                                  className="text-[9px] text-slate-400 truncate max-w-[140px] mt-0.5"
                                  title={sum.nextLabel}
                                >
                                  Próx: {sum.nextLabel}
                                </div>
                              )}
                            </td>
                            {directoryVaccines.map((vac) => (
                              <td key={vac.key} className="px-2.5 py-2 text-center">
                                {canEdit ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuickEditTarget({ workerId: w.id, vacKey: vac.key })
                                    }
                                    className="cursor-pointer rounded hover:ring-2 hover:ring-emerald-400/70 transition p-0.5"
                                    title={`Clic para editar solo ${vac.name}`}
                                  >
                                    {renderVacBadge(getWorkerVaccineDoses(w, vac))}
                                  </button>
                                ) : (
                                  renderVacBadge(getWorkerVaccineDoses(w, vac))
                                )}
                              </td>
                            ))}
                            <td className="px-2.5 py-2 text-center">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadWorkerVaccinationPdf(w)}
                                  className="cursor-pointer px-2 py-1 rounded bg-sky-600/15 text-sky-700 dark:text-sky-300 hover:bg-sky-600 hover:text-white text-[11px] font-semibold transition whitespace-nowrap"
                                  title="Descargar Ficha HCU. 083 en PDF"
                                >
                                  📄 PDF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadWorkerVaccinationExcel(w)}
                                  className="cursor-pointer px-2 py-1 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition whitespace-nowrap"
                                  title="Descargar Ficha HCU. 083 en Excel"
                                >
                                  📊 Excel
                                </button>
                                {canEdit && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditWorkerModal(w.id)}
                                      className="cursor-pointer px-2 py-1 rounded bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition"
                                    >
                                      Ficha
                                    </button>
                                    {isRetired ? (
                                      <button
                                        type="button"
                                        onClick={() => handleReactivateWorker(w)}
                                        className="cursor-pointer px-2 py-1 rounded bg-blue-600/20 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-[11px] font-semibold transition"
                                        title={`Volver a personal activo (${w.empresaOrigen || 'PECSAMBIENTE'})`}
                                      >
                                        ↩ Reactivar
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveWorkerToRetired(w)}
                                        className="cursor-pointer px-2 py-1 rounded bg-rose-600/15 text-rose-500 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-[11px] font-semibold transition"
                                        title="Mover trabajador a hoja RETIRADOS"
                                      >
                                        🚪 Retirar
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: REGISTRO CONSOLIDADO DE LOTES, APLICADOR E INSTITUCIÓN */}
        {activeSubTab === 'lotes' && (
          <div className="p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={lotSearch}
                  onChange={(e) => setLotSearch(e.target.value)}
                  placeholder="Buscar por paciente, cédula, N° lote, aplicador o institución..."
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 w-72 max-w-full"
                />
                <select
                  value={lotVacFilter}
                  onChange={(e) => setLotVacFilter(e.target.value)}
                  className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                >
                  <option value="ALL">Todas las vacunas</option>
                  {activeScheme.map((v) => (
                    <option key={v.key} value={v.key}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {lotTraceabilityRows.length} dosis registradas
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[520px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2">Paciente</th>
                    <th className="px-2.5 py-2">Cédula</th>
                    <th className="px-2.5 py-2">Vacuna / Dosis</th>
                    <th className="px-2.5 py-2">Fecha Dosis</th>
                    <th className="px-2.5 py-2">N° Lote Colocado</th>
                    <th className="px-2.5 py-2">Persona que Colocó</th>
                    <th className="px-2.5 py-2">Institución Encargada</th>
                    <th className="px-2.5 py-2 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {lotTraceabilityRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-8 text-center text-slate-500">
                        Sin registros de dosis o lotes que coincidan con el filtro. Abre la Ficha de cualquier paciente para registrar lote, aplicador e institución debajo de la fecha de cada dosis.
                      </td>
                    </tr>
                  ) : (
                    lotTraceabilityRows.slice(0, 300).map((row, idx) => {
                      const workerObj = workers.find((w) => w.id === row.workerId);
                      return (
                        <tr
                          key={`${row.workerId}-${row.vacKey}-${row.doseLabel}-${idx}`}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-2.5 py-2 font-semibold">{row.nombre}</td>
                          <td className="px-2.5 py-2 font-mono text-[11px] tabular-nums">{row.cedula}</td>
                          <td className="px-2.5 py-2">
                            <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {row.vacName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.doseLabel}
                            </div>
                          </td>
                          <td className="px-2.5 py-2 font-mono tabular-nums whitespace-nowrap">
                            {row.fecha || '—'}
                          </td>
                          <td className="px-2.5 py-2 font-mono font-semibold text-slate-800 dark:text-slate-100">
                            {row.lote || '—'}
                          </td>
                          <td className="px-2.5 py-2">{row.aplicadoPor || '—'}</td>
                          <td className="px-2.5 py-2">{row.institucion || '—'}</td>
                          <td className="px-2.5 py-2 text-center">
                            <div className="inline-flex items-center gap-1">
                              {workerObj && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadWorkerVaccinationPdf(workerObj)}
                                    className="cursor-pointer px-2 py-1 rounded bg-sky-600/15 text-sky-700 dark:text-sky-300 hover:bg-sky-600 hover:text-white text-[11px] font-semibold transition"
                                    title="Descargar Ficha HCU. 083 en PDF"
                                  >
                                    PDF
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadWorkerVaccinationExcel(workerObj)}
                                    className="cursor-pointer px-2 py-1 rounded bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition"
                                    title="Descargar Ficha HCU. 083 en Excel"
                                  >
                                    Excel
                                  </button>
                                </>
                              )}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openEditWorkerModal(row.workerId)}
                                  className="cursor-pointer px-2 py-1 rounded bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition"
                                >
                                  Editar
                                </button>
                              )}
                            </div>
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

        {/* TAB 5: ESQUEMA Y CATÁLOGO DE VACUNAS */}
        {activeSubTab === 'esquema' && (
          <div className="p-3.5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Configuración de Vacunas y Esquema de Dosis
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Agrega nuevas vacunas, configura sus dosis, intervalos de autocálculo y fechas programadas fijas para todo el esquema.
                </p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestoreDefaultScheme}
                    className="cursor-pointer px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition"
                  >
                    🔄 Restaurar Esquema Base
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveSchemeDraft()}
                    className={`cursor-pointer px-3.5 py-1.5 rounded-lg font-bold text-white shadow-sm transition ${
                      schemeDirty
                        ? 'bg-emerald-600 hover:bg-emerald-500 ring-2 ring-emerald-400/40'
                        : 'bg-emerald-600 hover:bg-emerald-500'
                    }`}
                  >
                    💾 {schemeDirty ? 'Guardar Cambios del Esquema*' : 'Guardar Esquema'}
                  </button>
                </div>
              )}
            </div>

            {/* Formulario para agregar nueva vacuna */}
            {canEdit && (
              <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2.5">
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  ➕ Agregar Nueva Vacuna al Esquema
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold mb-1 text-slate-600 dark:text-slate-300">
                      Nombre de la Vacuna *
                    </label>
                    <input
                      type="text"
                      value={newVacName}
                      onChange={(e) => setNewVacName(e.target.value)}
                      placeholder="Ej. Antirrábica, Meningococo, Varicela..."
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold mb-1 text-slate-600 dark:text-slate-300">
                      Etiqueta Corta (Tabla)
                    </label>
                    <input
                      type="text"
                      value={newVacShortName}
                      onChange={(e) => setNewVacShortName(e.target.value)}
                      placeholder="Opcional"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold mb-1 text-slate-600 dark:text-slate-300">
                      N° Dosis
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={newVacDosesCount}
                      onChange={(e) => setNewVacDosesCount(parseInt(e.target.value, 10) || 1)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newVacIncludeInAlerts}
                        onChange={(e) => setNewVacIncludeInAlerts(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span>En alertas/pedidos</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleAddCustomVaccine}
                      className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold shrink-0 transition"
                    >
                      + Agregar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tarjetas de vacunas y dosis */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {schemeDraft.map((vac, vIdx) => (
                <div
                  key={vac.key}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={vac.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSchemeDraft((prev) =>
                            prev.map((item, i) => (i === vIdx ? { ...item, name: val } : item))
                          );
                          setSchemeDirty(true);
                        }}
                        className="font-bold text-slate-900 dark:text-white bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs min-w-[160px] flex-1"
                      />
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={vac.shortName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSchemeDraft((prev) =>
                            prev.map((item, i) => (i === vIdx ? { ...item, shortName: val } : item))
                          );
                          setSchemeDirty(true);
                        }}
                        title="Nombre corto para columnas"
                        className="text-[11px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 w-28"
                      />
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={vac.includeInAlerts}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSchemeDraft((prev) =>
                              prev.map((item, i) =>
                                i === vIdx ? { ...item, includeInAlerts: checked } : item
                              )
                            );
                            setSchemeDirty(true);
                          }}
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span>Alertas</span>
                      </label>
                      {!vac.isBuiltIn ? (
                        canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setSchemeDraft((prev) => prev.filter((_, i) => i !== vIdx));
                              setSchemeDirty(true);
                            }}
                            className="cursor-pointer px-2 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-[10px] font-bold transition"
                          >
                            Quitar
                          </button>
                        )
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-400 font-semibold">
                          Base
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {vac.doses.map((dose, dIdx) => (
                      <div
                        key={`${vac.key}-dose-${dIdx}`}
                        className="grid grid-cols-12 gap-1.5 items-center bg-white dark:bg-slate-900 p-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800"
                      >
                        <div className="col-span-4">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={dose.label}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSchemeDraft((prev) =>
                                prev.map((item, i) =>
                                  i === vIdx
                                    ? {
                                        ...item,
                                        doses: item.doses.map((d, j) =>
                                          j === dIdx ? { ...d, label: val } : d
                                        ),
                                      }
                                    : item
                                )
                              );
                              setSchemeDirty(true);
                            }}
                            placeholder={`Dosis ${dIdx + 1}`}
                            className="w-full px-2 py-1 text-[11px] rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <div className="col-span-3 flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            disabled={!canEdit || dIdx === 0}
                            value={dIdx === 0 ? 0 : dose.offsetAmount}
                            onChange={(e) => {
                              const num = Math.max(0, parseInt(e.target.value, 10) || 0);
                              setSchemeDraft((prev) =>
                                prev.map((item, i) =>
                                  i === vIdx
                                    ? {
                                        ...item,
                                        doses: item.doses.map((d, j) =>
                                          j === dIdx ? { ...d, offsetAmount: num } : d
                                        ),
                                      }
                                    : item
                                )
                              );
                              setSchemeDirty(true);
                            }}
                            title="Intervalo desde dosis anterior"
                            className="w-12 px-1.5 py-1 text-[11px] rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-50"
                          />
                          <select
                            disabled={!canEdit || dIdx === 0}
                            value={dose.offsetUnit}
                            onChange={(e) => {
                              const unit = e.target.value as VaccineDoseConfig['offsetUnit'];
                              setSchemeDraft((prev) =>
                                prev.map((item, i) =>
                                  i === vIdx
                                    ? {
                                        ...item,
                                        doses: item.doses.map((d, j) =>
                                          j === dIdx ? { ...d, offsetUnit: unit } : d
                                        ),
                                      }
                                    : item
                                )
                              );
                              setSchemeDirty(true);
                            }}
                            className="flex-1 min-w-0 px-1 py-1 text-[10px] rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 disabled:opacity-50"
                          >
                            <option value="days">días</option>
                            <option value="months">meses</option>
                            <option value="years">años</option>
                          </select>
                        </div>
                        <div className="col-span-4 flex items-center gap-1">
                          <input
                            type="date"
                            disabled={!canEdit}
                            value={dose.fixedDate || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSchemeDraft((prev) =>
                                prev.map((item, i) =>
                                  i === vIdx
                                    ? {
                                        ...item,
                                        doses: item.doses.map((d, j) =>
                                          j === dIdx ? { ...d, fixedDate: val } : d
                                        ),
                                      }
                                    : item
                                )
                              );
                              setSchemeDirty(true);
                            }}
                            title="Fecha programada fija en el esquema (opcional)"
                            className="w-full px-1.5 py-1 text-[11px] rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <div className="col-span-1 text-right">
                          {canEdit && vac.doses.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setSchemeDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === vIdx
                                      ? { ...item, doses: item.doses.filter((_, j) => j !== dIdx) }
                                      : item
                                  )
                                );
                                setSchemeDirty(true);
                              }}
                              title="Quitar dosis"
                              className="cursor-pointer text-rose-500 hover:text-rose-700 font-bold text-xs px-1"
                            >
                              ×
                            </button>
                          )}
                        </div>
                        <div className="col-span-12 flex items-center justify-between pt-0.5 border-t border-slate-100 dark:border-slate-800/80">
                          <label
                            className={`inline-flex items-center gap-1.5 text-[10px] font-semibold select-none ${
                              dose.isBooster ?? isBoosterDoseLabel(dose.label)
                                ? 'text-teal-700 dark:text-teal-300'
                                : 'text-slate-500 dark:text-slate-400'
                            } ${canEdit ? 'cursor-pointer' : 'opacity-70'}`}
                            title="Si se marca como refuerzo, aparecerá en notificaciones solo como recomendación no urgente"
                          >
                            <input
                              type="checkbox"
                              disabled={!canEdit}
                              checked={dose.isBooster ?? isBoosterDoseLabel(dose.label)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setSchemeDraft((prev) =>
                                  prev.map((item, i) =>
                                    i === vIdx
                                      ? {
                                          ...item,
                                          doses: item.doses.map((d, j) =>
                                            j === dIdx ? { ...d, isBooster: checked } : d
                                          ),
                                        }
                                      : item
                                  )
                                );
                                setSchemeDirty(true);
                              }}
                              className="w-3 h-3 rounded accent-teal-600"
                            />
                            <span>Refuerzo (notificación no urgente / recomendación)</span>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>

                  {canEdit && (
                    <div className="flex justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSchemeDraft((prev) =>
                            prev.map((item, i) =>
                              i === vIdx
                                ? {
                                    ...item,
                                    doses: [
                                      ...item.doses,
                                      {
                                        label: `Dosis ${item.doses.length + 1}`,
                                        offsetAmount: 1,
                                        offsetUnit: 'years',
                                        fixedDate: '',
                                      },
                                    ],
                                  }
                                : item
                            )
                          );
                          setSchemeDirty(true);
                        }}
                        className="cursor-pointer px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold transition"
                      >
                        + Agregar Dosis
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ESTADÍSTICAS AL FINAL: 4 KPIs + GRÁFICOS INTERACTIVOS */}
      <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Estadísticas de Inmunizaciones
        </div>

        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Trabajadores Activos
              </span>
              <span className="text-base">👷</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900 dark:text-white">
                {analysis.activeWorkers.length}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {analysis.retiredCount} retirados excluidos
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-amber-500/40 rounded-xl p-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Dosis a Pedir (Ventana)
              </span>
              <span className="text-base">📦</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                {analysis.upcomingItems.length}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                en {analysis.uniqueUpcomingWorkers} trabajadores
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-rose-500/40 rounded-xl p-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-rose-600 dark:text-rose-400">
                Dosis Vencidas / Sin 1ra
              </span>
              <span className="text-base">⚠️</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-rose-600 dark:text-rose-400">
                {analysis.overdueItems.length}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {analysis.uniqueOverdueWorkers} trabajadores con pendientes
              </span>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-emerald-500/40 rounded-xl p-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Cumplimiento Vigente
              </span>
              <span className="text-base">🛡️</span>
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {analysis.compliancePct}%
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {alertVaccines.length} vacunas clave
              </span>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Demanda por Vacuna (Próxima Ventana vs Vencidas)
              </h3>
            </div>
            <div className="h-56">
              <canvas ref={vaccineCanvasRef} />
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Distribución por Área / Frente Operativo (Top 10 Áreas)
              </h3>
            </div>
            <div className="h-56">
              <canvas ref={areaCanvasRef} />
            </div>
          </div>
        </section>
      </div>

      {/* MODAL DE EDICIÓN / REGISTRO DE VACUNAS */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 sticky top-0 bg-white dark:bg-slate-900 z-10">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ficha de Vacunación: {formState.nombre}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Debajo de la fecha de cada dosis puedes desplegar la pestaña para registrar N° de lote, aplicador e institución encargada.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(() => {
                  const buildPreviewRec = (): VaccineWorkerRecord => {
                    const isRet = formState.empresa === 'RETIRADOS';
                    let previewRec: VaccineWorkerRecord = {
                      id: formState.id || `W-PDF`,
                      empresa: formState.empresa,
                      empresaOrigen:
                        !isRet
                          ? formState.empresa
                          : editingWorkerSnapshot?.empresaOrigen || 'PECSAMBIENTE',
                      activo: !isRet,
                      fechaRetiro: formState.fechaRetiro || '',
                      nombre: formState.nombre.trim().toUpperCase(),
                      cedula: formState.cedula.trim(),
                      cargo: formState.cargo.trim().toUpperCase(),
                      area: formState.area.trim().toUpperCase(),
                      estadoDoc: isRet
                        ? `RETIRADO (${formState.fechaRetiro || ''})`
                        : 'EN ESQUEMA',
                      hep: editingWorkerSnapshot?.hep || ['', '', '', '', '', ''],
                      tet: editingWorkerSnapshot?.tet || ['', '', '', '', '', '', ''],
                      tif: editingWorkerSnapshot?.tif || ['', ''],
                      fa: editingWorkerSnapshot?.fa || ['', ''],
                      cov: editingWorkerSnapshot?.cov || ['', '', '', ''],
                      inf: editingWorkerSnapshot?.inf || '',
                      sar: editingWorkerSnapshot?.sar || '',
                      customVaccines: editingWorkerSnapshot?.customVaccines || {},
                      doseDetails: editingWorkerSnapshot?.doseDetails || {},
                      extraCols: editingWorkerSnapshot?.extraCols || {},
                    };
                    activeScheme.forEach((vac) => {
                      previewRec = setWorkerVaccineDoses(
                        previewRec,
                        vac.key,
                        formState.dosesByVac[vac.key] || []
                      );
                      previewRec = setWorkerVaccineDoseDetails(
                        previewRec,
                        vac.key,
                        formState.doseDetailsByVac[vac.key] || []
                      );
                    });
                    return previewRec;
                  };
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleDownloadWorkerVaccinationPdf(buildPreviewRec())}
                        className="cursor-pointer px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition whitespace-nowrap"
                        title="Descargar Ficha HCU. 083 / 2019 en PDF"
                      >
                        📄 Descargar PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadWorkerVaccinationExcel(buildPreviewRec())}
                        className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition whitespace-nowrap"
                        title="Descargar Ficha HCU. 083 / 2019 en Excel"
                      >
                        📊 Descargar Excel
                      </button>
                    </>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveWorkerForm} className="p-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    Empresa / Estado
                  </label>
                  <select
                    value={formState.empresa}
                    onChange={(e) => {
                      const emp = e.target.value;
                      setFormState((p) => ({
                        ...p,
                        empresa: emp,
                        fechaRetiro:
                          emp === 'RETIRADOS' && !p.fechaRetiro
                            ? formatDateISO(getTodayLocal())
                            : p.fechaRetiro,
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  >
                    {companyFilterOptions.map((c) => (
                      <option key={c} value={c}>
                        {c} (Activo)
                      </option>
                    ))}
                    <option value="RETIRADOS">RETIRADOS (Inactivo)</option>
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">
                    Apellidos y Nombres *
                  </label>
                  <AutocompleteInput
                    value={formState.nombre}
                    onValueChange={handleModalNameChange}
                    suggestions={workerNameSuggestions}
                    required
                    placeholder="APELLIDOS Y NOMBRES"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    N° Cédula <span className="text-[10px] font-normal text-slate-500">(10 dígitos sin -)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="\d{10}"
                    value={formState.cedula}
                    onChange={(e) => {
                      const val = sanitizeCedulaDigits(e.target.value);
                      const matched = !formState.id
                        ? sharedWorkers.find(
                            (sw) => normalizeCedulaInput(sw.workerId) === val && val.length === 10
                          )
                        : undefined;
                      if (matched) {
                        setFormState((p) => ({
                          ...p,
                          cedula: val,
                          nombre: p.nombre || (matched.workerName || '').toUpperCase(),
                          cargo: p.cargo || (matched.workerRole || '').toUpperCase(),
                          area: p.area || getWorkAreaLabel(matched).toUpperCase(),
                        }));
                      } else {
                        setFormState((p) => ({ ...p, cedula: val }));
                      }
                    }}
                    placeholder="Ej. 1723456789"
                    title="10 dígitos numéricos sin guiones (-)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">Cargo</label>
                  <AutocompleteInput
                    value={formState.cargo}
                    onValueChange={(val) => setFormState((p) => ({ ...p, cargo: val }))}
                    suggestions={cargoSuggestions}
                    onRemoveSuggestion={(phrase) =>
                      setFieldHistory(removeFieldPhrase('imm.cargo', phrase))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 uppercase"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">
                    Área de Trabajo
                  </label>
                  <AutocompleteInput
                    value={formState.area}
                    onValueChange={(val) => setFormState((p) => ({ ...p, area: val }))}
                    suggestions={areaSuggestions}
                    onRemoveSuggestion={(phrase) =>
                      setFieldHistory(removeFieldPhrase('imm.area', phrase))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 uppercase"
                  />
                </div>

                {formState.empresa === 'RETIRADOS' && (
                  <div>
                    <label className="block text-[11px] font-semibold mb-1 text-rose-500">
                      Fecha / Nota Retiro
                    </label>
                    <input
                      type="text"
                      value={formState.fechaRetiro}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, fechaRetiro: e.target.value }))
                      }
                      placeholder="YYYY-MM-DD"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/40"
                    />
                  </div>
                )}

                <div className="lg:col-span-3 flex flex-wrap items-end gap-2">
                  <button
                    type="button"
                    onClick={handleAutoCalculateProtocolDates}
                    className="cursor-pointer px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/40 hover:bg-blue-600/30 font-semibold transition"
                  >
                    ⚡ Autocalcular fechas futuras
                  </button>
                  <button
                    type="button"
                    onClick={handleApplySchemeFixedDates}
                    className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 hover:bg-emerald-600/30 font-semibold transition"
                  >
                    📅 Aplicar fechas del esquema
                  </button>
                </div>
              </div>

              {/* PESTAÑAS INTERNAS DE LA FICHA */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setModalSubTab('dosis')}
                    className={`cursor-pointer px-3 py-1.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                      modalSubTab === 'dosis'
                        ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    💉 Ficha de Dosis y Detalles
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalSubTab('lotes')}
                    className={`cursor-pointer px-3 py-1.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                      modalSubTab === 'lotes'
                        ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    🏷️ Resumen de Lotes, Responsable e Institución
                  </button>
                </div>

                {modalSubTab === 'lotes' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={modalLotOnlyWithDate}
                      onChange={(e) => setModalLotOnlyWithDate(e.target.checked)}
                      className="rounded border-slate-300 text-sky-600"
                    />
                    <span>Mostrar solo dosis con fecha o detalle</span>
                  </label>
                )}
              </div>

              {/* PESTAÑA A: BLOQUES DINÁMICOS DE VACUNAS CON FORMATO DE COLORES POR ESTADO */}
              {modalSubTab === 'dosis' && (() => {
                const todayLocal = getTodayLocal();
                const getDoseStatus = (raw?: string): 'applied' | 'scheduled' | 'missing' => {
                  const d = parseSmartDate(raw);
                  if (!d) return 'missing';
                  return d > todayLocal ? 'scheduled' : 'applied';
                };

                const schemeBreakdowns = activeScheme.map((vac) => {
                  const arr = formState.dosesByVac[vac.key] || vac.doses.map(() => '');
                  let appliedCount = 0;
                  let scheduledCount = 0;
                  let missingCount = 0;
                  const statuses = vac.doses.map((_, dIdx) => {
                    const st = getDoseStatus(arr[dIdx]);
                    if (st === 'applied') appliedCount += 1;
                    else if (st === 'scheduled') scheduledCount += 1;
                    else missingCount += 1;
                    return st;
                  });
                  return { vac, arr, statuses, appliedCount, scheduledCount, missingCount };
                });

                const totals = schemeBreakdowns.reduce(
                  (acc, item) => ({
                    applied: acc.applied + item.appliedCount,
                    scheduled: acc.scheduled + item.scheduledCount,
                    missing: acc.missing + item.missingCount,
                  }),
                  { applied: 0, scheduled: 0, missing: 0 }
                );

                const modalEstadoLabel =
                  formState.empresa === 'RETIRADOS' ? 'RETIRADO' : 'EN ESQUEMA';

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
                      <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200">
                        Estado: {modalEstadoLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {schemeBreakdowns.map(({ vac, arr, statuses, appliedCount, scheduledCount, missingCount }) => {
                        const detArr = formState.doseDetailsByVac[vac.key] || [];
                        const isComplete = missingCount === 0 && appliedCount > 0;
                        const noneStarted = appliedCount === 0 && scheduledCount === 0;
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
                                {appliedCount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300">
                                    {appliedCount} aplicada{appliedCount !== 1 ? 's' : ''}
                                  </span>
                                )}
                                {scheduledCount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
                                    {scheduledCount} próx.
                                  </span>
                                )}
                                {missingCount > 0 ? (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300">
                                    {missingCount} falta{missingCount !== 1 ? 'n' : ''}
                                  </span>
                                ) : isComplete ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                    Esquema completo
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              {vac.doses.map((doseCfg, dIdx) => {
                                const doseKey = `${vac.key}__${dIdx}`;
                                const status = statuses[dIdx];
                                const det = detArr[dIdx] || {};
                                const hasDet = Boolean(
                                  det.lote || det.aplicadoPor || det.institucion
                                );
                                const isOpen = Boolean(expandedDoseKeys[doseKey]);
                                const updateDetail = (
                                  field: keyof VaccineDoseDetail,
                                  value: string
                                ) => {
                                  setFormState((p) => {
                                    const currDets = [
                                      ...(p.doseDetailsByVac[vac.key] || []),
                                    ];
                                    while (currDets.length <= dIdx) {
                                      currDets.push({
                                        lote: '',
                                        aplicadoPor: '',
                                        institucion: '',
                                      });
                                    }
                                    currDets[dIdx] = {
                                      ...currDets[dIdx],
                                      [field]: value,
                                    };
                                    return {
                                      ...p,
                                      doseDetailsByVac: {
                                        ...p.doseDetailsByVac,
                                        [vac.key]: currDets,
                                      },
                                    };
                                  });
                                };

                                const rowClasses =
                                  status === 'applied'
                                    ? 'bg-emerald-100/70 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/60'
                                    : status === 'scheduled'
                                      ? 'bg-amber-100/75 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60'
                                      : 'bg-white/75 dark:bg-slate-900/60 text-rose-700 dark:text-rose-300 border border-dashed border-rose-300/80 dark:border-rose-800/70';

                                const inputClasses =
                                  status === 'applied'
                                    ? 'bg-white/85 dark:bg-slate-900/70 border-emerald-300/80 dark:border-emerald-700/70 text-emerald-900 dark:text-emerald-100 placeholder:text-emerald-500/70'
                                    : status === 'scheduled'
                                      ? 'bg-white/85 dark:bg-slate-900/70 border-amber-300/80 dark:border-amber-700/70 text-amber-900 dark:text-amber-100 placeholder:text-amber-500/70'
                                      : 'bg-rose-50/40 dark:bg-slate-900/80 border-rose-300/70 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 placeholder:text-rose-400/90';

                                return (
                                  <div
                                    key={`${vac.key}-${dIdx}`}
                                    className={`rounded-lg p-2 space-y-1.5 transition-colors ${rowClasses}`}
                                  >
                                    <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold min-w-0 truncate">
                                        {status === 'applied' ? (
                                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                        ) : status === 'scheduled' ? (
                                          <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                        ) : (
                                          <CircleDashed className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0" />
                                        )}
                                        <span className="truncate">
                                          {doseCfg.label}
                                          {doseCfg.fixedDate ? ` · Esq: ${doseCfg.fixedDate}` : ''}
                                        </span>
                                      </label>

                                      <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto">
                                        {status === 'scheduled' && (
                                          <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap">
                                            Próx:
                                          </span>
                                        )}
                                        <input
                                          type="text"
                                          value={arr[dIdx] || ''}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setFormState((p) => {
                                              const curr = [
                                                ...(p.dosesByVac[vac.key] || vac.doses.map(() => '')),
                                              ];
                                              while (curr.length <= dIdx) curr.push('');
                                              curr[dIdx] = val;
                                              return {
                                                ...p,
                                                dosesByVac: { ...p.dosesByVac, [vac.key]: curr },
                                              };
                                            });
                                          }}
                                          placeholder={
                                            status === 'missing'
                                              ? doseCfg.fixedDate || 'Falta (YYYY-MM-DD)'
                                              : doseCfg.fixedDate || 'YYYY-MM-DD'
                                          }
                                          className={`w-full sm:w-36 px-2 py-1 rounded border font-mono font-bold tabular-nums text-[11px] sm:text-right focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${inputClasses}`}
                                        />
                                      </div>
                                    </div>

                                    {/* Pestaña desplegable debajo de la fecha de la dosis */}
                                    <button
                                      type="button"
                                      data-collapsible-tab="true"
                                      onClick={() =>
                                        setExpandedDoseKeys((prev) => ({
                                          ...prev,
                                          [doseKey]: !prev[doseKey],
                                        }))
                                      }
                                      className={`collapsible-tab-trigger cursor-pointer w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded text-[10px] font-semibold border transition ${
                                        isOpen
                                          ? 'bg-white/90 dark:bg-slate-900 border-sky-400 text-sky-700 dark:text-sky-300'
                                          : hasDet
                                            ? 'collapsible-tab-collapsed bg-white/80 dark:bg-slate-900/70 border-emerald-300/90 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                                            : status === 'missing'
                                              ? 'collapsible-tab-collapsed bg-white/70 dark:bg-slate-900/60 border-rose-200/80 dark:border-rose-900/60 text-rose-600 dark:text-rose-300 hover:border-rose-400'
                                              : status === 'scheduled'
                                                ? 'collapsible-tab-collapsed bg-white/70 dark:bg-slate-900/60 border-amber-200/90 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 hover:border-amber-400'
                                                : 'collapsible-tab-collapsed bg-white/70 dark:bg-slate-900/60 border-emerald-200/90 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 hover:border-emerald-400'
                                      }`}
                                    >
                                      <span className="truncate">
                                        {hasDet
                                          ? `Lote: ${det.lote || 'S/N'}${det.institucion ? ` · ${det.institucion}` : ''}`
                                          : 'Lote · Aplicador · Institución'}
                                      </span>
                                      <span className="shrink-0 text-[10px]">
                                        {isOpen ? '▲ Ocultar' : '▼ Abrir'}
                                      </span>
                                    </button>

                                    <div
                                      className="collapsible-panel-shell"
                                      data-open={isOpen}
                                      aria-hidden={!isOpen}
                                    >
                                      <div className="collapsible-panel-inner">
                                        <div
                                          className={`pt-1.5 space-y-1.5 border-t ${
                                            status === 'applied'
                                              ? 'border-emerald-200/80 dark:border-emerald-800/60'
                                              : status === 'scheduled'
                                                ? 'border-amber-200/80 dark:border-amber-800/60'
                                                : 'border-rose-200/70 dark:border-rose-900/60'
                                          }`}
                                        >
                                          <div>
                                            <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                              N° de Lote colocado
                                            </label>
                                            <AutocompleteInput
                                              value={det.lote || ''}
                                              onValueChange={(v) => updateDetail('lote', v)}
                                              suggestions={loteSuggestions}
                                              onRemoveSuggestion={(phrase) =>
                                                setFieldHistory(removeFieldPhrase('imm.lote', phrase))
                                              }
                                              placeholder="Ej. LOT-2026-A1"
                                              className="w-full px-2 py-1 rounded bg-white/90 dark:bg-slate-900/75 border border-slate-300/90 dark:border-slate-700 text-[11px] font-mono uppercase text-slate-900 dark:text-slate-100"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                              Persona que lo colocó
                                            </label>
                                            <AutocompleteInput
                                              value={det.aplicadoPor || ''}
                                              onValueChange={(v) => updateDetail('aplicadoPor', v)}
                                              suggestions={aplicadorSuggestions}
                                              onRemoveSuggestion={(phrase) =>
                                                setFieldHistory(
                                                  removeFieldPhrase('imm.aplicadoPor', phrase)
                                                )
                                              }
                                              placeholder="Nombre del vacunador / médico"
                                              className="w-full px-2 py-1 rounded bg-white/90 dark:bg-slate-900/75 border border-slate-300/90 dark:border-slate-700 text-[11px] text-slate-900 dark:text-slate-100"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                                              Institución encargada
                                            </label>
                                            <AutocompleteInput
                                              value={det.institucion || ''}
                                              onValueChange={(v) => updateDetail('institucion', v)}
                                              suggestions={institucionSuggestions}
                                              onRemoveSuggestion={(phrase) =>
                                                setFieldHistory(
                                                  removeFieldPhrase('imm.institucion', phrase)
                                                )
                                              }
                                              placeholder="Ej. MSP / IESS / Dispensario"
                                              className="w-full px-2 py-1 rounded bg-white/90 dark:bg-slate-900/75 border border-slate-300/90 dark:border-slate-700 text-[11px] text-slate-900 dark:text-slate-100"
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    </div>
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
              })()}

              {/* PESTAÑA B: TABLA CONSOLIDADA DE LOTES, RESPONSABLES E INSTITUCIONES DEL PACIENTE */}
              {modalSubTab === 'lotes' && (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px]">
                      <tr>
                        <th className="px-2.5 py-2">Vacuna</th>
                        <th className="px-2.5 py-2">Dosis</th>
                        <th className="px-2.5 py-2">Fecha</th>
                        <th className="px-2.5 py-2">N° Lote Colocado</th>
                        <th className="px-2.5 py-2">Persona que lo Colocó</th>
                        <th className="px-2.5 py-2">Institución Encargada</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {(() => {
                        const rows: Array<{
                          vac: VaccineCatalogItem;
                          dIdx: number;
                          doseLabel: string;
                          fecha: string;
                          det: VaccineDoseDetail;
                        }> = [];
                        activeScheme.forEach((vac) => {
                          const arr = formState.dosesByVac[vac.key] || [];
                          const detArr = formState.doseDetailsByVac[vac.key] || [];
                          vac.doses.forEach((doseCfg, dIdx) => {
                            const fecha = String(arr[dIdx] || '').trim();
                            const det = detArr[dIdx] || {};
                            if (
                              modalLotOnlyWithDate &&
                              !fecha &&
                              !det.lote &&
                              !det.aplicadoPor &&
                              !det.institucion
                            ) {
                              return;
                            }
                            rows.push({
                              vac,
                              dIdx,
                              doseLabel: doseCfg.label,
                              fecha,
                              det,
                            });
                          });
                        });

                        if (rows.length === 0) {
                          return (
                            <tr>
                              <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                                No hay dosis con fecha registrada aún. Desmarca el filtro superior o registra una fecha en la pestaña anterior.
                              </td>
                            </tr>
                          );
                        }

                        return rows.map(({ vac, dIdx, doseLabel, fecha, det }) => {
                          const updateDetail = (
                            field: keyof VaccineDoseDetail,
                            value: string
                          ) => {
                            setFormState((p) => {
                              const currDets = [
                                ...(p.doseDetailsByVac[vac.key] || []),
                              ];
                              while (currDets.length <= dIdx) {
                                currDets.push({
                                  lote: '',
                                  aplicadoPor: '',
                                  institucion: '',
                                });
                              }
                              currDets[dIdx] = {
                                ...currDets[dIdx],
                                [field]: value,
                              };
                              return {
                                ...p,
                                doseDetailsByVac: {
                                  ...p.doseDetailsByVac,
                                  [vac.key]: currDets,
                                },
                              };
                            });
                          };

                          return (
                            <tr key={`lot-row-${vac.key}-${dIdx}`}>
                              <td className="px-2.5 py-2 font-semibold text-emerald-700 dark:text-emerald-400">
                                {vac.shortName || vac.name}
                              </td>
                              <td className="px-2.5 py-2 text-[11px]">{doseLabel}</td>
                              <td className="px-2.5 py-2 font-mono tabular-nums whitespace-nowrap">
                                {fecha || '—'}
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  value={det.lote || ''}
                                  onChange={(e) => updateDetail('lote', e.target.value)}
                                  placeholder="Lote"
                                  className="w-full min-w-[100px] px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-[11px] uppercase"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  value={det.aplicadoPor || ''}
                                  onChange={(e) => updateDetail('aplicadoPor', e.target.value)}
                                  placeholder="Responsable"
                                  className="w-full min-w-[130px] px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  value={det.institucion || ''}
                                  onChange={(e) => updateDetail('institucion', e.target.value)}
                                  placeholder="Institución"
                                  className="w-full min-w-[130px] px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]"
                                />
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  {editingWorkerSnapshot &&
                    (editingWorkerSnapshot.empresa === 'RETIRADOS' ||
                    !editingWorkerSnapshot.activo ? (
                      <button
                        type="button"
                        onClick={() => {
                          setModalOpen(false);
                          handleReactivateWorker(editingWorkerSnapshot);
                        }}
                        className="cursor-pointer px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/40 hover:bg-blue-600 hover:text-white font-semibold transition"
                      >
                        ↩ Reactivar en {editingWorkerSnapshot.empresaOrigen || 'PECSAMBIENTE'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setModalOpen(false);
                          handleMoveWorkerToRetired(editingWorkerSnapshot);
                        }}
                        className="cursor-pointer px-3 py-1.5 rounded-lg bg-rose-600/20 text-rose-600 dark:text-rose-400 border border-rose-500/40 hover:bg-rose-600 hover:text-white font-semibold transition"
                      >
                        🚪 Pasar a Retirados
                      </button>
                    ))}
                </div>

                <div className="flex gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="cursor-pointer px-3.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 font-medium"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="cursor-pointer px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shadow"
                  >
                    Guardar Cambios
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: JORNADA RÁPIDA MASIVA */}
      {quickBatchOpen && canEdit && (
        <ImmunizationQuickBatchModal
          activeWorkers={workers.filter((w) => w.activo && w.empresa !== 'RETIRADOS')}
          scheme={activeScheme}
          fieldHistory={fieldHistory}
          onApplyBatch={(updatedActiveWorkers, summaryText, recordedDetails) => {
            // Merge updated active workers back into the FULL list so retired workers are never dropped
            const updatedMap = new Map(updatedActiveWorkers.map((w) => [w.id, w]));
            const nextWorkers = workers.map((w) => updatedMap.get(w.id) || w);
            persistWorkers(nextWorkers);
            if (recordedDetails.length > 0) {
              setFieldHistory(recordFieldPhrases(recordedDetails));
            }
            setQuickBatchOpen(false);
            onNotify(summaryText, 'success');
          }}
          onClose={() => setQuickBatchOpen(false)}
        />
      )}

      {/* MODAL: EDICIÓN RÁPIDA DE UNA SOLA VACUNA */}
      {quickEditTarget &&
        canEdit &&
        (() => {
          const matchedWorker = workers.find((w) => w.id === quickEditTarget.workerId);
          const matchedVac = activeScheme.find((v) => v.key === quickEditTarget.vacKey);
          if (!matchedWorker || !matchedVac) return null;
          return (
            <ImmunizationQuickVaccineModal
              worker={matchedWorker}
              vaccine={matchedVac}
              prefillTodayDoseIdx={quickEditTarget.prefillTodayDoseIdx ?? null}
              fieldHistory={fieldHistory}
              onSave={(updatedWorker, recordedDetails) => {
                const nextWorkers = workers.map((w) =>
                  w.id === updatedWorker.id ? updatedWorker : w
                );
                persistWorkers(nextWorkers);
                if (recordedDetails.length > 0) {
                  setFieldHistory(recordFieldPhrases(recordedDetails));
                }
                setQuickEditTarget(null);
                onNotify(
                  `${matchedVac.name} actualizada para ${matchedWorker.nombre}.`,
                  'success'
                );
              }}
              onOpenFullCard={() => {
                const targetId = matchedWorker.id;
                setQuickEditTarget(null);
                openEditWorkerModal(targetId);
              }}
              onDownloadPdf={() => {
                void handleDownloadWorkerVaccinationPdf(matchedWorker);
              }}
              onDownloadExcel={() => {
                void handleDownloadWorkerVaccinationExcel(matchedWorker);
              }}
              onClose={() => setQuickEditTarget(null)}
            />
          );
        })()}
    </div>
  );
}
