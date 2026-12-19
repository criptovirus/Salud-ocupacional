import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Database,
  Edit2,
  FileDown,
  FileSpreadsheet,
  HeartPulse,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Stethoscope,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  getBrandConfig,
  getPriorityCodeWithRev,
  sanitizeFilenameToken,
} from '../utils/brandingConfig';
import { EditableText } from './EditableText';
import {
  calculateAgeFromBirthDate,
  findWorkAreaByLabel,
  getWorkAreaLabel,
  isValidCedula10,
  normalizeBirthDateToISO,
  normalizeCedulaInput,
  sanitizeCedulaDigits,
  type OpenWorkerTarget,
  type PriorityEvolution,
  type PriorityLevel,
  type PriorityWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  calculateBMIValue,
  calculateWaistToHeightRisk,
  DEFAULT_PRIORITY_DIAGNOSES,
  DEFAULT_PRIORITY_GROUPS,
  normalizeHeightToCm,
  normalizePriorityWorker,
  normalizeWaistToCm,
  parseEvolutionDiagnoses,
  parseMetricNumber,
} from '../utils/clinicalCloudSync';

Chart.register(...registerables);

interface PriorityGroupsViewProps {
  workers: PriorityWorkerRecord[];
  sharedWorkers: WorkerProfile[];
  operationalAreas: string[];
  priorityGroupsCatalog: string[];
  diagnosisCatalog: string[];
  openWorkerTarget?: OpenWorkerTarget | null;
  onClearWorkerTarget?: () => void;
  canEdit: boolean;
  isDark: boolean;
  onSaveData: (
    nextWorkers: PriorityWorkerRecord[],
    nextGroupsCatalog?: string[],
    nextDiagnosisCatalog?: string[]
  ) => Promise<void> | void;
  onSyncWorkerProfile?: (
    worker: WorkerProfile,
    meta?: { sourceId?: string; fecha?: string }
  ) => Promise<void>;
  onBatchSyncWorkers?: (workers: WorkerProfile[]) => Promise<void>;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const DISTINCT_PALETTE = [
  '#0ea5e9',
  '#f59e0b',
  '#ec4899',
  '#10b981',
  '#8b5cf6',
  '#ef4444',
  '#14b8a6',
  '#f97316',
  '#6366f1',
  '#84cc16',
];

function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLatestEvolution(worker: PriorityWorkerRecord): PriorityEvolution | null {
  if (!worker.evoluciones || worker.evoluciones.length === 0) return null;
  return [...worker.evoluciones].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))[0];
}

function getWorkerIncapacityDays(
  worker: PriorityWorkerRecord,
  dateFrom = '',
  dateTo = ''
): number {
  if (!worker.evoluciones) return 0;
  return worker.evoluciones
    .filter((ev) => (!dateFrom || ev.fecha >= dateFrom) && (!dateTo || ev.fecha <= dateTo))
    .reduce((acc, ev) => acc + (Number(ev.diasIncapacidad) || 0), 0);
}

function hasVitalOrBMIAlert(worker: PriorityWorkerRecord): boolean {
  const bmiRes = calculateBMIValue(worker.peso, worker.talla);
  if (bmiRes.num && (bmiRes.num >= 30 || bmiRes.num < 18.5)) return true;

  const lastEv = getLatestEvolution(worker);
  const paStr = lastEv && lastEv.ta ? lastEv.ta : worker.pa;
  if (paStr && paStr.includes('/')) {
    const [sys, dia] = paStr.split('/').map(Number);
    if (sys >= 140 || dia >= 90 || sys < 90 || dia < 60) return true;
  }

  if (lastEv) {
    if (lastEv.sato2 && Number(lastEv.sato2) < 94) return true;
    if (lastEv.fc && (Number(lastEv.fc) > 105 || Number(lastEv.fc) < 55)) return true;
  }
  return false;
}

function appointmentStatusBadge(proximaCita?: string): {
  label: string;
  className: string;
} | null {
  const clean = (proximaCita || '').trim();
  if (!clean) return null;
  const today = getTodayISO();
  const tDate = new Date(`${today}T00:00:00`).getTime();
  const cDate = new Date(`${clean}T00:00:00`).getTime();
  if (Number.isNaN(cDate)) return null;
  const diff = Math.round((cDate - tDate) / 86400000);
  if (diff < 0) {
    return {
      label: `Cita vencida (${clean})`,
      className: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
    };
  }
  if (diff === 0) {
    return {
      label: `Cita HOY (${clean})`,
      className: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40',
    };
  }
  if (diff <= 7) {
    return {
      label: `Cita en ${diff}d (${clean})`,
      className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    };
  }
  return {
    label: `Próx. cita: ${clean}`,
    className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  };
}

interface WorkerFormState {
  id: string;
  nombre: string;
  cedula: string;
  fechaNac: string;
  edad: string;
  cargo: string;
  area: string;
  fechaInicio: string;
  peso: string;
  talla: string;
  cintura: string;
  imc: string;
  pa: string;
  sangre: string;
  estado: 'Activo' | 'Retirado';
  fechaRetiro: string;
  grupos: string[];
  prioridad: PriorityLevel;
  antPersonales: string;
  antFamiliares: string;
  medicacion: string;
  proximaCita: string;
  proximaCitaNota: string;
}

function createEmptyWorkerForm(): WorkerFormState {
  return {
    id: '',
    nombre: '',
    cedula: '',
    fechaNac: '',
    edad: '',
    cargo: '',
    area: '',
    fechaInicio: '',
    peso: '',
    talla: '',
    cintura: '',
    imc: '',
    pa: '',
    sangre: '',
    estado: 'Activo',
    fechaRetiro: '',
    grupos: [],
    prioridad: 'Moderado',
    antPersonales: '',
    antFamiliares: '',
    medicacion: '',
    proximaCita: '',
    proximaCitaNota: '',
  };
}

interface EvolutionFormState {
  fecha: string;
  ta: string;
  fc: string;
  fr: string;
  sato2: string;
  peso: string;
  talla: string;
  cintura: string;
  diasIncapacidad: string;
  motivo: string;
  evolucion: string;
  diagnostico: string;
  diagnosticos: string[];
  tratamiento: string;
  proximaCita: string;
}

export function PriorityGroupsView({
  workers,
  sharedWorkers,
  operationalAreas,
  priorityGroupsCatalog,
  diagnosisCatalog,
  openWorkerTarget,
  onClearWorkerTarget,
  canEdit,
  isDark,
  onSaveData,
  onSyncWorkerProfile,
  onBatchSyncWorkers,
  onRequestConfirm,
  onNotify,
}: PriorityGroupsViewProps) {
  const [filterSearch, setFilterSearch] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterPathology, setFilterPathology] = useState('');
  const [filterArea, setFilterArea] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // Bottom drawer state
  const [statsDrawerOpen, setStatsDrawerOpen] = useState(false);
  const [activeBottomTab, setActiveBottomTab] = useState<'charts' | 'morbidity'>('charts');
  const [morbiditySearch, setMorbiditySearch] = useState('');

  // Menus & Modals
  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  const [workerModalOpen, setWorkerModalOpen] = useState(false);
  const [workerForm, setWorkerForm] = useState<WorkerFormState>(() => createEmptyWorkerForm());
  const [nameSuggestionsOpen, setNameSuggestionsOpen] = useState(false);
  const [newGroupInput, setNewGroupInput] = useState('');
  const dataMenuRef = useRef<HTMLDivElement | null>(null);

  const [clinicalWorkerId, setClinicalWorkerId] = useState<string | null>(null);
  const [evForm, setEvForm] = useState<EvolutionFormState>(() => ({
    fecha: getTodayISO(),
    ta: '',
    fc: '',
    fr: '',
    sato2: '',
    peso: '',
    talla: '',
    cintura: '',
    diasIncapacidad: '0',
    motivo: '',
    evolucion: '',
    diagnostico: '',
    diagnosticos: [],
    tratamiento: '',
    proximaCita: '',
  }));
  const [diagSuggestionsOpen, setDiagSuggestionsOpen] = useState(false);

  const [directoryModalOpen, setDirectoryModalOpen] = useState(false);
  const [dirSearch, setDirSearch] = useState('');
  const [dirStatusFilter, setDirStatusFilter] = useState('');

  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [newCatalogInput, setNewCatalogInput] = useState('');

  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const lastHandledTargetKeyRef = useRef<number | null>(null);
  const chartGroupsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartPathCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartAreasCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartGroupsInstanceRef = useRef<Chart | null>(null);
  const chartPathInstanceRef = useRef<Chart | null>(null);
  const chartAreasInstanceRef = useRef<Chart | null>(null);

  const clinicalWorker = useMemo(
    () => workers.find((w) => w.id === clinicalWorkerId) || null,
    [workers, clinicalWorkerId]
  );

  // Áreas dinámicas (Áreas Operativas base + registradas en Directorio / fichas)
  const areaOptions = useMemo(() => {
    const set = new Set<string>();
    operationalAreas.forEach((a) => {
      if (a && a.trim()) set.add(a.trim().toUpperCase());
    });
    sharedWorkers.forEach((sw) => {
      const l = getWorkAreaLabel(sw);
      if (l) set.add(l.trim().toUpperCase());
    });
    workers.forEach((w) => {
      if (w.area && w.area.trim()) set.add(w.area.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [operationalAreas, workers, sharedWorkers]);

  const tableAreaOptions = useMemo(() => {
    const set = new Set<string>();
    operationalAreas.forEach((a) => {
      if (a && a.trim()) set.add(a.trim().toUpperCase());
    });
    workers.forEach((w) => {
      if (w.area && w.area.trim()) set.add(w.area.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [operationalAreas, workers]);

  // Filtrado de nómina
  const filteredWorkers = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return workers.filter((w) => {
      const wStatus = w.estado || 'Activo';
      if (filterStatus && wStatus !== filterStatus) return false;
      if (filterGroup && !(w.grupos || []).includes(filterGroup)) return false;
      if (filterArea && (w.area || '').trim().toUpperCase() !== filterArea) return false;
      if (filterPriority && w.prioridad !== filterPriority) return false;

      if (filterPathology) {
        const hasPath = (w.evoluciones || []).some((ev) =>
          parseEvolutionDiagnoses(ev).includes(filterPathology)
        );
        if (!hasPath) return false;
      }

      if (filterDateFrom || filterDateTo) {
        const hasInRange = (w.evoluciones || []).some(
          (ev) =>
            (!filterDateFrom || ev.fecha >= filterDateFrom) &&
            (!filterDateTo || ev.fecha <= filterDateTo)
        );
        if (!hasInRange) return false;
      }

      if (q) {
        const diags = (w.evoluciones || [])
          .map((e) => `${parseEvolutionDiagnoses(e).join(' ')} ${e.diagnostico} ${e.motivo}`)
          .join(' ');
        const hay =
          `${w.nombre} ${w.cedula} ${w.cargo} ${w.area} ${w.antPersonales} ${diags} ${w.proximaCita || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    workers,
    filterSearch,
    filterGroup,
    filterPathology,
    filterArea,
    filterPriority,
    filterStatus,
    filterDateFrom,
    filterDateTo,
  ]);

  // Estadística por patología
  const pathStats = useMemo(() => {
    const map: Record<
      string,
      { diagnostico: string; atenciones: number; trabajadores: number; diasIncap: number }
    > = {};

    filteredWorkers.forEach((w) => {
      const seen = new Set<string>();
      (w.evoluciones || [])
        .filter(
          (ev) =>
            (!filterDateFrom || ev.fecha >= filterDateFrom) &&
            (!filterDateTo || ev.fecha <= filterDateTo)
        )
        .forEach((ev) => {
          const parsed = parseEvolutionDiagnoses(ev);
          const diags = parsed.length > 0 ? parsed : ['Sin diagnóstico'];
          diags.forEach((diag) => {
            if (!map[diag]) {
              map[diag] = { diagnostico: diag, atenciones: 0, trabajadores: 0, diasIncap: 0 };
            }
            map[diag].atenciones += 1;
            map[diag].diasIncap += Number(ev.diasIncapacidad) || 0;
            if (!seen.has(diag)) {
              map[diag].trabajadores += 1;
              seen.add(diag);
            }
          });
        });
    });

    return Object.values(map).sort(
      (a, b) => b.atenciones - a.atenciones || b.trabajadores - a.trabajadores
    );
  }, [filteredWorkers, filterDateFrom, filterDateTo]);

  // KPIs
  const kpis = useMemo(() => {
    const total = filteredWorkers.length;
    const highCount = filteredWorkers.filter((w) => w.prioridad === 'Alto').length;
    let totalEv = 0;
    let latestDate = '';
    let totalIncapDays = 0;
    let incapWorkers = 0;
    let alertCount = 0;
    let upcomingAppointments = 0;
    const groupCounts: Record<string, number> = {};

    filteredWorkers.forEach((w) => {
      const evs = (w.evoluciones || []).filter(
        (ev) =>
          (!filterDateFrom || ev.fecha >= filterDateFrom) &&
          (!filterDateTo || ev.fecha <= filterDateTo)
      );
      totalEv += evs.length;
      evs.forEach((ev) => {
        if (ev.fecha > latestDate) latestDate = ev.fecha;
      });
      const dIncap = getWorkerIncapacityDays(w, filterDateFrom, filterDateTo);
      if (dIncap > 0) {
        totalIncapDays += dIncap;
        incapWorkers += 1;
      }
      if (hasVitalOrBMIAlert(w)) alertCount += 1;
      if (w.estado !== 'Retirado' && w.proximaCita) upcomingAppointments += 1;
      (w.grupos || []).forEach((g) => {
        groupCounts[g] = (groupCounts[g] || 0) + 1;
      });
    });

    const topGroup = Object.entries(groupCounts).sort((a, b) => b[1] - a[1])[0] || null;
    const topPath = pathStats[0] || null;

    return {
      total,
      highCount,
      totalEv,
      latestDate,
      totalIncapDays,
      incapWorkers,
      alertCount,
      upcomingAppointments,
      topGroup,
      topPath,
    };
  }, [filteredWorkers, pathStats, filterDateFrom, filterDateTo]);

  // Diagnósticos mostrados en sugerencias (excluyendo los ya agregados a la evolución actual)
  const filteredDiagSuggestions = useMemo(() => {
    const q = evForm.diagnostico.trim().toLowerCase();
    const selectedSet = new Set(evForm.diagnosticos.map((d) => d.toLowerCase()));
    return diagnosisCatalog.filter(
      (d) => !selectedSet.has(d.toLowerCase()) && (!q || d.toLowerCase().includes(q))
    );
  }, [evForm.diagnostico, evForm.diagnosticos, diagnosisCatalog]);

  // Coincidencias inline al escribir en NOMBRE COMPLETO desde Directorio Compartido
  const namePickerMatches = useMemo(() => {
    const q = workerForm.nombre.trim().toLowerCase();
    if (!q) return [];
    return sharedWorkers
      .filter(
        (sw) =>
          sw.workerName &&
          sw.workerId &&
          (sw.workerName.toLowerCase().includes(q) ||
            sw.workerId.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [sharedWorkers, workerForm.nombre]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dataMenuRef.current && !dataMenuRef.current.contains(e.target as Node)) {
        setDataMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Render Chart.js when stats drawer is open and charts tab active
  useEffect(() => {
    if (!statsDrawerOpen || activeBottomTab !== 'charts') return;

    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    // 1. Groups doughnut
    if (chartGroupsCanvasRef.current) {
      if (chartGroupsInstanceRef.current) chartGroupsInstanceRef.current.destroy();
      const groupLabels = priorityGroupsCatalog.map((g) => g.split(' (')[0]);
      const groupData = priorityGroupsCatalog.map(
        (g) => filteredWorkers.filter((w) => (w.grupos || []).includes(g)).length
      );
      chartGroupsInstanceRef.current = new Chart(chartGroupsCanvasRef.current, {
        type: 'doughnut',
        data: {
          labels: groupLabels,
          datasets: [
            {
              data: groupData,
              backgroundColor: [
                '#10b981',
                '#ec4899',
                '#38bdf8',
                '#f59e0b',
                '#8b5cf6',
                '#64748b',
                '#14b8a6',
              ],
              borderWidth: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '60%',
          plugins: {
            legend: {
              position: 'right',
              labels: { color: textColor, font: { size: 10 }, boxWidth: 11 },
            },
          },
        },
      });
    }

    // 2. Top pathologies bar
    if (chartPathCanvasRef.current) {
      if (chartPathInstanceRef.current) chartPathInstanceRef.current.destroy();
      const topPaths = pathStats.slice(0, 8);
      const pathLabels = topPaths.map((p) => {
        const codeOrShort = p.diagnostico.split(' ')[0];
        return codeOrShort.length >= 3
          ? codeOrShort
          : p.diagnostico.length > 14
            ? `${p.diagnostico.slice(0, 14)}…`
            : p.diagnostico;
      });
      chartPathInstanceRef.current = new Chart(chartPathCanvasRef.current, {
        type: 'bar',
        data: {
          labels: pathLabels.length ? pathLabels : ['Sin datos'],
          datasets: [
            {
              label: 'Atenciones registradas',
              data: topPaths.length ? topPaths.map((p) => p.atenciones) : [0],
              backgroundColor: topPaths.map(
                (_, idx) => DISTINCT_PALETTE[idx % DISTINCT_PALETTE.length]
              ),
              borderRadius: 6,
              maxBarThickness: 36,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { ticks: { color: textColor, font: { size: 10 } }, grid: { display: false } },
            y: {
              beginAtZero: true,
              ticks: { color: textColor, precision: 0, font: { size: 10 } },
              grid: { color: gridColor },
            },
          },
          plugins: { legend: { display: false } },
        },
      });
    }

    // 3. Vulnerable areas bar
    if (chartAreasCanvasRef.current) {
      if (chartAreasInstanceRef.current) chartAreasInstanceRef.current.destroy();
      const areaCounts: Record<string, number> = {};
      filteredWorkers.forEach((w) => {
        const a = w.area || 'Sin área asignada';
        areaCounts[a] = (areaCounts[a] || 0) + 1;
      });
      const sortedAreas = Object.entries(areaCounts).sort((a, b) => b[1] - a[1]);
      chartAreasInstanceRef.current = new Chart(chartAreasCanvasRef.current, {
        type: 'bar',
        data: {
          labels: sortedAreas.length
            ? sortedAreas.map(([a]) => (a.length > 18 ? `${a.slice(0, 18)}…` : a))
            : ['Sin áreas'],
          datasets: [
            {
              label: 'Personal vulnerable',
              data: sortedAreas.length ? sortedAreas.map(([, c]) => c) : [0],
              backgroundColor: sortedAreas.map(
                (_, idx) => DISTINCT_PALETTE[(idx + 1) % DISTINCT_PALETTE.length]
              ),
              borderRadius: 6,
              maxBarThickness: 38,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { ticks: { color: textColor, font: { size: 10 } }, grid: { display: false } },
            y: {
              beginAtZero: true,
              ticks: { color: textColor, precision: 0, font: { size: 10 } },
              grid: { color: gridColor },
            },
          },
          plugins: { legend: { display: false } },
        },
      });
    }

    const resizeTimer = window.setTimeout(() => {
      chartGroupsInstanceRef.current?.resize();
      chartPathInstanceRef.current?.resize();
      chartAreasInstanceRef.current?.resize();
    }, 580);

    return () => {
      window.clearTimeout(resizeTimer);
    };
  }, [statsDrawerOpen, activeBottomTab, isDark, filteredWorkers, pathStats, priorityGroupsCatalog]);

  useEffect(() => {
    return () => {
      if (chartGroupsInstanceRef.current) chartGroupsInstanceRef.current.destroy();
      if (chartPathInstanceRef.current) chartPathInstanceRef.current.destroy();
      if (chartAreasInstanceRef.current) chartAreasInstanceRef.current.destroy();
    };
  }, []);

  // Sincroniza un trabajador prioritario al directorio compartido (`trabajadores_pecs`)
  const syncSingleToSharedDirectory = async (
    w: PriorityWorkerRecord,
    anthropometryMeta?: { sourceId?: string; fecha?: string }
  ) => {
    if (!onSyncWorkerProfile || !w.nombre || !w.cedula) return;
    const areaMatch = findWorkAreaByLabel(w.area, operationalAreas);
    const pNum = parseMetricNumber(w.peso);
    const tCm = normalizeHeightToCm(w.talla);
    const cCm = normalizeWaistToCm(w.cintura);
    await onSyncWorkerProfile(
      {
        workerId: w.cedula.trim(),
        workerName: w.nombre.trim().toUpperCase(),
        birthDate: normalizeBirthDateToISO(w.fechaNac),
        workerAge: w.edad !== '' ? String(w.edad) : '',
        bloodType: w.sangre || '',
        workerRole: w.cargo || '',
        workArea: areaMatch.label || w.area || '',
        areaIdx: areaMatch.idx,
        workerMedications: w.medicacion || '',
        estado: w.estado,
        fechaRetiro: w.fechaRetiro || '',
        fechaInicio: w.fechaInicio || '',
        ...(pNum !== null ? { peso: pNum } : {}),
        ...(tCm !== null ? { talla: tCm } : {}),
        ...(cCm !== null ? { cintura: cCm } : {}),
        updatedAt: new Date().toISOString(),
      },
      anthropometryMeta
    );
  };

  // Jalar cambios del directorio compartido hacia trabajadores existentes
  const handleSyncFromSharedDirectory = async () => {
    if (sharedWorkers.length === 0) {
      onNotify('El Directorio de Trabajadores aún está vacío.', 'info');
      return;
    }

    const sharedByCedula = new Map<string, WorkerProfile>();
    const sharedByName = new Map<string, WorkerProfile>();
    sharedWorkers.forEach((sw) => {
      if (sw.workerId) sharedByCedula.set(sw.workerId.trim(), sw);
      if (sw.workerName) sharedByName.set(sw.workerName.trim().toUpperCase(), sw);
    });

    let updatedCount = 0;
    const nextWorkers = workers.map((pw) => {
      const match =
        sharedByCedula.get((pw.cedula || '').trim()) ||
        sharedByName.get((pw.nombre || '').trim().toUpperCase());
      if (!match) return pw;

      const areaLabel = getWorkAreaLabel(match);
      const computedAge =
        calculateAgeFromBirthDate(match.birthDate) || match.workerAge || '';
      const nextEstado = match.estado || pw.estado;
      const nextPeso: number | '' = parseMetricNumber(match.peso) ?? parseMetricNumber(pw.peso) ?? '';
      const nextTalla: number | '' = normalizeHeightToCm(match.talla) ?? normalizeHeightToCm(pw.talla) ?? '';
      const nextCintura: number | '' = normalizeWaistToCm(match.cintura) ?? normalizeWaistToCm(pw.cintura) ?? '';

      updatedCount += 1;
      return {
        ...pw,
        nombre: match.workerName.trim().toUpperCase() || pw.nombre,
        cedula: match.workerId.trim() || pw.cedula,
        fechaNac: normalizeBirthDateToISO(match.birthDate) || pw.fechaNac,
        edad: computedAge ? Number(computedAge) || pw.edad : pw.edad,
        cargo: match.workerRole || pw.cargo,
        area: areaLabel || pw.area,
        sangre: match.bloodType || pw.sangre,
        medicacion: match.workerMedications || pw.medicacion,
        peso: nextPeso,
        talla: nextTalla,
        ...(nextCintura !== '' ? { cintura: nextCintura } : {}),
        imc: calculateBMIValue(nextPeso, nextTalla).label || pw.imc,
        estado: nextEstado,
        fechaRetiro: nextEstado === 'Retirado' ? match.fechaRetiro || pw.fechaRetiro : '',
      };
    });

    await onSaveData(nextWorkers);

    onNotify(
      `Sincronizado con Directorio de Trabajadores (${updatedCount} ficha(s) actualizadas).`,
      'success'
    );
  };

  // Prefill form from shared directory worker
  const applySharedWorkerToForm = (sw: WorkerProfile) => {
    const normBirth = normalizeBirthDateToISO(sw.birthDate);
    const calcAge = calculateAgeFromBirthDate(normBirth) || sw.workerAge || '';
    const areaLabel = getWorkAreaLabel(sw);
    const pNum = parseMetricNumber(sw.peso);
    const tCm = normalizeHeightToCm(sw.talla);
    const cCm = normalizeWaistToCm(sw.cintura);
    setWorkerForm((prev) => ({
      ...prev,
      nombre: sw.workerName.trim().toUpperCase(),
      cedula: sw.workerId.trim(),
      fechaNac: normBirth || prev.fechaNac,
      edad: calcAge || prev.edad,
      cargo: sw.workerRole || prev.cargo,
      area: areaLabel || prev.area,
      fechaInicio: sw.fechaInicio || prev.fechaInicio,
      sangre: sw.bloodType || prev.sangre,
      medicacion: sw.workerMedications || prev.medicacion,
      peso: pNum !== null ? String(pNum) : prev.peso,
      talla: tCm !== null ? String(tCm) : prev.talla,
      cintura: cCm !== null ? String(cCm) : prev.cintura,
      estado: sw.estado || prev.estado,
      fechaRetiro: sw.estado === 'Retirado' ? sw.fechaRetiro || prev.fechaRetiro : '',
    }));
    setNameSuggestionsOpen(false);
    onNotify(`Datos de ${sw.workerName} cargados desde el Directorio.`, 'info');
  };

  const openNewWorkerModal = (prefillShared?: WorkerProfile) => {
    if (!canEdit) {
      onNotify('Tu usuario tiene permisos de Solo Consulta.', 'info');
      return;
    }
    const base = createEmptyWorkerForm();
    if (prefillShared) {
      const normBirth = normalizeBirthDateToISO(prefillShared.birthDate);
      const calcAge = calculateAgeFromBirthDate(normBirth) || prefillShared.workerAge || '';
      const pNum = parseMetricNumber(prefillShared.peso);
      const tCm = normalizeHeightToCm(prefillShared.talla);
      const cCm = normalizeWaistToCm(prefillShared.cintura);
      base.nombre = prefillShared.workerName.trim().toUpperCase();
      base.cedula = prefillShared.workerId.trim();
      base.fechaNac = normBirth;
      base.edad = calcAge;
      base.cargo = prefillShared.workerRole || '';
      base.area = getWorkAreaLabel(prefillShared);
      base.sangre = prefillShared.bloodType || '';
      base.medicacion = prefillShared.workerMedications || '';
      base.peso = pNum !== null ? String(pNum) : '';
      base.talla = tCm !== null ? String(tCm) : '';
      base.cintura = cCm !== null ? String(cCm) : '';
      base.estado = prefillShared.estado || 'Activo';
      base.fechaRetiro =
        base.estado === 'Retirado' ? prefillShared.fechaRetiro || getTodayISO() : '';
      base.fechaInicio = prefillShared.fechaInicio || '';
    }
    setWorkerForm(base);
    setNameSuggestionsOpen(false);
    setWorkerModalOpen(true);
  };

  const openEditWorkerModal = (w: PriorityWorkerRecord) => {
    if (!canEdit) {
      onNotify('Tu usuario tiene permisos de Solo Consulta.', 'info');
      return;
    }
    const sharedMatch = sharedWorkers.find(
      (sw) =>
        (w.cedula && (sw.workerId || '').trim() === w.cedula.trim()) ||
        (sw.workerName || '').trim().toUpperCase() === (w.nombre || '').trim().toUpperCase()
    );
    const pVal = parseMetricNumber(w.peso) ?? parseMetricNumber(sharedMatch?.peso);
    const tVal = normalizeHeightToCm(w.talla) ?? normalizeHeightToCm(sharedMatch?.talla);
    const cVal = normalizeWaistToCm(w.cintura) ?? normalizeWaistToCm(sharedMatch?.cintura);
    setWorkerForm({
      id: w.id,
      nombre: w.nombre,
      cedula: w.cedula,
      fechaNac: w.fechaNac || '',
      edad: w.edad !== '' ? String(w.edad) : '',
      cargo: w.cargo || '',
      area: w.area || '',
      fechaInicio: w.fechaInicio || '',
      peso: pVal !== null ? String(pVal) : '',
      talla: tVal !== null ? String(tVal) : '',
      cintura: cVal !== null ? String(cVal) : '',
      imc: w.imc || '',
      pa: w.pa || '',
      sangre: w.sangre || '',
      estado: w.estado || 'Activo',
      fechaRetiro: w.fechaRetiro || '',
      grupos: [...(w.grupos || [])],
      prioridad: w.prioridad || 'Moderado',
      antPersonales: w.antPersonales || '',
      antFamiliares: w.antFamiliares || '',
      medicacion: w.medicacion || '',
      proximaCita: w.proximaCita || '',
      proximaCitaNota: w.proximaCitaNota || '',
    });
    setNameSuggestionsOpen(false);
    setWorkerModalOpen(true);
  };

  const handleSaveWorkerForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (workerForm.grupos.length === 0) {
      onNotify('Seleccione al menos un Grupo Prioritario para el trabajador.', 'error');
      return;
    }

    const cleanName = workerForm.nombre.trim().toUpperCase();
    const cleanCed = normalizeCedulaInput(workerForm.cedula);
    if (!workerForm.id) {
      const matchedDir = sharedWorkers.find(
        (sw) =>
          (cleanCed && normalizeCedulaInput(sw.workerId) === cleanCed) ||
          (cleanName && (sw.workerName || '').trim().toUpperCase() === cleanName)
      );
      if (!matchedDir) {
        onNotify(
          'Solo se pueden agregar trabajadores registrados en el Directorio de Trabajadores.',
          'error'
        );
        return;
      }
    }
    if (cleanCed && !isValidCedula10(cleanCed)) {
      onNotify('La cédula debe tener exactamente 10 dígitos numéricos sin guiones (-).', 'error');
      return;
    }

    const parsedPeso = parseMetricNumber(workerForm.peso);
    const parsedTallaCm = normalizeHeightToCm(workerForm.talla);
    const parsedCinturaCm = normalizeWaistToCm(workerForm.cintura);
    const bmiRes = calculateBMIValue(parsedPeso, parsedTallaCm);
    const fechaRetiroFinal =
      workerForm.estado === 'Retirado'
        ? workerForm.fechaRetiro || getTodayISO()
        : '';

    const cleanPayload = {
      nombre: cleanName,
      cedula: cleanCed,
      fechaNac: workerForm.fechaNac,
      edad: workerForm.edad ? Number(workerForm.edad) : ('' as const),
      cargo: workerForm.cargo.trim(),
      area: workerForm.area.trim(),
      fechaInicio: workerForm.fechaInicio,
      peso: parsedPeso ?? ('' as const),
      talla: parsedTallaCm ?? ('' as const),
      ...(parsedCinturaCm !== null ? { cintura: parsedCinturaCm } : { cintura: '' as const }),
      imc: bmiRes.label || workerForm.imc,
      pa: workerForm.pa.trim(),
      sangre: workerForm.sangre,
      estado: workerForm.estado,
      fechaRetiro: fechaRetiroFinal,
      grupos: [...workerForm.grupos],
      prioridad: workerForm.prioridad,
      antPersonales: workerForm.antPersonales.trim(),
      antFamiliares: workerForm.antFamiliares.trim(),
      medicacion: workerForm.medicacion.trim(),
      proximaCita: workerForm.proximaCita.trim(),
      proximaCitaNota: workerForm.proximaCitaNota.trim(),
    };

    let savedWorker: PriorityWorkerRecord;
    let nextWorkers: PriorityWorkerRecord[];

    if (workerForm.id) {
      const existing = workers.find((x) => x.id === workerForm.id);
      savedWorker = {
        ...(existing || { id: workerForm.id, evoluciones: [] }),
        ...cleanPayload,
      };
      nextWorkers = workers.map((w) => (w.id === workerForm.id ? savedWorker : w));
    } else {
      savedWorker = {
        id: `PG-${Date.now()}`,
        ...cleanPayload,
        evoluciones: [],
      };
      nextWorkers = [savedWorker, ...workers];
    }

    await onSaveData(nextWorkers);
    await syncSingleToSharedDirectory(
      savedWorker,
      parsedPeso !== null || parsedTallaCm !== null || parsedCinturaCm !== null
        ? { sourceId: `PG_BASE_${savedWorker.id}`, fecha: getTodayISO() }
        : undefined
    );
    setWorkerModalOpen(false);
    onNotify(
      workerForm.id
        ? 'Ficha de trabajador actualizada y sincronizada con Historia Clínica, Directorio y Recordatorios.'
        : 'Trabajador vinculado desde el Directorio a Grupos Prioritarios.',
      'success'
    );
  };

  const handleToggleWorkerStatus = (w: PriorityWorkerRecord) => {
    if (!canEdit) return;
    const isRet = w.estado === 'Retirado';
    const nextState: 'Activo' | 'Retirado' = isRet ? 'Activo' : 'Retirado';
    const todayISO = getTodayISO();

    onRequestConfirm(
      nextState === 'Retirado' ? 'Marcar como Retirado' : 'Reactivar Trabajador',
      nextState === 'Retirado'
        ? `¿Confirma cambiar el estado de ${w.nombre} (${w.cedula}) a RETIRADO (${todayISO}) conservando su historial clínico?`
        : `¿Confirma reactivar a ${w.nombre} (${w.cedula}) a estado ACTIVO?`,
      async () => {
        const updated: PriorityWorkerRecord = {
          ...w,
          estado: nextState,
          fechaRetiro: nextState === 'Retirado' ? todayISO : '',
        };
        const nextWorkers = workers.map((item) => (item.id === w.id ? updated : item));
        await onSaveData(nextWorkers);
        await syncSingleToSharedDirectory(updated);
        onNotify(
          nextState === 'Retirado'
            ? `${w.nombre} marcado como Retirado (${todayISO})`
            : `${w.nombre} reactivado a estado Activo`,
          'info'
        );
      },
      nextState === 'Retirado' ? 'Marcar Retirado' : 'Reactivar'
    );
  };

  const handleDeleteWorker = (w: PriorityWorkerRecord) => {
    if (!canEdit) return;
    onRequestConfirm(
      'Eliminar ficha prioritaria',
      `¿Eliminar definitivamente la ficha de ${w.nombre} y todas sus evoluciones médicas?`,
      async () => {
        const nextWorkers = workers.filter((x) => x.id !== w.id);
        await onSaveData(nextWorkers);
        if (clinicalWorkerId === w.id) setClinicalWorkerId(null);
        onNotify('Registro eliminado.', 'info');
      },
      'Eliminar'
    );
  };

  // Evolutions CRUD
  const openClinicalModal = (w: PriorityWorkerRecord) => {
    const sharedMatch = sharedWorkers.find(
      (sw) =>
        (w.cedula && (sw.workerId || '').trim() === w.cedula.trim()) ||
        (sw.workerName || '').trim().toUpperCase() === (w.nombre || '').trim().toUpperCase()
    );
    const pVal = parseMetricNumber(w.peso) ?? parseMetricNumber(sharedMatch?.peso);
    const tVal = normalizeHeightToCm(w.talla) ?? normalizeHeightToCm(sharedMatch?.talla);
    const cVal = normalizeWaistToCm(w.cintura) ?? normalizeWaistToCm(sharedMatch?.cintura);

    setClinicalWorkerId(w.id);
    setEvForm({
      fecha: getTodayISO(),
      ta: '',
      fc: '',
      fr: '',
      sato2: '',
      peso: pVal !== null ? String(pVal) : '',
      talla: tVal !== null ? String(tVal) : '',
      cintura: cVal !== null ? String(cVal) : '',
      diasIncapacidad: '0',
      motivo: '',
      evolucion: '',
      diagnostico: '',
      diagnosticos: [],
      tratamiento: '',
      proximaCita: w.proximaCita || '',
    });
    setDiagSuggestionsOpen(false);
  };

  // Auto-abrir ficha clínica al navegar desde Recordatorios de Pendientes
  useEffect(() => {
    if (
      !openWorkerTarget ||
      openWorkerTarget.tab !== 'priority-groups' ||
      lastHandledTargetKeyRef.current === openWorkerTarget.key
    ) {
      return;
    }
    const targetId = (openWorkerTarget.workerId || '').trim();
    const targetCedula = (openWorkerTarget.cedula || '').trim();
    const targetName = (openWorkerTarget.workerName || '').trim().toUpperCase();

    const matched = workers.find(
      (w) =>
        (targetId && w.id === targetId) ||
        (targetCedula && (w.cedula || '').trim() === targetCedula) ||
        (targetName && (w.nombre || '').trim().toUpperCase() === targetName)
    );

    if (matched) {
      lastHandledTargetKeyRef.current = openWorkerTarget.key;
      openClinicalModal(matched);
      onClearWorkerTarget?.();
    }
  }, [openWorkerTarget, workers, onClearWorkerTarget]);

  const addDiagnosisToForm = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setEvForm((p) => {
      const exists = p.diagnosticos.some(
        (d) => d.toLowerCase() === clean.toLowerCase()
      );
      return {
        ...p,
        diagnostico: '',
        diagnosticos: exists ? p.diagnosticos : [...p.diagnosticos, clean],
      };
    });
    setDiagSuggestionsOpen(false);
  };

  const removeDiagnosisFromForm = (idx: number) => {
    setEvForm((p) => ({
      ...p,
      diagnosticos: p.diagnosticos.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveEvolution = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !clinicalWorker) return;

    const pendingDiag = evForm.diagnostico.trim();
    const finalDiags = [...evForm.diagnosticos];
    if (
      pendingDiag &&
      !finalDiags.some((d) => d.toLowerCase() === pendingDiag.toLowerCase())
    ) {
      finalDiags.push(pendingDiag);
    }

    if (finalDiags.length === 0) {
      onNotify('Escriba o agregue al menos un diagnóstico (patología).', 'error');
      return;
    }

    const diagFinal = finalDiags.join(' | ');
    let nextCatalog = [...diagnosisCatalog];
    finalDiags.forEach((diag) => {
      if (!nextCatalog.some((d) => d.toLowerCase() === diag.toLowerCase())) {
        nextCatalog = [diag, ...nextCatalog];
      }
    });

    const evPeso = parseMetricNumber(evForm.peso);
    const evTalla = normalizeHeightToCm(evForm.talla);
    const evCintura = normalizeWaistToCm(evForm.cintura);

    const newEv: PriorityEvolution = {
      id: `EV-${Date.now()}`,
      fecha: evForm.fecha || getTodayISO(),
      motivo: evForm.motivo.trim(),
      evolucion: evForm.evolucion.trim(),
      ta: evForm.ta.trim(),
      fc: evForm.fc ? Number(evForm.fc) : '',
      fr: evForm.fr ? Number(evForm.fr) : '',
      sato2: evForm.sato2 ? Number(evForm.sato2) : '',
      peso: evPeso ?? '',
      ...(evTalla !== null ? { talla: evTalla } : {}),
      ...(evCintura !== null ? { cintura: evCintura } : {}),
      diagnostico: diagFinal,
      diagnosticos: finalDiags,
      tratamiento: evForm.tratamiento.trim(),
      diasIncapacidad: Number(evForm.diasIncapacidad) || 0,
      proximaCita: evForm.proximaCita.trim(),
    };

    const nextPeso = evPeso ?? parseMetricNumber(clinicalWorker.peso) ?? '';
    const nextTalla = evTalla ?? normalizeHeightToCm(clinicalWorker.talla) ?? '';
    const nextCintura = evCintura ?? normalizeWaistToCm(clinicalWorker.cintura) ?? '';
    const bmiRes = calculateBMIValue(nextPeso, nextTalla);

    const updatedWorker: PriorityWorkerRecord = {
      ...clinicalWorker,
      peso: nextPeso,
      talla: nextTalla,
      ...(nextCintura !== '' ? { cintura: nextCintura } : {}),
      imc: bmiRes.label || clinicalWorker.imc,
      proximaCita: evForm.proximaCita.trim() || clinicalWorker.proximaCita,
      proximaCitaNota: evForm.proximaCita.trim()
        ? `Control: ${diagFinal}`
        : clinicalWorker.proximaCitaNota,
      evoluciones: [newEv, ...(clinicalWorker.evoluciones || [])],
    };

    const nextWorkers = workers.map((w) => (w.id === clinicalWorker.id ? updatedWorker : w));
    await onSaveData(nextWorkers, undefined, nextCatalog);

    if (evPeso !== null || evTalla !== null || evCintura !== null) {
      await syncSingleToSharedDirectory(updatedWorker, {
        sourceId: newEv.id,
        fecha: newEv.fecha,
      });
    }

    setEvForm({
      fecha: getTodayISO(),
      ta: '',
      fc: '',
      fr: '',
      sato2: '',
      peso: nextPeso !== '' ? String(nextPeso) : '',
      talla: nextTalla !== '' ? String(nextTalla) : '',
      cintura: nextCintura !== '' ? String(nextCintura) : '',
      diasIncapacidad: '0',
      motivo: '',
      evolucion: '',
      diagnostico: '',
      diagnosticos: [],
      tratamiento: '',
      proximaCita: updatedWorker.proximaCita || '',
    });

    onNotify(
      newEv.proximaCita
        ? `Evolución guardada y próxima cita (${newEv.proximaCita}) añadida a Recordatorios.`
        : 'Evolución médica registrada y sincronizada con Historia Clínica.',
      'success'
    );
  };

  const handleDeleteEvolution = (evId: string) => {
    if (!canEdit || !clinicalWorker) return;
    onRequestConfirm(
      'Eliminar evolución',
      '¿Eliminar esta evolución médica de la ficha clínica?',
      async () => {
        const updated: PriorityWorkerRecord = {
          ...clinicalWorker,
          evoluciones: (clinicalWorker.evoluciones || []).filter((ev) => ev.id !== evId),
        };
        const nextWorkers = workers.map((w) => (w.id === clinicalWorker.id ? updated : w));
        await onSaveData(nextWorkers);
        onNotify('Evolución eliminada.', 'info');
      },
      'Eliminar'
    );
  };

  // Groups Catalog inside Worker Modal
  const handleAddPriorityGroupOption = async () => {
    const val = newGroupInput.trim();
    if (!val) return;
    if (priorityGroupsCatalog.some((g) => g.toLowerCase() === val.toLowerCase())) {
      onNotify('Esa clasificación de grupo prioritario ya existe.', 'info');
      return;
    }
    const nextGroups = [...priorityGroupsCatalog, val];
    await onSaveData(workers, nextGroups, undefined);
    setWorkerForm((prev) => ({
      ...prev,
      grupos: prev.grupos.includes(val) ? prev.grupos : [...prev.grupos, val],
    }));
    setNewGroupInput('');
    onNotify('Grupo prioritario agregado al catálogo.', 'success');
  };

  const handleRemovePriorityGroupOption = (groupName: string) => {
    if (priorityGroupsCatalog.length <= 1) {
      onNotify('Debe existir al menos una opción de grupo prioritario.', 'error');
      return;
    }
    onRequestConfirm(
      'Quitar clasificación',
      `¿Quitar "${groupName}" de las opciones de Clasificación de Grupo(s) Prioritario(s)?`,
      async () => {
        const nextGroups = priorityGroupsCatalog.filter((g) => g !== groupName);
        await onSaveData(workers, nextGroups, undefined);
        onNotify('Opción de grupo eliminada.', 'info');
      },
      'Quitar'
    );
  };

  // Diagnosis catalog modal handlers
  const handleAddDiagnosisToCatalog = async (valRaw: string) => {
    const val = valRaw.trim();
    if (!val) return;
    if (diagnosisCatalog.some((d) => d.toLowerCase() === val.toLowerCase())) {
      onNotify('Esta patología ya se encuentra en el catálogo.', 'info');
      return;
    }
    const nextCatalog = [val, ...diagnosisCatalog];
    await onSaveData(workers, undefined, nextCatalog);
    setNewCatalogInput('');
    onNotify('Patología guardada en catálogo.', 'success');
  };

  const handleRemoveDiagnosisFromCatalog = async (idx: number) => {
    const nextCatalog = diagnosisCatalog.filter((_, i) => i !== idx);
    await onSaveData(workers, undefined, nextCatalog);
    onNotify('Patología eliminada del catálogo.', 'info');
  };

  const handleResetDefaultDiagnosisCatalog = () => {
    onRequestConfirm(
      'Restaurar catálogo base',
      '¿Restaurar las patologías base de SSO sin borrar las usadas en evoluciones?',
      async () => {
        const merged = [...diagnosisCatalog];
        DEFAULT_PRIORITY_DIAGNOSES.forEach((d) => {
          if (!merged.includes(d)) merged.push(d);
        });
        await onSaveData(workers, undefined, merged);
        onNotify('Catálogo base restaurado.', 'success');
      },
      'Restaurar'
    );
  };

  // Export & Backup
  const handleCopyTSV = async () => {
    const clean = (v: unknown) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim();
    const headers = [
      'NOMBRE',
      'CÉDULA',
      'EDAD',
      'FECHA NACIMIENTO',
      'CARGO',
      'ÁREA DE TRABAJO',
      'F INICIO TRABAJO',
      'PESO (kg)',
      'TALLA (m)',
      'IMC',
      'PA BASAL',
      'T SANGRE',
      'ESTADO',
      'FECHA RETIRO',
      'GRUPO PRIORITARIO',
      'NIVEL SEGUIMIENTO',
      'PRÓXIMA CITA MÉDICA',
      'TOTAL EVOLUCIONES',
      'DÍAS INCAPACIDAD',
    ];
    const rows = filteredWorkers.map((w) =>
      [
        w.nombre,
        w.cedula,
        w.edad,
        w.fechaNac,
        w.cargo,
        w.area,
        w.fechaInicio,
        w.peso,
        w.talla,
        w.imc,
        w.pa,
        w.sangre,
        w.estado,
        w.fechaRetiro,
        (w.grupos || []).join(' | '),
        w.prioridad,
        w.proximaCita || '',
        (w.evoluciones || []).length,
        getWorkerIncapacityDays(w),
      ]
        .map(clean)
        .join('\t')
    );

    try {
      await navigator.clipboard.writeText([headers.join('\t'), ...rows].join('\n'));
      onNotify(`Copiados ${filteredWorkers.length} registros en TSV al portapapeles.`, 'success');
    } catch {
      onNotify('No se pudo acceder al portapapeles.', 'error');
    }
    setDataMenuOpen(false);
  };

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    const consolidatedRows = filteredWorkers.map((w, idx) => ({
      'N°': idx + 1,
      NOMBRE: w.nombre,
      CÉDULA: w.cedula,
      EDAD: w.edad,
      'FECHA NACIMIENTO': w.fechaNac,
      CARGO: w.cargo,
      'ÁREA DE TRABAJO': w.area,
      'F INICIO TRABAJO': w.fechaInicio,
      'PESO (kg)': w.peso,
      'TALLA (m)': w.talla,
      IMC: w.imc,
      'PA BASAL': w.pa,
      'T SANGRE': w.sangre,
      ESTADO: w.estado || 'Activo',
      'FECHA RETIRO': w.fechaRetiro || '',
      'GRUPOS PRIORITARIOS': (w.grupos || []).join('; '),
      'NIVEL SEGUIMIENTO': w.prioridad,
      'PRÓXIMA CITA MÉDICA': w.proximaCita || '',
      'ANTECEDENTES PATOLÓGICOS PERSONALES': w.antPersonales,
      'ANTECEDENTES PATOLÓGICOS FAMILIARES': w.antFamiliares,
      MEDICACIÓN: w.medicacion,
      ATENCIONES: (w.evoluciones || []).length,
      'DÍAS DE INCAPACIDAD': getWorkerIncapacityDays(w),
    }));

    const ws1 = XLSX.utils.json_to_sheet(
      consolidatedRows.length ? consolidatedRows : [{ NOTA: 'Sin registros' }]
    );
    XLSX.utils.book_append_sheet(wb, ws1, 'Grupos_Prioritarios');

    const evolutionRows: Array<Record<string, unknown>> = [];
    filteredWorkers.forEach((w) => {
      (w.evoluciones || []).forEach((ev) => {
        evolutionRows.push({
          CÉDULA: w.cedula,
          NOMBRE: w.nombre,
          ESTADO: w.estado || 'Activo',
          'ÁREA DE TRABAJO': w.area,
          'GRUPO PRIORITARIO': (w.grupos || []).join('; '),
          FECHA: ev.fecha,
          'MOTIVO DE CONSULTA': ev.motivo,
          EVOLUCIÓN: ev.evolucion,
          TA: ev.ta,
          FC: ev.fc,
          'F.R': ev.fr,
          SatO2: ev.sato2,
          PESO: ev.peso,
          DIAGNÓSTICO: parseEvolutionDiagnoses(ev).join(' | '),
          TRATAMIENTO: ev.tratamiento,
          'DIAS DE INCAPACIDAD': ev.diasIncapacidad,
          'PRÓXIMA CITA': ev.proximaCita || '',
        });
      });
    });

    const ws2 = XLSX.utils.json_to_sheet(
      evolutionRows.length ? evolutionRows : [{ NOTA: 'Sin evoluciones registradas' }]
    );
    const pBrand = getBrandConfig();
    XLSX.utils.book_append_sheet(
      wb,
      ws2,
      `Evol_${sanitizeFilenameToken(pBrand.codes.priority)}`.slice(0, 31)
    );

    const totalAt = pathStats.reduce((acc, p) => acc + p.atenciones, 0);
    const statsRows = pathStats.map((p, idx) => ({
      'N°': idx + 1,
      'PATOLOGÍA / DIAGNÓSTICO': p.diagnostico,
      'TOTAL ATENCIONES': p.atenciones,
      'TRABAJADORES AFECTADOS': p.trabajadores,
      '% DEL TOTAL ATENCIONES': totalAt ? Number(((p.atenciones / totalAt) * 100).toFixed(1)) : 0,
      'DÍAS DE INCAPACIDAD': p.diasIncap,
    }));

    const ws3 = XLSX.utils.json_to_sheet(
      statsRows.length ? statsRows : [{ NOTA: 'Sin estadísticas registradas' }]
    );
    XLSX.utils.book_append_sheet(wb, ws3, 'Estadistica_Patologias');

    XLSX.writeFile(
      wb,
      `${sanitizeFilenameToken(pBrand.companyName)}_Grupos_Prioritarios_${getTodayISO()}.xlsx`
    );
    onNotify('Archivo Excel (.xlsx) generado con estadística de patologías.', 'success');
    setDataMenuOpen(false);
  };

  const handleExportGeneralPDF = async () => {
    const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pdfBrand = getBrandConfig();

    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(`${pdfBrand.companyName} - CONTROL DE PERSONAL EN GRUPOS PRIORITARIOS`, 14, 15);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Documento: ${getPriorityCodeWithRev(pdfBrand)} | Emisión: ${new Date().toLocaleDateString('es-EC')} | Registros: ${filteredWorkers.length}`,
      14,
      21
    );

    const body = filteredWorkers.map((w, i) => [
      i + 1,
      w.nombre,
      w.cedula,
      w.edad || '—',
      `${w.cargo}\n(${w.area})`,
      (w.grupos || []).join(', '),
      w.estado === 'Retirado'
        ? `Retirado${w.fechaRetiro ? `\n${w.fechaRetiro}` : ''}`
        : 'Activo',
      w.prioridad,
      w.proximaCita || '—',
      (() => {
        const last = getLatestEvolution(w);
        return last ? parseEvolutionDiagnoses(last).join(' | ') || 'Sin diagnóstico' : 'Sin evoluciones';
      })(),
      getWorkerIncapacityDays(w),
    ]);

    autoTable(doc, {
      startY: 25,
      head: [
        [
          'N°',
          'Nombre',
          'Cédula',
          'Edad',
          'Cargo / Área',
          'Grupo Prioritario',
          'Estado',
          'Seguimiento',
          'Próx. Cita',
          'Último Diagnóstico',
          'Incap. (d)',
        ],
      ],
      body,
      styles: { fontSize: 7.2, cellPadding: 1.8 },
      headStyles: { fillColor: [16, 185, 129] },
    });

    if (pathStats.length > 0) {
      const lastY =
        (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 60;
      const totalAt = pathStats.reduce((acc, p) => acc + p.atenciones, 0);
      autoTable(doc, {
        startY: lastY + 6,
        head: [
          ['N°', 'Patología / Diagnóstico', 'Atenciones', 'Trabajadores', '% Frecuencia', 'Días Incap.'],
        ],
        body: pathStats.map((p, idx) => [
          idx + 1,
          p.diagnostico,
          p.atenciones,
          p.trabajadores,
          `${totalAt ? ((p.atenciones / totalAt) * 100).toFixed(1) : 0}%`,
          p.diasIncap,
        ]),
        styles: { fontSize: 7.5, cellPadding: 2 },
        headStyles: { fillColor: [99, 102, 241] },
      });
    }

    doc.save(`Reporte_Grupos_Prioritarios_${getTodayISO()}.pdf`);
    onNotify('Reporte PDF consolidado generado.', 'success');
  };

  const handleExportWorkerPDF = async (w: PriorityWorkerRecord) => {
    const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    const indBrand = getBrandConfig();
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(`${indBrand.companyName} - REGISTRO DE EVOLUCIÓN MÉDICA`, 14, 14);
    doc.setFontSize(9);
    doc.text(`Documento No. ${getPriorityCodeWithRev(indBrand)}`, 220, 14);

    const estadoLabel =
      w.estado === 'Retirado'
        ? `Retirado${w.fechaRetiro ? ` (${w.fechaRetiro})` : ''}`
        : 'Activo';

    autoTable(doc, {
      startY: 18,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 1.8 },
      body: [
        [
          `NOMBRE: ${w.nombre}`,
          `CÉDULA: ${w.cedula}`,
          `EDAD: ${w.edad || '—'}`,
          `F. NACIMIENTO: ${w.fechaNac || '—'}`,
        ],
        [
          `CARGO: ${w.cargo}`,
          `ÁREA: ${w.area}`,
          `F. INICIO: ${w.fechaInicio || '—'}`,
          `ESTADO: ${estadoLabel} | PRÓX. CITA: ${w.proximaCita || '—'}`,
        ],
        [
          `PESO: ${w.peso || '—'} kg`,
          `TALLA: ${w.talla || '—'} m`,
          `IMC: ${w.imc || '—'}`,
          `PA BASAL: ${w.pa || '—'} | GS: ${w.sangre || '—'}`,
        ],
        [
          {
            content: `GRUPO(S) PRIORITARIO(S): ${(w.grupos || []).join(', ')} (Seguimiento: ${w.prioridad})`,
            colSpan: 4,
          },
        ],
        [
          {
            content: `Antecedentes Patológicos Personales:\n${w.antPersonales || 'Ninguno'}`,
            colSpan: 2,
          },
          {
            content: `Antecedentes Patológicos Familiares:\n${w.antFamiliares || 'Ninguno'}`,
            colSpan: 1,
          },
          { content: `Medicación:\n${w.medicacion || 'Ninguna'}`, colSpan: 1 },
        ],
      ],
    });

    const evRows = (w.evoluciones || []).map((ev) => [
      ev.fecha,
      ev.motivo,
      ev.evolucion,
      ev.ta || '—',
      ev.fc || '—',
      ev.fr || '—',
      ev.sato2 ? `${ev.sato2}%` : '—',
      ev.peso || '—',
      parseEvolutionDiagnoses(ev).join(' | ') || '—',
      ev.tratamiento,
      ev.diasIncapacidad || 0,
      ev.proximaCita || '—',
    ]);

    const lastY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 70;
    autoTable(doc, {
      startY: lastY + 4,
      head: [
        [
          'FECHA',
          'MOTIVO CONSULTA',
          'EVOLUCIÓN',
          'TA',
          'FC',
          'F.R',
          'SatO2',
          'PESO',
          'DIAGNÓSTICO',
          'TRATAMIENTO',
          'INCAP.',
          'PRÓX. CITA',
        ],
      ],
      body: evRows.length
        ? evRows
        : [['—', 'Sin evoluciones registradas', '', '', '', '', '', '', '', '', '0', '—']],
      styles: { fontSize: 7.3, cellPadding: 1.8 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save(`${sanitizeFilenameToken(indBrand.codes.priority)}_${w.cedula}_${w.nombre.replace(/\s+/g, '_')}.pdf`);
    onNotify(`Ficha individual ${indBrand.codes.priority} exportada a PDF.`, 'success');
  };

  const handleExportJSON = () => {
    const payload = {
      workers,
      diagnosisCatalog,
      priorityGroups: priorityGroupsCatalog,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PECS_Grupos_Prioritarios_${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDataMenuOpen(false);
    onNotify('Respaldo JSON descargado.', 'success');
  };

  const handleImportJSON = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        let importedWorkers: PriorityWorkerRecord[] = [];
        let importedGroups = priorityGroupsCatalog;
        let importedDiags = diagnosisCatalog;

        if (Array.isArray(parsed)) {
          importedWorkers = parsed.map((item, idx) => normalizePriorityWorker(item, idx));
        } else if (parsed && Array.isArray(parsed.workers)) {
          importedWorkers = parsed.workers.map((item: unknown, idx: number) =>
            normalizePriorityWorker(item, idx)
          );
          if (Array.isArray(parsed.priorityGroups) && parsed.priorityGroups.length > 0) {
            importedGroups = parsed.priorityGroups;
          }
          if (Array.isArray(parsed.diagnosisCatalog) && parsed.diagnosisCatalog.length > 0) {
            importedDiags = parsed.diagnosisCatalog;
          }
        } else {
          throw new Error('Formato inválido');
        }

        await onSaveData(importedWorkers, importedGroups, importedDiags);
        onNotify(`Se restauraron ${importedWorkers.length} registros en Grupos Prioritarios.`, 'success');
      } catch {
        onNotify('El archivo JSON no tiene una estructura válida.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
    setDataMenuOpen(false);
  };

  const handleClearAll = () => {
    setDataMenuOpen(false);
    onRequestConfirm(
      'Vaciar base de Grupos Prioritarios',
      '¿Está seguro de eliminar todos los registros de Grupos Prioritarios?',
      async () => {
        await onSaveData([]);
        onNotify('Base de Grupos Prioritarios vaciada.', 'info');
      },
      'Vaciar'
    );
  };

  const resetFilters = () => {
    setFilterSearch('');
    setFilterGroup('');
    setFilterPathology('');
    setFilterArea('');
    setFilterPriority('');
    setFilterStatus('');
    setFilterDateFrom('');
    setFilterDateTo('');
  };

  const bmiPreview = useMemo(
    () => calculateBMIValue(workerForm.peso, workerForm.talla).label || workerForm.imc,
    [workerForm.peso, workerForm.talla, workerForm.imc]
  );

  // Directory modal rows combining sharedWorkers & priorityWorkers
  const directoryModalRows = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    const byCedula = new Map<
      string,
      {
        priorityWorker?: PriorityWorkerRecord;
        sharedWorker?: WorkerProfile;
        nombre: string;
        cedula: string;
        cargo: string;
        area: string;
        estado: 'Activo' | 'Retirado';
        fechaRetiro: string;
      }
    >();

    sharedWorkers.forEach((sw) => {
      const ced = (sw.workerId || '').trim();
      if (!ced) return;
      byCedula.set(ced, {
        sharedWorker: sw,
        nombre: sw.workerName,
        cedula: ced,
        cargo: sw.workerRole || '',
        area: getWorkAreaLabel(sw),
        estado: sw.estado || 'Activo',
        fechaRetiro: sw.fechaRetiro || '',
      });
    });

    workers.forEach((pw) => {
      const ced = (pw.cedula || pw.id).trim();
      const prev = byCedula.get(ced);
      byCedula.set(ced, {
        sharedWorker: prev?.sharedWorker,
        priorityWorker: pw,
        nombre: pw.nombre || prev?.nombre || '',
        cedula: ced,
        cargo: pw.cargo || prev?.cargo || '',
        area: pw.area || prev?.area || '',
        estado: pw.estado || prev?.estado || 'Activo',
        fechaRetiro: pw.fechaRetiro || prev?.fechaRetiro || '',
      });
    });

    return Array.from(byCedula.values())
      .filter((row) => {
        if (dirStatusFilter && row.estado !== dirStatusFilter) return false;
        if (q) {
          const hay =
            `${row.nombre} ${row.cedula} ${row.cargo} ${row.area} ${(row.priorityWorker?.grupos || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [workers, sharedWorkers, dirSearch, dirStatusFilter]);

  const rowTints = [
    'bg-white dark:bg-slate-900 border-l-4 border-l-emerald-500/75',
    'bg-sky-50/60 dark:bg-sky-950/20 border-l-4 border-l-sky-500/75',
    'bg-indigo-50/50 dark:bg-indigo-950/20 border-l-4 border-l-indigo-500/75',
    'bg-amber-50/50 dark:bg-amber-950/15 border-l-4 border-l-amber-500/75',
    'bg-teal-50/55 dark:bg-teal-950/20 border-l-4 border-l-teal-500/75',
    'bg-purple-50/50 dark:bg-purple-950/20 border-l-4 border-l-purple-500/75',
  ];

  const totalAtencionesGlobal = pathStats.reduce((s, p) => s + p.atenciones, 0);
  const visiblePathStats = pathStats.filter(
    (p) => !morbiditySearch.trim() || p.diagnostico.toLowerCase().includes(morbiditySearch.trim().toLowerCase())
  );

  return (
    <div className="space-y-4">
      {/* Cabecera de módulo */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <HeartPulse className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <EditableText
                id="priority.title"
                defaultText="Control de Personal en Grupos Prioritarios"
                as="h2"
                className="font-extrabold text-sm sm:text-base tracking-tight text-slate-800 dark:text-white"
              />
              <EditableText
                id="priority.subtitle"
                defaultText="PECS-SSA-DM-07 · REV 01"
                as="span"
                className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25"
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Vigilancia clínica integrada al Directorio ({sharedWorkers.length} trabajadores) y recordatorios automáticos en Pendientes
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canEdit && (
            <button
              type="button"
              onClick={() => openNewWorkerModal()}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              title="Solo se pueden incluir trabajadores ya registrados en Directorio de Trabajadores"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Incluir desde Directorio</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportGeneralPDF()}
            className="px-2.5 py-1.5 rounded-lg bg-sky-600/15 hover:bg-sky-600/25 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Reporte PDF</span>
          </button>

          <div className="relative" ref={dataMenuRef}>
            <button
              type="button"
              onClick={() => setDataMenuOpen((prev) => !prev)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Datos</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {dataMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-40 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setDataMenuOpen(false);
                    setDirectoryModalOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-2 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Directorio ({sharedWorkers.length})</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setDataMenuOpen(false);
                      void handleSyncFromSharedDirectory();
                    }}
                    title="Actualizar datos desde el Directorio de Trabajadores (trabajadores_pecs)"
                    className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Sincronizar Base</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDataMenuOpen(false);
                    setCatalogModalOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Catálogo Patologías</span>
                </button>
                <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setDataMenuOpen(false);
                    void handleExportExcel();
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Exportar Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDataMenuOpen(false);
                    void handleCopyTSV();
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sky-600 dark:text-sky-400 flex items-center gap-2 cursor-pointer"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  <span>Copiar TSV (para Excel)</span>
                </button>
                <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setDataMenuOpen(false);
                    handleExportJSON();
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Respaldar JSON</span>
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDataMenuOpen(false);
                        jsonInputRef.current?.click();
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-amber-500" />
                      <span>Restaurar JSON</span>
                    </button>
                    <div className="border-t border-slate-200 dark:border-slate-800 my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setDataMenuOpen(false);
                        handleClearAll();
                      }}
                      className="w-full text-left px-3 py-2 text-rose-600 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Vaciar registros</span>
                    </button>
                  </>
                )}
              </div>
            )}
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              onChange={handleImportJSON}
              className="hidden"
            />
          </div>
        </div>
      </section>

      {/* 1. Tarjetas KPI superiores */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
            Personal Prioritario
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {kpis.total}
            </span>
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 font-semibold tabular-nums">
              {kpis.highCount} prioridad alta
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
            Evoluciones / Citas
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
              {kpis.totalEv}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {kpis.upcomingAppointments} citas prog.
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
            Días de Incapacidad
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
              {kpis.totalIncapDays}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {kpis.incapWorkers} trabajador(es)
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
            Alertas Signos / IMC
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
              {kpis.alertCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              TA / SatO2 / IMC
            </span>
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
            Patología Más Frecuente
          </div>
          <div className="mt-1">
            <div
              className="text-sm font-bold text-indigo-600 dark:text-indigo-400 truncate"
              title={kpis.topPath?.diagnostico || ''}
            >
              {kpis.topPath ? `${kpis.topPath.diagnostico} (${kpis.topPath.atenciones})` : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {kpis.topGroup
                ? `Grupo: ${kpis.topGroup[0].split(' (')[0]} (${kpis.topGroup[1]})`
                : 'Grupo: —'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Barra de Filtros y Búsqueda */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-end">
          <div className="lg:col-span-2 min-w-0">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
              Buscar (Nombre, Cédula, Cargo, Dx)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Ej. 1718..., Operador, HTA..."
                className="w-full min-w-0 pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
              Grupo Prioritario
            </label>
            <select
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
            >
              <option value="">Todos los grupos</option>
              {priorityGroupsCatalog.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
              Patología / Diagnóstico
            </label>
            <select
              value={filterPathology}
              onChange={(e) => setFilterPathology(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
            >
              <option value="">Todas las patologías</option>
              {diagnosisCatalog.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
              Área de Trabajo
            </label>
            <select
              value={filterArea}
              onChange={(e) => setFilterArea(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
            >
              <option value="">Todas las áreas</option>
              {tableAreaOptions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1 min-w-0">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
              Seguimiento
            </label>
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value)}
              className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
            >
              <option value="">Todos</option>
              <option value="Alto">Alto</option>
              <option value="Moderado">Moderado</option>
              <option value="Control periódico">Control periódico</option>
            </select>
          </div>

          <div className="lg:col-span-1 min-w-0">
            <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
              Estado
            </label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
            >
              <option value="">Todos</option>
              <option value="Activo">Activos</option>
              <option value="Retirado">Retirados</option>
            </select>
          </div>

          <div className="lg:col-span-2 min-w-0 flex items-end gap-1">
            <div className="flex-1 min-w-[90px]">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
                Desde
              </label>
              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
                className="w-full min-w-0 px-1.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]"
              />
            </div>
            <div className="flex-1 min-w-[90px]">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5 truncate">
                Hasta
              </label>
              <input
                type="date"
                value={filterDateTo}
                onChange={(e) => setFilterDateTo(e.target.value)}
                className="w-full min-w-0 px-1.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]"
              />
            </div>
            <button
              type="button"
              onClick={resetFilters}
              title="Limpiar filtros"
              className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* 3. Nómina de Personal en Grupos Prioritarios */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Nómina de Personal en Grupos Prioritarios
            </h3>
            <span className="px-2 py-0.5 text-[11px] rounded-full bg-slate-200 dark:bg-slate-800 font-semibold tabular-nums">
              {filteredWorkers.length} registros
            </span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Clic en una fila para abrir ficha clínica completa y programar próxima cita médica
          </span>
        </div>

        <div className="overflow-x-auto custom-scroll">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 px-3">Trabajador / Cédula</th>
                <th className="py-2 px-2">Edad / Sangre</th>
                <th className="py-2 px-2">Cargo / Área</th>
                <th className="py-2 px-2">Grupo(s) Prioritario(s)</th>
                <th className="py-2 px-2">Antropometría / PA</th>
                <th className="py-2 px-2">Última Evolución / Próxima Cita</th>
                <th className="py-2 px-2 text-center">Incap. (d)</th>
                <th className="py-2 px-2 text-center">Seguimiento</th>
                <th className="py-2 px-2 text-center">Estado</th>
                <th className="py-2 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filteredWorkers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    No se encontraron trabajadores con los filtros aplicados.{' '}
                    {canEdit && (
                      <span>
                        Presione <strong>&quot;+ Incluir desde Directorio&quot;</strong> o{' '}
                        <button
                          type="button"
                          onClick={() => setDirectoryModalOpen(true)}
                          className="text-emerald-600 dark:text-emerald-400 font-bold underline cursor-pointer"
                        >
                          alimente desde el Directorio ({sharedWorkers.length})
                        </button>
                        . (Los trabajadores nuevos se crean únicamente en Directorio de Trabajadores).
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                filteredWorkers.map((w, idx) => {
                  const lastEv = getLatestEvolution(w);
                  const incapDays = getWorkerIncapacityDays(w);
                  const alertFlag = hasVitalOrBMIAlert(w);
                  const isRetirado = w.estado === 'Retirado';
                  const rowTint = isRetirado
                    ? 'bg-slate-100/90 dark:bg-slate-900/55 border-l-4 border-l-slate-400/70 opacity-75'
                    : rowTints[idx % rowTints.length];
                  const apptBadge = !isRetirado ? appointmentStatusBadge(w.proximaCita) : null;

                  const priorityStyle =
                    w.prioridad === 'Alto'
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
                      : w.prioridad === 'Moderado'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';

                  return (
                    <tr
                      key={w.id}
                      onClick={() => openClinicalModal(w)}
                      className={`${rowTint} hover:brightness-95 dark:hover:brightness-125 transition cursor-pointer`}
                    >
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5">
                          <span>{w.nombre}</span>
                          {isRetirado && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-600 dark:text-slate-300 border border-slate-400/30 text-[10px] font-semibold">
                              Retirado
                            </span>
                          )}
                          {alertFlag && (
                            <span
                              title="Alerta clínica en signos vitales o IMC"
                              className="w-2 h-2 rounded-full bg-rose-500 inline-block"
                            />
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {w.cedula}
                          {isRetirado && w.fechaRetiro ? ` · Retiro: ${w.fechaRetiro}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <div>{w.edad ? `${w.edad} años` : '—'}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          GS: <strong>{w.sangre || '—'}</strong>
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        <div className="font-medium">{w.cargo || '—'}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {w.area || '—'}
                        </div>
                      </td>
                      <td className="py-2 px-2 max-w-[220px]">
                        <div className="flex flex-wrap gap-1">
                          {(w.grupos || []).map((g) => (
                            <span
                              key={g}
                              className="inline-block px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 text-[10px]"
                            >
                              {g}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <div className="text-[11px]">
                          IMC: <strong>{w.imc || '—'}</strong>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          PA: {lastEv?.ta ? lastEv.ta : w.pa || '—'}
                        </div>
                      </td>
                      <td className="py-2 px-2 max-w-[230px]">
                        {lastEv ? (
                          <div>
                            <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                              {lastEv.fecha}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {parseEvolutionDiagnoses(lastEv).map((d, dIdx) => (
                                <span
                                  key={`${d}-${dIdx}`}
                                  title={d}
                                  className="inline-block max-w-[200px] truncate px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20 text-[10px] font-medium"
                                >
                                  {d}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Sin evoluciones</span>
                        )}
                        {apptBadge && (
                          <span
                            className={`mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${apptBadge.className}`}
                          >
                            <CalendarClock className="w-3 h-3" />
                            <span>{apptBadge.label}</span>
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-2 px-2 text-center font-bold tabular-nums ${
                          incapDays > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'
                        }`}
                      >
                        {incapDays}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${priorityStyle}`}
                        >
                          {w.prioridad}
                        </span>
                      </td>
                      <td
                        className="py-2 px-2 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => handleToggleWorkerStatus(w)}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold transition cursor-pointer ${
                            isRetirado
                              ? 'bg-slate-500/15 hover:bg-emerald-500/20 text-slate-600 dark:text-slate-300 border-slate-400/35'
                              : 'bg-emerald-500/15 hover:bg-amber-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                          }`}
                        >
                          {isRetirado ? 'Retirado ↺' : 'Activo ⇄'}
                        </button>
                      </td>
                      <td
                        className="py-2 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openClinicalModal(w)}
                            className="px-2 py-1 rounded bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-400 font-semibold text-[11px] cursor-pointer"
                          >
                            Ficha
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExportWorkerPDF(w)}
                            className="px-2 py-1 rounded bg-sky-600/15 hover:bg-sky-600/25 text-sky-700 dark:text-sky-400 font-semibold text-[11px] cursor-pointer"
                          >
                            PDF
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditWorkerModal(w)}
                                title="Editar datos base"
                                className="p-1.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteWorker(w)}
                                title="Eliminar trabajador"
                                className="p-1.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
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
      </section>

      {/* 4. Estadística Epidemiológica al final */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-3 pt-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-collapsible-tab="true"
              onClick={() => setStatsDrawerOpen((prev) => !prev)}
              className={`collapsible-tab-trigger px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-t-lg border-b-2 border-emerald-500 text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900 flex items-center gap-2 cursor-pointer ${
                !statsDrawerOpen ? 'collapsible-tab-collapsed' : ''
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Estadística Epidemiológica</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center gap-0.5">
                {statsDrawerOpen ? (
                  <>
                    Ocultar <ChevronUp className="w-3 h-3" />
                  </>
                ) : (
                  <>
                    Mostrar <ChevronDown className="w-3 h-3" />
                  </>
                )}
              </span>
            </button>

            <div className="flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => {
                  setStatsDrawerOpen(true);
                  setActiveBottomTab('charts');
                }}
                className={`px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-t-lg border-b-2 transition cursor-pointer ${
                  activeBottomTab === 'charts'
                    ? 'border-sky-500 text-sky-600 dark:text-sky-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                Gráficos Estadísticos SSO
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatsDrawerOpen(true);
                  setActiveBottomTab('morbidity');
                }}
                className={`px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-t-lg border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
                  activeBottomTab === 'morbidity'
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                <span>Morbilidad por Patología</span>
                <span className="px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px]">
                  {pathStats.length}
                </span>
              </button>
            </div>
          </div>
        </div>

        <div
          className="collapsible-panel-shell"
          data-open={statsDrawerOpen}
          aria-hidden={!statsDrawerOpen}
        >
          <div className="collapsible-panel-inner">
            <div>
            {activeBottomTab === 'charts' ? (
              <div className="p-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-4 bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Distribución por Grupo Prioritario
                    </h4>
                    <span className="text-[11px] text-slate-400">Nómina filtrada</span>
                  </div>
                  <div className="h-60 relative">
                    <canvas ref={chartGroupsCanvasRef} />
                  </div>
                </div>

                <div className="lg:col-span-4 bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Estadística por Patología
                    </h4>
                    <span className="text-[11px] text-indigo-500 font-semibold">
                      {pathStats.length} patologías
                    </span>
                  </div>
                  <div className="h-60 relative">
                    <canvas ref={chartPathCanvasRef} />
                  </div>
                </div>

                <div className="lg:col-span-4 bg-slate-50/70 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Personal Vulnerable por Áreas
                    </h4>
                    <span className="text-[11px] text-emerald-500 font-semibold">
                      Trabajadores
                    </span>
                  </div>
                  <div className="h-60 relative">
                    <canvas ref={chartAreasCanvasRef} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={morbiditySearch}
                      onChange={(e) => setMorbiditySearch(e.target.value)}
                      placeholder="Filtrar patología en esta tabla..."
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs w-64 focus:outline-none focus:border-indigo-500"
                    />
                    <span className="text-[11px] text-slate-400">
                      Clic en una fila para filtrar la nómina superior
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFilterPathology('')}
                      className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer"
                    >
                      Mostrar todas en nómina
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogModalOpen(true)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-xs font-semibold cursor-pointer"
                    >
                      + Gestionar catálogo
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-2 px-3 w-10">#</th>
                        <th className="py-2 px-3">Patología / Diagnóstico CIE-10</th>
                        <th className="py-2 px-3 text-center">Atenciones</th>
                        <th className="py-2 px-3 text-center">Trabajadores</th>
                        <th className="py-2 px-3 w-56">Frecuencia Relativa (%)</th>
                        <th className="py-2 px-3 text-center">Días Incap.</th>
                        <th className="py-2 px-3 text-right">Filtro Nómina</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {visiblePathStats.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400">
                            No hay patologías registradas con el criterio actual.
                          </td>
                        </tr>
                      ) : (
                        visiblePathStats.map((item, idx) => {
                          const pct = totalAtencionesGlobal
                            ? ((item.atenciones / totalAtencionesGlobal) * 100).toFixed(1)
                            : '0.0';
                          const isSelected = filterPathology === item.diagnostico;
                          const barColor = DISTINCT_PALETTE[idx % DISTINCT_PALETTE.length];
                          return (
                            <tr
                              key={item.diagnostico}
                              onClick={() =>
                                setFilterPathology((prev) =>
                                  prev === item.diagnostico ? '' : item.diagnostico
                                )
                              }
                              className={`cursor-pointer transition ${
                                isSelected
                                  ? 'bg-indigo-500/10'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-2 px-3 font-mono text-slate-400">{idx + 1}</td>
                              <td className="py-2 px-3 font-semibold flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                                  style={{ background: barColor }}
                                />
                                <span>{item.diagnostico}</span>
                              </td>
                              <td className="py-2 px-3 text-center font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
                                {item.atenciones}
                              </td>
                              <td className="py-2 px-3 text-center font-semibold tabular-nums">
                                {item.trabajadores}
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{ width: `${pct}%`, background: barColor }}
                                    />
                                  </div>
                                  <span className="text-[11px] font-mono w-12 text-right tabular-nums">
                                    {pct}%
                                  </span>
                                </div>
                              </td>
                              <td
                                className={`py-2 px-3 text-center font-semibold tabular-nums ${
                                  item.diasIncap > 0
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {item.diasIncap} d
                              </td>
                              <td className="py-2 px-3 text-right">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                    isSelected
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {isSelected ? 'Filtro activo ✕' : 'Filtrar nómina'}
                                </span>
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
          </div>
        </div>
      </section>

      {/* MODAL 1: CREAR / EDITAR FICHA BASE DEL TRABAJADOR */}
      {workerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50 dark:bg-slate-800/60">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  {workerForm.id
                    ? `Editar Ficha Base · ${workerForm.nombre}`
                    : 'Incluir Trabajador desde Directorio · Grupo Prioritario'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {workerForm.id
                    ? 'Vinculado al Directorio de Trabajadores (trabajadores_pecs) · Incluye Próxima Cita Médica'
                    : 'Seleccione un trabajador existente del Directorio de Trabajadores (solo ahí se registran trabajadores nuevos)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkerModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-500/30 text-xs font-semibold flex items-center gap-1 transition shrink-0 cursor-pointer"
              >
                <span>Cerrar</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveWorkerForm}
              className="p-4 space-y-3 max-h-[82vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="lg:col-span-2 relative">
                  <label className="block text-[11px] font-semibold mb-0.5">
                    NOMBRE COMPLETO *
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={workerForm.nombre}
                    onFocus={() => setNameSuggestionsOpen(true)}
                    onBlur={() => {
                      window.setTimeout(() => setNameSuggestionsOpen(false), 150);
                    }}
                    onChange={(e) => {
                      setWorkerForm((p) => ({
                        ...p,
                        nombre: e.target.value,
                        ...(p.id ? {} : { cedula: '' }),
                      }));
                      setNameSuggestionsOpen(true);
                    }}
                    placeholder="Escriba apellidos o nombres del Directorio..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                  {!workerForm.id && (
                    <div className="mt-1 text-[10px]">
                      {workerForm.cedula &&
                      sharedWorkers.some(
                        (sw) => (sw.workerId || '').trim() === workerForm.cedula.trim()
                      ) ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          ✓ Trabajador vinculado al Directorio de Trabajadores
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          Seleccione un trabajador del Directorio (para agregar nuevos, vaya a Directorio de Trabajadores).
                        </span>
                      )}
                    </div>
                  )}
                  {nameSuggestionsOpen &&
                    workerForm.nombre.trim().length > 0 &&
                    namePickerMatches.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-50 max-h-56 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                        {namePickerMatches.map((sw) => (
                          <button
                            key={sw.workerId}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applySharedWorkerToForm(sw);
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {sw.workerName}
                              </div>
                              {sw.workerRole && (
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                  {sw.workerRole}
                                </div>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                              {sw.workerId}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">CÉDULA *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={10}
                    pattern="\d{10}"
                    readOnly={!workerForm.id}
                    value={workerForm.cedula}
                    onChange={(e) => {
                      if (!workerForm.id) return;
                      setWorkerForm((p) => ({
                        ...p,
                        cedula: sanitizeCedulaDigits(e.target.value),
                      }));
                    }}
                    placeholder={workerForm.id ? '17XXXXXXXX (10 dígitos)' : 'Auto desde Directorio'}
                    title="10 dígitos numéricos sin guiones (-)"
                    className={`w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono tabular-nums ${
                      workerForm.id
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'bg-slate-200/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 cursor-not-allowed'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    FECHA NACIMIENTO
                  </label>
                  <input
                    type="date"
                    value={workerForm.fechaNac}
                    onChange={(e) => {
                      const val = e.target.value;
                      const calcAge = calculateAgeFromBirthDate(val);
                      setWorkerForm((p) => ({
                        ...p,
                        fechaNac: val,
                        edad: calcAge || p.edad,
                      }));
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">EDAD (años)</label>
                  <input
                    type="number"
                    min={15}
                    max={99}
                    value={workerForm.edad}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, edad: e.target.value }))
                    }
                    placeholder="Auto / manual"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">CARGO *</label>
                  <input
                    type="text"
                    required
                    value={workerForm.cargo}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, cargo: e.target.value }))
                    }
                    placeholder="Ej. Operador Vacuum, Técnico SSO"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    ÁREA DE TRABAJO *
                  </label>
                  <input
                    type="text"
                    required
                    list="pg07-areas-list"
                    value={workerForm.area}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, area: e.target.value }))
                    }
                    placeholder="Ej. OPERACIONES"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                  <datalist id="pg07-areas-list">
                    {areaOptions.map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    F. INICIO TRABAJO
                  </label>
                  <input
                    type="date"
                    value={workerForm.fechaInicio}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, fechaInicio: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">PESO (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={workerForm.peso}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, peso: e.target.value }))
                    }
                    placeholder="72.5"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    TALLA (cm o m)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={workerForm.talla}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, talla: e.target.value }))
                    }
                    placeholder="170 o 1.70"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    CINTURA (cm)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={workerForm.cintura}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, cintura: e.target.value }))
                    }
                    placeholder="84"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">IMC (Auto)</label>
                  <input
                    type="text"
                    readOnly
                    value={bmiPreview}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    PA BASAL (mmHg)
                  </label>
                  <input
                    type="text"
                    value={workerForm.pa}
                    onChange={(e) => setWorkerForm((p) => ({ ...p, pa: e.target.value }))}
                    placeholder="120/80"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">T. SANGRE</label>
                  <select
                    value={workerForm.sangre}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, sangre: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  >
                    <option value="">Seleccionar</option>
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                {(() => {
                  const cardio = calculateWaistToHeightRisk(
                    workerForm.cintura,
                    workerForm.talla
                  );
                  if (cardio.ratio === null) return null;
                  return (
                    <div
                      className={`col-span-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                        cardio.riskLevel === 'low'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      Índice Cintura/Talla: <strong>{cardio.ratioLabel}</strong> — {cardio.title}. {cardio.description}
                    </div>
                  );
                })()}
              </div>

              {/* Próxima Cita Médica (Recordatorio automático en Pendientes) */}
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-amber-800 dark:text-amber-300 mb-0.5 flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Fecha de Próxima Cita Médica (auto-agrega a Pendientes)</span>
                  </label>
                  <input
                    type="date"
                    value={workerForm.proximaCita}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, proximaCita: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-500/40 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-800 dark:text-amber-300 mb-0.5">
                    Motivo / Nota de Próxima Cita Médica
                  </label>
                  <input
                    type="text"
                    value={workerForm.proximaCitaNota}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, proximaCitaNota: e.target.value }))
                    }
                    placeholder="Ej. Control TA + exámenes de laboratorio"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-500/40 text-xs"
                  />
                </div>
              </div>

              {/* Grupos Prioritarios */}
              <div className="bg-emerald-500/5 border border-emerald-500/25 rounded-xl p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Clasificación de Grupo(s) Prioritario(s) *
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Estado:</span>
                      <select
                        value={workerForm.estado}
                        onChange={(e) => {
                          const st = e.target.value as 'Activo' | 'Retirado';
                          setWorkerForm((p) => ({
                            ...p,
                            estado: st,
                            fechaRetiro:
                              st === 'Retirado' ? p.fechaRetiro || getTodayISO() : '',
                          }));
                        }}
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                      >
                        <option value="Activo">Activo</option>
                        <option value="Retirado">Retirado</option>
                      </select>
                    </div>
                    {workerForm.estado === 'Retirado' && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500">F. Retiro:</span>
                        <input
                          type="date"
                          value={workerForm.fechaRetiro}
                          onChange={(e) =>
                            setWorkerForm((p) => ({ ...p, fechaRetiro: e.target.value }))
                          }
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Seguimiento:</span>
                      <select
                        value={workerForm.prioridad}
                        onChange={(e) =>
                          setWorkerForm((p) => ({
                            ...p,
                            prioridad: e.target.value as PriorityLevel,
                          }))
                        }
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                      >
                        <option value="Alto">Alto</option>
                        <option value="Moderado">Moderado</option>
                        <option value="Control periódico">Control periódico</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-xs">
                  {priorityGroupsCatalog.map((group) => {
                    const checked = workerForm.grupos.includes(group);
                    return (
                      <div
                        key={group}
                        className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:border-emerald-500"
                      >
                        <label className="flex items-center gap-1.5 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setWorkerForm((p) => ({
                                ...p,
                                grupos: e.target.checked
                                  ? [...p.grupos, group]
                                  : p.grupos.filter((g) => g !== group),
                              }))
                            }
                            className="rounded text-emerald-600 focus:ring-emerald-500 shrink-0"
                          />
                          <span className="truncate" title={group}>
                            {group}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemovePriorityGroupOption(group)}
                          title="Quitar opción de grupo"
                          className="text-rose-500 hover:bg-rose-500/15 px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-500/15">
                  <input
                    type="text"
                    value={newGroupInput}
                    onChange={(e) => setNewGroupInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddPriorityGroupOption();
                      }
                    }}
                    placeholder="Escribir nueva clasificación de grupo prioritario..."
                    className="flex-1 min-w-[200px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddPriorityGroupOption()}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    + Agregar opción
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const merged = [...priorityGroupsCatalog];
                      DEFAULT_PRIORITY_GROUPS.forEach((g) => {
                        if (!merged.includes(g)) merged.push(g);
                      });
                      void onSaveData(workers, merged, undefined);
                      onNotify('Grupos prioritarios base restaurados.', 'info');
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-[11px] cursor-pointer"
                  >
                    Restaurar base
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    Antecedentes Patológicos Personales
                  </label>
                  <textarea
                    rows={2}
                    value={workerForm.antPersonales}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, antPersonales: e.target.value }))
                    }
                    placeholder="Ej. HTA controlada, Diabetes Mellitus tipo 2..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    Antecedentes Patológicos Familiares
                  </label>
                  <textarea
                    rows={2}
                    value={workerForm.antFamiliares}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, antFamiliares: e.target.value }))
                    }
                    placeholder="Ej. Padre con cardiopatía isquémica..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-0.5">
                    Medicación Actual
                  </label>
                  <textarea
                    rows={2}
                    value={workerForm.medicacion}
                    onChange={(e) =>
                      setWorkerForm((p) => ({ ...p, medicacion: e.target.value }))
                    }
                    placeholder="Ej. Losartán 50 mg VO QD..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setWorkerModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow cursor-pointer"
                >
                  Guardar Ficha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: FICHA CLÍNICA Y EVOLUCIONES MÉDICAS */}
      {clinicalWorker && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-5xl shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-2 bg-slate-50 dark:bg-slate-800/70">
              <div className="flex-1 min-w-[240px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono text-[11px] font-bold">
                    {getPriorityCodeWithRev(getBrandConfig())}
                  </span>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    {clinicalWorker.nombre}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      clinicalWorker.estado === 'Retirado'
                        ? 'bg-slate-500/20 text-slate-600 dark:text-slate-300 border-slate-400/35'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                    }`}
                  >
                    {clinicalWorker.estado === 'Retirado'
                      ? `Retirado${clinicalWorker.fechaRetiro ? ` (${clinicalWorker.fechaRetiro})` : ''}`
                      : 'Activo'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Cédula: {clinicalWorker.cedula} · {clinicalWorker.cargo} · {clinicalWorker.area} · Grupo(s):{' '}
                  {(clinicalWorker.grupos || []).join(', ')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleToggleWorkerStatus(clinicalWorker)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      clinicalWorker.estado === 'Retirado'
                        ? 'bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-500/15 hover:bg-amber-500/20 text-slate-700 dark:text-slate-200 border-slate-400/35'
                    }`}
                  >
                    {clinicalWorker.estado === 'Retirado'
                      ? '↺ Reactivar a Activo'
                      : 'Marcar como Retirado'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleExportWorkerPDF(clinicalWorker)}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
                >
                  Imprimir / PDF Ficha
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = clinicalWorker;
                      setClinicalWorkerId(null);
                      openEditWorkerModal(target);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-semibold transition cursor-pointer"
                  >
                    Editar Datos Base
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setClinicalWorkerId(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-500/30 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                >
                  <span>Cerrar</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3 max-h-[84vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">EDAD / F. NAC</span>
                  <strong>{clinicalWorker.edad || '—'} años</strong> ({clinicalWorker.fechaNac || '—'})
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">F. INICIO TRABAJO</span>
                  <strong>{clinicalWorker.fechaInicio || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">PESO / TALLA</span>
                  <strong>
                    {clinicalWorker.peso || '—'} kg / {normalizeHeightToCm(clinicalWorker.talla) || '—'} cm
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">CINTURA / RIESGO CM</span>
                  {(() => {
                    const cRisk = calculateWaistToHeightRisk(
                      clinicalWorker.cintura,
                      clinicalWorker.talla
                    );
                    return (
                      <strong
                        className={
                          cRisk.riskLevel === 'low'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : cRisk.riskLevel === 'elevated'
                              ? 'text-rose-600 dark:text-rose-400'
                              : ''
                        }
                      >
                        {cRisk.cinturaCm !== null ? `${cRisk.cinturaCm} cm` : '—'}
                        {cRisk.ratio !== null ? ` (${cRisk.ratioLabel})` : ''}
                      </strong>
                    );
                  })()}
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">IMC BASAL</span>
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {clinicalWorker.imc || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">PA BASAL</span>
                  <strong>{clinicalWorker.pa || '—'} mmHg</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">TIPO DE SANGRE</span>
                  <strong>{clinicalWorker.sangre || '—'}</strong>
                </div>
                <div>
                  <span className="text-amber-600 dark:text-amber-400 font-semibold block text-[10px]">
                    PRÓXIMA CITA MÉDICA
                  </span>
                  <strong className="text-amber-700 dark:text-amber-300">
                    {clinicalWorker.proximaCita || 'Sin programar'}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                    Antecedentes Patológicos Personales
                  </span>
                  <p>{clinicalWorker.antPersonales || 'Sin antecedentes registrados'}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                    Antecedentes Patológicos Familiares
                  </span>
                  <p>{clinicalWorker.antFamiliares || 'Sin antecedentes registrados'}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">
                    Medicación Actual
                  </span>
                  <p>{clinicalWorker.medicacion || 'Ninguna'}</p>
                </div>
              </div>

              {/* Formulario Nueva Evolución */}
              {canEdit && (
                <div className="border border-emerald-500/30 bg-emerald-500/5 rounded-xl p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Stethoscope className="w-3.5 h-3.5" />
                      <span>Registrar Nueva Evolución Médica</span>
                    </h4>
                    <span className="text-[11px] text-slate-400">
                      Incluye fecha de Próxima Cita Médica sincronizada con Recordatorios de Pendientes
                    </span>
                  </div>

                  <form onSubmit={handleSaveEvolution} className="space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-11 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Fecha *
                        </label>
                        <input
                          type="date"
                          required
                          value={evForm.fecha}
                          onChange={(e) => setEvForm((p) => ({ ...p, fecha: e.target.value }))}
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          TA (mmHg)
                        </label>
                        <input
                          type="text"
                          value={evForm.ta}
                          onChange={(e) => setEvForm((p) => ({ ...p, ta: e.target.value }))}
                          placeholder="120/80"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          FC (lpm)
                        </label>
                        <input
                          type="number"
                          value={evForm.fc}
                          onChange={(e) => setEvForm((p) => ({ ...p, fc: e.target.value }))}
                          placeholder="76"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          F.R (rpm)
                        </label>
                        <input
                          type="number"
                          value={evForm.fr}
                          onChange={(e) => setEvForm((p) => ({ ...p, fr: e.target.value }))}
                          placeholder="16"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          SatO2 (%)
                        </label>
                        <input
                          type="number"
                          min={50}
                          max={100}
                          value={evForm.sato2}
                          onChange={(e) => setEvForm((p) => ({ ...p, sato2: e.target.value }))}
                          placeholder="98"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Peso (kg)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={evForm.peso}
                          onChange={(e) => setEvForm((p) => ({ ...p, peso: e.target.value }))}
                          placeholder="72.5"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Talla (cm)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={evForm.talla}
                          onChange={(e) => setEvForm((p) => ({ ...p, talla: e.target.value }))}
                          placeholder="170"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Cintura (cm)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={evForm.cintura}
                          onChange={(e) => setEvForm((p) => ({ ...p, cintura: e.target.value }))}
                          placeholder="84"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Días Incap.
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={evForm.diasIncapacidad}
                          onChange={(e) =>
                            setEvForm((p) => ({ ...p, diasIncapacidad: e.target.value }))
                          }
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 mb-0.5">
                          Próxima Cita Médica
                        </label>
                        <input
                          type="date"
                          value={evForm.proximaCita}
                          onChange={(e) =>
                            setEvForm((p) => ({ ...p, proximaCita: e.target.value }))
                          }
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-amber-500/50 text-xs font-semibold"
                        />
                      </div>
                    </div>
                    {(() => {
                      const evBmi = calculateBMIValue(evForm.peso, evForm.talla);
                      const evRisk = calculateWaistToHeightRisk(
                        evForm.cintura,
                        evForm.talla
                      );
                      if (!evBmi.label && evRisk.ratio === null) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {evBmi.label && (
                            <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold">
                              IMC: {evBmi.label}
                            </span>
                          )}
                          {evRisk.ratio !== null && (
                            <span
                              className={`px-2 py-0.5 rounded font-bold ${
                                evRisk.riskLevel === 'low'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              Cintura/Talla: {evRisk.ratioLabel} ({evRisk.title})
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-start">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Motivo de Consulta *
                        </label>
                        <input
                          type="text"
                          required
                          value={evForm.motivo}
                          onChange={(e) => setEvForm((p) => ({ ...p, motivo: e.target.value }))}
                          placeholder="Control periódico / Sintomatología"
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Evolución Clínica *
                        </label>
                        <input
                          type="text"
                          required
                          value={evForm.evolucion}
                          onChange={(e) =>
                            setEvForm((p) => ({ ...p, evolucion: e.target.value }))
                          }
                          placeholder="Paciente estable, sin signos de alarma..."
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <div className="relative">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <label className="text-[10px] font-semibold uppercase">
                            Diagnósticos (Patologías) *
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => addDiagnosisToForm(evForm.diagnostico)}
                              className="text-[10px] text-sky-600 dark:text-sky-400 hover:underline font-semibold cursor-pointer"
                            >
                              + Agregar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const target =
                                  evForm.diagnostico.trim() ||
                                  evForm.diagnosticos[evForm.diagnosticos.length - 1] ||
                                  '';
                                void handleAddDiagnosisToCatalog(target);
                              }}
                              className="text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                            >
                              + Catálogo
                            </button>
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            required={evForm.diagnosticos.length === 0}
                            value={evForm.diagnostico}
                            onFocus={() => setDiagSuggestionsOpen(true)}
                            onBlur={() => setTimeout(() => setDiagSuggestionsOpen(false), 160)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && evForm.diagnostico.trim()) {
                                e.preventDefault();
                                addDiagnosisToForm(evForm.diagnostico);
                              }
                            }}
                            onChange={(e) => {
                              setEvForm((p) => ({ ...p, diagnostico: e.target.value }));
                              setDiagSuggestionsOpen(true);
                            }}
                            placeholder={
                              evForm.diagnosticos.length > 0
                                ? 'Agregar otro diagnóstico CIE-10...'
                                : 'Escriba CIE-10 o patología...'
                            }
                            className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                          />
                        </div>
                        {evForm.diagnosticos.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {evForm.diagnosticos.map((diag, dIdx) => (
                              <span
                                key={`${diag}-${dIdx}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[10px] font-semibold max-w-full"
                              >
                                <span className="truncate">{diag}</span>
                                <button
                                  type="button"
                                  onClick={() => removeDiagnosisFromForm(dIdx)}
                                  className="text-rose-500 hover:text-rose-700 font-bold cursor-pointer shrink-0"
                                  title="Quitar diagnóstico"
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        {diagSuggestionsOpen && (
                          <div className="absolute left-0 right-0 top-[46px] max-h-48 overflow-y-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-2xl z-50 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                            {filteredDiagSuggestions.map((diag) => (
                              <button
                                key={diag}
                                type="button"
                                onMouseDown={(ev) => {
                                  ev.preventDefault();
                                  addDiagnosisToForm(diag);
                                }}
                                className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-500/15 flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="truncate">{diag}</span>
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                                  + Añadir
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase mb-0.5">
                          Tratamiento / Indicaciones *
                        </label>
                        <input
                          type="text"
                          required
                          value={evForm.tratamiento}
                          onChange={(e) =>
                            setEvForm((p) => ({ ...p, tratamiento: e.target.value }))
                          }
                          placeholder="Continuar esquema, control..."
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm cursor-pointer"
                      >
                        Guardar Evolución
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Tabla de evoluciones */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Historial de Evoluciones Médicas
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {(clinicalWorker.evoluciones || []).length} atención(es)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100/70 dark:bg-slate-800/40 text-[10px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="py-1.5 px-2">Fecha</th>
                        <th className="py-1.5 px-2">Motivo</th>
                        <th className="py-1.5 px-2">Evolución</th>
                        <th className="py-1.5 px-2">TA</th>
                        <th className="py-1.5 px-2">FC</th>
                        <th className="py-1.5 px-2">SatO2</th>
                        <th className="py-1.5 px-2">Antropometría</th>
                        <th className="py-1.5 px-2">Diagnóstico</th>
                        <th className="py-1.5 px-2">Tratamiento</th>
                        <th className="py-1.5 px-2 text-center">Incap.</th>
                        <th className="py-1.5 px-2">Próx. Cita</th>
                        {canEdit && <th className="py-1.5 px-2 text-right">Acc.</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {(clinicalWorker.evoluciones || []).length === 0 ? (
                        <tr>
                          <td
                            colSpan={canEdit ? 12 : 11}
                            className="py-6 text-center text-slate-400"
                          >
                            No hay evoluciones médicas registradas para este trabajador.
                          </td>
                        </tr>
                      ) : (
                        [...(clinicalWorker.evoluciones || [])]
                          .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
                          .map((ev) => (
                            <tr
                              key={ev.id}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-1.5 px-2 whitespace-nowrap font-semibold tabular-nums">
                                {ev.fecha}
                              </td>
                              <td className="py-1.5 px-2">{ev.motivo}</td>
                              <td className="py-1.5 px-2">{ev.evolucion}</td>
                              <td className="py-1.5 px-2 whitespace-nowrap">{ev.ta || '—'}</td>
                              <td className="py-1.5 px-2">{ev.fc || '—'}</td>
                              <td className="py-1.5 px-2">{ev.sato2 ? `${ev.sato2}%` : '—'}</td>
                              <td className="py-1.5 px-2 whitespace-nowrap text-[11px] tabular-nums">
                                {[
                                  ev.peso ? `${ev.peso}kg` : '',
                                  ev.talla ? `${normalizeHeightToCm(ev.talla)}cm` : '',
                                  ev.cintura ? `Cint.${ev.cintura}cm` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </td>
                              <td className="py-1.5 px-2 font-medium text-sky-600 dark:text-sky-400">
                                <div className="flex flex-wrap gap-1">
                                  {parseEvolutionDiagnoses(ev).map((d, dIdx) => (
                                    <span
                                      key={`${d}-${dIdx}`}
                                      className="inline-block px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/20 text-[10px]"
                                    >
                                      {d}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-1.5 px-2">{ev.tratamiento}</td>
                              <td
                                className={`py-1.5 px-2 text-center font-bold tabular-nums ${
                                  Number(ev.diasIncapacidad) > 0 ? 'text-amber-500' : ''
                                }`}
                              >
                                {ev.diasIncapacidad || 0}
                              </td>
                              <td className="py-1.5 px-2 whitespace-nowrap font-semibold text-amber-600 dark:text-amber-400">
                                {ev.proximaCita || '—'}
                              </td>
                              {canEdit && (
                                <td className="py-1.5 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEvolution(ev.id)}
                                    className="text-rose-500 hover:underline text-[11px] cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: DIRECTORIO COMPARTIDO (trabajadores_pecs) */}
      {directoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60">
              <div>
                <h3 className="font-bold text-sm">
                  Directorio General de Trabajadores (trabajadores_pecs)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Vincula personal del directorio directamente a Grupos Prioritarios o gestiona su estado Activo / Retirado
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDirectoryModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-600 hover:text-white border border-rose-500/30 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <span>Cerrar</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder="Buscar por nombre, cédula, cargo o área..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                />
                <select
                  value={dirStatusFilter}
                  onChange={(e) => setDirStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                >
                  <option value="">Todos los estados</option>
                  <option value="Activo">Activos</option>
                  <option value="Retirado">Retirados</option>
                </select>
              </div>

              <div className="max-h-[58vh] overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-3">Trabajador</th>
                      <th className="py-2 px-2">Cédula</th>
                      <th className="py-2 px-2">Cargo / Área</th>
                      <th className="py-2 px-2">Grupo Prioritario</th>
                      <th className="py-2 px-2 text-center">Estado</th>
                      <th className="py-2 px-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {directoryModalRows.map((row) => (
                      <tr
                        key={row.cedula}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2 px-3 font-bold">{row.nombre}</td>
                        <td className="py-2 px-2 font-mono text-[11px]">{row.cedula}</td>
                        <td className="py-2 px-2">
                          <div>{row.cargo || '—'}</div>
                          <div className="text-[11px] text-slate-400">{row.area || '—'}</div>
                        </td>
                        <td className="py-2 px-2 text-[11px]">
                          {row.priorityWorker
                            ? (row.priorityWorker.grupos || []).join(', ')
                            : 'No incluido aún'}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              row.estado === 'Retirado'
                                ? 'bg-slate-500/20 text-slate-600 dark:text-slate-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {row.estado}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          {row.priorityWorker ? (
                            <button
                              type="button"
                              onClick={() => {
                                setDirectoryModalOpen(false);
                                openClinicalModal(row.priorityWorker!);
                              }}
                              className="px-2.5 py-1 rounded bg-sky-600/15 hover:bg-sky-600/25 text-sky-700 dark:text-sky-400 text-[11px] font-semibold cursor-pointer"
                            >
                              Abrir Ficha
                            </button>
                          ) : (
                            canEdit &&
                            row.sharedWorker && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDirectoryModalOpen(false);
                                  openNewWorkerModal(row.sharedWorker);
                                }}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                + Incluir en Prioritarios
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: CATÁLOGO DE PATOLOGÍAS */}
      {catalogModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
              <div>
                <h3 className="font-bold text-sm">Catálogo de Patologías / Diagnósticos</h3>
                <p className="text-[11px] text-slate-400">
                  Sincronizado en Firestore junto con Grupos Prioritarios
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-600 hover:text-white border border-rose-500/30 text-xs font-semibold cursor-pointer"
              >
                Cerrar ✕
              </button>
            </div>

            <div className="p-4 space-y-3">
              {canEdit && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAddDiagnosisToCatalog(newCatalogInput);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    required
                    value={newCatalogInput}
                    onChange={(e) => setNewCatalogInput(e.target.value)}
                    placeholder="Ej. E11.9 Diabetes mellitus tipo 2..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    + Agregar
                  </button>
                </form>
              )}

              <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                {diagnosisCatalog.map((diag, idx) => (
                  <div
                    key={diag}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <span className="font-medium">{diag}</span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveDiagnosisFromCatalog(idx)}
                        className="text-rose-500 hover:bg-rose-500/10 px-2 py-0.5 rounded text-[11px] cursor-pointer"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {canEdit && (
                <div className="flex justify-between items-center pt-1">
                  <button
                    type="button"
                    onClick={handleResetDefaultDiagnosisCatalog}
                    className="text-xs text-slate-500 hover:text-indigo-500 underline cursor-pointer"
                  >
                    Restaurar catálogo base CIE-10
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
