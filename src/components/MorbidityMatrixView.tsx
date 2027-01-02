import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import { Calendar, ChevronDown, Database, Package, Pencil, Plus, Trash2, X } from 'lucide-react';
import { EditableText } from './EditableText';
import { SegmentedTabs } from './SegmentedTabs';
import {
  getBrandConfig,
  sanitizeFilenameToken,
} from '../utils/brandingConfig';
import {
  calculateAgeFromBirthDate,
  findWorkAreaByLabel,
  getWorkAreaLabel,
  MD19_AREAS,
  MD19_MONTHS,
  type InventoryItem,
  type Md19InventoryUsage,
  type Md19Record,
  type Md19VaccineDetail,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  calculateBMIValue,
  calculateWaistToHeightRisk,
  normalizeHeightToCm,
  normalizeMd19Record,
  normalizeWaistToCm,
  parseMetricNumber,
} from '../utils/clinicalCloudSync';
import { AutocompleteInput } from './AutocompleteInput';
import {
  loadFieldHistory,
  mergeUniquePhrases,
  recordFieldPhrases,
  removeFieldPhrase,
} from '../utils/fieldSuggestions';
import {
  DEFAULT_VACCINE_SCHEME,
  getWorkerVaccineDoses,
} from '../utils/vaccineScheme';

Chart.register(...registerables);

export type { Md19Record };

const TEMPLATE_B64_KEY = 'pecs_ssa_md19_template_b64_v1';

const MONTHS = MD19_MONTHS;

const SHEET_MAP: Record<string, string> = {
  ENERO: 'ENERO',
  FEBRERO: 'FEBRERO',
  MARZO: 'MARZO',
  ABRIL: 'ABRIL ',
  MAYO: 'MAYO',
  JUNIO: 'JUNIO',
  JULIO: 'JULIO',
  AGOSTO: 'AGOSTO ',
  SEPTIEMBRE: 'SEPTIEMBRE',
  OCTUBRE: 'OCTUBRE',
  NOVIEMBRE: 'NOVIEMBRE',
  DICIEMBRE: 'DICIEMBRE',
};

const BASE_AREAS = MD19_AREAS;

const PATOLOGIAS = [
  'Enf. Respiratorias',
  'Enf. Osteomusculares',
  'Enf. Digestivas',
  'Enf. Endocrinas Metabólicas',
  'Enf. Dermatológicas',
  'Enf. Genitourológicas',
  'Enf. Cardiocirculatorias',
  'Enf. Oftalmológicas',
  'Enf. Infecciosas y Parasitarias',
  'Enf. SNC',
  'Enf. Oído, Apófisis, Mastoides',
  'Odontológicas',
  'Caídas y Golpes - Traumatismos',
  'Quemaduras',
  'De la Sangre y Hematopoyéticas',
  'Envenenamiento',
  'Otras',
] as const;

const MOTIVO_LABELS = [
  'Consulta',
  'Subsecuente',
  'Urgencia',
  'Preocupac.',
  'Ocupacional',
  'Reintegro',
  'Retiro',
  'Otros',
] as const;

const VAC_LABELS = [
  'Hepatitis A/B',
  'Difteria - Tétanos',
  'Fiebre Tifoidea',
  'Influenza',
] as const;

const VAC_KEYS = ['hep', 'tet', 'tif', 'inf'] as const;

const VAC_BADGE_LABELS = ['Hep A/B', 'Tétanos', 'Tifoidea', 'Influenza'] as const;

interface WorkerQuickInfo {
  nombre: string;
  cargo: string;
  areaIdx: number;
  edad: number | '';
  sexo: 'M' | 'F';
}

interface MorbidityMatrixViewProps {
  records: Md19Record[];
  sharedWorkers: WorkerProfile[];
  operationalAreas: string[];
  immunizationWorkers?: VaccineWorkerRecord[];
  vaccineScheme?: VaccineCatalogItem[];
  canEdit: boolean;
  isDark: boolean;
  onSaveRecords: (nextRecords: Md19Record[], forceAllMonths?: boolean) => Promise<void> | void;
  onSyncWorkerProfile?: (
    worker: WorkerProfile,
    meta?: { sourceId?: string; fecha?: string }
  ) => Promise<void>;
  onSyncVaccineFromMorbidity?: (payload: {
    workerName: string;
    fecha: string;
    cargo?: string;
    area?: string;
    hep?: boolean;
    tet?: boolean;
    tif?: boolean;
    inf?: boolean;
    vaccineDetails?: Record<string, Md19VaccineDetail>;
  }) => Promise<void>;
  inventoryItems?: InventoryItem[];
  onDeductInventoryFromMorbidity?: (payload: {
    recordId: string;
    workerName: string;
    area?: string;
    fecha: string;
    hora?: string;
    usages: Array<{
      itemId: string;
      itemName: string;
      unit: string;
      quantity: number;
      batchId?: string;
      lote?: string;
      expiryDate?: string;
    }>;
    previousUsages?: Array<{
      itemId: string;
      itemName: string;
      unit: string;
      quantity: number;
      batchId?: string;
      lote?: string;
      expiryDate?: string;
    }>;
  }) => Promise<void>;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function loadInitialTemplate(): string | null {
  try {
    return localStorage.getItem(TEMPLATE_B64_KEY) || null;
  } catch {
    return null;
  }
}

function buildExcelRowArray(r: Md19Record, ordNum: number): Array<string | number> {
  const row: Array<string | number> = new Array(60).fill('');
  row[0] = ordNum; // A: ORD.
  row[1] = r.fecha || ''; // B: FECHA
  row[2] = r.hora || ''; // C: HORA
  if (r.areaIdx >= 0 && r.areaIdx < 12) row[3 + r.areaIdx] = 1; // D..O: AREAS
  row[15] = r.nombre || ''; // P: NOMBRES Y APELLIDOS
  row[16] = r.cargo || ''; // Q: CARGO
  row[17] = r.edad !== '' ? Number(r.edad) : ''; // R: EDAD
  if (r.sexo === 'F') row[19] = 1;
  else row[18] = 1; // S..T: SEXO
  if (r.grupoEdadIdx >= 0 && r.grupoEdadIdx < 3) row[20 + r.grupoEdadIdx] = 1; // U..W: GRUPO EDAD
  for (let i = 0; i < 4; i++) if ((r.inmun || [])[i] > 0) row[23 + i] = r.inmun[i]; // X..AA
  for (let i = 0; i < 8; i++) if ((r.motivo || [])[i] > 0) row[27 + i] = r.motivo[i]; // AB..AI
  row[35] = r.dx || ''; // AJ: CIE-10
  for (let i = 0; i < 3; i++) if ((r.enf || [])[i] > 0) row[36 + i] = r.enf[i]; // AK..AM
  for (let i = 0; i < 3; i++) if ((r.acc || [])[i] > 0) row[39 + i] = r.acc[i]; // AN..AP
  row[42] = r.med || ''; // AQ: MEDICACION
  for (let i = 0; i < 17; i++) if ((r.pat || [])[i] > 0) row[43 + i] = r.pat[i]; // AR..BH
  return row;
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
  const bin = window.atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function colNumToLetter(col: number): string {
  let temp: number;
  let letter = '';
  let c = col;
  while (c > 0) {
    temp = (c - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    c = (c - temp - 1) / 26;
  }
  return letter;
}

function resolveSharedAreaIdx(
  w: { workArea?: string; areaIdx?: number | null },
  areas: readonly string[]
): number {
  const label = getWorkAreaLabel(w)
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (label) {
    const matched = areas.findIndex((a) => {
      const aNorm = a
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return aNorm === label || aNorm.includes(label) || label.includes(aNorm);
    });
    if (matched >= 0) return matched;
  }
  if (typeof w.areaIdx === 'number') {
    if (w.areaIdx >= 2 && w.areaIdx <= 13) return w.areaIdx - 2;
    if (w.areaIdx >= 0 && w.areaIdx < areas.length) return w.areaIdx;
  }
  return 0;
}

function getRecordAreaLabel(r: Md19Record, areas: readonly string[]): string {
  if (r.area && r.area.trim()) return r.area.trim().toUpperCase();
  if (r.areaIdx >= 0 && r.areaIdx < areas.length) return areas[r.areaIdx];
  return 'SIN ÁREA';
}

interface RecordFormState {
  id: string;
  mes: string;
  fecha: string;
  hora: string;
  areaIdx: number;
  nombre: string;
  cargo: string;
  edad: string;
  sexo: 'M' | 'F';
  inmun: number[];
  motivo: number[];
  dx: string;
  enfComun: boolean;
  enfOcup: boolean;
  enfDias: string;
  accTrab: boolean;
  accInc: boolean;
  accDias: string;
  med: string;
  pat: number[];
  peso: string;
  talla: string;
  cintura: string;
  vaccineDetails: Record<string, Md19VaccineDetail>;
  inventoryUsed: Md19InventoryUsage[];
}

function getRecordYear(r: Md19Record): string {
  const raw = String(r.fecha || '').trim();
  const isoMatch = raw.match(/^(\d{4})/);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = raw.match(/^\d{1,2}\/\d{1,2}\/(\d{4})/);
  if (dmyMatch) return dmyMatch[1];
  return '2026';
}

function getCurrentMonthName(): string {
  return MONTHS[new Date().getMonth()] || 'ENERO';
}

function getCurrentYearString(): string {
  return String(new Date().getFullYear());
}

function createEmptyFormState(defaultMes: string): RecordFormState {
  const now = new Date();
  return {
    id: '',
    mes: defaultMes === 'ALL' ? MONTHS[now.getMonth()] || 'ENERO' : defaultMes,
    fecha: now.toISOString().slice(0, 10),
    hora: now.toTimeString().slice(0, 5),
    areaIdx: 0,
    nombre: '',
    cargo: '',
    edad: '',
    sexo: 'M',
    inmun: [0, 0, 0, 0],
    motivo: [1, 0, 0, 0, 0, 0, 0, 0],
    dx: '',
    enfComun: false,
    enfOcup: false,
    enfDias: '0',
    accTrab: false,
    accInc: false,
    accDias: '0',
    med: '',
    pat: new Array(17).fill(0),
    peso: '',
    talla: '',
    cintura: '',
    vaccineDetails: {},
    inventoryUsed: [],
  };
}

export function MorbidityMatrixView({
  records,
  sharedWorkers,
  operationalAreas,
  immunizationWorkers = [],
  vaccineScheme = [],
  inventoryItems = [],
  canEdit,
  isDark,
  onSaveRecords,
  onSyncWorkerProfile,
  onSyncVaccineFromMorbidity,
  onDeductInventoryFromMorbidity,
  onRequestConfirm,
  onNotify,
}: MorbidityMatrixViewProps) {
  const AREAS = useMemo(
    () => (operationalAreas.length > 0 ? operationalAreas : [...BASE_AREAS]),
    [operationalAreas]
  );

  const activeVaccineScheme = useMemo(
    () => (vaccineScheme.length > 0 ? vaccineScheme : DEFAULT_VACCINE_SCHEME),
    [vaccineScheme]
  );

  const [templateWorkbookBase64, setTemplateWorkbookBase64] = useState<string | null>(() =>
    loadInitialTemplate()
  );

  const [yearFilter, setYearFilter] = useState<string>(() => getCurrentYearString());
  const [monthFilter, setMonthFilter] = useState<string>(() => getCurrentMonthName());
  const [areaFilter, setAreaFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<'registros' | 'consolidado' | 'patologias'>(
    'registros'
  );
  const [tsvToastMsg, setTsvToastMsg] = useState<string | null>(null);
  const [dataMenuOpen, setDataMenuOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [formState, setFormState] = useState<RecordFormState>(() =>
    createEmptyFormState(getCurrentMonthName())
  );
  const [fieldHistory, setFieldHistory] = useState<Record<string, string[]>>(() =>
    loadFieldHistory()
  );
  const [invPickerItemId, setInvPickerItemId] = useState<string>('');
  const [invPickerQuery, setInvPickerQuery] = useState<string>('');
  const [invPickerDropdownOpen, setInvPickerDropdownOpen] = useState<boolean>(false);
  const [invPickerBatchId, setInvPickerBatchId] = useState<string>('');
  const [invPickerManualExpiry, setInvPickerManualExpiry] = useState<string>('');
  const [invPickerQty, setInvPickerQty] = useState<string>('1');
  const [editingUsageExpiryIdx, setEditingUsageExpiryIdx] = useState<number | null>(null);
  const [originalDeductedUsages, setOriginalDeductedUsages] = useState<Md19InventoryUsage[]>([]);

  const patCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const areaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const patChartRef = useRef<Chart | null>(null);
  const areaChartRef = useRef<Chart | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const dataMenuRef = useRef<HTMLDivElement | null>(null);
  const invPickerRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const persistRecords = (nextRecords: Md19Record[], forceAllMonths = false) => {
    void onSaveRecords(nextRecords, forceAllMonths);
  };

  useEffect(() => {
    return () => {
      if (patChartRef.current) patChartRef.current.destroy();
      if (areaChartRef.current) areaChartRef.current.destroy();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (dataMenuRef.current && !dataMenuRef.current.contains(ev.target as Node)) {
        setDataMenuOpen(false);
      }
      if (invPickerRef.current && !invPickerRef.current.contains(ev.target as Node)) {
        setInvPickerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Directorio rápido alimentado desde Directorio de Trabajadores (sharedWorkers)
  const workerDirectoryMap = useMemo(() => {
    const map = new Map<string, WorkerQuickInfo>();
    records.forEach((r) => {
      if (!r.nombre) return;
      const key = r.nombre.trim().toUpperCase();
      const prev = map.get(key);
      map.set(key, {
        nombre: key,
        cargo: r.cargo || prev?.cargo || '',
        areaIdx: r.area
          ? Math.max(0, AREAS.indexOf(r.area.trim().toUpperCase()))
          : r.areaIdx >= 0
            ? r.areaIdx
            : prev?.areaIdx ?? 0,
        edad: r.edad !== '' ? r.edad : prev?.edad ?? '',
        sexo: r.sexo || prev?.sexo || 'M',
      });
    });
    immunizationWorkers.forEach((w) => {
      const key = (w.nombre || '').trim().toUpperCase();
      if (!key) return;
      const prev = map.get(key);
      const areaMatched = resolveSharedAreaIdx({ workArea: w.area }, AREAS);
      map.set(key, {
        nombre: key,
        cargo: (w.cargo || '').trim().toUpperCase() || prev?.cargo || '',
        areaIdx: areaMatched,
        edad: prev?.edad ?? '',
        sexo: prev?.sexo || 'M',
      });
    });
    sharedWorkers.forEach((w) => {
      const key = (w.workerName || '').trim().toUpperCase();
      if (!key) return;
      const calcAge = calculateAgeFromBirthDate(w.birthDate) || w.workerAge || '';
      const numericAge =
        calcAge !== '' && !Number.isNaN(Number(calcAge)) ? Number(calcAge) : '';
      const prev = map.get(key);
      map.set(key, {
        nombre: key,
        cargo: (w.workerRole || '').trim().toUpperCase() || prev?.cargo || '',
        areaIdx: resolveSharedAreaIdx(w, AREAS),
        edad: numericAge !== '' ? numericAge : (prev?.edad ?? ''),
        sexo: w.sexo === 'F' ? 'F' : prev?.sexo || 'M',
      });
    });
    return map;
  }, [records, sharedWorkers, immunizationWorkers, AREAS]);

  const workerNameSuggestions = useMemo(
    () => Array.from(workerDirectoryMap.keys()).sort(),
    [workerDirectoryMap]
  );

  const cargoSuggestions = useMemo(
    () =>
      mergeUniquePhrases(
        fieldHistory['morb.cargo'] || [],
        records.map((r) => r.cargo),
        sharedWorkers.map((w) => w.workerRole)
      ),
    [fieldHistory, records, sharedWorkers]
  );

  const dxSuggestions = useMemo(
    () =>
      mergeUniquePhrases(
        fieldHistory['morb.cie10'] || [],
        records.map((r) => r.dx)
      ),
    [fieldHistory, records]
  );

  const medSuggestions = useMemo(
    () =>
      mergeUniquePhrases(
        fieldHistory['morb.medicacion'] || [],
        records.map((r) => r.med)
      ),
    [fieldHistory, records]
  );

  const loteSuggestions = useMemo(() => {
    const collected: string[] = [];
    immunizationWorkers.forEach((w) => {
      if (!w.doseDetails) return;
      Object.values(w.doseDetails).forEach((arr) => {
        arr?.forEach((d) => {
          if (d?.lote) collected.push(d.lote);
        });
      });
    });
    records.forEach((r) => {
      if (!r.vaccineDetails) return;
      Object.values(r.vaccineDetails).forEach((d) => {
        if (d?.lote) collected.push(d.lote);
      });
    });
    return mergeUniquePhrases(fieldHistory['imm.lote'] || [], collected);
  }, [fieldHistory, immunizationWorkers, records]);

  const aplicadorSuggestions = useMemo(() => {
    const collected: string[] = [];
    immunizationWorkers.forEach((w) => {
      if (!w.doseDetails) return;
      Object.values(w.doseDetails).forEach((arr) => {
        arr?.forEach((d) => {
          if (d?.aplicadoPor) collected.push(d.aplicadoPor);
        });
      });
    });
    records.forEach((r) => {
      if (!r.vaccineDetails) return;
      Object.values(r.vaccineDetails).forEach((d) => {
        if (d?.aplicadoPor) collected.push(d.aplicadoPor);
      });
    });
    return mergeUniquePhrases(fieldHistory['imm.aplicadoPor'] || [], collected);
  }, [fieldHistory, immunizationWorkers, records]);

  const institucionSuggestions = useMemo(() => {
    const collected: string[] = [];
    immunizationWorkers.forEach((w) => {
      if (!w.doseDetails) return;
      Object.values(w.doseDetails).forEach((arr) => {
        arr?.forEach((d) => {
          if (d?.institucion) collected.push(d.institucion);
        });
      });
    });
    records.forEach((r) => {
      if (!r.vaccineDetails) return;
      Object.values(r.vaccineDetails).forEach((d) => {
        if (d?.institucion) collected.push(d.institucion);
      });
    });
    return mergeUniquePhrases(
      ['MINISTERIO DE SALUD PÚBLICA (MSP)', 'IESS', 'CRUZ ROJA ECUATORIANA'],
      fieldHistory['imm.institucion'] || [],
      collected
    );
  }, [fieldHistory, immunizationWorkers, records]);

  const matchedImmWorker = useMemo(() => {
    const clean = formState.nombre.trim().toUpperCase();
    if (!clean) return undefined;
    return immunizationWorkers.find(
      (w) => w.nombre.trim().toUpperCase() === clean
    );
  }, [immunizationWorkers, formState.nombre]);

  const availableYears = useMemo(() => {
    const years = new Set<string>([getCurrentYearString()]);
    records.forEach((r) => {
      const y = getRecordYear(r);
      if (/^\d{4}$/.test(y)) years.add(y);
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [records]);

  const yearRecords = useMemo(() => {
    if (yearFilter === 'ALL') return records;
    return records.filter((r) => getRecordYear(r) === yearFilter);
  }, [records, yearFilter]);

  const yearLabel = yearFilter === 'ALL' ? 'Todos' : yearFilter;

  const filteredRecords = useMemo(() => {
    return yearRecords.filter((r) => {
      if (monthFilter !== 'ALL' && r.mes !== monthFilter) return false;
      if (areaFilter !== 'ALL') {
        const filterIdx = Number(areaFilter);
        const filterLabel = AREAS[filterIdx];
        const recLabel = getRecordAreaLabel(r, AREAS);
        if (String(r.areaIdx) !== areaFilter && (!filterLabel || recLabel !== filterLabel)) {
          return false;
        }
      }
      if (
        typeFilter === 'MORBILIDAD' &&
        !(r.enf[0] > 0 || r.enf[1] > 0 || (r.pat || []).some((x) => x > 0))
      ) {
        return false;
      }
      if (typeFilter === 'VACUNACION' && !(r.inmun || []).some((x) => x > 0)) return false;
      if (typeFilter === 'ACCIDENTES' && !(r.acc[0] > 0 || r.acc[1] > 0)) return false;
      if (typeFilter === 'REPOSO' && !((r.enf[2] || 0) > 0 || (r.acc[2] || 0) > 0)) {
        return false;
      }
      return true;
    });
  }, [yearRecords, monthFilter, areaFilter, typeFilter, AREAS]);

  const searchedRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return filteredRecords;
    return filteredRecords.filter(
      (r) =>
        (r.nombre || '').toLowerCase().includes(q) ||
        (r.dx || '').toLowerCase().includes(q) ||
        (r.med || '').toLowerCase().includes(q) ||
        (r.cargo || '').toLowerCase().includes(q)
    );
  }, [filteredRecords, searchQuery]);

  const kpiStats = useMemo(() => {
    let hCount = 0;
    let fCount = 0;
    let enfComun = 0;
    let enfOcup = 0;
    let vacDoses = 0;
    let vacWorkers = 0;
    let accTrab = 0;
    let incTrab = 0;
    let diasReposo = 0;

    const patTotals = new Array(17).fill(0);
    const areaTotals = new Array(AREAS.length).fill(0);

    filteredRecords.forEach((r) => {
      if (r.sexo === 'F') fCount++;
      else hCount++;

      const labelIdx = r.area ? AREAS.indexOf(r.area.trim().toUpperCase()) : -1;
      const effectiveIdx =
        labelIdx >= 0
          ? labelIdx
          : r.areaIdx >= 0 && r.areaIdx < AREAS.length
            ? r.areaIdx
            : -1;
      if (effectiveIdx >= 0) areaTotals[effectiveIdx]++;

      if (r.enf[0] > 0) enfComun += r.enf[0];
      if (r.enf[1] > 0) enfOcup += r.enf[1];
      diasReposo += (Number(r.enf[2]) || 0) + (Number(r.acc[2]) || 0);

      const rowVac = (r.inmun || []).reduce((a, b) => a + (Number(b) || 0), 0);
      if (rowVac > 0) {
        vacDoses += rowVac;
        vacWorkers++;
      }

      if (r.acc[0] > 0) accTrab += r.acc[0];
      if (r.acc[1] > 0) incTrab += r.acc[1];

      (r.pat || []).forEach((v, i) => {
        if (v > 0) patTotals[i] += Number(v) || 0;
      });
    });

    return {
      total: filteredRecords.length,
      hCount,
      fCount,
      enfComun,
      enfOcup,
      vacDoses,
      vacWorkers,
      accTrab,
      incTrab,
      diasReposo,
      patTotals,
      areaTotals,
    };
  }, [filteredRecords, AREAS]);

  // Gráficos Chart.js
  useEffect(() => {
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

    if (patCanvasRef.current) {
      if (patChartRef.current) patChartRef.current.destroy();
      const patPairs = PATOLOGIAS.map((name, i) => ({
        name: name.replace('Enf. ', ''),
        val: kpiStats.patTotals[i],
      }))
        .filter((x) => x.val > 0)
        .sort((a, b) => b.val - a.val);

      patChartRef.current = new Chart(patCanvasRef.current, {
        type: 'bar',
        data: {
          labels: patPairs.length ? patPairs.map((x) => x.name) : ['Sin casos registrados'],
          datasets: [
            {
              label: 'Casos Registrados',
              data: patPairs.length ? patPairs.map((x) => x.val) : [0],
              backgroundColor: '#3b82f6',
              borderRadius: 5,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: {
              beginAtZero: true,
              ticks: { color: textColor, precision: 0 },
              grid: { color: gridColor },
            },
            y: {
              ticks: { color: textColor, font: { size: 10 } },
              grid: { display: false },
            },
          },
        },
      });
    }

    if (areaCanvasRef.current) {
      if (areaChartRef.current) areaChartRef.current.destroy();

      if (monthFilter === 'ALL') {
        const monthlyMorb = MONTHS.map(
          (m) => yearRecords.filter((r) => r.mes === m && !(r.inmun || []).some((x) => x > 0)).length
        );
        const monthlyVac = MONTHS.map(
          (m) => yearRecords.filter((r) => r.mes === m && (r.inmun || []).some((x) => x > 0)).length
        );

        areaChartRef.current = new Chart(areaCanvasRef.current, {
          type: 'bar',
          data: {
            labels: MONTHS.map((m) => m.slice(0, 3)),
            datasets: [
              {
                label: 'Consultas / Morbilidad',
                data: monthlyMorb,
                backgroundColor: '#6366f1',
                borderRadius: 4,
              },
              {
                label: 'Inmunizaciones',
                data: monthlyVac,
                backgroundColor: '#10b981',
                borderRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: textColor, font: { size: 11 } } } },
            scales: {
              x: {
                stacked: true,
                ticks: { color: textColor, font: { size: 10 } },
                grid: { display: false },
              },
              y: {
                stacked: true,
                beginAtZero: true,
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        });
      } else {
        const areaPairs = AREAS.map((name, i) => ({
          name,
          val: kpiStats.areaTotals[i],
        }))
          .filter((x) => x.val > 0)
          .sort((a, b) => b.val - a.val);

        areaChartRef.current = new Chart(areaCanvasRef.current, {
          type: 'bar',
          data: {
            labels: areaPairs.length ? areaPairs.map((x) => x.name) : ['Sin datos'],
            datasets: [
              {
                label: 'Atenciones',
                data: areaPairs.length ? areaPairs.map((x) => x.val) : [0],
                backgroundColor: '#10b981',
                borderRadius: 5,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: {
                beginAtZero: true,
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
              y: {
                ticks: { color: textColor, font: { size: 10 } },
                grid: { display: false },
              },
            },
          },
        });
      }
    }
  }, [isDark, kpiStats, monthFilter, yearRecords, AREAS]);

  // Consolidado mensual (Tab 2)
  const consolidadoData = useMemo(() => {
    const totals = new Array(19).fill(0);
    const rows = MONTHS.map((m) => {
      const mRecs = yearRecords.filter((r) => r.mes === m);
      const row = [
        mRecs.length,
        mRecs.filter((r) => r.sexo === 'M').length,
        mRecs.filter((r) => r.sexo === 'F').length,
        mRecs.filter((r) => r.grupoEdadIdx === 0).length,
        mRecs.filter((r) => r.grupoEdadIdx === 1).length,
        mRecs.filter((r) => r.grupoEdadIdx === 2).length,
        mRecs.reduce((s, r) => s + (r.inmun[0] || 0), 0),
        mRecs.reduce((s, r) => s + (r.inmun[1] || 0), 0),
        mRecs.reduce((s, r) => s + (r.inmun[2] || 0), 0),
        mRecs.reduce((s, r) => s + (r.inmun[3] || 0), 0),
        mRecs.reduce((s, r) => s + (r.motivo[0] || 0), 0),
        mRecs.reduce((s, r) => s + (r.motivo[1] || 0), 0),
        mRecs.reduce((s, r) => s + (r.motivo[2] || 0), 0),
        mRecs.reduce(
          (s, r) =>
            s +
            (r.motivo[3] || 0) +
            (r.motivo[4] || 0) +
            (r.motivo[5] || 0) +
            (r.motivo[6] || 0),
          0
        ),
        mRecs.reduce((s, r) => s + (r.enf[0] || 0), 0),
        mRecs.reduce((s, r) => s + (r.enf[1] || 0), 0),
        mRecs.reduce((s, r) => s + (r.acc[0] || 0), 0),
        mRecs.reduce((s, r) => s + (r.acc[1] || 0), 0),
        mRecs.reduce((s, r) => s + (Number(r.enf[2]) || 0) + (Number(r.acc[2]) || 0), 0),
      ];
      row.forEach((v, i) => {
        totals[i] += v;
      });
      return { month: m, row };
    });
    return { rows, totals };
  }, [yearRecords]);

  // Patologías anuales (Tab 3)
  const patologiasData = useMemo(() => {
    const colTotals = new Array(17).fill(0);
    const rows = MONTHS.map((m) => {
      const mRecs = yearRecords.filter((r) => r.mes === m);
      const vals = PATOLOGIAS.map((_, i) =>
        mRecs.reduce((s, r) => s + (Number((r.pat || [])[i]) || 0), 0)
      );
      vals.forEach((v, i) => {
        colTotals[i] += v;
      });
      const rowSum = vals.reduce((a, b) => a + b, 0);
      return { month: m, vals, rowSum };
    });
    const grandTotal = colTotals.reduce((a, b) => a + b, 0);
    return { rows, colTotals, grandTotal };
  }, [yearRecords]);

  const ageGroupBadgeText = useMemo(() => {
    const age = parseInt(formState.edad, 10);
    if (Number.isNaN(age)) return '--';
    if (age <= 40) return '18-40';
    if (age <= 65) return '41-65';
    return '>65';
  }, [formState.edad]);

  const showTsvToast = (msg: string) => {
    setTsvToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setTsvToastMsg(null);
    }, 5000);
  };

  // Acciones
  const handleCopyMonthTSV = async () => {
    const targetMonth = monthFilter === 'ALL' ? getCurrentMonthName() : monthFilter;
    const monthRecs = yearRecords.filter((r) => r.mes === targetMonth);

    if (!monthRecs.length) {
      onNotify(`No hay registros en ${targetMonth} para copiar.`, 'info');
      return;
    }

    const cleanCell = (v: string | number | null | undefined) =>
      String(v === null || v === undefined ? '' : v)
        .replace(/[\r\n\t]+/g, ' ')
        .trim();

    const tsvLines = monthRecs.map((r, idx) => {
      const full60 = buildExcelRowArray(r, idx + 1);
      return full60.slice(1).map(cleanCell).join('\t');
    });

    try {
      await navigator.clipboard.writeText(tsvLines.join('\n'));
      const msg = `✅ ${monthRecs.length} filas de ${targetMonth} copiadas en TSV (59 cols B–BH, pega con Ctrl+V en celda B6)`;
      showTsvToast(msg);
      onNotify(`${monthRecs.length} filas de ${targetMonth} copiadas en formato TSV.`, 'success');
    } catch {
      onNotify('No se pudo acceder al portapapeles del navegador.', 'error');
    }
  };

  const handleExportFullExcel = async () => {
    const todayStr = new Date().toISOString().slice(0, 10);

    if (templateWorkbookBase64) {
      try {
        const ExcelJSModule = await import('exceljs');
        const ExcelJS = (ExcelJSModule.default || ExcelJSModule) as typeof import('exceljs');
        const wb = new ExcelJS.Workbook();
        const bytes = base64ToUint8Array(templateWorkbookBase64);
        await wb.xlsx.load(bytes.buffer as ArrayBuffer);

        const totalRowByMonth: Record<string, number> = {};
        const actualSheetMap: Record<string, string> = {};

        MONTHS.forEach((m) => {
          const preferred = SHEET_MAP[m];
          const ws = wb.getWorksheet(preferred) || wb.getWorksheet(m);
          if (!ws) return;
          actualSheetMap[m] = ws.name;

          const mRecs = yearRecords.filter((r) => r.mes === m);
          const startRow = 6;
          const totalAreaRow = Math.max(startRow + mRecs.length + 1, 7);
          const totalGenRow = totalAreaRow + 1;
          totalRowByMonth[m] = totalAreaRow;

          const templateRow = ws.getRow(6);
          const rowHeight = templateRow.height || 19;
          const colStyles: Record<
            number,
            {
              font?: unknown;
              alignment?: unknown;
              border?: unknown;
              numFmt?: string;
            }
          > = {};

          for (let c = 1; c <= 60; c++) {
            const cell = templateRow.getCell(c);
            colStyles[c] = {
              font: cell.font ? JSON.parse(JSON.stringify(cell.font)) : undefined,
              alignment: cell.alignment ? JSON.parse(JSON.stringify(cell.alignment)) : undefined,
              border: cell.border ? JSON.parse(JSON.stringify(cell.border)) : undefined,
              numFmt: cell.numFmt,
            };
          }

          if (ws.rowCount >= startRow) {
            ws.spliceRows(startRow, ws.rowCount - startRow + 1);
          }

          mRecs.forEach((r, idx) => {
            const rNum = startRow + idx;
            const row = ws.getRow(rNum);
            row.height = rowHeight;
            const arr = buildExcelRowArray(r, idx + 1);

            for (let c = 1; c <= 60; c++) {
              const cell = row.getCell(c);
              const st = colStyles[c];
              if (st) {
                if (st.font) cell.font = JSON.parse(JSON.stringify(st.font)) as typeof cell.font;
                if (st.alignment) {
                  cell.alignment = JSON.parse(JSON.stringify(st.alignment)) as typeof cell.alignment;
                }
                if (st.border) {
                  cell.border = JSON.parse(JSON.stringify(st.border)) as typeof cell.border;
                }
                if (st.numFmt) cell.numFmt = st.numFmt;
              }
              let val: string | number | Date | null = arr[c - 1];
              if (c === 2 && typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
                const [yy, mm, dd] = val.split('-').map(Number);
                val = new Date(Date.UTC(yy, mm - 1, dd));
                cell.numFmt = 'dd/mm/yyyy';
              }
              cell.value = val === '' ? null : val;
            }
            row.commit();
          });

          const endDataRow = totalAreaRow - 1;
          const rArea = ws.getRow(totalAreaRow);
          rArea.getCell(1).value = 'TOTAL POR AREA';
          rArea.getCell(1).font = { bold: true };
          const sumCols = [
            4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29,
            30, 31, 32, 33, 34, 35, 37, 38, 39, 40, 41, 42, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53,
            54, 55, 56, 57, 58, 59, 60,
          ];
          sumCols.forEach((c) => {
            const colLet = colNumToLetter(c);
            const cell = rArea.getCell(c);
            cell.value = { formula: `SUM(${colLet}6:${colLet}${endDataRow})` };
            cell.font = { bold: true };
          });
          rArea.commit();

          const rGen = ws.getRow(totalGenRow);
          rGen.getCell(1).value = 'TOTAL GENERAL';
          rGen.getCell(1).font = { bold: true };
          rGen.getCell(4).value = { formula: `SUM(D${totalAreaRow}:O${totalAreaRow})` };
          rGen.getCell(19).value = { formula: `S${totalAreaRow}+T${totalAreaRow}` };
          rGen.getCell(21).value = {
            formula: `U${totalAreaRow}+V${totalAreaRow}+W${totalAreaRow}`,
          };
          rGen.getCell(24).value = { formula: `SUM(X${totalAreaRow}:AA${totalAreaRow})` };
          rGen.getCell(37).value = { formula: `AK${totalAreaRow}+AL${totalAreaRow}` };
          rGen.getCell(39).value = { formula: `AM${totalAreaRow}` };
          rGen.getCell(40).value = { formula: `AN${totalAreaRow}+AO${totalAreaRow}` };
          rGen.getCell(42).value = { formula: `AP${totalAreaRow}` };
          rGen.getCell(44).value = { formula: `SUM(AR${totalAreaRow}:BH${totalAreaRow})` };
          rGen.commit();
        });

        const wsCons = wb.getWorksheet('CONSOLIDADO');
        if (wsCons) {
          const consMap: Array<[number, string]> = [
            [3, 'S'],
            [4, 'T'],
            [5, 'U'],
            [6, 'V'],
            [7, 'W'],
            [8, 'X'],
            [9, 'Y'],
            [10, 'Z'],
            [11, 'AA'],
            [12, 'AB'],
            [13, 'AC'],
            [14, 'AD'],
            [15, 'AE'],
            [16, 'AF'],
            [17, 'AG'],
            [18, 'AH'],
            [19, 'AI'],
            [20, 'AK'],
            [21, 'AL'],
            [22, 'AM'],
            [23, 'AN'],
            [24, 'AO'],
            [25, 'AP'],
          ];
          MONTHS.forEach((m, idx) => {
            const tRow = totalRowByMonth[m];
            const sheetName = actualSheetMap[m] || SHEET_MAP[m];
            if (!tRow || !sheetName) return;
            const rCons = wsCons.getRow(8 + idx);
            const sRef = sheetName.includes(' ') ? `'${sheetName}'` : sheetName;
            consMap.forEach(([cCons, colLet]) => {
              rCons.getCell(cCons).value = { formula: `${sRef}!${colLet}${tRow}` };
            });
            rCons.commit();
          });
        }

        const wsPat = wb.getWorksheet('PATOLOGIAS');
        if (wsPat) {
          const patCols = [
            'D',
            'E',
            'F',
            'G',
            'H',
            'I',
            'J',
            'K',
            'L',
            'M',
            'N',
            'O',
            'AR',
            'AS',
            'AT',
            'AU',
            'AV',
            'AW',
            'AX',
            'AY',
            'AZ',
            'BA',
            'BB',
            'BC',
            'BD',
            'BE',
            'BF',
            'BG',
            'BH',
          ];
          MONTHS.forEach((m, idx) => {
            const tRow = totalRowByMonth[m];
            const sheetName = actualSheetMap[m] || SHEET_MAP[m];
            if (!tRow || !sheetName) return;
            const rPat = wsPat.getRow(7 + idx);
            const sRef = sheetName.includes(' ') ? `'${sheetName}'` : sheetName;
            patCols.forEach((colLet, cIdx) => {
              rPat.getCell(3 + cIdx).value = { formula: `${sRef}!${colLet}${tRow}` };
            });
            rPat.commit();
          });
        }

        const outBuffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([outBuffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${sanitizeFilenameToken(getBrandConfig().codes.morbidity)}_Morbilidad_${yearLabel}_${todayStr}.xlsx`;
        a.click();
        onNotify('Libro XLSX exportado conservando la plantilla original.', 'success');
        return;
      } catch (err) {
        console.error('Error con ExcelJS, usando exportación SheetJS:', err);
      }
    }

    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const headers = [
      'ORD.',
      'FECHA',
      'HORA',
      ...BASE_AREAS,
      'NOMBRES Y APELLIDOS',
      'CARGO',
      'EDAD',
      'M',
      'F',
      '18-40',
      '41-65',
      '>65',
      'HEPATITIS A/B',
      'DIFTERIA-TETANOS',
      'FIEBRE TIFOIDEA',
      'INFLUENZA',
      'CONSULTA',
      'SUBSECUENTE',
      'URGENCIA',
      'PREOCUPACIONAL',
      'OCUPACIONAL',
      'REINTEGRO',
      'RETIRO',
      'OTROS',
      'IMPRESION DIAGNOSTICA CIE-10',
      'ENFERM. COMUN',
      'ENFERM. OCUPACIONAL',
      'DIAS REPOSO ENF',
      'ACCIDENTE TRABAJO',
      'INCIDENTE',
      'DIAS REPOSO ACC',
      'MEDICACION RECETADA',
      ...PATOLOGIAS,
    ];

    MONTHS.forEach((m) => {
      const mRecs = yearRecords.filter((r) => r.mes === m);
      const aoa = [headers, ...mRecs.map((r, i) => buildExcelRowArray(r, i + 1))];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), m);
    });

    XLSX.writeFile(wb, `${sanitizeFilenameToken(getBrandConfig().codes.morbidity)}_Morbilidad_${yearLabel}_${todayStr}.xlsx`);
    onNotify('Libro XLSX completo exportado.', 'success');
  };

  const handleExcelUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const XLSX = await import('xlsx');
      const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array', cellDates: true });
      const imported: Md19Record[] = [];

      const numV = (v: unknown) => {
        if (v === null || v === undefined || v === '') return 0;
        const n = Number(v);
        if (!Number.isNaN(n)) return n;
        return ['X', '1', 'SI', 'SÍ'].includes(String(v).trim().toUpperCase()) ? 1 : 0;
      };

      MONTHS.forEach((m) => {
        const sname = wb.Sheets[SHEET_MAP[m]]
          ? SHEET_MAP[m]
          : wb.Sheets[m]
            ? m
            : null;
        if (!sname) return;
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sname], {
          header: 1,
          defval: '',
        });

        for (let r = 5; r < rows.length; r++) {
          const row = rows[r];
          if (!row) continue;
          const nombre = String(row[15] || '')
            .replace(/\s+/g, ' ')
            .trim()
            .toUpperCase();
          if (!nombre || nombre.includes('TOTAL')) continue;

          let fStr = '';
          const rawFecha = row[1];
          if (rawFecha instanceof Date && !Number.isNaN(rawFecha.getTime())) {
            fStr = rawFecha.toISOString().slice(0, 10);
          } else if (rawFecha) {
            fStr = String(rawFecha).trim();
          }

          let hStr = '';
          const rawHora = row[2];
          if (rawHora instanceof Date && !Number.isNaN(rawHora.getTime())) {
            hStr = rawHora.toTimeString().slice(0, 5);
          } else if (rawHora) {
            hStr = String(rawHora).trim();
          }

          let areaIdx = -1;
          for (let i = 0; i < 12; i++) {
            if (numV(row[3 + i]) > 0) {
              areaIdx = i;
              break;
            }
          }

          const rawEdad = row[17];
          const edad: number | '' =
            rawEdad !== '' && rawEdad !== undefined && !Number.isNaN(Number(rawEdad))
              ? Number(rawEdad)
              : '';
          const sexo: 'M' | 'F' = numV(row[19]) > 0 ? 'F' : 'M';
          let gIdx = -1;
          for (let i = 0; i < 3; i++) {
            if (numV(row[20 + i]) > 0) {
              gIdx = i;
              break;
            }
          }
          if (gIdx === -1 && typeof edad === 'number') {
            gIdx = edad <= 40 ? 0 : edad <= 65 ? 1 : 2;
          }

          imported.push({
            id: `${m.slice(0, 3)}-${r}-${Date.now().toString(36).slice(-3)}`,
            mes: m,
            fecha: fStr,
            hora: hStr,
            areaIdx,
            ...(areaIdx >= 0 && areaIdx < BASE_AREAS.length ? { area: BASE_AREAS[areaIdx] } : {}),
            nombre,
            cargo: String(row[16] || '')
              .replace(/\s+/g, ' ')
              .trim()
              .toUpperCase(),
            edad,
            sexo,
            grupoEdadIdx: gIdx,
            inmun: [0, 1, 2, 3].map((i) => numV(row[23 + i])),
            motivo: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => numV(row[27 + i])),
            dx: String(row[35] || '')
              .replace(/\s+/g, ' ')
              .trim(),
            enf: [0, 1, 2].map((i) => numV(row[36 + i])),
            acc: [0, 1, 2].map((i) => numV(row[39 + i])),
            med: String(row[42] || '')
              .replace(/\s+/g, ' ')
              .trim(),
            pat: Array.from({ length: 17 }, (_, i) => numV(row[43 + i])),
          });
        }
      });

      if (imported.length > 0) {
        persistRecords(imported, true);
        if (file.name.toLowerCase().endsWith('.xlsx')) {
          const b64 = arrayBufferToBase64(arrayBuffer);
          setTemplateWorkbookBase64(b64);
          try {
            localStorage.setItem(TEMPLATE_B64_KEY, b64);
          } catch {
            // ignore quota exceeded for large workbooks
          }
        }
        onNotify(`Matriz importada con éxito: ${imported.length} registros cargados.`, 'success');
      } else {
        onNotify('No se encontraron registros válidos en las hojas mensuales.', 'error');
      }
    } catch {
      onNotify('Error al leer el archivo Excel.', 'error');
    }
  };

  const handleExportMonthlyPDF = async () => {
    const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const todayStr = new Date().toISOString().slice(0, 10);

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 297, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    const brand = getBrandConfig();
    doc.text(
      `INFORME DE MORBILIDAD E INMUNIZACIONES (${brand.codes.morbidity}) - ${monthFilter} ${yearLabel}`,
      14,
      10
    );
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `${brand.companyName} · ${brand.subtitle || 'Salud y Seguridad Ocupacional'} · Emisión: ${todayStr}`,
      14,
      16
    );

    autoTable(doc, {
      startY: 26,
      head: [
        [
          'Mes',
          'Fecha',
          'Área',
          'Trabajador',
          'Cargo',
          'Edad/Sexo',
          'Diagnóstico CIE-10',
          'Medicación / Vacuna',
          'Reposo',
        ],
      ],
      body: filteredRecords.map((r) => [
        r.mes,
        r.fecha,
        getRecordAreaLabel(r, AREAS),
        r.nombre,
        r.cargo,
        `${r.edad || '-'} (${r.sexo})`,
        r.dx || '-',
        r.med || '-',
        (Number(r.enf[2]) || 0) + (Number(r.acc[2]) || 0) || 0,
      ]),
      theme: 'striped',
      styles: { fontSize: 7, cellPadding: 1.6 },
      headStyles: { fillColor: [16, 185, 129] },
    });

    doc.save(`Informe_Morbilidad_${sanitizeFilenameToken(brand.codes.morbidity)}_${monthFilter}_${yearLabel}_${todayStr}.pdf`);
    onNotify('Informe estadístico en PDF generado.', 'success');
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify({ version: 1, records }, null, 2)], {
      type: 'application/json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Respaldo_Morbilidad_${sanitizeFilenameToken(getBrandConfig().codes.morbidity)}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    onNotify('Respaldo JSON descargado.', 'success');
  };

  const handleJsonUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || ''));
        const list = Array.isArray(parsed) ? parsed : parsed.records || [];
        const normalized = Array.isArray(list)
          ? list.map((item: unknown, idx: number) => normalizeMd19Record(item, idx))
          : [];
        persistRecords(normalized, true);
        onNotify(`Respaldo JSON restaurado (${normalized.length} registros).`, 'success');
      } catch {
        onNotify('Archivo JSON inválido.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleClearAllData = () => {
    if (!records.length && !templateWorkbookBase64) {
      onNotify('La matriz ya se encuentra vacía.', 'info');
      return;
    }
    onRequestConfirm(
      'Limpiar todos los datos',
      'Se eliminarán todos los registros de atenciones cargados en Morbilidad MD-19 (y la plantilla cargada si existe). Podrá volver a cargar un Excel o restaurar un respaldo JSON cuando lo necesite. ¿Desea continuar?',
      () => {
        persistRecords([], true);
        setTemplateWorkbookBase64(null);
        try {
          localStorage.removeItem(TEMPLATE_B64_KEY);
        } catch {
          // ignore
        }
        onNotify('Todos los registros de Morbilidad MD-19 han sido eliminados.', 'info');
      },
      'Limpiar Todos los Datos'
    );
  };

  // Modal apertura / edición
  const openNewRecordModal = () => {
    setFormState(createEmptyFormState(monthFilter));
    setInvPickerItemId('');
    setInvPickerQuery('');
    setInvPickerDropdownOpen(false);
    setInvPickerBatchId('');
    setInvPickerManualExpiry('');
    setInvPickerQty('1');
    setEditingUsageExpiryIdx(null);
    setOriginalDeductedUsages([]);
    setModalOpen(true);
  };

  const openEditRecordModal = (r: Md19Record) => {
    const labelIdx = r.area ? AREAS.indexOf(r.area.trim().toUpperCase()) : -1;
    const resolvedIdx =
      labelIdx >= 0 ? labelIdx : r.areaIdx >= 0 && r.areaIdx < AREAS.length ? r.areaIdx : 0;
    setFormState({
      id: r.id,
      mes: r.mes,
      fecha: r.fecha || '',
      hora: r.hora || '',
      areaIdx: resolvedIdx,
      nombre: r.nombre || '',
      cargo: r.cargo || '',
      edad: r.edad !== '' ? String(r.edad) : '',
      sexo: r.sexo || 'M',
      inmun: [0, 1, 2, 3].map((i) => ((r.inmun || [])[i] > 0 ? 1 : 0)),
      motivo: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ((r.motivo || [])[i] > 0 ? 1 : 0)),
      dx: r.dx || '',
      enfComun: (r.enf || [])[0] > 0,
      enfOcup: (r.enf || [])[1] > 0,
      enfDias: String((r.enf || [])[2] || 0),
      accTrab: (r.acc || [])[0] > 0,
      accInc: (r.acc || [])[1] > 0,
      accDias: String((r.acc || [])[2] || 0),
      med: r.med || '',
      pat: Array.from({ length: 17 }, (_, i) => ((r.pat || [])[i] > 0 ? 1 : 0)),
      peso: r.peso !== undefined && r.peso !== '' ? String(r.peso) : '',
      talla: r.talla !== undefined && r.talla !== '' ? String(r.talla) : '',
      cintura: r.cintura !== undefined && r.cintura !== '' ? String(r.cintura) : '',
      vaccineDetails: r.vaccineDetails
        ? Object.fromEntries(
            Object.entries(r.vaccineDetails).map(([k, v]) => [k, { ...v }])
          )
        : {},
      inventoryUsed: Array.isArray(r.inventoryUsed)
        ? r.inventoryUsed.map((u) => ({ ...u }))
        : [],
    });
    setInvPickerItemId('');
    setInvPickerQuery('');
    setInvPickerDropdownOpen(false);
    setInvPickerBatchId('');
    setInvPickerManualExpiry('');
    setInvPickerQty('1');
    setEditingUsageExpiryIdx(null);
    setOriginalDeductedUsages(
      Array.isArray(r.inventoryUsed)
        ? r.inventoryUsed.filter((u) => u.deducted !== false).map((u) => ({ ...u }))
        : []
    );
    setModalOpen(true);
  };

  const handleWorkerNameChange = (nextVal: string) => {
    const key = nextVal.trim().toUpperCase();
    const info = workerDirectoryMap.get(key);
    const sharedMatch = sharedWorkers.find(
      (sw) => (sw.workerName || '').trim().toUpperCase() === key
    );
    if (info || sharedMatch) {
      setFormState((prev) => ({
        ...prev,
        nombre: nextVal,
        cargo: info?.cargo || sharedMatch?.workerRole || prev.cargo,
        areaIdx: info && info.areaIdx >= 0 ? info.areaIdx : prev.areaIdx,
        edad:
          info && info.edad !== ''
            ? String(info.edad)
            : sharedMatch?.workerAge || prev.edad,
        sexo: info?.sexo || (sharedMatch?.sexo === 'F' ? 'F' : prev.sexo),
        peso:
          prev.peso ||
          (sharedMatch?.peso !== undefined && sharedMatch.peso !== ''
            ? String(sharedMatch.peso)
            : ''),
        talla:
          prev.talla ||
          (sharedMatch?.talla !== undefined && sharedMatch.talla !== ''
            ? String(sharedMatch.talla)
            : ''),
        cintura:
          prev.cintura ||
          (sharedMatch?.cintura !== undefined && sharedMatch.cintura !== ''
            ? String(sharedMatch.cintura)
            : ''),
      }));
    } else {
      setFormState((prev) => ({ ...prev, nombre: nextVal }));
    }
  };

  const handleFechaChange = (nextFecha: string) => {
    let nextMes = formState.mes;
    if (nextFecha) {
      const mIdx = parseInt(nextFecha.split('-')[1], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        nextMes = MONTHS[mIdx];
      }
    }
    setFormState((prev) => ({ ...prev, fecha: nextFecha, mes: nextMes }));
  };

  const handleSaveRecordForm = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = formState.nombre.trim().toUpperCase();
    if (!cleanName) {
      onNotify('Debe ingresar los nombres y apellidos del trabajador.', 'error');
      return;
    }

    const parsedEdad = parseInt(formState.edad, 10);
    const edad: number | '' = Number.isNaN(parsedEdad) ? '' : parsedEdad;
    const gIdx = typeof edad === 'number' ? (edad <= 40 ? 0 : edad <= 65 ? 1 : 2) : 0;
    const cleanCargo = formState.cargo.trim().toUpperCase();
    const cleanDx = formState.dx.trim().toUpperCase();
    const cleanMed = formState.med.trim().toUpperCase();

    const selectedAreaLabel = AREAS[formState.areaIdx] || '';

    const cleanedVacDetails: Record<string, Md19VaccineDetail> = {};
    const vacPhrasesToRecord: Array<{ key: string; value: string }> = [];
    VAC_KEYS.forEach((vacKey, i) => {
      if (formState.inmun[i] <= 0) return;
      const raw = formState.vaccineDetails[vacKey];
      if (!raw) return;
      const dosisLabel = (raw.dosisLabel || '').trim();
      const lote = (raw.lote || '').trim().toUpperCase();
      const aplicadoPor = (raw.aplicadoPor || '').trim();
      const institucion = (raw.institucion || '').trim();
      if (dosisLabel || lote || aplicadoPor || institucion) {
        cleanedVacDetails[vacKey] = {
          ...(dosisLabel ? { dosisLabel } : {}),
          ...(lote ? { lote } : {}),
          ...(aplicadoPor ? { aplicadoPor } : {}),
          ...(institucion ? { institucion } : {}),
        };
        if (lote) vacPhrasesToRecord.push({ key: 'imm.lote', value: lote });
        if (aplicadoPor) {
          vacPhrasesToRecord.push({ key: 'imm.aplicadoPor', value: aplicadoPor });
        }
        if (institucion) {
          vacPhrasesToRecord.push({ key: 'imm.institucion', value: institucion });
        }
      }
    });

    const parsedPeso = parseMetricNumber(formState.peso);
    const parsedTallaCm = normalizeHeightToCm(formState.talla);
    const parsedCinturaCm = normalizeWaistToCm(formState.cintura);

    const normalizedUsages = formState.inventoryUsed.filter((u) => u.itemId && u.quantity > 0);
    const hasInventoryReconciliation =
      onDeductInventoryFromMorbidity &&
      (normalizedUsages.length > 0 || originalDeductedUsages.length > 0);

    if (hasInventoryReconciliation) {
      const prevByItem = new Map<string, number>();
      for (const u of originalDeductedUsages) {
        prevByItem.set(u.itemId, (prevByItem.get(u.itemId) || 0) + (Number(u.quantity) || 0));
      }
      const nextByItem = new Map<string, number>();
      for (const u of normalizedUsages) {
        nextByItem.set(u.itemId, (nextByItem.get(u.itemId) || 0) + (Number(u.quantity) || 0));
      }
      for (const [itemId, nextQty] of nextByItem.entries()) {
        const extraNeeded = nextQty - (prevByItem.get(itemId) || 0);
        if (extraNeeded <= 0) continue;
        const inv = inventoryItems.find((i) => i.id === itemId);
        if (inv && extraNeeded > inv.stock) {
          onNotify(
            `Stock insuficiente de "${inv.name}" en Inventario (disponible: ${inv.stock} ${inv.unit}, adicional solicitado: ${extraNeeded}).`,
            'error'
          );
          return;
        }
      }
    }

    const savedInventoryUsed: Md19InventoryUsage[] = normalizedUsages.map((u) => ({
      ...u,
      deducted: true,
    }));

    const payload: Md19Record = {
      id: formState.id || `R-${Date.now()}`,
      mes: formState.mes,
      fecha: formState.fecha,
      hora: formState.hora,
      areaIdx: formState.areaIdx,
      ...(selectedAreaLabel ? { area: selectedAreaLabel } : {}),
      nombre: cleanName,
      cargo: cleanCargo,
      edad,
      sexo: formState.sexo,
      grupoEdadIdx: gIdx,
      inmun: [...formState.inmun],
      motivo: [...formState.motivo],
      dx: cleanDx,
      enf: [
        formState.enfComun ? 1 : 0,
        formState.enfOcup ? 1 : 0,
        parseInt(formState.enfDias, 10) || 0,
      ],
      acc: [
        formState.accTrab ? 1 : 0,
        formState.accInc ? 1 : 0,
        parseInt(formState.accDias, 10) || 0,
      ],
      med: cleanMed,
      pat: [...formState.pat],
      ...(parsedPeso !== null ? { peso: parsedPeso } : {}),
      ...(parsedTallaCm !== null ? { talla: parsedTallaCm } : {}),
      ...(parsedCinturaCm !== null ? { cintura: parsedCinturaCm } : {}),
      ...(Object.keys(cleanedVacDetails).length > 0
        ? { vaccineDetails: cleanedVacDetails }
        : {}),
      ...(savedInventoryUsed.length > 0 ? { inventoryUsed: savedInventoryUsed } : {}),
    };

    const nextRecords = formState.id
      ? records.map((x) => (x.id === formState.id ? payload : x))
      : [...records, payload];

    persistRecords(nextRecords);

    if (hasInventoryReconciliation && onDeductInventoryFromMorbidity) {
      void onDeductInventoryFromMorbidity({
        recordId: payload.id,
        workerName: cleanName,
        area: selectedAreaLabel,
        fecha: payload.fecha,
        hora: payload.hora,
        usages: normalizedUsages,
        ...(originalDeductedUsages.length > 0
          ? { previousUsages: originalDeductedUsages }
          : {}),
      });
    }

    setFieldHistory(
      recordFieldPhrases([
        { key: 'morb.cargo', value: cleanCargo },
        { key: 'morb.cie10', value: cleanDx },
        { key: 'morb.medicacion', value: cleanMed },
        ...vacPhrasesToRecord,
      ])
    );

    const existingShared = sharedWorkers.find(
      (w) => w.workerName.trim().toUpperCase() === cleanName
    );
    if (existingShared && onSyncWorkerProfile) {
      const areaMatch = findWorkAreaByLabel(selectedAreaLabel, AREAS);
      const hasAnthro =
        parsedPeso !== null || parsedTallaCm !== null || parsedCinturaCm !== null;
      void onSyncWorkerProfile(
        {
          ...existingShared,
          workerRole: cleanCargo || existingShared.workerRole,
          workerAge: edad !== '' ? String(edad) : existingShared.workerAge,
          sexo: formState.sexo || existingShared.sexo,
          areaIdx: areaMatch.idx ?? existingShared.areaIdx,
          workArea: areaMatch.label || selectedAreaLabel || existingShared.workArea,
          ...(parsedPeso !== null ? { peso: parsedPeso } : {}),
          ...(parsedTallaCm !== null ? { talla: parsedTallaCm } : {}),
          ...(parsedCinturaCm !== null ? { cintura: parsedCinturaCm } : {}),
          updatedAt: new Date().toISOString(),
        },
        hasAnthro
          ? {
              sourceId: payload.id,
              fecha: payload.fecha,
            }
          : undefined
      );
    }

    if (
      onSyncVaccineFromMorbidity &&
      formState.fecha &&
      (formState.inmun[0] > 0 ||
        formState.inmun[1] > 0 ||
        formState.inmun[2] > 0 ||
        formState.inmun[3] > 0)
    ) {
      void onSyncVaccineFromMorbidity({
        workerName: cleanName,
        fecha: formState.fecha,
        cargo: cleanCargo,
        area: selectedAreaLabel,
        hep: formState.inmun[0] > 0,
        tet: formState.inmun[1] > 0,
        tif: formState.inmun[2] > 0,
        inf: formState.inmun[3] > 0,
        ...(Object.keys(cleanedVacDetails).length > 0
          ? { vaccineDetails: cleanedVacDetails }
          : {}),
      });
    }

    setModalOpen(false);
    onNotify(
      formState.id
        ? `Atención de ${cleanName} actualizada.`
        : `Atención de ${cleanName} registrada en ${formState.mes}.`,
      'success'
    );
  };

  const handleDeleteRecord = (rec: Md19Record) => {
    onRequestConfirm(
      'Eliminar atención médica',
      `¿Eliminar el registro de atención de ${rec.nombre} (${rec.fecha || rec.mes})?`,
      () => {
        persistRecords(records.filter((x) => x.id !== rec.id));
        onNotify('Registro eliminado.', 'info');
      },
      'Eliminar'
    );
  };

  return (
    <div className="space-y-3">
      {/* HEADER COMPACTO */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-lg shrink-0">
              🩺
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <EditableText
                  id="morbidity.title"
                  defaultText="Registro de Morbilidad e Inmunizaciones"
                  as="h2"
                  className="text-sm sm:text-base font-bold tracking-tight leading-none text-slate-900 dark:text-slate-100"
                />
                <EditableText
                  id="morbidity.subtitle"
                  defaultText="PECS-SSA-MD-19"
                  as="span"
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-semibold"
                />
                {templateWorkbookBase64 && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30 font-semibold"
                    title="Plantilla original de Excel guardada localmente para preservar fórmulas, estilos y hojas anuales"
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
                PECSAMBIENTE S.A. · Dispensario Médico Base Sacha · Dr. Andrés Rivero
              </p>
            </div>
          </div>

          {/* ACCIONES PRINCIPALES */}
          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && (
              <button
                type="button"
                onClick={openNewRecordModal}
                className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition"
              >
                <span>+ Nueva Atención</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleExportMonthlyPDF()}
              className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white shadow-sm transition"
              title="Generar informe estadístico epidemiológico en PDF"
            >
              <span>📄 Informe PDF</span>
            </button>

            {/* MENÚ DATOS (XLSX Completo, JSON, Cargar Excel, Copiar TSV Mes) */}
            <div className="relative" ref={dataMenuRef}>
              <button
                type="button"
                onClick={() => setDataMenuOpen((prev) => !prev)}
                className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 transition"
                title="Opciones de Excel, TSV y JSON"
              >
                <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Datos</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleExcelUpload}
                className="hidden"
              />
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json"
                onChange={handleJsonUpload}
                className="hidden"
              />

              {dataMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl z-50 py-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setDataMenuOpen(false);
                      void handleExportFullExcel();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <span>📊 XLSX Completo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDataMenuOpen(false);
                      void handleCopyMonthTSV();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-amber-700 dark:text-amber-400 cursor-pointer"
                  >
                    <span>📋 Copiar TSV Mes</span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setDataMenuOpen(false);
                        excelInputRef.current?.click();
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-blue-600 dark:text-blue-400 cursor-pointer"
                    >
                      <span>📥 Cargar Excel</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setDataMenuOpen(false);
                      handleExportJSON();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <span>💾 Exportar JSON</span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setDataMenuOpen(false);
                        jsonInputRef.current?.click();
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <span>📂 Restaurar JSON</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={handleClearAllData}
                className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-600/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white border border-rose-500/35 transition"
                title="Limpiar todos los datos de Morbilidad MD-19"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar Todos los Datos</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BARRA DE SELECTOR DE MES Y FEEDBACK */}
      <div className="rounded-xl border border-emerald-500/30 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
            📅 Periodo de Análisis:
          </span>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Año de análisis"
            className="text-xs rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            <option value="ALL">Todos los años</option>
          </select>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="text-xs rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">
              {yearFilter === 'ALL'
                ? 'CONSOLIDADO (Todos los años y meses)'
                : `CONSOLIDADO ANUAL ${yearFilter} (Todos los meses)`}
            </option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {yearFilter === 'ALL' ? m : `${m} ${yearFilter}`}
              </option>
            ))}
          </select>

          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="text-xs rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">Todas las Áreas Operativas ({AREAS.length})</option>
            {AREAS.map((a, i) => (
              <option key={a} value={String(i)}>
                {a}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs rounded-lg px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">Todos los Registros</option>
            <option value="MORBILIDAD">Solo Morbilidad / Consultas</option>
            <option value="VACUNACION">Solo Inmunizaciones</option>
            <option value="ACCIDENTES">Solo Accidentes / Incidentes</option>
            <option value="REPOSO">Con Días de Reposo</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {tsvToastMsg && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/40">
              {tsvToastMsg}
            </span>
          )}
          <span className="text-slate-500 dark:text-slate-400">
            Trabajadores en directorio rápido:{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {workerDirectoryMap.size}
            </strong>
          </span>
        </div>
      </div>

      {/* 5 KPIs SUPERIORES */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Atenciones
            </span>
            <span className="text-base">🏥</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {kpiStats.total}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {kpiStats.hCount} H · {kpiStats.fCount} M
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-blue-500/40 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Morbilidad (Enfermedad)
            </span>
            <span className="text-base">🤒</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-blue-600 dark:text-blue-400">
              {kpiStats.enfComun + kpiStats.enfOcup}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {kpiStats.enfComun} común · {kpiStats.enfOcup} ocup.
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-emerald-500/40 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Dosis Inmunización
            </span>
            <span className="text-base">💉</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {kpiStats.vacDoses}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              en {kpiStats.vacWorkers} atenciones
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-amber-500/40 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Accidentes / Incidentes
            </span>
            <span className="text-base">⚠️</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-600 dark:text-amber-400">
              {kpiStats.accTrab + kpiStats.incTrab}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {kpiStats.accTrab} acc · {kpiStats.incTrab} inc
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-rose-500/40 rounded-xl p-3 shadow-sm col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Días de Reposo
            </span>
            <span className="text-base">🛌</span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-600 dark:text-rose-400">
              {kpiStats.diasReposo}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              jornadas perdidas
            </span>
          </div>
        </div>
      </section>

      {/* GRÁFICOS EPIDEMIOLÓGICOS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Perfil Epidemiológico por Patología (CIE-10 Agrupado)
            </h3>
          </div>
          <div className="h-56">
            <canvas ref={patCanvasRef} />
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              {monthFilter === 'ALL'
                ? yearFilter === 'ALL'
                  ? 'Evolución Mensual de Atenciones (Todos los años)'
                  : `Evolución Mensual de Atenciones (Enero – Diciembre ${yearFilter})`
                : yearFilter === 'ALL'
                  ? `Distribución de Atenciones por Área (${monthFilter} · Todos los años)`
                  : `Distribución de Atenciones por Área (${monthFilter} ${yearFilter})`}
            </h3>
          </div>
          <div className="h-56">
            <canvas ref={areaCanvasRef} />
          </div>
        </div>
      </section>

      {/* PESTAÑAS DE GESTIÓN */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
          <SegmentedTabs
            ariaLabel="Secciones de morbilidad"
            value={activeSubTab}
            onChange={setActiveSubTab}
            gridClassName="grid-cols-1 sm:grid-cols-3"
            items={[
              {
                id: 'registros',
                label: '📋 Registro Diario de Atenciones',
                count: filteredRecords.length,
              },
              {
                id: 'consolidado',
                label: '📊 Consolidado Mensual',
              },
              {
                id: 'patologias',
                label: '🧬 Matriz Anual de Patologías y Áreas',
              },
            ]}
          />
        </div>

        {/* TAB 1: REGISTRO DIARIO */}
        {activeSubTab === 'registros' && (
          <div className="p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por trabajador, diagnóstico, medicación o cargo..."
                className="text-xs px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 w-72 max-w-full"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Mostrando {searchedRecords.length} registros
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[520px]">
              <table className="w-full min-w-[840px] text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px] sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2">Mes / Fecha</th>
                    <th className="px-2.5 py-2">Hora</th>
                    <th className="px-2.5 py-2">Área</th>
                    <th className="px-2.5 py-2">Nombres y Apellidos</th>
                    <th className="px-2.5 py-2">Cargo</th>
                    <th className="px-2.5 py-2 text-center">Edad / Sexo</th>
                    <th className="px-2.5 py-2">Clasificación / Motivo</th>
                    <th className="px-2.5 py-2">Diagnóstico CIE-10</th>
                    <th className="px-2.5 py-2">Medicación / Dosis</th>
                    <th className="px-2.5 py-2 text-center">Reposo</th>
                    <th className="px-2.5 py-2 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {searchedRecords.length === 0 ? (
                    <tr>
                      <td
                        colSpan={11}
                        className="px-3 py-8 text-center text-slate-500 dark:text-slate-400"
                      >
                        No hay atenciones registradas con los filtros actuales.
                      </td>
                    </tr>
                  ) : (
                    searchedRecords.map((r) => {
                      const areaName = getRecordAreaLabel(r, AREAS);
                      const reposo = (Number(r.enf[2]) || 0) + (Number(r.acc[2]) || 0);
                      const hasAnyBadge =
                        (r.inmun || []).some((v) => v > 0) ||
                        r.enf[0] > 0 ||
                        r.enf[1] > 0 ||
                        r.acc[0] > 0 ||
                        r.acc[1] > 0 ||
                        (r.pat || []).some((v) => v > 0);

                      return (
                        <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <div className="font-bold text-[11px] text-slate-800 dark:text-slate-100">
                              {r.mes}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              {r.fecha || '-'}
                            </div>
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {r.hora || '-'}
                          </td>
                          <td className="px-2.5 py-2 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                            {areaName}
                          </td>
                          <td className="px-2.5 py-2 font-semibold text-slate-900 dark:text-white">
                            {r.nombre}
                          </td>
                          <td className="px-2.5 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                            {r.cargo}
                          </td>
                          <td className="px-2.5 py-2 text-center whitespace-nowrap">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {r.edad !== '' ? r.edad : '-'}
                            </span>{' '}
                            ·{' '}
                            <span
                              className={`px-1 rounded ${
                                r.sexo === 'F'
                                  ? 'bg-pink-500/20 text-pink-500 dark:text-pink-400'
                                  : 'bg-sky-500/20 text-sky-600 dark:text-sky-400'
                              }`}
                            >
                              {r.sexo}
                            </span>
                          </td>
                          <td className="px-2.5 py-2">
                            <div className="flex flex-wrap gap-1">
                              {(r.inmun || []).map((v, i) => {
                                if (v <= 0) return null;
                                const vacKey = VAC_KEYS[i];
                                const det = vacKey ? r.vaccineDetails?.[vacKey] : undefined;
                                const metaParts = [
                                  det?.dosisLabel,
                                  det?.lote ? `Lote ${det.lote}` : '',
                                  det?.aplicadoPor,
                                  det?.institucion,
                                ].filter(Boolean);
                                return (
                                  <span
                                    key={`v-${i}`}
                                    title={metaParts.join(' · ') || VAC_LABELS[i]}
                                    className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-semibold"
                                  >
                                    💉 {VAC_BADGE_LABELS[i]}
                                    {det?.dosisLabel ? ` (${det.dosisLabel})` : ''}
                                    {det?.lote ? ` · L:${det.lote}` : ''}
                                  </span>
                                );
                              })}
                              {r.enf[0] > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-500/20 text-blue-700 dark:text-blue-400 font-semibold">
                                  Enf. Común
                                </span>
                              )}
                              {r.enf[1] > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-500/20 text-indigo-700 dark:text-indigo-400 font-semibold">
                                  Enf. Ocup.
                                </span>
                              )}
                              {r.acc[0] > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold">
                                  Accidente
                                </span>
                              )}
                              {r.acc[1] > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/20 text-amber-600 dark:text-amber-400 font-semibold">
                                  Incidente
                                </span>
                              )}
                              {(r.pat || []).map((v, i) =>
                                v > 0 ? (
                                  <span
                                    key={`p-${i}`}
                                    className="px-1.5 py-0.5 rounded text-[10px] bg-slate-500/20 text-slate-700 dark:text-slate-300"
                                  >
                                    {PATOLOGIAS[i]}
                                  </span>
                                ) : null
                              )}
                              {!hasAnyBadge && <span className="text-slate-500">Consulta</span>}
                            </div>
                          </td>
                          <td className="px-2.5 py-2 font-semibold text-slate-700 dark:text-slate-200">
                            {r.dx || '-'}
                          </td>
                          <td className="px-2.5 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                            {r.med || '-'}
                          </td>
                          <td className="px-2.5 py-2 text-center">
                            {reposo > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold">
                                {reposo} d
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-center whitespace-nowrap">
                            {canEdit ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditRecordModal(r)}
                                  className="cursor-pointer px-2 py-1 rounded bg-slate-200 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-[11px] font-medium transition"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecord(r)}
                                  className="cursor-pointer px-2 py-1 rounded bg-rose-600/15 text-rose-500 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-[11px] font-medium transition ml-1"
                                  title="Eliminar registro"
                                >
                                  ✕
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-400">Solo lectura</span>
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

        {/* TAB 2: CONSOLIDADO MENSUAL */}
        {activeSubTab === 'consolidado' && (
          <div className="p-3 space-y-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Resumen automático equivalente a la pestaña <strong>CONSOLIDADO</strong> del formato
              PECS-SSA-MD-19.
            </div>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full min-w-[900px] text-[11px] text-center">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[10px]">
                  <tr>
                    <th className="px-2 py-2 text-left">Mes</th>
                    <th className="px-1.5 py-2">Total</th>
                    <th className="px-1.5 py-2">M</th>
                    <th className="px-1.5 py-2">F</th>
                    <th className="px-1.5 py-2">18-40</th>
                    <th className="px-1.5 py-2">41-65</th>
                    <th className="px-1.5 py-2">&gt;65</th>
                    <th className="px-1.5 py-2 bg-emerald-500/10">Hep A/B</th>
                    <th className="px-1.5 py-2 bg-emerald-500/10">Dift-Tet</th>
                    <th className="px-1.5 py-2 bg-emerald-500/10">Tifoidea</th>
                    <th className="px-1.5 py-2 bg-emerald-500/10">Influenza</th>
                    <th className="px-1.5 py-2">Consulta</th>
                    <th className="px-1.5 py-2">Subsec.</th>
                    <th className="px-1.5 py-2">Urgencia</th>
                    <th className="px-1.5 py-2">Ocupac.</th>
                    <th className="px-1.5 py-2 bg-blue-500/10">Enf. Común</th>
                    <th className="px-1.5 py-2 bg-blue-500/10">Enf. Ocup.</th>
                    <th className="px-1.5 py-2 bg-amber-500/10">Acc. Trab</th>
                    <th className="px-1.5 py-2 bg-amber-500/10">Incidentes</th>
                    <th className="px-1.5 py-2 bg-rose-500/10">Días Reposo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {consolidadoData.rows.map(({ month, row }) => (
                    <tr key={month} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-2 py-1.5 text-left font-bold">{month}</td>
                      {row.map((v, idx) => (
                        <td
                          key={idx}
                          className={`px-1.5 py-1.5 ${
                            idx === 0 ? 'font-bold text-emerald-600 dark:text-emerald-400' : ''
                          }`}
                        >
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-emerald-600 dark:text-emerald-400">
                    <td className="px-2 py-2 text-left">TOTAL ANUAL</td>
                    {consolidadoData.totals.map((v, idx) => (
                      <td key={idx} className="px-1.5 py-2">
                        {v}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: PATOLOGÍAS */}
        {activeSubTab === 'patologias' && (
          <div className="p-3 space-y-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Distribución mensual de las <strong>17 categorías de patologías</strong> de la matriz
              PECS-SSA-MD-19.
            </div>
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-[11px] text-center">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase text-[9px]">
                  <tr>
                    <th className="px-2 py-2 text-left">Mes</th>
                    {PATOLOGIAS.map((p) => (
                      <th key={p} className="px-1 py-2">
                        {p.replace('Enf. ', '')}
                      </th>
                    ))}
                    <th className="px-2 py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {patologiasData.rows.map(({ month, vals, rowSum }) => (
                    <tr key={month} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-2 py-1.5 text-left font-bold">{month}</td>
                      {vals.map((v, idx) => (
                        <td
                          key={idx}
                          className={`px-1 py-1.5 ${
                            v > 0
                              ? 'font-bold text-slate-900 dark:text-white'
                              : 'text-slate-400'
                          }`}
                        >
                          {v}
                        </td>
                      ))}
                      <td className="px-2 py-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                        {rowSum}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-emerald-600 dark:text-emerald-400">
                    <td className="px-2 py-2 text-left">TOTAL ANUAL</td>
                    {patologiasData.colTotals.map((v, idx) => (
                      <td key={idx} className="px-1 py-2">
                        {v}
                      </td>
                    ))}
                    <td className="px-2 py-2">{patologiasData.grandTotal}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* MODAL DE REGISTRO / EDICIÓN */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl max-w-5xl w-full max-h-[94vh] overflow-y-auto shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {formState.id
                    ? `Editar Atención: ${formState.nombre}`
                    : 'Registrar Nueva Atención Médica / Inmunización'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Autocompletado inteligente de trabajadores y cálculo automático del grupo etario.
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

            <form onSubmit={handleSaveRecordForm} className="p-4 space-y-4 text-xs">
              {/* FILA 1: FECHA, HORA, MES, TRABAJADOR */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Mes de Hoja *</label>
                  <select
                    required
                    value={formState.mes}
                    onChange={(e) => setFormState((p) => ({ ...p, mes: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
                  >
                    {MONTHS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">Fecha *</label>
                  <input
                    type="date"
                    required
                    value={formState.fecha}
                    onChange={(e) => handleFechaChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">Hora Atención</label>
                  <input
                    type="time"
                    value={formState.hora}
                    onChange={(e) => setFormState((p) => ({ ...p, hora: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="block text-[11px] font-semibold mb-1">
                    Nombres y Apellidos *{' '}
                    <span className="text-emerald-600 dark:text-emerald-400 font-normal">
                      (escribe para autocompletar)
                    </span>
                  </label>
                  <AutocompleteInput
                    value={formState.nombre}
                    onValueChange={handleWorkerNameChange}
                    suggestions={workerNameSuggestions}
                    required
                    placeholder="APELLIDOS Y NOMBRES"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 uppercase font-semibold"
                  />
                </div>
              </div>

              {/* FILA 2: ÁREA, CARGO, EDAD, SEXO, GRUPO EDAD */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">
                    Área de Trabajo *
                  </label>
                  <select
                    required
                    value={formState.areaIdx}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, areaIdx: parseInt(e.target.value, 10) }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  >
                    {AREAS.map((a, i) => (
                      <option key={a} value={i}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">Cargo *</label>
                  <AutocompleteInput
                    value={formState.cargo}
                    onValueChange={(val) => setFormState((p) => ({ ...p, cargo: val }))}
                    suggestions={cargoSuggestions}
                    onRemoveSuggestion={(phrase) =>
                      setFieldHistory(removeFieldPhrase('morb.cargo', phrase))
                    }
                    required
                    placeholder="EJ. OBRERO, CONDUCTOR, SUPERVISOR"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">Edad (Años) *</label>
                  <input
                    type="number"
                    min={15}
                    max={90}
                    required
                    value={formState.edad}
                    onChange={(e) => setFormState((p) => ({ ...p, edad: e.target.value }))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">
                    Sexo · Grupo Etario
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={formState.sexo}
                      onChange={(e) =>
                        setFormState((p) => ({
                          ...p,
                          sexo: e.target.value === 'F' ? 'F' : 'M',
                        }))
                      }
                      className="w-1/2 px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold"
                    >
                      <option value="M">M</option>
                      <option value="F">F</option>
                    </select>
                    <span className="w-1/2 px-2 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-center font-bold text-[11px]">
                      {ageGroupBadgeText}
                    </span>
                  </div>
                </div>
              </div>

              {/* ANTROPOMETRÍA EN ATENCIÓN (SINCRONIZADA CON HISTORIA CLÍNICA Y GRUPOS PRIORITARIOS) */}
              {(() => {
                const liveBmi = calculateBMIValue(formState.peso, formState.talla);
                const liveCardio = calculateWaistToHeightRisk(
                  formState.cintura,
                  formState.talla
                );
                return (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Antropometría de la Atención (actualiza Historia Clínica y Grupos Prioritarios)
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {liveBmi.label && (
                          <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold">
                            IMC: {liveBmi.label}
                          </span>
                        )}
                        {liveCardio.ratio !== null && (
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              liveCardio.riskLevel === 'low'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            Cintura/Talla: {liveCardio.ratioLabel} ({liveCardio.title})
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold mb-1">
                          Peso (kg)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formState.peso}
                          onChange={(e) =>
                            setFormState((p) => ({ ...p, peso: e.target.value }))
                          }
                          placeholder="Ej. 74.5"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-1">
                          Talla (cm o m)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formState.talla}
                          onChange={(e) =>
                            setFormState((p) => ({ ...p, talla: e.target.value }))
                          }
                          placeholder="Ej. 170 o 1.70"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-1">
                          Cintura abdominal (cm)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formState.cintura}
                          onChange={(e) =>
                            setFormState((p) => ({ ...p, cintura: e.target.value }))
                          }
                          placeholder="Ej. 84"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* SECCIÓN 3: INMUNIZACIONES Y MOTIVO DE ATENCIÓN */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2.5">
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-between gap-2">
                    <span>💉 Inmunización Aplicada</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((p) => ({
                          ...p,
                          dx: p.dx.trim() ? p.dx : 'VACUNACION',
                        }))
                      }
                      className="cursor-pointer text-[10px] px-2 py-0.5 rounded bg-emerald-600 text-white hover:bg-emerald-500"
                    >
                      Autollenar CIE-10 Vacunación
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {VAC_LABELS.map((label, i) => {
                      const vacKey = VAC_KEYS[i];
                      return (
                        <label key={label} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formState.inmun[i] > 0}
                            onChange={(e) =>
                              setFormState((p) => {
                                const checked = e.target.checked;
                                const next = [...p.inmun];
                                next[i] = checked ? 1 : 0;
                                const nextDetails = { ...p.vaccineDetails };
                                if (checked && !nextDetails[vacKey]?.dosisLabel) {
                                  const schemeVac = activeVaccineScheme.find(
                                    (sv) => sv.key === vacKey
                                  );
                                  let suggestedLabel =
                                    schemeVac?.doses[0]?.label || '1ra Dosis';
                                  if (matchedImmWorker && schemeVac) {
                                    const currentDoses = getWorkerVaccineDoses(
                                      matchedImmWorker,
                                      schemeVac
                                    );
                                    const emptyIdx = currentDoses.findIndex(
                                      (d) => !d || !d.trim()
                                    );
                                    if (
                                      emptyIdx >= 0 &&
                                      schemeVac.doses[emptyIdx]
                                    ) {
                                      suggestedLabel =
                                        schemeVac.doses[emptyIdx].label;
                                    }
                                  }
                                  nextDetails[vacKey] = {
                                    ...(nextDetails[vacKey] || {}),
                                    dosisLabel: suggestedLabel,
                                  };
                                }
                                return {
                                  ...p,
                                  inmun: next,
                                  vaccineDetails: nextDetails,
                                };
                              })
                            }
                            className="rounded text-emerald-600"
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })}
                  </div>

                  {formState.inmun.some((v) => v > 0) && (
                    <div className="pt-2 border-t border-emerald-500/20 space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        Detalles de la Vacuna Administrada (sincroniza con Inmunizaciones)
                      </div>
                      {VAC_KEYS.map((vacKey, i) => {
                        if (formState.inmun[i] <= 0) return null;
                        const schemeVac = activeVaccineScheme.find(
                          (sv) => sv.key === vacKey
                        );
                        const existingDoses =
                          matchedImmWorker && schemeVac
                            ? getWorkerVaccineDoses(matchedImmWorker, schemeVac)
                            : [];
                        const det = formState.vaccineDetails[vacKey] || {};
                        const updateVacDet = (
                          field: keyof Md19VaccineDetail,
                          val: string
                        ) =>
                          setFormState((p) => ({
                            ...p,
                            vaccineDetails: {
                              ...p.vaccineDetails,
                              [vacKey]: {
                                ...(p.vaccineDetails[vacKey] || {}),
                                [field]: val,
                              },
                            },
                          }));
                        const doseOptions = schemeVac?.doses || [
                          { label: '1ra Dosis' },
                          { label: 'Refuerzo' },
                        ];

                        return (
                          <div
                            key={vacKey}
                            className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-500/25 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                💉 {VAC_LABELS[i]}
                              </span>
                              {matchedImmWorker && (
                                <span className="text-[10px] text-slate-400">
                                  Ficha encontrada en Inmunizaciones
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Dosis aplicada
                                </label>
                                <select
                                  value={det.dosisLabel || ''}
                                  onChange={(e) =>
                                    updateVacDet('dosisLabel', e.target.value)
                                  }
                                  className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-medium"
                                >
                                  <option value="">-- Seleccionar dosis --</option>
                                  {doseOptions.map((d, dIdx) => {
                                    const appliedDate = (
                                      existingDoses[dIdx] || ''
                                    ).trim();
                                    return (
                                      <option key={d.label} value={d.label}>
                                        {d.label}
                                        {appliedDate
                                          ? ` (Aplicada: ${appliedDate})`
                                          : ''}
                                      </option>
                                    );
                                  })}
                                  {det.dosisLabel &&
                                    !doseOptions.some(
                                      (d) => d.label === det.dosisLabel
                                    ) && (
                                      <option value={det.dosisLabel}>
                                        {det.dosisLabel}
                                      </option>
                                    )}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  N° de Lote colocado
                                </label>
                                <AutocompleteInput
                                  value={det.lote || ''}
                                  onValueChange={(v) => updateVacDet('lote', v)}
                                  suggestions={loteSuggestions}
                                  onRemoveSuggestion={(phrase) =>
                                    setFieldHistory(
                                      removeFieldPhrase('imm.lote', phrase)
                                    )
                                  }
                                  placeholder="Ej. LOT-2026-A1"
                                  className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono uppercase"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Persona que lo colocó
                                </label>
                                <AutocompleteInput
                                  value={det.aplicadoPor || ''}
                                  onValueChange={(v) =>
                                    updateVacDet('aplicadoPor', v)
                                  }
                                  suggestions={aplicadorSuggestions}
                                  onRemoveSuggestion={(phrase) =>
                                    setFieldHistory(
                                      removeFieldPhrase(
                                        'imm.aplicadoPor',
                                        phrase
                                      )
                                    )
                                  }
                                  placeholder="Nombre del vacunador / médico"
                                  className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                                  Institución encargada
                                </label>
                                <AutocompleteInput
                                  value={det.institucion || ''}
                                  onValueChange={(v) =>
                                    updateVacDet('institucion', v)
                                  }
                                  suggestions={institucionSuggestions}
                                  onRemoveSuggestion={(phrase) =>
                                    setFieldHistory(
                                      removeFieldPhrase(
                                        'imm.institucion',
                                        phrase
                                      )
                                    )
                                  }
                                  placeholder="Ej. MSP / IESS / Dispensario"
                                  className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px]"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2">
                  <div className="font-bold text-blue-600 dark:text-blue-400">
                    📋 Motivo de Atención
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                    {MOTIVO_LABELS.map((label, i) => (
                      <label key={label} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formState.motivo[i] > 0}
                          onChange={(e) =>
                            setFormState((p) => {
                              const next = [...p.motivo];
                              next[i] = e.target.checked ? 1 : 0;
                              return { ...p, motivo: next };
                            })
                          }
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* SECCIÓN 4: DIAGNÓSTICO, MEDICACIÓN, ENFERMEDAD Y ACCIDENTES */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      Impresión Diagnóstica / CIE-10
                    </label>
                    <AutocompleteInput
                      value={formState.dx}
                      onValueChange={(val) => setFormState((p) => ({ ...p, dx: val }))}
                      suggestions={dxSuggestions}
                      onRemoveSuggestion={(phrase) =>
                        setFieldHistory(removeFieldPhrase('morb.cie10', phrase))
                      }
                      placeholder="EJ. SINDROME GRIPAL, DOLOR LUMBAR, VACUNACION"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      Medicación Recetada - Entregada / Dosis Vacuna
                    </label>
                    <AutocompleteInput
                      value={formState.med}
                      onValueChange={(val) => setFormState((p) => ({ ...p, med: val }))}
                      suggestions={medSuggestions}
                      onRemoveSuggestion={(phrase) =>
                        setFieldHistory(removeFieldPhrase('morb.medicacion', phrase))
                      }
                      placeholder="EJ. PARACETAMOL + LORATADINA, 2DA DOSIS"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 uppercase"
                    />
                  </div>
                </div>

                {onDeductInventoryFromMorbidity && inventoryItems.length > 0 && (() => {
                  const normalizeSearch = (str: string) =>
                    str
                      .normalize('NFD')
                      .replace(/[\u0300-\u036f]/g, '')
                      .toLowerCase()
                      .trim();
                  const inStockItems = inventoryItems.filter((it) => it.stock > 0);
                  const queryNorm = normalizeSearch(invPickerQuery);
                  const matchingItems = queryNorm
                    ? inStockItems.filter(
                        (it) =>
                          normalizeSearch(it.name).includes(queryNorm) ||
                          (it.category ? normalizeSearch(it.category).includes(queryNorm) : false)
                      )
                    : inStockItems;
                  const exactMatch = queryNorm
                    ? inStockItems.find((it) => normalizeSearch(it.name) === queryNorm)
                    : undefined;
                  const formatExpiryEs = (iso?: string): string => {
                    if (!iso) return '';
                    const clean = iso.slice(0, 10);
                    const parts = clean.split('-');
                    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
                    return clean;
                  };
                  const getAvailableBatches = (item?: InventoryItem) => {
                    if (!item) return [];
                    const realBatches = Array.isArray(item.batches)
                      ? item.batches.filter((b) => (Number(b.quantity) || 0) > 0)
                      : [];
                    const source =
                      realBatches.length > 0
                        ? realBatches
                        : item.stock > 0 && (item.lote || item.expiryDate)
                          ? [
                              {
                                id: `legacy_${item.id}`,
                                quantity: item.stock,
                                ...(item.lote ? { lote: item.lote } : {}),
                                ...(item.expiryDate ? { expiryDate: item.expiryDate } : {}),
                              },
                            ]
                          : [];
                    return [...source].sort((a, b) => {
                      if (a.expiryDate && b.expiryDate) return a.expiryDate.localeCompare(b.expiryDate);
                      if (a.expiryDate) return -1;
                      if (b.expiryDate) return 1;
                      return 0;
                    });
                  };
                  const selectedInv =
                    inventoryItems.find((i) => i.id === invPickerItemId) || exactMatch;
                  const selectedBatches = getAvailableBatches(selectedInv);
                  const handleSelectInvItem = (item: InventoryItem) => {
                    const batches = getAvailableBatches(item);
                    setInvPickerItemId(item.id);
                    setInvPickerQuery(item.name);
                    setInvPickerManualExpiry('');
                    setInvPickerBatchId(
                      batches.length === 1 ? batches[0].id : ''
                    );
                    setInvPickerDropdownOpen(false);
                  };
                  const handleAddInventoryUsage = () => {
                    const resolvedInv =
                      selectedInv || (matchingItems.length === 1 ? matchingItems[0] : undefined);
                    if (!resolvedInv) {
                      onNotify(
                        invPickerQuery.trim()
                          ? `"${invPickerQuery.trim()}" no coincide con ningún insumo con stock en Inventario.`
                          : 'Escribe o selecciona un medicamento o insumo del inventario.',
                        'info'
                      );
                      return;
                    }
                    const qty = Math.max(1, Number(invPickerQty) || 1);
                    const alreadyQueued = formState.inventoryUsed
                      .filter((u) => !u.deducted && u.itemId === resolvedInv.id)
                      .reduce((s, u) => s + u.quantity, 0);
                    if (alreadyQueued + qty > resolvedInv.stock) {
                      onNotify(
                        `Stock insuficiente de "${resolvedInv.name}" (disponible: ${resolvedInv.stock} ${resolvedInv.unit}).`,
                        'error'
                      );
                      return;
                    }
                    const resolvedBatches = getAvailableBatches(resolvedInv);
                    const isManualExpiry =
                      invPickerBatchId === '__manual__' || resolvedBatches.length === 0;
                    const chosenBatch = !isManualExpiry
                      ? resolvedBatches.find((b) => b.id === invPickerBatchId) ||
                        (resolvedBatches.length === 1 ? resolvedBatches[0] : undefined)
                      : undefined;
                    const chosenExpiry = isManualExpiry
                      ? invPickerManualExpiry.trim()
                      : chosenBatch?.expiryDate || '';
                    const newUsage: Md19InventoryUsage = {
                      itemId: resolvedInv.id,
                      itemName: resolvedInv.name,
                      unit: resolvedInv.unit,
                      quantity: qty,
                      ...(chosenBatch
                        ? {
                            batchId: chosenBatch.id,
                            ...(chosenBatch.lote ? { lote: chosenBatch.lote } : {}),
                          }
                        : {}),
                      ...(chosenExpiry ? { expiryDate: chosenExpiry.slice(0, 10) } : {}),
                      deducted: false,
                    };
                    setFormState((p) => {
                      const medUpper = p.med.trim().toUpperCase();
                      const tag = `${resolvedInv.name.toUpperCase()} (${qty})`;
                      const nextMed = !medUpper
                        ? tag
                        : medUpper.includes(resolvedInv.name.toUpperCase())
                          ? p.med
                          : `${p.med.trim()} + ${tag}`;
                      return {
                        ...p,
                        med: nextMed,
                        inventoryUsed: [...p.inventoryUsed, newUsage],
                      };
                    });
                    setInvPickerItemId('');
                    setInvPickerQuery('');
                    setInvPickerDropdownOpen(false);
                    setInvPickerQty('1');
                    setInvPickerBatchId('');
                    setInvPickerManualExpiry('');
                  };

                  return (
                    <div className="p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2">
                      <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300 text-[11px]">
                        <Package className="w-3.5 h-3.5" />
                        <span>Descontar medicamentos / insumos del Inventario</span>
                      </div>
                      <div className="grid grid-cols-12 gap-1.5 items-center">
                        <div ref={invPickerRef} className="relative col-span-7 sm:col-span-7">
                          <input
                            type="text"
                            value={invPickerQuery}
                            onFocus={() => setInvPickerDropdownOpen(true)}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setInvPickerQuery(nextVal);
                              setInvPickerItemId('');
                              setInvPickerBatchId('');
                              setInvPickerManualExpiry('');
                              setInvPickerDropdownOpen(true);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddInventoryUsage();
                              } else if (e.key === 'Escape') {
                                setInvPickerDropdownOpen(false);
                              }
                            }}
                            placeholder="Escribe o busca el insumo..."
                            className="w-full pl-2.5 pr-7 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px]"
                            autoComplete="off"
                          />
                          {invPickerQuery && (
                            <button
                              type="button"
                              onClick={() => {
                                setInvPickerQuery('');
                                setInvPickerItemId('');
                                setInvPickerBatchId('');
                                setInvPickerManualExpiry('');
                                setInvPickerDropdownOpen(true);
                              }}
                              title="Limpiar"
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {invPickerDropdownOpen && (
                            <div className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                              {matchingItems.length === 0 ? (
                                <div className="px-2.5 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  Sin coincidencias con stock disponible en Inventario.
                                </div>
                              ) : (
                                matchingItems.slice(0, 40).map((it) => {
                                  const itBatches = getAvailableBatches(it);
                                  const nearestExp = itBatches.find((b) => b.expiryDate)?.expiryDate;
                                  return (
                                    <button
                                      key={it.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleSelectInvItem(it);
                                      }}
                                      className={`w-full text-left px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 cursor-pointer transition hover:bg-emerald-50 dark:hover:bg-emerald-950/40 ${
                                        selectedInv?.id === it.id
                                          ? 'bg-emerald-50/80 dark:bg-emerald-950/50 font-semibold'
                                          : ''
                                      }`}
                                    >
                                      <span className="min-w-0 truncate text-slate-800 dark:text-slate-100">
                                        {it.name}
                                        {nearestExp && (
                                          <span className="ml-1.5 text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                            (Cad: {formatExpiryEs(nearestExp)}
                                            {itBatches.length > 1 ? ` · ${itBatches.length} lotes` : ''})
                                          </span>
                                        )}
                                      </span>
                                      <span className="shrink-0 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                        {it.stock} {it.unit}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                        <input
                          type="number"
                          min={1}
                          value={invPickerQty}
                          onChange={(e) => setInvPickerQty(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddInventoryUsage();
                            }
                          }}
                          title="Cantidad entregada"
                          className="col-span-2 sm:col-span-2 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-right tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={handleAddInventoryUsage}
                          className="col-span-3 sm:col-span-3 px-2 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Agregar</span>
                        </button>
                      </div>

                      {selectedInv && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <label className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-900 dark:text-emerald-200 shrink-0">
                            <Calendar className="w-3 h-3" />
                            <span>Fecha de caducidad:</span>
                          </label>
                          {selectedBatches.length > 0 ? (
                            <select
                              value={invPickerBatchId}
                              onChange={(e) => {
                                setInvPickerBatchId(e.target.value);
                                if (e.target.value !== '__manual__') {
                                  setInvPickerManualExpiry('');
                                }
                              }}
                              className="flex-1 min-w-[190px] px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px]"
                            >
                              {selectedBatches.length > 1 && (
                                <option value="">
                                  Automático (próximo a vencer)
                                </option>
                              )}
                              {selectedBatches.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.expiryDate
                                    ? `Cad: ${formatExpiryEs(b.expiryDate)}`
                                    : 'Sin fecha de caducidad'}{' '}
                                  · {b.quantity} {selectedInv.unit}
                                  {b.lote ? ` · Lote ${b.lote}` : ''}
                                </option>
                              ))}
                              <option value="__manual__">Otra fecha manual...</option>
                            </select>
                          ) : null}
                          {(selectedBatches.length === 0 || invPickerBatchId === '__manual__') && (
                            <input
                              type="date"
                              value={invPickerManualExpiry}
                              onChange={(e) => setInvPickerManualExpiry(e.target.value)}
                              title="Elegir fecha de caducidad"
                              className="flex-1 min-w-[140px] max-w-[175px] px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[11px]"
                            />
                          )}
                        </div>
                      )}

                      {formState.inventoryUsed.length > 0 && (
                        <div className="space-y-1.5 pt-0.5">
                          {formState.inventoryUsed.map((u, idx) => {
                            const rowInv = inventoryItems.find((i) => i.id === u.itemId);
                            const rowBatches = getAvailableBatches(rowInv);
                            const isEditingRow = editingUsageExpiryIdx === idx;
                            const selectableItems = inStockItems.some((it) => it.id === u.itemId)
                              ? inStockItems
                              : rowInv
                                ? [rowInv, ...inStockItems]
                                : inStockItems;
                            return (
                              <div
                                key={`${u.itemId}-${idx}`}
                                className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0 truncate">
                                    <span className="font-bold text-slate-800 dark:text-slate-100">
                                      {u.quantity} {u.unit}
                                    </span>{' '}
                                    · {u.itemName}
                                    {(u.lote || u.expiryDate) && (
                                      <span className="text-slate-500 dark:text-slate-400">
                                        {' '}
                                        ({[
                                          u.lote ? `Lote ${u.lote}` : '',
                                          u.expiryDate ? `Cad: ${formatExpiryEs(u.expiryDate)}` : '',
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingUsageExpiryIdx(isEditingRow ? null : idx)
                                      }
                                      title="Editar insumo, cantidad o fecha de caducidad"
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer transition ${
                                        isEditingRow
                                          ? 'border-emerald-500 bg-emerald-600 text-white'
                                          : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                      }`}
                                    >
                                      <Pencil className="w-2.5 h-2.5" />
                                      <span>{isEditingRow ? 'Editando' : 'Editar'}</span>
                                    </button>
                                    {u.deducted && (
                                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                                        Descontado
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingUsageExpiryIdx(null);
                                        setFormState((p) => ({
                                          ...p,
                                          inventoryUsed: p.inventoryUsed.filter(
                                            (_, i) => i !== idx
                                          ),
                                        }));
                                      }}
                                      className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                                      title={
                                        u.deducted
                                          ? 'Quitar (se devolverá el stock al guardar)'
                                          : 'Quitar'
                                      }
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                {isEditingRow && (
                                  <div className="space-y-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                                    <div className="grid grid-cols-12 gap-1.5 items-center">
                                      <select
                                        value={u.itemId}
                                        onChange={(e) => {
                                          const nextId = e.target.value;
                                          const nextInv = inventoryItems.find(
                                            (i) => i.id === nextId
                                          );
                                          if (!nextInv) return;
                                          const nextBatches = getAvailableBatches(nextInv);
                                          const singleBatch =
                                            nextBatches.length === 1 ? nextBatches[0] : undefined;
                                          setFormState((p) => ({
                                            ...p,
                                            inventoryUsed: p.inventoryUsed.map((row, i) => {
                                              if (i !== idx) return row;
                                              return {
                                                itemId: nextInv.id,
                                                itemName: nextInv.name,
                                                unit: nextInv.unit,
                                                quantity: Math.max(1, Number(row.quantity) || 1),
                                                ...(singleBatch
                                                  ? {
                                                      batchId: singleBatch.id,
                                                      ...(singleBatch.lote
                                                        ? { lote: singleBatch.lote }
                                                        : {}),
                                                      ...(singleBatch.expiryDate
                                                        ? { expiryDate: singleBatch.expiryDate }
                                                        : {}),
                                                    }
                                                  : {}),
                                                deducted: row.deducted,
                                              };
                                            }),
                                          }));
                                        }}
                                        title="Cambiar insumo"
                                        className="col-span-9 px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10.5px] font-medium"
                                      >
                                        {selectableItems.map((it) => (
                                          <option key={it.id} value={it.id}>
                                            {it.name} (Stock: {it.stock} {it.unit})
                                          </option>
                                        ))}
                                      </select>
                                      <input
                                        type="number"
                                        min={1}
                                        value={u.quantity}
                                        onChange={(e) => {
                                          const parsed = parseInt(e.target.value, 10);
                                          const nextQty =
                                            Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
                                          setFormState((p) => ({
                                            ...p,
                                            inventoryUsed: p.inventoryUsed.map((row, i) =>
                                              i === idx ? { ...row, quantity: nextQty } : row
                                            ),
                                          }));
                                        }}
                                        title="Cantidad utilizada"
                                        className="col-span-3 px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10.5px] font-bold text-right tabular-nums"
                                      />
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                                        <Calendar className="w-3 h-3" />
                                        Caducidad:
                                      </span>
                                      {rowBatches.length > 0 && (
                                        <select
                                          value={
                                            rowBatches.some((b) => b.id === u.batchId)
                                              ? u.batchId || ''
                                              : ''
                                          }
                                          onChange={(e) => {
                                            const pickedId = e.target.value;
                                            const b = rowBatches.find((x) => x.id === pickedId);
                                            if (!b) return;
                                            setFormState((p) => ({
                                              ...p,
                                              inventoryUsed: p.inventoryUsed.map((row, i) => {
                                                if (i !== idx) return row;
                                                const copy: Md19InventoryUsage = {
                                                  ...row,
                                                  batchId: b.id,
                                                };
                                                if (b.lote) copy.lote = b.lote;
                                                else delete copy.lote;
                                                if (b.expiryDate) copy.expiryDate = b.expiryDate;
                                                else delete copy.expiryDate;
                                                return copy;
                                              }),
                                            }));
                                          }}
                                          className="flex-1 min-w-[160px] px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px]"
                                        >
                                          <option value="">Elegir lote registrado...</option>
                                          {rowBatches.map((b) => (
                                            <option key={b.id} value={b.id}>
                                              {b.expiryDate
                                                ? `Cad: ${formatExpiryEs(b.expiryDate)}`
                                                : 'Sin fecha de caducidad'}{' '}
                                              · {b.quantity} {u.unit}
                                              {b.lote ? ` · Lote ${b.lote}` : ''}
                                            </option>
                                          ))}
                                        </select>
                                      )}
                                      <input
                                        type="date"
                                        value={u.expiryDate ? u.expiryDate.slice(0, 10) : ''}
                                        onChange={(e) => {
                                          const nextDate = e.target.value;
                                          setFormState((p) => ({
                                            ...p,
                                            inventoryUsed: p.inventoryUsed.map((row, i) => {
                                              if (i !== idx) return row;
                                              const copy = { ...row };
                                              if (nextDate) copy.expiryDate = nextDate;
                                              else delete copy.expiryDate;
                                              return copy;
                                            }),
                                          }));
                                        }}
                                        title="Fecha de caducidad manual"
                                        className="px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[10px]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setEditingUsageExpiryIdx(null)}
                                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer ml-auto"
                                      >
                                        Listo
                                      </button>
                                    </div>
                                    {u.deducted && (
                                      <div className="text-[10px] text-amber-700 dark:text-amber-300">
                                        Al guardar la atención se ajustará automáticamente el stock en Inventario.
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1.5">
                    <div className="font-bold text-indigo-500 dark:text-indigo-400">
                      Enfermedad
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formState.enfComun}
                        onChange={(e) =>
                          setFormState((p) => ({ ...p, enfComun: e.target.checked }))
                        }
                      />
                      <span>Enferm. Común</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formState.enfOcup}
                        onChange={(e) =>
                          setFormState((p) => ({ ...p, enfOcup: e.target.checked }))
                        }
                      />
                      <span>Enferm. Ocupacional</span>
                    </label>
                    <div>
                      <label className="text-[10px] text-slate-500 dark:text-slate-400">
                        Días Reposo Enf.
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={formState.enfDias}
                        onChange={(e) =>
                          setFormState((p) => ({ ...p, enfDias: e.target.value }))
                        }
                        className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-1.5">
                    <div className="font-bold text-amber-600 dark:text-amber-500">Accidentes</div>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formState.accTrab}
                        onChange={(e) =>
                          setFormState((p) => ({ ...p, accTrab: e.target.checked }))
                        }
                      />
                      <span>Accidente Trabajo</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formState.accInc}
                        onChange={(e) =>
                          setFormState((p) => ({ ...p, accInc: e.target.checked }))
                        }
                      />
                      <span>Incidente / 1ros Aux.</span>
                    </label>
                    <div>
                      <label className="text-[10px] text-slate-500 dark:text-slate-400">
                        Días Reposo Acc.
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={formState.accDias}
                        onChange={(e) =>
                          setFormState((p) => ({ ...p, accDias: e.target.value }))
                        }
                        className="w-full px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECCIÓN 5: 17 PATOLOGÍAS */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-2">
                <div className="font-bold text-rose-500">
                  🧬 Clasificación por Patología (Marque si aplica)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5 text-[11px]">
                  {PATOLOGIAS.map((pat, i) => (
                    <label
                      key={pat}
                      className="flex items-center gap-1.5 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400"
                    >
                      <input
                        type="checkbox"
                        checked={formState.pat[i] > 0}
                        onChange={(e) =>
                          setFormState((p) => {
                            const next = [...p.pat];
                            next[i] = e.target.checked ? 1 : 0;
                            return { ...p, pat: next };
                          })
                        }
                        className="rounded text-rose-500"
                      />
                      <span>{pat}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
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
                  Guardar Registro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
