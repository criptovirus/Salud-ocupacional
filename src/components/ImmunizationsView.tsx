import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import { X } from 'lucide-react';
import {
  getWorkAreaLabel,
  MONTHS,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import { normalizeVaccineWorker } from '../utils/clinicalCloudSync';
import { AutocompleteInput } from './AutocompleteInput';
import {
  loadFieldHistory,
  mergeUniquePhrases,
  recordFieldPhrases,
  removeFieldPhrase,
} from '../utils/fieldSuggestions';

Chart.register(...registerables);

export type { VaccineWorkerRecord };

const TEMPLATE_B64_KEY = 'pecs_ssa_dm16_template_b64_v2';
const TEMPLATE_META_KEY = 'pecs_ssa_dm16_template_meta_v2';

const LABELS = {
  fa: ['Dosis Única', 'Refuerzo (10 años)'],
  tif: ['Dosis Única', 'Refuerzo (3 años)'],
  hep: [
    '1ra Dosis',
    '2da Dosis (+1 mes)',
    '3ra Dosis (+6 meses)',
    'Refuerzo 1 (5 años)',
    'Refuerzo 2 (5 años)',
    'Refuerzo 3 (5 años)',
  ],
  tet: [
    '1ra Dosis',
    '2da Dosis (+1 mes)',
    '3ra Dosis (+6 meses)',
    '4ta Dosis (+1 año)',
    '5ta Dosis (+1 año)',
    'Refuerzo 1 (10 años)',
    'Refuerzo 2 (10 años)',
  ],
} as const;

const VAC_ORDER_NAMES = [
  'Hepatitis A y B',
  'Tétanos / Difteria',
  'Tifoidea',
  'Fiebre Amarilla',
] as const;

interface TemplateSheetMeta {
  startRow1Based: number;
  colOffset: number;
}

interface UpcomingVaccineItem {
  workerId: string;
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
  canEdit: boolean;
  isDark: boolean;
  onSaveWorkers: (nextWorkers: VaccineWorkerRecord[]) => Promise<void> | void;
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
  hep: string[];
  tet: string[];
  tif: string[];
  fa: string[];
}

function createEmptyWorkerForm(): WorkerFormState {
  return {
    id: '',
    empresa: 'PECSAMBIENTE',
    nombre: '',
    cedula: '',
    cargo: '',
    area: '',
    fechaRetiro: '',
    hep: ['', '', '', '', '', ''],
    tet: ['', '', '', '', '', '', ''],
    tif: ['', ''],
    fa: ['', ''],
  };
}

export function ImmunizationsView({
  workers,
  sharedWorkers,
  canEdit,
  isDark,
  onSaveWorkers,
  onSyncWorkerProfile,
  onBatchSyncWorkers,
  onRequestConfirm,
  onNotify,
}: ImmunizationsViewProps) {
  const [templateWorkbookBase64, setTemplateWorkbookBase64] = useState<string | null>(() =>
    loadInitialTemplate()
  );
  const [templateSheetMeta, setTemplateSheetMeta] = useState<Record<string, TemplateSheetMeta>>(
    () => loadInitialMeta()
  );

  const [windowDays, setWindowDays] = useState<number>(30);
  const [companyFilter, setCompanyFilter] = useState<string>('ACTIVOS');
  const [activeSubTab, setActiveSubTab] = useState<'pedido' | 'vencidas' | 'directorio'>('pedido');

  // Filtros de sub-pestañas
  const [orderSearch, setOrderSearch] = useState('');
  const [orderVacFilter, setOrderVacFilter] = useState('ALL');
  const [orderAreaFilter, setOrderAreaFilter] = useState('ALL');
  const [orderMonthFilter, setOrderMonthFilter] = useState('ALL');

  const [overdueSearch, setOverdueSearch] = useState('');
  const [overdueTypeFilter, setOverdueTypeFilter] = useState('ALL');
  const [overdueVacFilter, setOverdueVacFilter] = useState('ALL');

  const [dirSearch, setDirSearch] = useState('');
  const [dirStatusFilter, setDirStatusFilter] = useState('ACTIVOS');

  const [copyFeedbackVisible, setCopyFeedbackVisible] = useState(false);

  // Modal ficha trabajador
  const [modalOpen, setModalOpen] = useState(false);
  const [formState, setFormState] = useState<WorkerFormState>(() => createEmptyWorkerForm());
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

  // Lista de áreas activas
  const activeAreas = useMemo(() => {
    const set = new Set<string>();
    workers.forEach((w) => {
      if (w.activo && w.area) set.add(w.area);
    });
    return Array.from(set).sort();
  }, [workers]);

  // Motor principal de evaluación clínica
  const analysis = useMemo(() => {
    const today = getTodayLocal();
    const windowEnd = addDays(today, windowDays);

    const retiredCount = workers.filter((w) => !w.activo || w.empresa === 'RETIRADOS').length;
    const activeWorkers = workers.filter((w) => {
      if (!w.activo || w.empresa === 'RETIRADOS') return false;
      if (companyFilter === 'PECSAMBIENTE') return w.empresa === 'PECSAMBIENTE';
      if (companyFilter === 'PECSAGRO') return w.empresa === 'PECSAGRO';
      return true;
    });

    const upcomingItems: UpcomingVaccineItem[] = [];
    const overdueItems: OverdueVaccineItem[] = [];
    const totalEvaluatedSlots = activeWorkers.length * 4;
    let compliantSlots = 0;

    const vacTypes: Array<{
      key: 'hep' | 'tet' | 'tif' | 'fa';
      name: string;
      labels: readonly string[];
    }> = [
      { key: 'hep', name: 'Hepatitis A y B', labels: LABELS.hep },
      { key: 'tet', name: 'Tétanos / Difteria', labels: LABELS.tet },
      { key: 'tif', name: 'Tifoidea', labels: LABELS.tif },
      { key: 'fa', name: 'Fiebre Amarilla', labels: LABELS.fa },
    ];

    activeWorkers.forEach((w) => {
      vacTypes.forEach((vt) => {
        const arr = w[vt.key] || [];
        const parsed = arr.map((v) => parseSmartDate(v));
        const hasAnyEntry = arr.some((v) => v && String(v).trim() !== '');

        if (!hasAnyEntry) {
          overdueItems.push({
            workerId: w.id,
            tipo: 'SIN_INICIAR',
            fecha: null,
            fechaStr: 'Sin registro',
            dias: null,
            empresa: w.empresa,
            nombre: w.nombre,
            cedula: w.cedula,
            cargo: w.cargo,
            area: w.area,
            vacuna: vt.name,
            dosis: `${vt.labels[0]} (Iniciar esquema)`,
          });
          return;
        }

        let workerHasIssueInThisVac = false;

        for (let i = 0; i < arr.length; i++) {
          const d = parsed[i];
          if (!d) continue;

          const diffDays = Math.round((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
          if (d >= today && d <= windowEnd) {
            upcomingItems.push({
              workerId: w.id,
              fecha: d,
              fechaStr: formatDateISO(d),
              dias: diffDays,
              empresa: w.empresa,
              nombre: w.nombre,
              cedula: w.cedula,
              cargo: w.cargo,
              area: w.area,
              vacuna: vt.name,
              dosis: vt.labels[i] || '',
            });
            workerHasIssueInThisVac = true;
          } else if (d < today && i > 0) {
            const hasLater = arr.slice(i + 1).some((v) => v && String(v).trim() !== '');
            if (!hasLater) {
              overdueItems.push({
                workerId: w.id,
                tipo: 'VENCIDA',
                fecha: d,
                fechaStr: formatDateISO(d),
                dias: diffDays,
                empresa: w.empresa,
                nombre: w.nombre,
                cedula: w.cedula,
                cargo: w.cargo,
                area: w.area,
                vacuna: vt.name,
                dosis: vt.labels[i] || '',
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

    const countsByVac: Record<string, number> = {
      'Hepatitis A y B': upcomingItems.filter((x) => x.vacuna === 'Hepatitis A y B').length,
      'Tétanos / Difteria': upcomingItems.filter((x) => x.vacuna === 'Tétanos / Difteria').length,
      Tifoidea: upcomingItems.filter((x) => x.vacuna === 'Tifoidea').length,
      'Fiebre Amarilla': upcomingItems.filter((x) => x.vacuna === 'Fiebre Amarilla').length,
    };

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
  }, [workers, windowDays, companyFilter]);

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

  const filteredOverdueItems = useMemo(() => {
    const q = overdueSearch.trim().toLowerCase();
    return analysis.overdueItems.filter((it) => {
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
  }, [analysis.overdueItems, overdueSearch, overdueTypeFilter, overdueVacFilter]);

  const filteredDirectoryWorkers = useMemo(() => {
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

  // Gráficos Chart.js
  useEffect(() => {
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    if (vaccineCanvasRef.current) {
      if (vaccineChartRef.current) vaccineChartRef.current.destroy();
      const proxData = VAC_ORDER_NAMES.map((v) => analysis.countsByVac[v] || 0);
      const vencData = VAC_ORDER_NAMES.map(
        (v) =>
          analysis.overdueItems.filter((x) => x.vacuna === v && x.tipo === 'VENCIDA').length
      );

      vaccineChartRef.current = new Chart(vaccineCanvasRef.current, {
        type: 'bar',
        data: {
          labels: [...VAC_ORDER_NAMES],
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
  }, [analysis, isDark]);

  // Sugerencias autocompletables para modal
  const sharedWorkersMap = useMemo(() => {
    const map = new Map<string, { cedula: string; cargo: string; area: string }>();
    sharedWorkers.forEach((w) => {
      const key = (w.workerName || '').trim().toUpperCase();
      if (!key) return;
      map.set(key, {
        cedula: (w.workerId || '').trim(),
        cargo: (w.workerRole || '').trim().toUpperCase(),
        area: getWorkAreaLabel(w).toUpperCase(),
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
    const added: VaccineWorkerRecord[] = missingSharedWorkers.map((sw, idx) => ({
      id: `W-${Date.now()}-${idx}`,
      empresa: 'PECSAMBIENTE',
      empresaOrigen: 'PECSAMBIENTE',
      activo: true,
      fechaRetiro: '',
      nombre: (sw.workerName || '').trim().toUpperCase(),
      cedula: (sw.workerId || '').trim(),
      cargo: (sw.workerRole || '').trim().toUpperCase(),
      area: getWorkAreaLabel(sw).toUpperCase(),
      estadoDoc: 'EN ESQUEMA',
      fa: ['', ''],
      tif: ['', ''],
      hep: ['', '', '', '', '', ''],
      tet: ['', '', '', '', '', '', ''],
      cov: ['', '', '', ''],
      inf: '',
      sar: '',
      extraCols: {},
    }));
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
        fieldHistory['imm.area'] || [],
        workers.map((w) => w.area),
        sharedWorkers.map((w) => getWorkAreaLabel(w))
      ),
    [fieldHistory, workers, sharedWorkers]
  );

  // Mover trabajador entre activos y retirados
  const handleMoveWorkerToRetired = (w: VaccineWorkerRecord) => {
    onRequestConfirm(
      'Pasar trabajador a RETIRADOS',
      `¿Pasar a "${w.nombre}" a la hoja RETIRADOS? Dejará de contar en alertas activas y al exportar Excel aparecerá en la pestaña RETIRADOS.`,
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
        onNotify(`${w.nombre} fue trasladado a RETIRADOS.`, 'info');
      },
      'Pasar a Retirados'
    );
  };

  const handleReactivateWorker = (w: VaccineWorkerRecord, targetCompany?: string) => {
    const dest = targetCompany || w.empresaOrigen || 'PECSAMBIENTE';
    onRequestConfirm(
      'Reactivar trabajador',
      `¿Reactivar a "${w.nombre}" en ${dest}?`,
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
        onNotify(`${w.nombre} reactivado en ${dest}.`, 'success');
      },
      'Reactivar'
    );
  };

  // Exportar TSV
  const handleCopyOrderTSV = async () => {
    const clean = (s: string | number | null | undefined) =>
      String(s ?? '')
        .replace(/[\r\n\t]+/g, ' ')
        .trim();
    const header = [
      'Fecha Programada',
      'Días Restantes',
      'Empresa',
      'Apellidos y Nombres',
      'Cédula',
      'Cargo',
      'Área de Trabajo',
      'Vacuna a Solicitar',
      'Dosis / Esquema',
    ].join('\t');
    const rows = filteredOrderItems.map((it) =>
      [
        clean(it.fechaStr),
        it.dias,
        clean(it.empresa),
        clean(it.nombre),
        clean(it.cedula),
        clean(it.cargo),
        clean(it.area),
        clean(it.vacuna),
        clean(it.dosis),
      ].join('\t')
    );

    try {
      await navigator.clipboard.writeText([header, ...rows].join('\n'));
      setCopyFeedbackVisible(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopyFeedbackVisible(false), 4500);
      onNotify(`${filteredOrderItems.length} dosis próximas copiadas en TSV.`, 'success');
    } catch {
      onNotify('No se pudo acceder al portapapeles.', 'error');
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
      'Biológico',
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
    doc.text('ORDEN DE PEDIDO Y SEGUIMIENTO DE VACUNACIÓN (PECS-SSA-DM-16)', 14, 10);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `PECSAMBIENTE S.A. / PECSAGRO · Fecha de emisión: ${todayStr} · Ventana de proyección: ${windowDays} días`,
      14,
      16
    );

    const summaryRows: Array<[string, number]> = VAC_ORDER_NAMES.map((v) => [
      v,
      list.filter((x) => x.vacuna === v).length,
    ]);
    summaryRows.push(['TOTAL DOSIS A SOLICITAR', list.length]);

    autoTable(doc, {
      startY: 26,
      head: [['Biológico Requerido', 'Cantidad de Dosis']],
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
          'Biológico',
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

    doc.save(`Orden_Pedido_Vacunas_PECS-SSA-DM-16_${todayStr}.pdf`);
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
        a.download = `PECS-SSA-DM-16_Actualizado_${todayStr}.xlsx`;
        a.click();
        onNotify('Excel PECS-SSA-DM-16 exportado preservando estilos originales.', 'success');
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

    XLSX.writeFile(wb, `PECS-SSA-DM-16_Actualizado_${todayStr}.xlsx`);
    onNotify('Excel PECS-SSA-DM-16 exportado.', 'success');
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
      const targetSheets = ['PECSAMBIENTE', 'PECSAGRO', 'RETIRADOS'] as const;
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
            cedula: String(row[2 + off] || '').trim(),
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
            .filter((w) => w.activo && w.cedula && w.nombre)
            .map((w) => ({
              workerId: w.cedula,
              workerName: w.nombre,
              workerAge: '',
              workerRole: w.cargo,
              workArea: w.area,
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
        onNotify(
          `Matriz cargada exitosamente: ${imported.length} trabajadores importados y sincronizados.`,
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
        if (Array.isArray(parsed)) {
          const list = parsed.map((item, i) => normalizeVaccineWorker(item, i));
          persistWorkers(list);
          onNotify(`Respaldo JSON restaurado (${list.length} trabajadores).`, 'success');
        } else if (parsed && Array.isArray(parsed.workers)) {
          const list = parsed.workers.map((item: unknown, i: number) =>
            normalizeVaccineWorker(item, i)
          );
          persistWorkers(list);
          if (parsed.templateWorkbookBase64) {
            persistTemplate(parsed.templateWorkbookBase64, parsed.templateSheetMeta || {});
          }
          onNotify(`Respaldo JSON restaurado (${list.length} trabajadores).`, 'success');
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

  // Modal apertura / edición
  const openNewWorkerModal = () => {
    setEditingWorkerSnapshot(null);
    setFormState(createEmptyWorkerForm());
    setModalOpen(true);
  };

  const openEditWorkerModal = (workerId: string) => {
    const w = workers.find((x) => x.id === workerId);
    if (!w) return;
    setEditingWorkerSnapshot(w);
    setFormState({
      id: w.id,
      empresa: w.empresa,
      nombre: w.nombre,
      cedula: w.cedula,
      cargo: w.cargo,
      area: w.area,
      fechaRetiro: w.fechaRetiro || '',
      hep: [0, 1, 2, 3, 4, 5].map((i) => w.hep[i] || ''),
      tet: [0, 1, 2, 3, 4, 5, 6].map((i) => w.tet[i] || ''),
      tif: [0, 1].map((i) => w.tif[i] || ''),
      fa: [0, 1].map((i) => w.fa[i] || ''),
    });
    setModalOpen(true);
  };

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
      }));
    } else {
      setFormState((p) => ({ ...p, nombre: val }));
    }
  };

  const handleAutoCalculateProtocolDates = () => {
    setFormState((prev) => {
      const nextFa = [...prev.fa];
      const fa0 = parseSmartDate(nextFa[0]);
      if (fa0 && !nextFa[1]) nextFa[1] = formatDateISO(addYears(fa0, 10));

      const nextTif = [...prev.tif];
      const tif0 = parseSmartDate(nextTif[0]);
      if (tif0 && !nextTif[1]) nextTif[1] = formatDateISO(addYears(tif0, 3));

      const nextHep = [...prev.hep];
      const h0 = parseSmartDate(nextHep[0]);
      if (h0 && !nextHep[1]) nextHep[1] = formatDateISO(addMonths(h0, 1));
      const h1 = parseSmartDate(nextHep[1]);
      if (h1 && !nextHep[2]) nextHep[2] = formatDateISO(addMonths(h1, 5));
      const h2 = parseSmartDate(nextHep[2]);
      if (h2 && !nextHep[3]) nextHep[3] = formatDateISO(addYears(h2, 5));
      const h3 = parseSmartDate(nextHep[3]);
      if (h3 && !nextHep[4]) nextHep[4] = formatDateISO(addYears(h3, 5));
      const h4 = parseSmartDate(nextHep[4]);
      if (h4 && !nextHep[5]) nextHep[5] = formatDateISO(addYears(h4, 5));

      const nextTet = [...prev.tet];
      const t0 = parseSmartDate(nextTet[0]);
      if (t0 && !nextTet[1]) nextTet[1] = formatDateISO(addMonths(t0, 1));
      const t1 = parseSmartDate(nextTet[1]);
      if (t1 && !nextTet[2]) nextTet[2] = formatDateISO(addMonths(t1, 5));
      const t2 = parseSmartDate(nextTet[2]);
      if (t2 && !nextTet[3]) nextTet[3] = formatDateISO(addYears(t2, 1));
      const t3 = parseSmartDate(nextTet[3]);
      if (t3 && !nextTet[4]) nextTet[4] = formatDateISO(addYears(t3, 1));
      const t4 = parseSmartDate(nextTet[4]);
      if (t4 && !nextTet[5]) nextTet[5] = formatDateISO(addYears(t4, 10));
      const t5 = parseSmartDate(nextTet[5]);
      if (t5 && !nextTet[6]) nextTet[6] = formatDateISO(addYears(t5, 10));

      return { ...prev, fa: nextFa, tif: nextTif, hep: nextHep, tet: nextTet };
    });
    onNotify('Fechas futuras calculadas según esquema PECS-SSA-DM-16.', 'info');
  };

  const handleSaveWorkerForm = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = formState.nombre.trim().toUpperCase();
    if (!cleanName) {
      onNotify('Debe ingresar apellidos y nombres.', 'error');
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

    const payload: VaccineWorkerRecord = {
      id: formState.id || `W-${Date.now()}`,
      empresa: emp,
      empresaOrigen: origen,
      activo: !isRetired,
      fechaRetiro: fRet,
      nombre: cleanName,
      cedula: formState.cedula.trim(),
      cargo: cleanCargo,
      area: cleanArea,
      estadoDoc: isRetired ? `RETIRADO (${fRet})` : 'EN ESQUEMA',
      hep: formState.hep.map((v) => v.trim()),
      tet: formState.tet.map((v) => v.trim()),
      tif: formState.tif.map((v) => v.trim()),
      fa: formState.fa.map((v) => v.trim()),
      cov: editingWorkerSnapshot ? editingWorkerSnapshot.cov || ['', '', '', ''] : ['', '', '', ''],
      inf: editingWorkerSnapshot ? editingWorkerSnapshot.inf || '' : '',
      sar: editingWorkerSnapshot ? editingWorkerSnapshot.sar || '' : '',
      extraCols: editingWorkerSnapshot ? editingWorkerSnapshot.extraCols || {} : {},
    };

    const next = formState.id
      ? workers.map((x) => (x.id === formState.id ? payload : x))
      : [payload, ...workers];

    persistWorkers(next);
    if (onSyncWorkerProfile && payload.cedula) {
      void onSyncWorkerProfile({
        workerId: payload.cedula,
        workerName: cleanName,
        workerAge: '',
        workerRole: cleanCargo,
        workArea: cleanArea,
        updatedAt: new Date().toISOString(),
      });
    }
    setFieldHistory(
      recordFieldPhrases([
        { key: 'imm.cargo', value: cleanCargo },
        { key: 'imm.area', value: cleanArea },
      ])
    );
    setModalOpen(false);
    onNotify(
      formState.id
        ? `Ficha de vacunación de ${cleanName} actualizada.`
        : `Trabajador ${cleanName} agregado a la matriz.`,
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
                <h2 className="text-sm sm:text-base font-bold tracking-tight leading-none text-slate-900 dark:text-slate-100">
                  Control de Inmunizaciones SSO
                </h2>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-semibold">
                  PECS-SSA-DM-16
                </span>
                {templateWorkbookBase64 && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30 font-semibold"
                    title="Plantilla original de Excel guardada para preservar estilos y estructura"
                  >
                    📑 Plantilla Original Activa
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

                <button
                  type="button"
                  onClick={openNewWorkerModal}
                  className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition"
                >
                  <span>+ Trabajador / Dosis</span>
                </button>

                {missingSharedWorkers.length > 0 && (
                  <button
                    type="button"
                    onClick={handleImportFromSharedDirectory}
                    className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition"
                    title="Vincular trabajadores del Directorio General / Certificados que aún no están en Inmunizaciones"
                  >
                    <span>🔗 Traer Base ({missingSharedWorkers.length})</span>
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
              Alerta de Pedido de Biológicos:{' '}
            </span>
            <span className="text-slate-700 dark:text-slate-200">
              En los próximos <strong>{windowDays} días</strong> debes solicitar{' '}
              <strong>{analysis.upcomingItems.length} dosis</strong> para{' '}
              <strong>{analysis.uniqueUpcomingWorkers} trabajadores</strong>:{' '}
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {analysis.countsByVac['Hepatitis A y B']} Hepatitis A/B
              </span>
              ,{' '}
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {analysis.countsByVac['Tétanos / Difteria']} Tétanos/Difteria
              </span>
              ,{' '}
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {analysis.countsByVac['Tifoidea']} Tifoidea
              </span>{' '}
              y{' '}
              <span className="font-semibold text-purple-600 dark:text-purple-400">
                {analysis.countsByVac['Fiebre Amarilla']} Fiebre Amarilla
              </span>
              .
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
            <option value="ACTIVOS">Todos Activos (PECSAMBIENTE + PECSAGRO)</option>
            <option value="PECSAMBIENTE">Solo PECSAMBIENTE</option>
            <option value="PECSAGRO">Solo PECSAGRO</option>
          </select>
        </div>
      </div>

      {/* 4 KPIs SUPERIORES */}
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
              4 biológicos clave
            </span>
          </div>
        </div>
      </section>

      {/* GRÁFICOS INTERACTIVOS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Demanda por Biológico (Próxima Ventana vs Vencidas)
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
            <span>📋 Pedido de Biológicos (Próximas)</span>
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
        </div>

        {/* TAB 1: PEDIDO DE BIOLÓGICOS */}
        {activeSubTab === 'pedido' && (
          <div className="p-3 space-y-3">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
              <div className="xl:col-span-7 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Biológico (Enfoque SSO)</th>
                      <th className="px-3 py-2 text-center">Dosis a Pedir</th>
                      <th className="px-3 py-2">Desglose por Tipo de Dosis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {VAC_ORDER_NAMES.map((vac) => {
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
                        <tr key={vac} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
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
                      <td className="px-3 py-2">TOTAL BIOLÓGICOS A SOLICITAR</td>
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
                  Genera el listado consolidado para farmacia/proveedor o pega directamente en tu
                  hoja de Excel sin saltos de línea.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyOrderTSV()}
                    className="cursor-pointer flex-1 min-w-[160px] px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition flex items-center justify-center gap-1.5"
                  >
                    <span>📋 Copiar TSV para Excel</span>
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
                    ✅ Tabla copiada al portapapeles en formato TSV (lista para pegar con Ctrl+V en
                    Excel).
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
                <option value="ALL">Todas las vacunas (4)</option>
                {VAC_ORDER_NAMES.map((v) => (
                  <option key={v} value={v}>
                    {v}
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
                          <td className="px-2.5 py-2 text-center">
                            {canEdit ? (
                              <button
                                type="button"
                                onClick={() => openEditWorkerModal(it.workerId)}
                                className="cursor-pointer px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-[11px] font-medium transition"
                              >
                                Editar
                              </button>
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
                  {VAC_ORDER_NAMES.map((v) => (
                    <option key={v} value={v}>
                      {v}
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
                    <th className="px-2.5 py-2">Biológico</th>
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
                          <td className="px-2.5 py-2">
                            {isVenc ? (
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
                          <td className="px-2.5 py-2 text-center">
                            {canEdit ? (
                              <button
                                type="button"
                                onClick={() => openEditWorkerModal(it.workerId)}
                                className="cursor-pointer px-2 py-1 rounded bg-blue-600/20 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white text-[11px] font-medium transition"
                              >
                                Actualizar
                              </button>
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

        {/* TAB 3: MATRIZ COMPLETA DEL PERSONAL */}
        {activeSubTab === 'directorio' && (
          <div className="p-3 space-y-3">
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
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[520px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2">Empresa</th>
                    <th className="px-2.5 py-2">Apellidos y Nombres</th>
                    <th className="px-2.5 py-2">Cédula</th>
                    <th className="px-2.5 py-2">Cargo / Área</th>
                    <th className="px-2.5 py-2 text-center">F. Amarilla</th>
                    <th className="px-2.5 py-2 text-center">Tifoidea</th>
                    <th className="px-2.5 py-2 text-center">Hepatitis A/B</th>
                    <th className="px-2.5 py-2 text-center">Tétanos/Dift.</th>
                    <th className="px-2.5 py-2 text-center">Gestión / Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredDirectoryWorkers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-3 py-8 text-center text-slate-500">
                        No hay trabajadores en la matriz. Carga un Excel PECS-SSA-DM-16 o agrega
                        un trabajador manualmente.
                      </td>
                    </tr>
                  ) : (
                    filteredDirectoryWorkers.map((w) => {
                      const isRetired = !w.activo || w.empresa === 'RETIRADOS';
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
                          <td className="px-2.5 py-2 text-center">{renderVacBadge(w.fa)}</td>
                          <td className="px-2.5 py-2 text-center">{renderVacBadge(w.tif)}</td>
                          <td className="px-2.5 py-2 text-center">{renderVacBadge(w.hep)}</td>
                          <td className="px-2.5 py-2 text-center">{renderVacBadge(w.tet)}</td>
                          <td className="px-2.5 py-2 text-center">
                            {canEdit ? (
                              <div className="inline-flex items-center gap-1">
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
      </div>

      {/* MODAL DE EDICIÓN / REGISTRO DE VACUNAS */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {formState.id
                    ? `Ficha de Vacunación: ${formState.nombre}`
                    : 'Registrar Nuevo Trabajador en Matriz de Vacunación'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Al ingresar una dosis aplicada, puedes autocalcular las fechas de dosis
                  subsecuentes según protocolo PECS-SSA-DM-16.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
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
                    <option value="PECSAMBIENTE">PECSAMBIENTE (Activo)</option>
                    <option value="PECSAGRO">PECSAGRO (Activo)</option>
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
                  <label className="block text-[11px] font-semibold mb-1">N° Cédula</label>
                  <input
                    type="text"
                    value={formState.cedula}
                    onChange={(e) => {
                      const val = e.target.value;
                      const matched = !formState.id
                        ? sharedWorkers.find(
                            (sw) => (sw.workerId || '').trim() === val.trim()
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
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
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

                <div className="lg:col-span-2 flex items-end">
                  <button
                    type="button"
                    onClick={handleAutoCalculateProtocolDates}
                    className="cursor-pointer px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/40 hover:bg-blue-600/30 font-semibold transition"
                  >
                    ⚡ Autocalcular fechas futuras
                  </button>
                </div>
              </div>

              {/* BLOQUES DE VACUNAS */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* HEPATITIS A Y B */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2">
                  <div className="font-bold text-emerald-600 dark:text-emerald-400">
                    1. Hepatitis A y B (1ra, +1m, +6m, Refuerzos 5 años)
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      '1ra Dosis',
                      '2da (+1 mes)',
                      '3ra (+6 meses)',
                      'Ref. 1 (5 años)',
                      'Ref. 2 (5 años)',
                      'Ref. 3 (5 años)',
                    ].map((lbl, i) => (
                      <div key={lbl}>
                        <label className="text-[10px] text-slate-500 dark:text-slate-400">
                          {lbl}
                        </label>
                        <input
                          type="text"
                          value={formState.hep[i]}
                          onChange={(e) =>
                            setFormState((p) => {
                              const next = [...p.hep];
                              next[i] = e.target.value;
                              return { ...p, hep: next };
                            })
                          }
                          placeholder="YYYY-MM-DD"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* TÉTANOS / DIFTERIA */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2">
                  <div className="font-bold text-blue-600 dark:text-blue-400">
                    2. Tétanos / Difteria (5 dosis + Refuerzos 10 años)
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      '1ra Dosis',
                      '2da (+1m)',
                      '3ra (+6m)',
                      '4ta (+1a)',
                      '5ta (+1a)',
                      'Ref. 1 (10a)',
                      'Ref. 2 (10a)',
                    ].map((lbl, i) => (
                      <div key={lbl} className={i === 6 ? 'col-span-2' : ''}>
                        <label className="text-[10px] text-slate-500 dark:text-slate-400">
                          {lbl}
                        </label>
                        <input
                          type="text"
                          value={formState.tet[i]}
                          onChange={(e) =>
                            setFormState((p) => {
                              const next = [...p.tet];
                              next[i] = e.target.value;
                              return { ...p, tet: next };
                            })
                          }
                          placeholder="YYYY-MM-DD"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* TIFOIDEA */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2">
                  <div className="font-bold text-amber-600 dark:text-amber-400">
                    3. Fiebre Tifoidea (Dosis Única + Refuerzo 3 años)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {['Dosis Única', 'Refuerzo (3 años)'].map((lbl, i) => (
                      <div key={lbl}>
                        <label className="text-[10px] text-slate-500 dark:text-slate-400">
                          {lbl}
                        </label>
                        <input
                          type="text"
                          value={formState.tif[i]}
                          onChange={(e) =>
                            setFormState((p) => {
                              const next = [...p.tif];
                              next[i] = e.target.value;
                              return { ...p, tif: next };
                            })
                          }
                          placeholder="YYYY-MM-DD"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* FIEBRE AMARILLA */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2">
                  <div className="font-bold text-purple-600 dark:text-purple-400">
                    4. Fiebre Amarilla (Dosis Única + Refuerzo 10 años)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {['Dosis Única', 'Refuerzo (10 años)'].map((lbl, i) => (
                      <div key={lbl}>
                        <label className="text-[10px] text-slate-500 dark:text-slate-400">
                          {lbl}
                        </label>
                        <input
                          type="text"
                          value={formState.fa[i]}
                          onChange={(e) =>
                            setFormState((p) => {
                              const next = [...p.fa];
                              next[i] = e.target.value;
                              return { ...p, fa: next };
                            })
                          }
                          placeholder="YYYY-MM-DD"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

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
    </div>
  );
}
