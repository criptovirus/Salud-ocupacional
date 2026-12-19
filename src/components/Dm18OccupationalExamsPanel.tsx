import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Download,
  Edit2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  History,
  LayoutDashboard,
  Link2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Table2,
  Trash2,
  Unlink,
  Upload,
  UserCheck,
  UserMinus,
  X,
} from 'lucide-react';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  isValidCedula10,
  normalizeCedulaInput,
  sanitizeCedulaDigits,
  type AnthropometrySource,
  type AuditLogEntry,
  type CompanyAreasItem,
  type OccupationalExamAptitude,
  type WorkerProfile,
} from '../types/sso';
import { normalizeCompanyName } from '../utils/clinicalCloudSync';
import {
  autoCalcDm18Record,
  buildDm18ListsFromWorkers,
  buildDm18TsvText,
  buildWorkerUpdateFromDm18Row,
  createEmptyDm18Row,
  DM18_COLUMN_GROUPS,
  DM18_COLUMNS,
  DM18_TEMPLATE_META_KEY,
  exportDm18ToExcel,
  exportDm18ToPdf,
  getDm18VigenciaInfo,
  loadDm18TemplateBinary,
  loadStandaloneDm18Rows,
  normalizeDm18NameKey,
  parseDm18ExcelFile,
  renumberDm18Rows,
  saveDm18TemplateBinary,
  saveStandaloneDm18Rows,
  type Dm18ColumnGroup,
  type Dm18Row,
} from '../utils/dm18Matrix';
import {
  computeDm18CompleteStats,
  exportDm18FullStatsPdf,
} from '../utils/dm18Stats';
import {
  buildScopedDm18WorkersMiniList,
  resolveDm18RowCompany,
} from '../utils/dm18BreakdownStats';
import {
  Dm18CompanyAreasStatsPanel,
  Dm18IndividualStatsPanel,
} from './Dm18BreakdownPanels';
import { ScopedWorkersMiniList } from './ScopedWorkersMiniList';
import { EditableText } from './EditableText';
import { useProjectTitles } from '../context/ProjectTitlesContext';

Chart.register(...registerables);

type Dm18SubTab = 'dashboard' | 'matrix' | 'stats' | 'data';

let lastDm18PointerClick: { x: number; y: number; ts: number } | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (ev) => {
      lastDm18PointerClick = {
        x: ev.clientX,
        y: ev.clientY,
        ts: Date.now(),
      };
    },
    { capture: true, passive: true }
  );
}

export interface Dm18CrudModalProps {
  open: boolean;
  title: string;
  initialRecord: Dm18Row;
  workers?: WorkerProfile[];
  historicalRows?: Dm18Row[];
  saving?: boolean;
  onClose: () => void;
  onSave: (record: Dm18Row) => Promise<void> | void;
}

const DM18_AUTO_FIELDS = new Set([
  'GRUPO DE EDAD',
  'ESTADO HGB',
  'ESTD GLUCOSA',
  'ESTD UREA',
  'ESTD CREATINA',
  'ESTD URICO',
  'ESTD COLESTEROL',
  'ESTD TRIGLICERIO',
  'ESTD HDL',
  'ESTD LDL',
  'ESTD TGO',
  'ESTD TGP',
  'IMC',
  'VALORACIÓN NUTRICIONAL',
]);

const DM18_FIELD_UNITS: Record<string, string> = {
  HGB: 'g/dL',
  HTO: '%',
  PLAQUETAS: 'x10³/µL',
  GLUCOSA: 'mg/dL',
  ÚREA: 'mg/dL',
  CREATININA: 'mg/dL',
  'AC. ÚRICO': 'mg/dL',
  COLESTEROL: 'mg/dL',
  TRIGLICÉRIDOS: 'mg/dL',
  HDL: 'mg/dL',
  LDL: 'mg/dL',
  'TGO/AST': 'U/L',
  'TGP/ALT': 'U/L',
  PESO: 'kg',
  TALLA: 'm',
  'CIRC. ABDOMINAL': 'cm',
  EDAD: 'años',
};

function getAutoStatusColorClass(val: string): string {
  const up = val.trim().toUpperCase();
  if (!up) {
    return 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
  if (up === 'NORMAL') {
    return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
  }
  if (up.includes('ALTO') || up.includes('ELEVAD') || up.includes('OBESIDAD')) {
    return 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';
  }
  if (up.includes('BAJO') || up.includes('SOBREPESO')) {
    return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  }
  return 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700';
}

const DM18_TAB_SHORT_LABELS: Record<Dm18ColumnGroup['id'], string> = {
  gen: 'Info. General',
  bio: 'Biometría',
  qui: 'Química Sang.',
  lab: 'Laboratorio',
  esp: 'Especiales',
  ant: 'Antropometría',
  dia: 'Diagnóstico',
};

const DM18_QUIMICA_SECTIONS: Array<{
  title: string;
  pairs: Array<{ valueCol: string; statusCol: string; placeholder?: string }>;
}> = [
  {
    title: 'Perfil Metabólico y Renal',
    pairs: [
      { valueCol: 'GLUCOSA', statusCol: 'ESTD GLUCOSA', placeholder: '70 - 99' },
      { valueCol: 'ÚREA', statusCol: 'ESTD UREA', placeholder: '10 - 50' },
      { valueCol: 'CREATININA', statusCol: 'ESTD CREATINA', placeholder: '0.6 - 1.3' },
      { valueCol: 'AC. ÚRICO', statusCol: 'ESTD URICO', placeholder: '2.4 - 7.0' },
    ],
  },
  {
    title: 'Perfil Lipídico',
    pairs: [
      { valueCol: 'COLESTEROL', statusCol: 'ESTD COLESTEROL', placeholder: '< 200' },
      { valueCol: 'TRIGLICÉRIDOS', statusCol: 'ESTD TRIGLICERIO', placeholder: '< 150' },
      { valueCol: 'HDL', statusCol: 'ESTD HDL', placeholder: '> 40' },
      { valueCol: 'LDL', statusCol: 'ESTD LDL', placeholder: '< 130' },
    ],
  },
  {
    title: 'Perfil Hepático',
    pairs: [
      { valueCol: 'TGO/AST', statusCol: 'ESTD TGO', placeholder: '< 40' },
      { valueCol: 'TGP/ALT', statusCol: 'ESTD TGP', placeholder: '< 41' },
    ],
  },
];

interface Dm18SuggestionOption {
  value: string;
  hint?: string;
  badge?: string;
  badgeTone?: 'patient' | 'other' | 'standard';
}

interface Dm18SuggestionInputProps {
  value: string;
  onChange: (val: string) => void;
  options: Array<string | Dm18SuggestionOption>;
  placeholder?: string;
  inputClassName?: string;
  dropUp?: boolean;
  headerTitle?: string;
}

function getSuggestionBadgeClass(tone?: Dm18SuggestionOption['badgeTone']): string {
  if (tone === 'patient') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60';
  }
  if (tone === 'other') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300 border border-sky-200 dark:border-sky-700/60';
  }
  return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700';
}

function resolveSmartDropdownPlacement(
  el: HTMLElement | null,
  preferredDropUp: boolean,
  clickClientX?: number
): { resolvedDropUp: boolean; originX: string } {
  if (!el || typeof window === 'undefined') {
    return { resolvedDropUp: preferredDropUp, originX: '50%' };
  }
  const rect = el.getBoundingClientRect();
  const scrollParent = el.closest('form') as HTMLElement | null;
  const boundRect = scrollParent
    ? scrollParent.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight };

  const spaceBelow = boundRect.bottom - rect.bottom;
  const spaceAbove = rect.top - boundRect.top;

  let resolvedDropUp = preferredDropUp;
  if (spaceBelow >= 210) {
    resolvedDropUp = false;
  } else if (spaceAbove > spaceBelow + 40) {
    resolvedDropUp = true;
  } else {
    resolvedDropUp = false;
  }

  let originX = '50%';
  if (typeof clickClientX === 'number' && rect.width > 0) {
    const clampedX = Math.max(18, Math.min(rect.width - 18, clickClientX - rect.left));
    originX = `${Math.round(clampedX)}px`;
  }
  return { resolvedDropUp, originX };
}

function Dm18SuggestionInput({
  value,
  onChange,
  options,
  placeholder = '',
  inputClassName = '',
  dropUp = false,
  headerTitle = 'Opciones sugeridas',
}: Dm18SuggestionInputProps) {
  const [open, setOpen] = useState(false);
  const [filterByInput, setFilterByInput] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [placement, setPlacement] = useState<{ resolvedDropUp: boolean; originX: string }>({
    resolvedDropUp: dropUp,
    originX: '50%',
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const normalizedOptions = useMemo<Dm18SuggestionOption[]>(() => {
    const seen = new Set<string>();
    const out: Dm18SuggestionOption[] = [];
    options.forEach((opt) => {
      const item: Dm18SuggestionOption =
        typeof opt === 'string' ? { value: opt } : opt;
      const key = normalizeDm18NameKey(item.value);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(item);
    });
    return out;
  }, [options]);

  const filteredOptions = useMemo(() => {
    const q = filterByInput ? normalizeDm18NameKey(value) : '';
    if (!q) return normalizedOptions.slice(0, 35);
    const starts: Dm18SuggestionOption[] = [];
    const contains: Dm18SuggestionOption[] = [];
    normalizedOptions.forEach((opt) => {
      const normVal = normalizeDm18NameKey(opt.value);
      const normHint = opt.hint ? normalizeDm18NameKey(opt.hint) : '';
      const normBadge = opt.badge ? normalizeDm18NameKey(opt.badge) : '';
      if (normVal.startsWith(q)) starts.push(opt);
      else if (normVal.includes(q) || normHint.includes(q) || normBadge.includes(q)) {
        contains.push(opt);
      }
    });
    return [...starts, ...contains].slice(0, 35);
  }, [filterByInput, value, normalizedOptions]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [filteredOptions.length, open]);

  const openAtClick = (clientX?: number) => {
    setPlacement(resolveSmartDropdownPlacement(containerRef.current, dropUp, clientX));
    setOpen(true);
  };

  const selectOption = (optValue: string) => {
    onChange(optValue);
    setOpen(false);
    setFilterByInput(false);
    setHighlightedIdx(0);
  };

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={value}
        onMouseDown={(e) => {
          setPlacement(
            resolveSmartDropdownPlacement(containerRef.current, dropUp, e.clientX)
          );
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setFilterByInput(true);
          openAtClick();
        }}
        onFocus={() => {
          setFilterByInput(false);
          openAtClick();
        }}
        onBlur={() => {
          setTimeout(() => {
            setOpen(false);
            setFilterByInput(false);
          }, 160);
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            setFilterByInput(false);
            openAtClick();
            return;
          }
          if (!open || filteredOptions.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlightedIdx((prev) =>
              Math.min(filteredOptions.length - 1, prev + 1)
            );
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlightedIdx((prev) => Math.max(0, prev - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const chosen = filteredOptions[highlightedIdx];
            if (chosen) selectOption(chosen.value);
          } else if (e.key === 'Escape') {
            setOpen(false);
            setFilterByInput(false);
          }
        }}
        placeholder={placeholder}
        className={`${inputClassName} pr-8`}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Mostrar opciones"
        onMouseDown={(e) => {
          e.preventDefault();
          setFilterByInput(false);
          if (open) {
            setOpen(false);
          } else {
            openAtClick(e.clientX);
          }
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer transition"
      >
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-200 ${
            open ? 'rotate-180 text-emerald-600 dark:text-emerald-400' : ''
          }`}
        />
      </button>

      {open && filteredOptions.length > 0 && (
        <div
          style={{
            transformOrigin: `${placement.originX} ${
              placement.resolvedDropUp ? 'bottom' : 'top'
            }`,
          }}
          className={`absolute left-0 right-0 z-50 bg-white dark:bg-slate-900 border border-emerald-500/40 dark:border-emerald-700/60 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 ${
            placement.resolvedDropUp
              ? 'bottom-full mb-1.5 dm18-dropdown-enter-up'
              : 'top-full mt-1.5 dm18-dropdown-enter'
          }`}
        >
          <div className="px-3 py-1.5 bg-emerald-50/85 dark:bg-emerald-950/60 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2 sticky top-0 backdrop-blur-sm z-10">
            <span className="truncate">
              {headerTitle} ({filteredOptions.length})
            </span>
            <span className="shrink-0">Clic o Enter</span>
          </div>
          {filteredOptions.map((opt, idx) => {
            const isHighlighted = idx === highlightedIdx;
            const isCurrent =
              normalizeDm18NameKey(value) !== '' &&
              normalizeDm18NameKey(value) === normalizeDm18NameKey(opt.value);
            return (
              <button
                key={`${opt.value}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectOption(opt.value);
                }}
                onMouseEnter={() => setHighlightedIdx(idx)}
                className={`w-full px-3 py-2 text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                  isHighlighted
                    ? 'bg-emerald-50 dark:bg-emerald-950/50'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {opt.value}
                  </div>
                  {opt.hint && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {opt.hint}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {opt.badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${getSuggestionBadgeClass(
                        opt.badgeTone
                      )}`}
                    >
                      {opt.badge}
                    </span>
                  )}
                  {isCurrent && (
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      Actual
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface Dm18SuggestionTextareaProps {
  value: string;
  onChange: (val: string) => void;
  options: Dm18SuggestionOption[];
  placeholder?: string;
  rows?: number;
  headerTitle?: string;
}

function Dm18SuggestionTextarea({
  value,
  onChange,
  options,
  placeholder = '',
  rows = 3,
  headerTitle = 'Registros anteriores',
}: Dm18SuggestionTextareaProps) {
  const [open, setOpen] = useState(false);
  const [filterByInput, setFilterByInput] = useState(false);
  const [navigatedWithKeys, setNavigatedWithKeys] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [placement, setPlacement] = useState<{ resolvedDropUp: boolean; originX: string }>({
    resolvedDropUp: true,
    originX: '50%',
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const normalizedOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: Dm18SuggestionOption[] = [];
    options.forEach((opt) => {
      const key = normalizeDm18NameKey(opt.value);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(opt);
    });
    return out;
  }, [options]);

  const filteredOptions = useMemo(() => {
    const q = filterByInput ? normalizeDm18NameKey(value) : '';
    if (!q) return normalizedOptions.slice(0, 25);
    const starts: Dm18SuggestionOption[] = [];
    const contains: Dm18SuggestionOption[] = [];
    normalizedOptions.forEach((opt) => {
      const normVal = normalizeDm18NameKey(opt.value);
      const normHint = opt.hint ? normalizeDm18NameKey(opt.hint) : '';
      const normBadge = opt.badge ? normalizeDm18NameKey(opt.badge) : '';
      if (normVal.startsWith(q)) starts.push(opt);
      else if (normVal.includes(q) || normHint.includes(q) || normBadge.includes(q)) {
        contains.push(opt);
      }
    });
    return [...starts, ...contains].slice(0, 25);
  }, [filterByInput, value, normalizedOptions]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [filteredOptions.length, open]);

  const openAtClick = (clientX?: number) => {
    setPlacement(resolveSmartDropdownPlacement(containerRef.current, true, clientX));
    setOpen(true);
  };

  const selectOption = (optValue: string) => {
    onChange(optValue);
    setOpen(false);
    setFilterByInput(false);
    setNavigatedWithKeys(false);
    setHighlightedIdx(0);
  };

  return (
    <div ref={containerRef} className="relative">
      <textarea
        rows={rows}
        value={value}
        onMouseDown={(e) => {
          setPlacement(
            resolveSmartDropdownPlacement(containerRef.current, true, e.clientX)
          );
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setFilterByInput(true);
          setNavigatedWithKeys(false);
          openAtClick();
        }}
        onFocus={() => {
          setFilterByInput(false);
          setNavigatedWithKeys(false);
          if (normalizedOptions.length > 0) openAtClick();
        }}
        onBlur={() => {
          setTimeout(() => {
            setOpen(false);
            setFilterByInput(false);
            setNavigatedWithKeys(false);
          }, 160);
        }}
        onKeyDown={(e) => {
          if (!open || filteredOptions.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setNavigatedWithKeys(true);
            setHighlightedIdx((prev) =>
              Math.min(filteredOptions.length - 1, prev + 1)
            );
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setNavigatedWithKeys(true);
            setHighlightedIdx((prev) => Math.max(0, prev - 1));
          } else if (e.key === 'Enter' && navigatedWithKeys) {
            e.preventDefault();
            const chosen = filteredOptions[highlightedIdx];
            if (chosen) selectOption(chosen.value);
          } else if (e.key === 'Escape') {
            setOpen(false);
            setFilterByInput(false);
            setNavigatedWithKeys(false);
          }
        }}
        placeholder={placeholder}
        className="w-full px-3 py-2 pr-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-300/90 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition resize-none"
      />
      {normalizedOptions.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Mostrar registros anteriores"
          onMouseDown={(e) => {
            e.preventDefault();
            setFilterByInput(false);
            setNavigatedWithKeys(false);
            if (open) {
              setOpen(false);
            } else {
              openAtClick(e.clientX);
            }
          }}
          className="absolute right-2 top-2 p-1 rounded-md text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer transition"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              open ? 'rotate-180 text-emerald-600 dark:text-emerald-400' : ''
            }`}
          />
        </button>
      )}

      {open && filteredOptions.length > 0 && (
        <div
          style={{
            transformOrigin: `${placement.originX} ${
              placement.resolvedDropUp ? 'bottom' : 'top'
            }`,
          }}
          className={`absolute left-0 right-0 z-50 bg-white dark:bg-slate-900 border border-emerald-500/40 dark:border-emerald-700/60 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 ${
            placement.resolvedDropUp
              ? 'bottom-full mb-1.5 dm18-dropdown-enter-up'
              : 'top-full mt-1.5 dm18-dropdown-enter'
          }`}
        >
          <div className="px-3 py-1.5 bg-emerald-50/85 dark:bg-emerald-950/60 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2 sticky top-0 backdrop-blur-sm z-10">
            <span className="truncate">
              {headerTitle} ({filteredOptions.length})
            </span>
            <span className="shrink-0">Clic para aplicar</span>
          </div>
          {filteredOptions.map((opt, idx) => {
            const isHighlighted = idx === highlightedIdx;
            return (
              <button
                key={`${opt.value.slice(0, 24)}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectOption(opt.value);
                }}
                onMouseEnter={() => setHighlightedIdx(idx)}
                className={`w-full px-3 py-2 text-left transition flex items-start justify-between gap-2 cursor-pointer ${
                  isHighlighted
                    ? 'bg-emerald-50 dark:bg-emerald-950/50'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 whitespace-normal">
                    {opt.value}
                  </div>
                  {opt.hint && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {opt.hint}
                    </div>
                  )}
                </div>
                {opt.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 mt-0.5 ${getSuggestionBadgeClass(
                      opt.badgeTone
                    )}`}
                  >
                    {opt.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const DM18_SEX_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'MASCULINO', hint: 'Sexo biológico masculino' },
  { value: 'FEMENINO', hint: 'Sexo biológico femenino' },
];

const DM18_EXAM_TYPE_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'PERIÓDICO', hint: 'Control ocupacional anual / periódico' },
  { value: 'PREOCUPACIONAL', hint: 'Evaluación médica de ingreso' },
  { value: 'RETIRO', hint: 'Evaluación médica de egreso / salida' },
  { value: 'REINTEGRO', hint: 'Retorno laboral tras ausencia prolongada' },
  { value: 'ESPECIAL', hint: 'Evaluación específica por exposición o cambio de puesto' },
];

const DM18_ALLERGY_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'NO REFIERE', hint: 'Sin antecedentes alérgicos conocidos' },
  { value: 'NINGUNA', hint: 'Sin alergias reportadas' },
  { value: 'PENICILINA', hint: 'Alergia medicamentosa a betalactámicos' },
  { value: 'AINES', hint: 'Alergia a antiinflamatorios no esteroideos' },
  { value: 'POLVO / ÁCAROS', hint: 'Rinitis o alergia respiratoria ambiental' },
  { value: 'ALIMENTARIA', hint: 'Sensibilidad o alergia a alimentos' },
];

const DM18_HABIT_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'NO', hint: 'Niega consumo' },
  { value: 'OCASIONAL', hint: 'Consumo esporádico / social' },
  { value: 'FRECUENTE', hint: 'Consumo habitual o periódico' },
  { value: 'SÍ', hint: 'Consume actualmente' },
  { value: 'EX-CONSUMIDOR', hint: 'Antecedente previo, actualmente suspendido' },
];

const DM18_BLOOD_TYPE_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'O+', hint: 'Grupo O Rh positivo' },
  { value: 'O-', hint: 'Grupo O Rh negativo' },
  { value: 'A+', hint: 'Grupo A Rh positivo' },
  { value: 'A-', hint: 'Grupo A Rh negativo' },
  { value: 'B+', hint: 'Grupo B Rh positivo' },
  { value: 'B-', hint: 'Grupo B Rh negativo' },
  { value: 'AB+', hint: 'Grupo AB Rh positivo' },
  { value: 'AB-', hint: 'Grupo AB Rh negativo' },
];

const DM18_LAB_OPTIONS: Record<string, Dm18SuggestionOption[]> = {
  COPROANÁLISIS: [
    { value: 'NORMAL', hint: 'Sin hallazgos patológicos ni parásitos' },
    { value: 'PARASITOSIS', hint: 'Presencia de quistes o parásitos intestinales' },
    { value: 'NO REALIZADO', hint: 'Muestra no entregada o no aplica' },
    { value: 'PENDIENTE', hint: 'Resultado en espera' },
  ],
  UROANÁLISIS: [
    { value: 'NORMAL', hint: 'Elemental y microscópico sin alteraciones' },
    { value: 'INFECCIÓN', hint: 'Hallazgos sugestivos de infección urinaria' },
    { value: 'CRISTALURIA', hint: 'Presencia de cristales / sedimento' },
    { value: 'NO REALIZADO', hint: 'Muestra no entregada o no aplica' },
    { value: 'PENDIENTE', hint: 'Resultado en espera' },
  ],
  'TEST DE DROGAS': [
    { value: 'NEGATIVO', hint: 'Tamizaje toxicológico sin sustancias detectadas' },
    { value: 'POSITIVO', hint: 'Tamizaje toxicológico reactivo / positivo' },
    { value: 'NO REALIZADO', hint: 'No solicitado en este examen' },
    { value: 'PENDIENTE', hint: 'Resultado en espera' },
  ],
};

const DM18_SPECIAL_STUDY_OPTIONS: Record<string, Dm18SuggestionOption[]> = {
  'AGUDEZA VISUAL': [
    { value: 'NORMAL', hint: 'Visión conservada sin corrección' },
    { value: 'CORREGIDA CON LENTES', hint: 'Usa lentes con agudeza visual compensada' },
    { value: 'DISMINUCIÓN VISUAL', hint: 'Requiere valoración optométrica / oftalmológica' },
    { value: 'NO REALIZADO', hint: 'Estudio no efectuado' },
  ],
  AUDIOMETRÍA: [
    { value: 'NORMAL', hint: 'Umbrales auditivos dentro de límites normales' },
    { value: 'HIPOACUSIA LEVE', hint: 'Descenso auditivo leve bilateral o unilateral' },
    { value: 'TRAUMA ACÚSTICO', hint: 'Caída característica en frecuencias altas' },
    { value: 'NO REALIZADO', hint: 'Estudio no efectuado' },
  ],
  ESPIROMETRÍA: [
    { value: 'NORMAL', hint: 'Función ventilatoria conservada' },
    { value: 'PATRÓN RESTRICTIVO LEVE', hint: 'Disminución leve de capacidad vital' },
    { value: 'PATRÓN OBSTRUCTIVO LEVE', hint: 'Limitación leve al flujo aéreo' },
    { value: 'NO REALIZADO', hint: 'Estudio no efectuado' },
  ],
  EKG: [
    { value: 'NORMAL', hint: 'Ritmo sinusal sin alteraciones isquémicas' },
    { value: 'SIN ALTERACIONES', hint: 'Trazado electrocardiográfico estable' },
    { value: 'BRADICARDIA SINUSAL', hint: 'Frecuencia cardíaca menor a 60 lpm' },
    { value: 'NO REALIZADO', hint: 'Estudio no efectuado' },
  ],
  DEFAULT: [
    { value: 'NORMAL', hint: 'Estudio dentro de parámetros normales' },
    { value: 'SIN ALTERACIONES', hint: 'Sin hallazgos clínicos relevantes' },
    { value: 'NO REALIZADO', hint: 'No aplica o no efectuado' },
    { value: 'PENDIENTE', hint: 'Resultado pendiente de entrega' },
  ],
};

const DM18_APTITUDE_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'Apto', hint: 'Sin restricciones para el puesto asignado' },
  { value: 'Apto con observaciones', hint: 'Requiere seguimiento médico preventivo' },
  { value: 'Apto con restricciones', hint: 'Desempeño condicionado a medidas específicas' },
  { value: 'No apto', hint: 'Incompatibilidad médica temporal o definitiva' },
  { value: 'Pendiente', hint: 'En espera de estudios complementarios' },
];

const DM18_ENTITY_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'Dispensario Médico PECSAMBIENTE', hint: 'Unidad médica interna' },
  { value: 'Laboratorio Clínico Ocupacional', hint: 'Centro externo autorizado' },
  { value: 'Centro Médico Ocupacional', hint: 'Evaluación médica externa' },
];

const DM18_PHYSICIAN_OPTIONS: Dm18SuggestionOption[] = [
  { value: 'Dra. Evelyn Villafuerte', hint: 'Médico Ocupacional' },
  { value: 'Dr. Médico Ocupacional', hint: 'Responsable de evaluación EMO' },
];

export function Dm18CrudModal({
  open,
  title,
  initialRecord,
  workers = [],
  historicalRows,
  saving = false,
  onClose,
  onSave,
}: Dm18CrudModalProps) {
  const [activeGroup, setActiveGroup] = useState<Dm18ColumnGroup['id']>('gen');
  const [tabDirection, setTabDirection] = useState<'forward' | 'backward'>('forward');
  const [draft, setDraft] = useState<Dm18Row>(initialRecord);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestSource, setSuggestSource] = useState<'name' | 'cedula'>('name');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [cedulaError, setCedulaError] = useState<string>('');
  const [modalOriginOffset, setModalOriginOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 18,
  });

  useEffect(() => {
    if (open) {
      if (
        typeof window !== 'undefined' &&
        lastDm18PointerClick &&
        Date.now() - lastDm18PointerClick.ts < 900
      ) {
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight / 2;
        const dx = Math.max(
          -440,
          Math.min(440, Math.round((lastDm18PointerClick.x - cx) * 0.78))
        );
        const dy = Math.max(
          -300,
          Math.min(300, Math.round((lastDm18PointerClick.y - cy) * 0.78))
        );
        setModalOriginOffset({ x: dx, y: dy });
      } else {
        setModalOriginOffset({ x: 0, y: 18 });
      }
      setDraft(autoCalcDm18Record(initialRecord));
      setActiveGroup('gen');
      setTabDirection('forward');
      setSuggestOpen(false);
      setHighlightedIdx(0);
    }
  }, [open, initialRecord]);

  const linkedWorker = useMemo(() => {
    const wid = (draft._workerId || '').trim();
    if (wid) {
      const byId = workers.find(
        (w) => normalizeCedulaInput(w.workerId) === normalizeCedulaInput(wid)
      );
      if (byId) return byId;
    }
    const nameKey = normalizeDm18NameKey(draft['NOMBRES Y APELLIDOS'] || '');
    if (nameKey) {
      return workers.find((w) => normalizeDm18NameKey(w.workerName) === nameKey);
    }
    return undefined;
  }, [draft._workerId, draft['NOMBRES Y APELLIDOS'], workers]);

  const matchingWorkers = useMemo(() => {
    if (!open || workers.length === 0) return [];
    const qRaw =
      suggestSource === 'cedula'
        ? (draft._workerId || '').trim()
        : (draft['NOMBRES Y APELLIDOS'] || '').trim();
    const qNorm = normalizeDm18NameKey(qRaw);
    const qDigits = normalizeCedulaInput(qRaw);
    if (!qNorm && !qDigits) return [];

    const scored: Array<{ w: WorkerProfile; score: number }> = [];
    workers.forEach((w) => {
      const wName = normalizeDm18NameKey(w.workerName);
      const wCed = normalizeCedulaInput(w.workerId);
      let score = -1;
      if (suggestSource === 'cedula') {
        if (qDigits && wCed.startsWith(qDigits)) score = 3;
        else if (qDigits && wCed.includes(qDigits)) score = 2;
      } else {
        if (qNorm && wName.startsWith(qNorm)) score = 4;
        else if (qNorm && wName.includes(qNorm)) score = 3;
        else if (qDigits && wCed.includes(qDigits)) score = 2;
      }
      if (score > 0) scored.push({ w, score });
    });

    return scored
      .sort((a, b) => b.score - a.score || a.w.workerName.localeCompare(b.w.workerName))
      .slice(0, 8)
      .map((s) => s.w);
  }, [open, workers, suggestSource, draft['NOMBRES Y APELLIDOS'], draft._workerId]);

  const uniqueOccupations = useMemo(() => {
    const map = new Map<string, number>();
    workers.forEach((w) => {
      const role = (w.workerRole || '').trim();
      if (role) map.set(role, (map.get(role) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 40)
      .map<Dm18SuggestionOption>(([value, count]) => ({
        value,
        hint: `${count} ${count === 1 ? 'trabajador' : 'trabajadores'} en BD`,
      }));
  }, [workers]);

  const uniqueAreas = useMemo(() => {
    const map = new Map<string, number>();
    workers.forEach((w) => {
      const area = (getWorkAreaLabel(w) || normalizeCompanyName(w.company) || '').trim();
      if (area) map.set(area, (map.get(area) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 40)
      .map<Dm18SuggestionOption>(([value, count]) => ({
        value,
        hint: `${count} ${count === 1 ? 'trabajador' : 'trabajadores'} en BD`,
      }));
  }, [workers]);

  const allHistoricalRecords = useMemo(() => {
    if (!open) return [];
    const records: Array<{
      workerId: string;
      workerName: string;
      workerNameKey: string;
      examDate: string;
      examType: string;
      emoId?: string;
      values: Record<string, string>;
    }> = [];
    const seenKeys = new Set<string>();

    const trackedFields = [
      'COPROANÁLISIS',
      'UROANÁLISIS',
      'TEST DE DROGAS',
      'AGUDEZA VISUAL',
      'AUDIOMETRÍA',
      'ESPIROMETRÍA',
      'EKG',
      'RX COLUMNA CERVICAL',
      'RX DE TORAX',
      'RX DE COLUMNA LUMBAR',
      'TEST EPWORHT',
      'TEST BENDER',
      'PESO',
      'TALLA',
      'CIRC. ABDOMINAL',
      'DIAGNÓSTICO',
      'RECOMENDACIONES',
    ];

    workers.forEach((w) => {
      const wName = (w.workerName || '').trim();
      const wNameKey = normalizeDm18NameKey(wName);
      const wCed = normalizeCedulaInput(w.workerId || '');
      const emos = Array.isArray(w.emoRecords)
        ? [...w.emoRecords].sort((a, b) =>
            (b.examDate || '').localeCompare(a.examDate || '')
          )
        : [];

      emos.forEach((emo) => {
        const d = emo.dm18Data || {};
        const values: Record<string, string> = {};
        trackedFields.forEach((f) => {
          const val = (d[f] || '').trim();
          if (val) values[f] = val;
        });
        if (!values['DIAGNÓSTICO'] && emo.findings?.trim()) {
          values['DIAGNÓSTICO'] = emo.findings.trim();
        }
        if (!values['RECOMENDACIONES'] && emo.restrictions?.trim()) {
          values['RECOMENDACIONES'] = emo.restrictions.trim();
        }
        if (emo.aptitude?.trim()) values._aptitude = emo.aptitude.trim();
        if (emo.entity?.trim()) values._entity = emo.entity.trim();
        if (emo.physician?.trim()) values._physician = emo.physician.trim();

        const key = `${emo.id}|${wCed || wNameKey}|${emo.examDate || ''}`;
        seenKeys.add(key);
        if (Object.keys(values).length > 0) {
          records.push({
            workerId: w.workerId,
            workerName: wName,
            workerNameKey: wNameKey,
            examDate: emo.examDate || d['FECHA REALIZADA'] || '',
            examType: d['TIPO DE EXÁMEN'] || emo.examType || '',
            emoId: emo.id,
            values,
          });
        }
      });

      if (Array.isArray(w.anthropometryHistory)) {
        w.anthropometryHistory.forEach((ah) => {
          const histVals: Record<string, string> = {};
          if (ah.peso !== undefined && ah.peso !== '') histVals['PESO'] = String(ah.peso).trim();
          if (ah.talla !== undefined && ah.talla !== '') {
            const n = Number(ah.talla);
            histVals['TALLA'] =
              !Number.isNaN(n) && n > 0
                ? n > 3
                  ? (n / 100).toFixed(2)
                  : n.toFixed(2)
                : String(ah.talla).trim();
          }
          if (ah.cintura !== undefined && ah.cintura !== '') {
            histVals['CIRC. ABDOMINAL'] = String(ah.cintura).trim();
          }
          if (Object.keys(histVals).length > 0) {
            records.push({
              workerId: w.workerId,
              workerName: wName,
              workerNameKey: wNameKey,
              examDate: ah.fecha ? ah.fecha.slice(0, 10) : '',
              examType: ah.source || 'Control antropométrico',
              values: histVals,
            });
          }
        });
      }

      const baseValues: Record<string, string> = {};
      if (w.peso !== undefined && w.peso !== '') baseValues['PESO'] = String(w.peso).trim();
      if (w.talla !== undefined && w.talla !== '') {
        const n = Number(w.talla);
        baseValues['TALLA'] =
          !Number.isNaN(n) && n > 0
            ? n > 3
              ? (n / 100).toFixed(2)
              : n.toFixed(2)
            : String(w.talla).trim();
      }
      if (w.cintura !== undefined && w.cintura !== '') {
        baseValues['CIRC. ABDOMINAL'] = String(w.cintura).trim();
      }
      if (Object.keys(baseValues).length > 0) {
        records.push({
          workerId: w.workerId,
          workerName: wName,
          workerNameKey: wNameKey,
          examDate: w.updatedAt ? w.updatedAt.slice(0, 10) : '',
          examType: 'Ficha clínica',
          values: baseValues,
        });
      }
    });

    const extraRows: Dm18Row[] = historicalRows
      ? historicalRows
      : (() => {
          const st = loadStandaloneDm18Rows();
          return [...st.activos, ...st.retirados];
        })();

    extraRows.forEach((row) => {
      const rName = (row['NOMBRES Y APELLIDOS'] || '').trim();
      const rNameKey = normalizeDm18NameKey(rName);
      const rCed = normalizeCedulaInput(row._workerId || '');
      const rDate = row['FECHA REALIZADA'] || '';
      const key = `${row._emoId || ''}|${rCed || rNameKey}|${rDate}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      const values: Record<string, string> = {};
      trackedFields.forEach((f) => {
        const val = (row[f] || '').trim();
        if (val) values[f] = val;
      });
      if (row._aptitude?.trim()) values._aptitude = row._aptitude.trim();
      if (row._entity?.trim()) values._entity = row._entity.trim();
      if (row._physician?.trim()) values._physician = row._physician.trim();

      if (Object.keys(values).length > 0) {
        records.push({
          workerId: row._workerId || '',
          workerName: rName,
          workerNameKey: rNameKey,
          examDate: rDate,
          examType: row['TIPO DE EXÁMEN'] || '',
          emoId: row._emoId,
          values,
        });
      }
    });

    return records;
  }, [open, workers, historicalRows]);

  const getHistoricalFieldOptions = useCallback(
    (fieldKey: string, staticOptions: Dm18SuggestionOption[] = []): Dm18SuggestionOption[] => {
      const curCed = normalizeCedulaInput(draft._workerId || '');
      const curNameKey = normalizeDm18NameKey(draft['NOMBRES Y APELLIDOS'] || '');

      const samePatientMap = new Map<
        string,
        { value: string; latestDate: string; examType: string; count: number }
      >();
      const otherPatientMap = new Map<
        string,
        {
          value: string;
          patientKeys: Set<string>;
          sampleNames: string[];
          latestDate: string;
        }
      >();

      allHistoricalRecords.forEach((rec) => {
        const raw = (rec.values[fieldKey] || '').trim();
        if (!raw) return;
        const norm = normalizeDm18NameKey(raw);
        if (!norm || norm === 'sin dato') return;

        const recCed = normalizeCedulaInput(rec.workerId || '');
        const isSamePatient =
          Boolean(curCed && recCed && curCed === recCed) ||
          Boolean(curNameKey && rec.workerNameKey === curNameKey);

        if (isSamePatient) {
          if (rec.emoId && draft._emoId && rec.emoId === draft._emoId) return;
          const prev = samePatientMap.get(norm);
          if (!prev) {
            samePatientMap.set(norm, {
              value: raw,
              latestDate: rec.examDate,
              examType: rec.examType,
              count: 1,
            });
          } else {
            prev.count += 1;
            if (rec.examDate && (!prev.latestDate || rec.examDate > prev.latestDate)) {
              prev.latestDate = rec.examDate;
              prev.examType = rec.examType;
              prev.value = raw;
            }
          }
        } else {
          const pKey = recCed || rec.workerNameKey || rec.workerName;
          const prev = otherPatientMap.get(norm);
          if (!prev) {
            otherPatientMap.set(norm, {
              value: raw,
              patientKeys: new Set(pKey ? [pKey] : []),
              sampleNames: rec.workerName ? [rec.workerName] : [],
              latestDate: rec.examDate,
            });
          } else {
            if (pKey) prev.patientKeys.add(pKey);
            if (
              rec.workerName &&
              prev.sampleNames.length < 2 &&
              !prev.sampleNames.includes(rec.workerName)
            ) {
              prev.sampleNames.push(rec.workerName);
            }
            if (rec.examDate && (!prev.latestDate || rec.examDate > prev.latestDate)) {
              prev.latestDate = rec.examDate;
            }
          }
        }
      });

      const out: Dm18SuggestionOption[] = [];
      const seenNorms = new Set<string>();

      const sameList = Array.from(samePatientMap.entries()).sort((a, b) =>
        (b[1].latestDate || '').localeCompare(a[1].latestDate || '')
      );
      sameList.forEach(([norm, item]) => {
        seenNorms.add(norm);
        const otherMeta = otherPatientMap.get(norm);
        const otherCount = otherMeta ? otherMeta.patientKeys.size : 0;
        const parts: string[] = [];
        if (item.latestDate) parts.push(item.latestDate);
        if (item.examType) parts.push(item.examType);
        if (otherCount > 0) parts.push(`también en ${otherCount} pac.`);
        out.push({
          value: item.value,
          hint:
            parts.length > 0
              ? `Antecedente del paciente · ${parts.join(' · ')}`
              : 'Registro anterior del paciente',
          badge: 'Mismo paciente',
          badgeTone: 'patient',
        });
      });

      const otherList = Array.from(otherPatientMap.entries())
        .filter(([norm]) => !seenNorms.has(norm))
        .sort(
          (a, b) =>
            b[1].patientKeys.size - a[1].patientKeys.size ||
            (b[1].latestDate || '').localeCompare(a[1].latestDate || '')
        );
      otherList.forEach(([norm, item]) => {
        seenNorms.add(norm);
        const count = item.patientKeys.size || 1;
        const sampleStr = item.sampleNames.join(', ');
        out.push({
          value: item.value,
          hint: sampleStr
            ? `Ej: ${sampleStr}${item.latestDate ? ` · ${item.latestDate}` : ''}`
            : item.latestDate || 'Registrado en otros pacientes',
          badge: count === 1 ? 'Otro paciente' : `${count} pacientes`,
          badgeTone: 'other',
        });
      });

      staticOptions.forEach((opt) => {
        const norm = normalizeDm18NameKey(opt.value);
        if (!norm || seenNorms.has(norm)) return;
        seenNorms.add(norm);
        out.push({
          ...opt,
          badge: 'Sugerido',
          badgeTone: 'standard',
        });
      });

      return out;
    },
    [allHistoricalRecords, draft._workerId, draft['NOMBRES Y APELLIDOS'], draft._emoId]
  );

  if (!open) return null;

  const currentGroupIdx = Math.max(
    0,
    DM18_COLUMN_GROUPS.findIndex((g) => g.id === activeGroup)
  );
  const currentGroup = DM18_COLUMN_GROUPS[currentGroupIdx];

  const selectGroup = (targetId: Dm18ColumnGroup['id']) => {
    if (targetId === activeGroup) return;
    const nextIdx = DM18_COLUMN_GROUPS.findIndex((g) => g.id === targetId);
    setTabDirection(nextIdx >= currentGroupIdx ? 'forward' : 'backward');
    setActiveGroup(targetId);
  };

  const handleSelectWorkerFromDb = (worker: WorkerProfile) => {
    const sexoLabel =
      worker.sexo === 'F'
        ? 'FEMENINO'
        : worker.sexo === 'M'
          ? 'MASCULINO'
          : draft['SEXO'] || '';
    const computedAge =
      calculateAgeFromBirthDate(worker.birthDate || '') ||
      (worker.workerAge ? String(worker.workerAge).replace(/[^\d]/g, '') : '') ||
      draft['EDAD'] ||
      '';
    const rawTalla = worker.talla !== undefined && worker.talla !== '' ? Number(worker.talla) : NaN;
    const tallaMeters =
      !Number.isNaN(rawTalla) && rawTalla > 0
        ? rawTalla > 3
          ? (rawTalla / 100).toFixed(2)
          : rawTalla.toFixed(2)
        : draft['TALLA'] || '';
    const areaLabel = getWorkAreaLabel(worker) || normalizeCompanyName(worker.company) || '';

    setDraft((prev) =>
      autoCalcDm18Record({
        ...prev,
        _workerId: worker.workerId,
        'NOMBRES Y APELLIDOS': worker.workerName || prev['NOMBRES Y APELLIDOS'] || '',
        SEXO: sexoLabel,
        EDAD: computedAge,
        OCUPACIÓN: worker.workerRole || prev['OCUPACIÓN'] || '',
        'AREA DE TRABAJO': areaLabel || prev['AREA DE TRABAJO'] || '',
        ALERGIAS: worker.allergies || prev['ALERGIAS'] || 'NO REFIERE',
        'G SANGUÍNEO': worker.bloodType || prev['G SANGUÍNEO'] || '',
        PESO:
          worker.peso !== undefined && worker.peso !== ''
            ? String(worker.peso)
            : prev['PESO'] || '',
        TALLA: tallaMeters,
        'CIRC. ABDOMINAL':
          worker.cintura !== undefined && worker.cintura !== ''
            ? String(worker.cintura)
            : prev['CIRC. ABDOMINAL'] || '',
      })
    );
    setSuggestOpen(false);
    setHighlightedIdx(0);
  };

  const handleFieldChange = (col: string, value: string) => {
    setDraft((prev) => {
      const next: Dm18Row = { ...prev, [col]: value };
      return autoCalcDm18Record(next);
    });
  };

  const handleCedulaChange = (val: string) => {
    const clean = sanitizeCedulaDigits(val);
    setCedulaError('');
    setDraft((prev) => ({
      ...prev,
      _workerId: clean,
    }));
    setSuggestSource('cedula');
    setSuggestOpen(clean.length > 0);
    setHighlightedIdx(0);
  };

  const handleNameChange = (val: string) => {
    handleFieldChange('NOMBRES Y APELLIDOS', val);
    setSuggestSource('name');
    setSuggestOpen(val.trim().length > 0);
    setHighlightedIdx(0);
  };

  const handleUnlinkWorker = () => {
    setDraft((prev) => ({
      ...prev,
      _workerId: '',
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCed = normalizeCedulaInput(draft._workerId || '');
    if (cleanedCed && !isValidCedula10(cleanedCed)) {
      setActiveGroup('gen');
      setCedulaError(
        'La cédula debe tener exactamente 10 dígitos numéricos sin guiones (-).'
      );
      return;
    }
    setCedulaError('');
    const nextDraft: Dm18Row = { ...draft };
    if (cleanedCed) {
      nextDraft._workerId = cleanedCed;
    } else {
      delete nextDraft._workerId;
    }
    await onSave(autoCalcDm18Record(nextDraft));
  };

  const inputClass =
    'w-full h-9 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300/90 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition';
  const indicatorLabelClass =
    'block text-xs font-extrabold mb-1 text-slate-900 dark:text-white tracking-tight';
  const sectionCardClass =
    'rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/35 p-4 space-y-3';

  const renderSuggestionsDropdown = () => {
    if (!suggestOpen || matchingWorkers.length === 0) return null;
    return (
      <div className="dm18-dropdown-enter absolute left-0 right-0 top-full mt-1.5 z-50 bg-white dark:bg-slate-900 border border-emerald-500/40 dark:border-emerald-700/60 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
        <div className="px-3 py-1.5 bg-emerald-50/80 dark:bg-emerald-950/50 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span>Coincidencias en la Base de Datos ({matchingWorkers.length})</span>
          <span>Clic o Enter para vincular</span>
        </div>
        {matchingWorkers.map((w, idx) => {
          const isHighlighted = idx === highlightedIdx;
          const area = getWorkAreaLabel(w) || normalizeCompanyName(w.company) || 'Sin área';
          return (
            <button
              key={w.workerId}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectWorkerFromDb(w);
              }}
              onMouseEnter={() => setHighlightedIdx(idx)}
              className={`w-full px-3 py-2 text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                isHighlighted
                  ? 'bg-emerald-50 dark:bg-emerald-950/50'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {w.workerName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  H.C. / C.I.{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {w.workerId}
                  </span>{' '}
                  · {w.workerRole || 'Sin cargo'} · {area}
                </div>
              </div>
              <span
                className={`text-[10px] font-bold shrink-0 ${
                  w.estado === 'Retirado'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {w.estado === 'Retirado' ? 'Retirado' : 'Activo'}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 no-print dm18-modal-backdrop-enter"
      onClick={onClose}
    >
      <div
        style={
          {
            '--dm18-origin-x': `${modalOriginOffset.x}px`,
            '--dm18-origin-y': `${modalOriginOffset.y}px`,
          } as CSSProperties
        }
        className="bg-white dark:bg-slate-900 w-full max-w-[1060px] h-[min(690px,92vh)] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden dm18-modal-card-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera organizada y agradable */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                {title}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                <span>
                  H.C. N°{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-100">
                    {draft._workerId?.trim() || 'Pendiente'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[260px] font-semibold text-slate-700 dark:text-slate-200">
                  {draft['NOMBRES Y APELLIDOS']?.trim() || 'Sin paciente seleccionado'}
                </span>
                {draft['IMC'] && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      IMC {draft['IMC']} ({draft['VALORACIÓN NUTRICIONAL'] || '—'})
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 cursor-pointer transition"
            aria-label="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de pestañas uniforme en una fila con indicador deslizante suave */}
        <div className="px-4 sm:px-5 pt-2.5 pb-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 shrink-0 space-y-2">
          <div className="relative p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70">
            {/* Indicador deslizante GPU en escritorio */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-1 bottom-1 left-1 rounded-lg bg-emerald-600 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pointer-events-none"
              style={{
                width: `calc((100% - 8px) / ${DM18_COLUMN_GROUPS.length})`,
                transform: `translate3d(${currentGroupIdx * 100}%, 0, 0)`,
              }}
            />
            <div className="relative grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1 lg:gap-0">
              {DM18_COLUMN_GROUPS.map((g, idx) => {
                const active = g.id === activeGroup;
                const completed = idx < currentGroupIdx;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => selectGroup(g.id)}
                    title={g.title}
                    className={`relative z-10 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors duration-200 cursor-pointer flex items-center justify-center gap-1.5 truncate ${
                      active
                        ? 'bg-emerald-600 lg:bg-transparent text-white shadow-sm lg:shadow-none'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full text-[10px] inline-flex items-center justify-center font-extrabold shrink-0 transition-colors duration-200 ${
                        active
                          ? 'bg-white/25 text-white'
                          : completed
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-white/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="truncate">{DM18_TAB_SHORT_LABELS[g.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-0.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {currentGroupIdx + 1}. {currentGroup.title}
            </span>
            <div className="flex items-center gap-2">
              <div className="w-24 sm:w-32 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-300 ease-out"
                  style={{
                    width: `${((currentGroupIdx + 1) / DM18_COLUMN_GROUPS.length) * 100}%`,
                  }}
                />
              </div>
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {currentGroupIdx + 1}/{DM18_COLUMN_GROUPS.length}
              </span>
            </div>
          </div>
        </div>

        {/* Cuerpo con altura constante y transición direccional suave entre pestañas */}
        <form
          id="dm18-crud-form"
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 pb-10"
        >
          <div
            key={activeGroup}
            className={`space-y-4 ${
              tabDirection === 'forward'
                ? 'dm18-tab-panel-forward'
                : 'dm18-tab-panel-backward'
            }`}
          >
            {currentGroup.id === 'gen' && (
              <>
                {/* Estado de vinculación con la Base de Datos */}
                <div
                  className={`px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                    linkedWorker
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2
                      className={`w-4 h-4 shrink-0 ${
                        linkedWorker ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    />
                    {linkedWorker ? (
                      <span className="font-semibold truncate">
                        Vinculado a la Base de Datos · H.C.{' '}
                        <strong className="font-mono">{linkedWorker.workerId}</strong> (
                        {linkedWorker.workerName})
                      </span>
                    ) : (
                      <span>
                        Escribe el <strong>nombre</strong> o <strong>cédula</strong> del paciente para vincularlo automáticamente desde la Base de Datos ({workers.length} trabajadores).
                      </span>
                    )}
                  </div>
                  {draft._workerId && (
                    <button
                      type="button"
                      onClick={handleUnlinkWorker}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition"
                    >
                      <Unlink className="w-3 h-3" />
                      <span>Desvincular</span>
                    </button>
                  )}
                </div>

                {/* Bloque 1: Identificación del Paciente */}
                <div className={sectionCardClass}>
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    Identificación del Paciente
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                    <div className="lg:col-span-4 relative">
                      <label className={indicatorLabelClass}>
                        N° HISTORIA CLÍNICA (CÉDULA)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        pattern="\d{10}"
                        value={draft._workerId || ''}
                        onChange={(e) => handleCedulaChange(e.target.value)}
                        onFocus={() => {
                          if ((draft._workerId || '').trim()) {
                            setSuggestSource('cedula');
                            setSuggestOpen(true);
                          }
                        }}
                        onBlur={() => setTimeout(() => setSuggestOpen(false), 160)}
                        onKeyDown={(e) => {
                          if (!suggestOpen || matchingWorkers.length === 0) return;
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setHighlightedIdx((prev) =>
                              Math.min(matchingWorkers.length - 1, prev + 1)
                            );
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setHighlightedIdx((prev) => Math.max(0, prev - 1));
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSelectWorkerFromDb(matchingWorkers[highlightedIdx]);
                          } else if (e.key === 'Escape') {
                            setSuggestOpen(false);
                          }
                        }}
                        placeholder="Ej. 1723456789 (10 dígitos sin -)"
                        title="10 dígitos numéricos sin guiones (-)"
                        className={`${inputClass} font-mono font-bold ${
                          cedulaError ? 'border-rose-500 ring-1 ring-rose-500/30' : ''
                        }`}
                      />
                      {cedulaError && (
                        <p className="mt-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          {cedulaError}
                        </p>
                      )}
                      {suggestSource === 'cedula' && renderSuggestionsDropdown()}
                    </div>

                    <div className="lg:col-span-5 relative">
                      <label className={indicatorLabelClass}>
                        NOMBRES Y APELLIDOS
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          required
                          value={draft['NOMBRES Y APELLIDOS'] || ''}
                          onChange={(e) => handleNameChange(e.target.value)}
                          onFocus={() => {
                            if ((draft['NOMBRES Y APELLIDOS'] || '').trim()) {
                              setSuggestSource('name');
                              setSuggestOpen(true);
                            }
                          }}
                          onBlur={() => setTimeout(() => setSuggestOpen(false), 160)}
                          onKeyDown={(e) => {
                            if (!suggestOpen || matchingWorkers.length === 0) return;
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setHighlightedIdx((prev) =>
                                Math.min(matchingWorkers.length - 1, prev + 1)
                              );
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setHighlightedIdx((prev) => Math.max(0, prev - 1));
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSelectWorkerFromDb(matchingWorkers[highlightedIdx]);
                            } else if (e.key === 'Escape') {
                              setSuggestOpen(false);
                            }
                          }}
                          placeholder="Escribe letras del nombre para buscar..."
                          className={`${inputClass} pl-8 font-semibold`}
                        />
                      </div>
                      {suggestSource === 'name' && renderSuggestionsDropdown()}
                    </div>

                    <div className="lg:col-span-3">
                      <label className={indicatorLabelClass}>SEXO</label>
                      <Dm18SuggestionInput
                        value={draft['SEXO'] || ''}
                        onChange={(val) => handleFieldChange('SEXO', val)}
                        options={DM18_SEX_OPTIONS}
                        placeholder="Seleccione..."
                        headerTitle="Opciones de sexo"
                        inputClassName={`${inputClass} font-semibold`}
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <label className={indicatorLabelClass}>EDAD</label>
                      <input
                        type="text"
                        value={draft['EDAD'] || ''}
                        onChange={(e) => handleFieldChange('EDAD', e.target.value)}
                        placeholder="Años"
                        className={`${inputClass} tabular-nums font-semibold`}
                      />
                    </div>

                    <div className="lg:col-span-4">
                      <label className="flex items-center justify-between text-xs font-extrabold mb-1 text-slate-900 dark:text-white tracking-tight">
                        <span>GRUPO DE EDAD</span>
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Auto
                        </span>
                      </label>
                      <input
                        type="text"
                        value={draft['GRUPO DE EDAD'] || ''}
                        onChange={(e) => handleFieldChange('GRUPO DE EDAD', e.target.value)}
                        placeholder="SIN DATO"
                        className="w-full h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 placeholder:text-slate-500 dark:placeholder:text-slate-400 placeholder:font-bold focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none transition"
                      />
                    </div>

                    <div className="lg:col-span-3">
                      <label className={indicatorLabelClass}>
                        FECHA REALIZADA
                      </label>
                      <input
                        type="date"
                        value={draft['FECHA REALIZADA'] || ''}
                        onChange={(e) => handleFieldChange('FECHA REALIZADA', e.target.value)}
                        className={`${inputClass} font-semibold`}
                      />
                    </div>

                    <div className="lg:col-span-3">
                      <label className={indicatorLabelClass}>
                        TIPO DE EXÁMEN
                      </label>
                      <Dm18SuggestionInput
                        value={draft['TIPO DE EXÁMEN'] || ''}
                        onChange={(val) => handleFieldChange('TIPO DE EXÁMEN', val)}
                        options={DM18_EXAM_TYPE_OPTIONS}
                        placeholder="PERIÓDICO"
                        headerTitle="Tipos de examen EMO"
                        inputClassName={`${inputClass} font-semibold`}
                      />
                    </div>
                  </div>
                </div>

                {/* Bloque 2: Puesto de Trabajo y Hábitos */}
                <div className={sectionCardClass}>
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    Puesto de Trabajo, Alergias y Hábitos
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className={indicatorLabelClass}>OCUPACIÓN</label>
                      <Dm18SuggestionInput
                        value={draft['OCUPACIÓN'] || ''}
                        onChange={(val) => handleFieldChange('OCUPACIÓN', val)}
                        options={uniqueOccupations}
                        placeholder="Cargo o función"
                        headerTitle="Cargos en la Base de Datos"
                        dropUp
                        inputClassName={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-1 lg:col-span-2">
                      <label className={indicatorLabelClass}>AREA DE TRABAJO</label>
                      <Dm18SuggestionInput
                        value={draft['AREA DE TRABAJO'] || ''}
                        onChange={(val) => handleFieldChange('AREA DE TRABAJO', val)}
                        options={uniqueAreas}
                        placeholder="Área u operación asignada"
                        headerTitle="Áreas en la Base de Datos"
                        dropUp
                        inputClassName={inputClass}
                      />
                    </div>
                    <div>
                      <label className={indicatorLabelClass}>ALERGIAS</label>
                      <Dm18SuggestionInput
                        value={draft['ALERGIAS'] || ''}
                        onChange={(val) => handleFieldChange('ALERGIAS', val)}
                        options={DM18_ALLERGY_OPTIONS}
                        placeholder="NO REFIERE"
                        headerTitle="Opciones de alergias"
                        dropUp
                        inputClassName={inputClass}
                      />
                    </div>
                    <div>
                      <label className={indicatorLabelClass}>TABACO</label>
                      <Dm18SuggestionInput
                        value={draft['TABACO'] || ''}
                        onChange={(val) => handleFieldChange('TABACO', val)}
                        options={DM18_HABIT_OPTIONS}
                        placeholder="NO / SÍ / OCASIONAL"
                        headerTitle="Consumo de tabaco"
                        dropUp
                        inputClassName={inputClass}
                      />
                    </div>
                    <div>
                      <label className={indicatorLabelClass}>ALCOHOL</label>
                      <Dm18SuggestionInput
                        value={draft['ALCOHOL'] || ''}
                        onChange={(val) => handleFieldChange('ALCOHOL', val)}
                        options={DM18_HABIT_OPTIONS}
                        placeholder="NO / OCASIONAL / FRECUENTE"
                        headerTitle="Consumo de alcohol"
                        dropUp
                        inputClassName={inputClass}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {currentGroup.id === 'bio' && (
              <>
                <div className={sectionCardClass}>
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    Serie Roja y Plaquetas
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-6 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-2">
                      <div className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                        <span>HEMOGLOBINA (HGB)</span>
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          {DM18_FIELD_UNITS.HGB} · Auto-estado
                        </span>
                      </div>
                      <div className="grid grid-cols-[1fr_135px] gap-2">
                        <input
                          type="text"
                          value={draft['HGB'] || ''}
                          onChange={(e) => handleFieldChange('HGB', e.target.value)}
                          placeholder="Ej. 14.5"
                          className={`${inputClass} tabular-nums font-semibold`}
                        />
                        <input
                          type="text"
                          value={draft['ESTADO HGB'] || ''}
                          onChange={(e) => handleFieldChange('ESTADO HGB', e.target.value)}
                          placeholder="SIN DATO"
                          className={`h-9 px-2.5 rounded-xl border text-[11px] text-center outline-none transition font-bold placeholder:text-slate-500 dark:placeholder:text-slate-400 placeholder:font-bold ${getAutoStatusColorClass(
                            draft['ESTADO HGB'] || ''
                          )}`}
                        />
                      </div>
                    </div>

                    <div className="md:col-span-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-2">
                      <label className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                        <span>HEMATOCRITO (HTO)</span>
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">%</span>
                      </label>
                      <input
                        type="text"
                        value={draft['HTO'] || ''}
                        onChange={(e) => handleFieldChange('HTO', e.target.value)}
                        placeholder="Ej. 43.0"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>

                    <div className="md:col-span-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-2">
                      <label className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                        <span>PLAQUETAS</span>
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">x10³/µL</span>
                      </label>
                      <input
                        type="text"
                        value={draft['PLAQUETAS'] || ''}
                        onChange={(e) => handleFieldChange('PLAQUETAS', e.target.value)}
                        placeholder="Ej. 250"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                  </div>
                </div>

                <div className={sectionCardClass}>
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    Inmunohematología (Grupo Sanguíneo)
                  </h4>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="sm:w-52">
                      <label className={indicatorLabelClass}>G SANGUÍNEO</label>
                      <Dm18SuggestionInput
                        value={draft['G SANGUÍNEO'] || ''}
                        onChange={(val) => handleFieldChange('G SANGUÍNEO', val)}
                        options={DM18_BLOOD_TYPE_OPTIONS}
                        placeholder="Ej. O+"
                        headerTitle="Grupo sanguíneo"
                        dropUp
                        inputClassName={`${inputClass} font-bold uppercase text-center`}
                      />
                    </div>
                    <div className="flex-1">
                      <span className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                        Selección rápida
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bt) => {
                          const active =
                            (draft['G SANGUÍNEO'] || '').trim().toUpperCase() === bt;
                          return (
                            <button
                              key={bt}
                              type="button"
                              onClick={() => handleFieldChange('G SANGUÍNEO', bt)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                              }`}
                            >
                              {bt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {currentGroup.id === 'qui' && (
              <div className="space-y-3.5">
                {DM18_QUIMICA_SECTIONS.map((sec) => (
                  <div key={sec.title} className={sectionCardClass}>
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                      {sec.title}
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {sec.pairs.map(({ valueCol, statusCol, placeholder }) => {
                        const unit = DM18_FIELD_UNITS[valueCol];
                        const statusVal = draft[statusCol] || '';
                        return (
                          <div
                            key={valueCol}
                            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                              <span>{valueCol}</span>
                              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                {unit} · Estado Auto
                              </span>
                            </div>
                            <div className="grid grid-cols-[1fr_135px] gap-2">
                              <input
                                type="text"
                                value={draft[valueCol] || ''}
                                onChange={(e) => handleFieldChange(valueCol, e.target.value)}
                                placeholder={placeholder || ''}
                                className={`${inputClass} tabular-nums font-semibold`}
                              />
                              <input
                                type="text"
                                value={statusVal}
                                onChange={(e) => handleFieldChange(statusCol, e.target.value)}
                                placeholder="SIN DATO"
                                className={`h-9 px-2 rounded-xl border text-[11px] text-center outline-none transition font-bold placeholder:text-slate-500 dark:placeholder:text-slate-400 placeholder:font-bold ${getAutoStatusColorClass(
                                  statusVal
                                )}`}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {currentGroup.id === 'lab' && (
              <div className={sectionCardClass}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Exámenes de Laboratorio Complementarios
                  </h4>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <History className="w-3 h-3" />
                    <span>Autocompletado con datos anteriores del paciente y de otros pacientes</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {[
                    {
                      col: 'COPROANÁLISIS',
                      hint: 'Examen parasitológico y microscópico de heces',
                      quick: ['NORMAL', 'PARASITOSIS', 'NO REALIZADO'],
                    },
                    {
                      col: 'UROANÁLISIS',
                      hint: 'Elemental y microscópico de orina (EMO)',
                      quick: ['NORMAL', 'INFECCIÓN', 'NO REALIZADO'],
                    },
                    {
                      col: 'TEST DE DROGAS',
                      hint: 'Tamizaje toxicológico en orina',
                      quick: ['NEGATIVO', 'POSITIVO', 'NO REALIZADO'],
                    },
                  ].map((item) => (
                    <div
                      key={item.col}
                      className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-2.5 flex flex-col justify-between"
                    >
                      <div>
                        <label className="block text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                          {item.col}
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.hint}
                        </p>
                      </div>
                      <Dm18SuggestionInput
                        value={draft[item.col] || ''}
                        onChange={(val) => handleFieldChange(item.col, val)}
                        options={getHistoricalFieldOptions(
                          item.col,
                          DM18_LAB_OPTIONS[item.col] || DM18_SPECIAL_STUDY_OPTIONS.DEFAULT
                        )}
                        placeholder="Escribir o buscar historial..."
                        headerTitle={`Historial y opciones · ${item.col}`}
                        inputClassName={`${inputClass} font-semibold`}
                      />
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {item.quick.map((q) => {
                          const isSelected =
                            (draft[item.col] || '').trim().toUpperCase() === q;
                          return (
                            <button
                              key={q}
                              type="button"
                              onClick={() => handleFieldChange(item.col, q)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                              }`}
                            >
                              {q}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {currentGroup.id === 'esp' && (
              <>
                <div className={sectionCardClass}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Evaluaciones Funcionales y Sensoriales
                    </h4>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <History className="w-3 h-3" />
                      <span>Historial del paciente y otros pacientes mientras escribes</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {['AGUDEZA VISUAL', 'AUDIOMETRÍA', 'ESPIROMETRÍA', 'EKG'].map((col) => (
                      <div key={col}>
                        <label className={indicatorLabelClass}>{col}</label>
                        <Dm18SuggestionInput
                          value={draft[col] || ''}
                          onChange={(val) => handleFieldChange(col, val)}
                          options={getHistoricalFieldOptions(
                            col,
                            DM18_SPECIAL_STUDY_OPTIONS[col] ||
                              DM18_SPECIAL_STUDY_OPTIONS.DEFAULT
                          )}
                          placeholder="NORMAL / HALLAZGO"
                          headerTitle={`Historial · ${col}`}
                          inputClassName={inputClass}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className={sectionCardClass}>
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    Estudios Radiológicos y Psicométricos
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[
                      'RX COLUMNA CERVICAL',
                      'RX DE TORAX',
                      'RX DE COLUMNA LUMBAR',
                      'TEST EPWORHT',
                      'TEST BENDER',
                    ].map((col) => (
                      <div key={col}>
                        <label className={indicatorLabelClass}>{col}</label>
                        <Dm18SuggestionInput
                          value={draft[col] || ''}
                          onChange={(val) => handleFieldChange(col, val)}
                          options={getHistoricalFieldOptions(
                            col,
                            DM18_SPECIAL_STUDY_OPTIONS.DEFAULT
                          )}
                          placeholder="NORMAL / NO REALIZADO"
                          headerTitle={`Historial · ${col}`}
                          dropUp
                          inputClassName={inputClass}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {currentGroup.id === 'ant' && (
              <>
                <div className={sectionCardClass}>
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    Mediciones Antropométricas Directas
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { col: 'PESO', unit: 'kg', placeholder: 'Ej. 70.5' },
                      { col: 'TALLA', unit: 'm', placeholder: 'Ej. 1.72' },
                      { col: 'CIRC. ABDOMINAL', unit: 'cm', placeholder: 'Ej. 86' },
                    ].map((item) => (
                      <div
                        key={item.col}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-1.5"
                      >
                        <label className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                          <span>{item.col}</span>
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            {item.unit}
                          </span>
                        </label>
                        <input
                          type="text"
                          value={draft[item.col] || ''}
                          onChange={(e) => handleFieldChange(item.col, e.target.value)}
                          placeholder={item.placeholder}
                          className={`${inputClass} tabular-nums font-bold`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className={sectionCardClass}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Cálculo Nutricional Automático
                    </h4>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      Bajo peso &lt; 18.5 · Normal 18.5–24.9 · Sobrepeso 25–29.9 · Obesidad ≥ 30
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-1.5">
                      <label className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                        <span>IMC (kg/m²)</span>
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Auto
                        </span>
                      </label>
                      <input
                        type="text"
                        value={draft['IMC'] || ''}
                        onChange={(e) => handleFieldChange('IMC', e.target.value)}
                        placeholder="SIN DATO"
                        className={`w-full h-9 px-3 rounded-xl border text-xs tabular-nums font-extrabold outline-none transition placeholder:text-slate-500 dark:placeholder:text-slate-400 placeholder:font-bold ${getAutoStatusColorClass(
                          draft['VALORACIÓN NUTRICIONAL'] || ''
                        )}`}
                      />
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 space-y-1.5">
                      <label className="flex items-center justify-between text-xs font-extrabold text-slate-900 dark:text-white tracking-tight">
                        <span>VALORACIÓN NUTRICIONAL</span>
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Auto
                        </span>
                      </label>
                      <input
                        type="text"
                        value={draft['VALORACIÓN NUTRICIONAL'] || ''}
                        onChange={(e) =>
                          handleFieldChange('VALORACIÓN NUTRICIONAL', e.target.value)
                        }
                        placeholder="SIN DATO"
                        className={`w-full h-9 px-3 rounded-xl border text-xs font-extrabold outline-none transition placeholder:text-slate-500 dark:placeholder:text-slate-400 placeholder:font-bold ${getAutoStatusColorClass(
                          draft['VALORACIÓN NUTRICIONAL'] || ''
                        )}`}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {currentGroup.id === 'dia' && (
              <>
                <div className={sectionCardClass}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Concepto de Aptitud y Responsable Médico
                    </h4>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <History className="w-3 h-3" />
                      <span>Sugerencias de exámenes anteriores al escribir</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className={indicatorLabelClass}>
                        APTITUD OCUPACIONAL (EMO)
                      </label>
                      <Dm18SuggestionInput
                        value={draft._aptitude || 'Apto'}
                        onChange={(val) =>
                          setDraft((prev) => ({
                            ...prev,
                            _aptitude: val as OccupationalExamAptitude,
                          }))
                        }
                        options={getHistoricalFieldOptions(
                          '_aptitude',
                          DM18_APTITUDE_OPTIONS
                        )}
                        placeholder="Seleccionar aptitud..."
                        headerTitle="Concepto de aptitud EMO"
                        inputClassName={`${inputClass} font-semibold`}
                      />
                    </div>
                    <div>
                      <label className={indicatorLabelClass}>
                        ENTIDAD / CENTRO MÉDICO
                      </label>
                      <Dm18SuggestionInput
                        value={draft._entity || ''}
                        onChange={(val) =>
                          setDraft((prev) => ({ ...prev, _entity: val }))
                        }
                        options={getHistoricalFieldOptions(
                          '_entity',
                          DM18_ENTITY_OPTIONS
                        )}
                        placeholder="Ej. Dispensario Médico PECSAMBIENTE"
                        headerTitle="Historial de entidades médicas"
                        inputClassName={inputClass}
                      />
                    </div>
                    <div>
                      <label className={indicatorLabelClass}>
                        MÉDICO OCUPACIONAL
                      </label>
                      <Dm18SuggestionInput
                        value={draft._physician || ''}
                        onChange={(val) =>
                          setDraft((prev) => ({ ...prev, _physician: val }))
                        }
                        options={getHistoricalFieldOptions(
                          '_physician',
                          DM18_PHYSICIAN_OPTIONS
                        )}
                        placeholder="Ej. Dra. Evelyn Villafuerte"
                        headerTitle="Historial de médicos ocupacionales"
                        inputClassName={inputClass}
                      />
                    </div>
                  </div>
                </div>

                <div className={sectionCardClass}>
                  <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-slate-700/70 pb-1.5">
                    Criterio Clínico y Recomendaciones
                  </h4>
                  <div className="space-y-3">
                    <div>
                      <label className={indicatorLabelClass}>DIAGNÓSTICO</label>
                      <Dm18SuggestionTextarea
                        rows={3}
                        value={draft['DIAGNÓSTICO'] || ''}
                        onChange={(val) => handleFieldChange('DIAGNÓSTICO', val)}
                        options={getHistoricalFieldOptions('DIAGNÓSTICO', [])}
                        placeholder="Escribe o busca diagnósticos anteriores (CIE-10, hallazgos)..."
                        headerTitle="Diagnósticos anteriores (paciente y otros)"
                      />
                    </div>
                    <div>
                      <label className={indicatorLabelClass}>RECOMENDACIONES</label>
                      <Dm18SuggestionTextarea
                        rows={3}
                        value={draft['RECOMENDACIONES'] || ''}
                        onChange={(val) => handleFieldChange('RECOMENDACIONES', val)}
                        options={getHistoricalFieldOptions('RECOMENDACIONES', [])}
                        placeholder="Escribe o busca recomendaciones anteriores del paciente u otros..."
                        headerTitle="Recomendaciones anteriores (paciente y otros)"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </form>

        {/* Pie de ficha fijo con navegación entre las 7 secciones */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentGroupIdx === 0}
              onClick={() =>
                selectGroup(DM18_COLUMN_GROUPS[Math.max(0, currentGroupIdx - 1)].id)
              }
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              disabled={currentGroupIdx === DM18_COLUMN_GROUPS.length - 1}
              onClick={() =>
                selectGroup(
                  DM18_COLUMN_GROUPS[
                    Math.min(DM18_COLUMN_GROUPS.length - 1, currentGroupIdx + 1)
                  ].id
                )
              }
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400 ml-1">
              Sección {currentGroupIdx + 1} de {DM18_COLUMN_GROUPS.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer hover:opacity-90 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="dm18-crud-form"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer transition"
            >
              {saving ? 'Guardando...' : 'Guardar Registro'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface Dm18OccupationalExamsPanelProps {
  workers: WorkerProfile[];
  companyAreas?: CompanyAreasItem[];
  canEdit: boolean;
  onUpdateWorker?: (
    updated: WorkerProfile,
    meta?: {
      source?: AnthropometrySource;
      sourceId?: string;
      fecha?: string;
      replaceHistoryOnly?: boolean;
    }
  ) => Promise<void> | void;
  onOpenWorkerHistory: (workerId: string) => void;
  onAuditLog?: (
    module: string,
    action: AuditLogEntry['action'],
    detail: string
  ) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onRequestConfirm?: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmText?: string
  ) => void;
}

export function Dm18OccupationalExamsPanel({
  workers,
  companyAreas = [],
  canEdit,
  onUpdateWorker,
  onOpenWorkerHistory,
  onAuditLog,
  onNotify,
  onRequestConfirm,
}: Dm18OccupationalExamsPanelProps) {
  const [subTab, setSubTab] = useState<Dm18SubTab>('dashboard');
  const [filterSearch, setFilterSearch] = useState('');
  const [filterViewStatus, setFilterViewStatus] = useState<'ACTIVOS' | 'RETIRADOS'>(
    'ACTIVOS'
  );
  const [filterVigencia, setFilterVigencia] = useState('');
  const [filterTipo, setFilterTipo] = useState('');
  const [filterSexo, setFilterSexo] = useState('');
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [standaloneRows, setStandaloneRows] = useState<{
    activos: Dm18Row[];
    retirados: Dm18Row[];
  }>(() => loadStandaloneDm18Rows());

  const [templateBase64, setTemplateBase64] = useState<string | null>(null);
  const [templateFileName, setTemplateFileName] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(DM18_TEMPLATE_META_KEY);
      if (!raw) return '';
      const parsed = JSON.parse(raw) as { name?: string };
      return parsed.name || '';
    } catch {
      return '';
    }
  });
  const [templateSheetNames, setTemplateSheetNames] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(DM18_TEMPLATE_META_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as { sheetNames?: string[] };
      return Array.isArray(parsed.sheetNames) ? parsed.sheetNames : [];
    } catch {
      return [];
    }
  });
  const [otherSheetsData, setOtherSheetsData] = useState<Record<string, string[][]>>({});
  const [selectedOtherSheet, setSelectedOtherSheet] = useState('');
  const [isDraggingExcel, setIsDraggingExcel] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Modal CRUD 56 columnas
  const [crudModalOpen, setCrudModalOpen] = useState(false);
  const [crudModalTitle, setCrudModalTitle] = useState('Registrar Examen Ocupacional');
  const [crudInitialRow, setCrudInitialRow] = useState<Dm18Row>(() =>
    createEmptyDm18Row()
  );
  const [crudTargetList, setCrudTargetList] = useState<'ACTIVOS' | 'RETIRADOS'>(
    'ACTIVOS'
  );
  const [crudEditingRowUid, setCrudEditingRowUid] = useState<string | null>(null);
  const [savingCrud, setSavingCrud] = useState(false);

  // Modal de Retiro
  const [retireRow, setRetireRow] = useState<Dm18Row | null>(null);
  const [retireDate, setRetireDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  // Track dark mode for Chart.js re-rendering
  const [isDarkTheme, setIsDarkTheme] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : false
  );

  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const chartVigenciaRef = useRef<HTMLCanvasElement | null>(null);
  const chartTipoRef = useRef<HTMLCanvasElement | null>(null);
  const chartEdadSexoRef = useRef<HTMLCanvasElement | null>(null);
  const chartNutricionRef = useRef<HTMLCanvasElement | null>(null);
  const chartQuimicaRef = useRef<HTMLCanvasElement | null>(null);
  const chartEspecialesRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstancesRef = useRef<Chart[]>([]);

  const [statsViewMode, setStatsViewMode] = useState<'general' | 'companies' | 'individual'>(
    'general'
  );
  const [statsScope, setStatsScope] = useState<'ALL' | 'ACTIVOS' | 'RETIRADOS'>('ALL');
  const [statsCompanyFilter, setStatsCompanyFilter] = useState<string>('');
  const [statsAreaFilter, setStatsAreaFilter] = useState<string>('');
  const [individualInitialKey, setIndividualInitialKey] = useState<string>('');

  useEffect(() => {
    void loadDm18TemplateBinary().then((saved) => {
      if (saved) {
        setTemplateBase64(saved.base64);
        setTemplateFileName(saved.name);
        setTemplateSheetNames(saved.sheetNames || []);
      }
    });
  }, []);

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDarkTheme(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  const workersByNameMap = useMemo(() => {
    const map = new Map<string, WorkerProfile>();
    workers.forEach((w) => {
      const k = normalizeDm18NameKey(w.workerName);
      if (k) map.set(k, w);
    });
    return map;
  }, [workers]);

  const { activos, retirados } = useMemo(
    () => buildDm18ListsFromWorkers(workers, standaloneRows),
    [workers, standaloneRows]
  );

  const statsCompanyOptions = useMemo(() => {
    const set = new Set<string>();
    companyAreas.forEach((c) => {
      const n = normalizeCompanyName(c.name);
      if (n) set.add(n);
    });
    workers.forEach((w) => {
      const n = normalizeCompanyName(w.company);
      if (n) set.add(n);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [companyAreas, workers]);

  const statsAvailableAreas = useMemo(() => {
    if (statsCompanyFilter) {
      const matched = companyAreas.find(
        (c) => normalizeCompanyName(c.name) === statsCompanyFilter
      );
      const set = new Set<string>(
        (matched?.areas || []).map((a) => a.trim().toUpperCase()).filter(Boolean)
      );
      [...activos, ...retirados].forEach((r) => {
        if (resolveDm18RowCompany(r, workers) === statsCompanyFilter) {
          const a = (r['AREA DE TRABAJO'] || '').trim().toUpperCase();
          if (a) set.add(a);
        }
      });
      return Array.from(set).sort((a, b) => a.localeCompare(b));
    }
    const set = new Set<string>();
    companyAreas.forEach((c) => {
      (c.areas || []).forEach((a) => {
        if (a.trim()) set.add(a.trim().toUpperCase());
      });
    });
    [...activos, ...retirados].forEach((r) => {
      const a = (r['AREA DE TRABAJO'] || '').trim().toUpperCase();
      if (a) set.add(a);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activos, retirados, companyAreas, workers, statsCompanyFilter]);

  const statsScopedRows = useMemo(() => {
    const baseActivos = statsScope === 'RETIRADOS' ? [] : activos;
    const baseRetirados = statsScope === 'ACTIVOS' ? [] : retirados;
    return [...baseActivos, ...baseRetirados];
  }, [activos, retirados, statsScope]);

  const fullStats = useMemo(() => {
    let filtered = statsScopedRows;
    if (statsCompanyFilter) {
      filtered = filtered.filter(
        (r) => resolveDm18RowCompany(r, workers) === statsCompanyFilter
      );
    }
    if (statsAreaFilter) {
      filtered = filtered.filter(
        (r) =>
          ((r['AREA DE TRABAJO'] || '').trim().toUpperCase() ||
            'SIN ÁREA ASIGNADA') === statsAreaFilter
      );
    }
    const actCount = filtered.filter((r) =>
      activos.some((a) => a._rowUid === r._rowUid)
    ).length;
    const retCount = filtered.length - actCount;
    return computeDm18CompleteStats(filtered, actCount, retCount);
  }, [activos, statsScopedRows, workers, statsCompanyFilter, statsAreaFilter]);

  const generalScopedWorkers = useMemo(() => {
    if (!statsCompanyFilter && !statsAreaFilter) return [];
    return buildScopedDm18WorkersMiniList(
      statsScopedRows,
      workers,
      statsCompanyFilter,
      statsAreaFilter
    );
  }, [statsScopedRows, workers, statsCompanyFilter, statsAreaFilter]);

  const kpis = useMemo(() => {
    let vig = 0;
    let prox = 0;
    let venc = 0;
    let sinFecha = 0;
    activos.forEach((r) => {
      const s = getDm18VigenciaInfo(r['FECHA REALIZADA']).status;
      if (s === 'VIGENTE') vig += 1;
      else if (s === 'PROXIMO') prox += 1;
      else if (s === 'VENCIDO') venc += 1;
      else sinFecha += 1;
    });
    const evaluatedTotal = vig + prox + venc;
    const pct = evaluatedTotal > 0 ? Math.round((vig / evaluatedTotal) * 100) : 0;
    return {
      totalActivos: activos.length,
      vig,
      prox,
      venc,
      sinFecha,
      pct,
      totalRetirados: retirados.length,
    };
  }, [activos, retirados]);

  const filteredList = useMemo(() => {
    const source = filterViewStatus === 'RETIRADOS' ? retirados : activos;
    const q = filterSearch.trim().toLowerCase();
    return source.filter((r) => {
      if (q) {
        const hay = `${r['NOMBRES Y APELLIDOS']} ${r['OCUPACIÓN']} ${r['AREA DE TRABAJO']}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterVigencia) {
        const info = getDm18VigenciaInfo(r['FECHA REALIZADA']);
        if (info.status !== filterVigencia) return false;
      }
      if (
        filterTipo &&
        String(r['TIPO DE EXÁMEN'] || '').toUpperCase() !== filterTipo
      ) {
        return false;
      }
      if (filterSexo && String(r['SEXO'] || '').toUpperCase() !== filterSexo) {
        return false;
      }
      return true;
    });
  }, [activos, retirados, filterViewStatus, filterSearch, filterVigencia, filterTipo, filterSexo]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterSearch, filterViewStatus, filterVigencia, filterTipo, filterSexo, pageSize]);

  const totalPages = useMemo(() => {
    if (pageSize <= 0) return 1;
    return Math.max(1, Math.ceil(filteredList.length / pageSize));
  }, [filteredList.length, pageSize]);

  const pagedList = useMemo(() => {
    if (pageSize <= 0) return filteredList;
    const start = (currentPage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, currentPage, pageSize]);

  const persistStandalone = useCallback(
    (nextActivos: Dm18Row[], nextRetirados: Dm18Row[]) => {
      const cleaned = {
        activos: renumberDm18Rows(nextActivos),
        retirados: renumberDm18Rows(nextRetirados),
      };
      setStandaloneRows(cleaned);
      saveStandaloneDm18Rows(cleaned.activos, cleaned.retirados);
    },
    []
  );

  useEffect(() => {
    const onRestored = () => {
      setStandaloneRows(loadStandaloneDm18Rows());
    };
    window.addEventListener('pecs:dm18-standalone-restored', onRestored);
    return () => {
      window.removeEventListener('pecs:dm18-standalone-restored', onRestored);
    };
  }, []);

  // Render Chart.js visualizations when Statistics tab is visible
  useEffect(() => {
    if (subTab !== 'stats' || statsViewMode !== 'general') return;
    chartInstancesRef.current.forEach((c) => c.destroy());
    chartInstancesRef.current = [];

    const textColor = isDarkTheme ? '#cbd5e1' : '#334155';
    const gridColor = isDarkTheme
      ? 'rgba(148, 163, 184, 0.15)'
      : 'rgba(148, 163, 184, 0.25)';

    if (chartVigenciaRef.current) {
      chartInstancesRef.current.push(
        new Chart(chartVigenciaRef.current, {
          type: 'doughnut',
          data: {
            labels: ['Vigente', 'Próximo (≤30d)', 'Vencido', 'Sin registro'],
            datasets: [
              {
                data: [
                  fullStats.vigentes,
                  fullStats.proximos,
                  fullStats.vencidos,
                  fullStats.sinFecha,
                ],
                backgroundColor: ['#10b981', '#f59e0b', '#ef4444', '#94a3b8'],
                borderWidth: 0,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'bottom', labels: { color: textColor } },
            },
          },
        })
      );
    }

    if (chartTipoRef.current) {
      const entries = Object.entries(fullStats.examTypes);
      chartInstancesRef.current.push(
        new Chart(chartTipoRef.current, {
          type: 'bar',
          data: {
            labels: entries.map(([k]) => k),
            datasets: [
              {
                label: 'Trabajadores',
                data: entries.map(([, v]) => v),
                backgroundColor: '#0284c7',
                borderRadius: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: textColor }, grid: { display: false } },
              y: {
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartEdadSexoRef.current) {
      chartInstancesRef.current.push(
        new Chart(chartEdadSexoRef.current, {
          type: 'bar',
          data: {
            labels: fullStats.ageGroupBuckets.map((b) => b.group),
            datasets: [
              {
                label: 'Masculino',
                data: fullStats.ageGroupBuckets.map((b) => b.M),
                backgroundColor: '#3b82f6',
                borderRadius: 4,
              },
              {
                label: 'Femenino',
                data: fullStats.ageGroupBuckets.map((b) => b.F),
                backgroundColor: '#ec4899',
                borderRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'bottom', labels: { color: textColor } },
            },
            scales: {
              x: {
                stacked: true,
                ticks: { color: textColor },
                grid: { display: false },
              },
              y: {
                stacked: true,
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartNutricionRef.current) {
      const nutEntries = Object.entries(fullStats.nutritionalCounts).filter(
        ([k, v]) => v > 0 || k !== 'SIN DATO'
      );
      chartInstancesRef.current.push(
        new Chart(chartNutricionRef.current, {
          type: 'bar',
          data: {
            labels: nutEntries.map(([k]) => k),
            datasets: [
              {
                label: 'Cantidad',
                data: nutEntries.map(([, v]) => v),
                backgroundColor: '#10b981',
                borderRadius: 6,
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
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
              y: { ticks: { color: textColor }, grid: { display: false } },
            },
          },
        })
      );
    }

    if (chartQuimicaRef.current) {
      chartInstancesRef.current.push(
        new Chart(chartQuimicaRef.current, {
          type: 'bar',
          data: {
            labels: fullStats.chemistry.map((c) => c.label),
            datasets: [
              {
                label: 'Normal',
                data: fullStats.chemistry.map((c) => c.normal),
                backgroundColor: '#10b981',
                borderRadius: 4,
              },
              {
                label: 'Alterado (Alto/Bajo)',
                data: fullStats.chemistry.map((c) => c.altered),
                backgroundColor: '#f43f5e',
                borderRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'bottom', labels: { color: textColor } },
            },
            scales: {
              x: {
                stacked: true,
                ticks: { color: textColor, font: { size: 10 } },
                grid: { display: false },
              },
              y: {
                stacked: true,
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartEspecialesRef.current) {
      chartInstancesRef.current.push(
        new Chart(chartEspecialesRef.current, {
          type: 'bar',
          data: {
            labels: fullStats.specialExams.map((s) => s.label),
            datasets: [
              {
                label: 'Normal',
                data: fullStats.specialExams.map((s) => s.normal),
                backgroundColor: '#0ea5e9',
                borderRadius: 4,
              },
              {
                label: 'Hallazgo / Alterado',
                data: fullStats.specialExams.map((s) => s.altered),
                backgroundColor: '#f59e0b',
                borderRadius: 4,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'bottom', labels: { color: textColor } },
            },
            scales: {
              x: {
                stacked: true,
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
        })
      );
    }

    return () => {
      chartInstancesRef.current.forEach((c) => c.destroy());
      chartInstancesRef.current = [];
    };
  }, [subTab, statsViewMode, fullStats, isDarkTheme]);

  const { getTitle } = useProjectTitles();

  const openCreateModal = () => {
    setCrudEditingRowUid(null);
    setCrudTargetList('ACTIVOS');
    setCrudModalTitle(
      getTitle(
        'dm18.modalCreateTitle',
        'Registrar Nuevo Examen Ocupacional (PECS-SSA-DM-18)'
      )
    );
    setCrudInitialRow(
      createEmptyDm18Row({
        'N°': String(activos.length + 1),
        'FECHA REALIZADA': new Date().toISOString().slice(0, 10),
        'TIPO DE EXÁMEN': 'PERIÓDICO',
      })
    );
    setCrudModalOpen(true);
  };

  const openEditModal = (row: Dm18Row, listType: 'ACTIVOS' | 'RETIRADOS') => {
    setCrudEditingRowUid(row._rowUid);
    setCrudTargetList(listType);
    const matchedWorker =
      (row._workerId
        ? workers.find(
            (w) => normalizeCedulaInput(w.workerId) === normalizeCedulaInput(row._workerId || '')
          )
        : undefined) ||
      workersByNameMap.get(normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']));
    const resolvedHc = row._workerId || matchedWorker?.workerId || '';
    setCrudModalTitle(
      `Editar Examen${resolvedHc ? ` · H.C. ${resolvedHc}` : ''} — ${row['NOMBRES Y APELLIDOS']}`
    );
    setCrudInitialRow({
      ...row,
      ...(resolvedHc ? { _workerId: resolvedHc } : {}),
    });
    setCrudModalOpen(true);
  };

  const handleSaveCrud = async (savedRow: Dm18Row) => {
    if (!savedRow['NOMBRES Y APELLIDOS']?.trim()) {
      onNotify?.('Ingresa el nombre y apellido del trabajador.', 'error');
      return;
    }
    setSavingCrud(true);
    try {
      const cleanCed = normalizeCedulaInput(savedRow._workerId || '');
      const matchedWorker =
        (cleanCed
          ? workers.find((w) => normalizeCedulaInput(w.workerId) === cleanCed)
          : undefined) ||
        workersByNameMap.get(normalizeDm18NameKey(savedRow['NOMBRES Y APELLIDOS']));

      if (matchedWorker && onUpdateWorker) {
        const updatedWorker = buildWorkerUpdateFromDm18Row(
          savedRow,
          matchedWorker
        );
        await onUpdateWorker(updatedWorker, { replaceHistoryOnly: true });
        onAuditLog?.(
          'Historia Clínica (PECS-SSA-DM-18)',
          crudEditingRowUid ? 'update' : 'create',
          `${crudEditingRowUid ? 'Actualizó' : 'Registró'} examen PECS-SSA-DM-18 de ${matchedWorker.workerName}`
        );
        onNotify?.(
          `Examen PECS-SSA-DM-18 guardado y sincronizado en la Historia Clínica de ${matchedWorker.workerName}.`,
          'success'
        );
      } else {
        const nextStandalone = { ...standaloneRows };
        const cleanRow = autoCalcDm18Record(savedRow);
        if (crudEditingRowUid) {
          if (crudTargetList === 'RETIRADOS') {
            nextStandalone.retirados = nextStandalone.retirados.map((r) =>
              r._rowUid === crudEditingRowUid ? cleanRow : r
            );
          } else {
            nextStandalone.activos = nextStandalone.activos.map((r) =>
              r._rowUid === crudEditingRowUid ? cleanRow : r
            );
          }
        } else {
          nextStandalone.activos = [...nextStandalone.activos, cleanRow];
        }
        persistStandalone(nextStandalone.activos, nextStandalone.retirados);
        onAuditLog?.(
          'Historia Clínica (PECS-SSA-DM-18)',
          crudEditingRowUid ? 'update' : 'create',
          `${crudEditingRowUid ? 'Actualizó' : 'Registró'} examen DM-18 independiente de ${cleanRow['NOMBRES Y APELLIDOS'] || 'Paciente'}`
        );
        onNotify?.('Registro guardado en la matriz PECS-SSA-DM-18.', 'success');
      }
      setCrudModalOpen(false);
    } finally {
      setSavingCrud(false);
    }
  };

  const handleConfirmRetire = async () => {
    if (!retireRow) return;
    const matchedWorker =
      (retireRow._workerId
        ? workers.find((w) => w.workerId === retireRow._workerId)
        : undefined) ||
      workersByNameMap.get(normalizeDm18NameKey(retireRow['NOMBRES Y APELLIDOS']));

    const retiredCopy: Dm18Row = {
      ...retireRow,
      'TIPO DE EXÁMEN': 'RETIRO',
      _fechaRetiro: retireDate || new Date().toISOString().slice(0, 10),
    };

    if (matchedWorker && onUpdateWorker) {
      const updated = buildWorkerUpdateFromDm18Row(
        retiredCopy,
        matchedWorker,
        'Retirado',
        retiredCopy._fechaRetiro
      );
      await onUpdateWorker(updated, { replaceHistoryOnly: true });
      onAuditLog?.(
        'Historia Clínica (PECS-SSA-DM-18)',
        'update',
        `Movió a Retirados (${retiredCopy._fechaRetiro}) a ${matchedWorker.workerName}`
      );
    } else {
      persistStandalone(
        standaloneRows.activos.filter((r) => r._rowUid !== retireRow._rowUid),
        [...standaloneRows.retirados, retiredCopy]
      );
      onAuditLog?.(
        'Historia Clínica (PECS-SSA-DM-18)',
        'update',
        `Movió a Retirados (${retiredCopy._fechaRetiro}) registro DM-18 de ${retireRow['NOMBRES Y APELLIDOS'] || 'Paciente'}`
      );
    }
    setRetireRow(null);
    onNotify?.('Trabajador movido a Retirados.', 'info');
  };

  const handleReactivateWorker = async (row: Dm18Row) => {
    const matchedWorker =
      (row._workerId
        ? workers.find((w) => w.workerId === row._workerId)
        : undefined) ||
      workersByNameMap.get(normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']));

    if (matchedWorker && onUpdateWorker) {
      const updated = buildWorkerUpdateFromDm18Row(row, matchedWorker, 'Activo');
      await onUpdateWorker(updated, { replaceHistoryOnly: true });
      onAuditLog?.(
        'Historia Clínica (PECS-SSA-DM-18)',
        'update',
        `Reactivó trabajador en nómina: ${matchedWorker.workerName}`
      );
    } else {
      const cleanCopy: Dm18Row = { ...row };
      delete cleanCopy._fechaRetiro;
      persistStandalone(
        [...standaloneRows.activos, cleanCopy],
        standaloneRows.retirados.filter((r) => r._rowUid !== row._rowUid)
      );
      onAuditLog?.(
        'Historia Clínica (PECS-SSA-DM-18)',
        'update',
        `Reactivó registro DM-18 de ${row['NOMBRES Y APELLIDOS'] || 'Paciente'}`
      );
    }
    onNotify?.('Trabajador reactivado en nómina.', 'success');
  };

  const handleDeleteRow = (row: Dm18Row, listType: 'ACTIVOS' | 'RETIRADOS') => {
    const runDelete = async () => {
      const matchedWorker =
        (row._workerId
          ? workers.find((w) => w.workerId === row._workerId)
          : undefined) ||
        workersByNameMap.get(normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']));

      if (matchedWorker && row._emoId && onUpdateWorker) {
        const nextEmos = (matchedWorker.emoRecords || []).filter(
          (e) => e.id !== row._emoId
        );
        await onUpdateWorker(
          {
            ...matchedWorker,
            emoRecords: nextEmos,
            updatedAt: new Date().toISOString(),
          },
          { replaceHistoryOnly: true }
        );
        onAuditLog?.(
          'Historia Clínica (PECS-SSA-DM-18)',
          'delete',
          `Eliminó registro EMO de ${matchedWorker.workerName}`
        );
      } else {
        if (listType === 'RETIRADOS') {
          persistStandalone(
            standaloneRows.activos,
            standaloneRows.retirados.filter((r) => r._rowUid !== row._rowUid)
          );
        } else {
          persistStandalone(
            standaloneRows.activos.filter((r) => r._rowUid !== row._rowUid),
            standaloneRows.retirados
          );
        }
        onAuditLog?.(
          'Historia Clínica (PECS-SSA-DM-18)',
          'delete',
          `Eliminó registro DM-18 independiente de ${row['NOMBRES Y APELLIDOS'] || 'Paciente'}`
        );
      }
      onNotify?.('Registro de examen eliminado.', 'info');
    };

    if (onRequestConfirm) {
      onRequestConfirm(
        'Eliminar registro PECS-SSA-DM-18',
        `¿Deseas eliminar el registro de examen ocupacional de ${row['NOMBRES Y APELLIDOS']}?`,
        () => {
          void runDelete();
        },
        'Sí, eliminar'
      );
    } else {
      void runDelete();
    }
  };

  const handleExcelFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setImportingExcel(true);
    try {
      const parsed = await parseDm18ExcelFile(file);
      setTemplateBase64(parsed.base64);
      setTemplateFileName(parsed.fileName);
      setTemplateSheetNames(parsed.sheetNames);
      setOtherSheetsData(parsed.otherSheets);
      const otherNames = Object.keys(parsed.otherSheets);
      setSelectedOtherSheet(otherNames[0] || '');

      await saveDm18TemplateBinary(
        parsed.fileName,
        parsed.base64,
        parsed.sheetNames
      );

      // Sincronizar con trabajadores existentes en Historia Clínica + guardar filas extra
      let syncedCount = 0;
      const unmatchedActivos: Dm18Row[] = [];
      const unmatchedRetirados: Dm18Row[] = [];

      for (const row of parsed.activos) {
        const key = normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']);
        const matched = workersByNameMap.get(key);
        if (matched && onUpdateWorker) {
          const updated = buildWorkerUpdateFromDm18Row(row, matched);
          await onUpdateWorker(updated, { replaceHistoryOnly: true });
          syncedCount += 1;
        } else {
          unmatchedActivos.push(row);
        }
      }

      for (const row of parsed.retirados) {
        const key = normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']);
        const matched = workersByNameMap.get(key);
        if (matched && onUpdateWorker) {
          const updated = buildWorkerUpdateFromDm18Row(
            row,
            matched,
            'Retirado',
            row._fechaRetiro
          );
          await onUpdateWorker(updated, { replaceHistoryOnly: true });
          syncedCount += 1;
        } else {
          unmatchedRetirados.push(row);
        }
      }

      persistStandalone(unmatchedActivos, unmatchedRetirados);
      onAuditLog?.(
        'Historia Clínica (PECS-SSA-DM-18)',
        'create',
        `Importó plantilla ${parsed.fileName}: ${parsed.activos.length} activos, ${parsed.retirados.length} retirados (${syncedCount} vinculados a Historia Clínica)`
      );
      onNotify?.(
        `Excel cargado: ${parsed.activos.length} activos y ${parsed.retirados.length} retirados (${syncedCount} sincronizados con Historia Clínica).`,
        'success'
      );
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo leer el archivo Excel seleccionado.', 'error');
    } finally {
      setImportingExcel(false);
    }
  };

  const handleCopyTsv = async () => {
    const text = buildDm18TsvText(filteredList);
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(
        `Copiadas ${filteredList.length} filas en formato TSV (56 columnas).`,
        'success'
      );
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        onNotify?.(
          `Copiadas ${filteredList.length} filas en formato TSV (56 columnas).`,
          'success'
        );
      } catch {
        onNotify?.('No se pudo copiar al portapapeles.', 'error');
      }
      ta.remove();
    }
  };

  const handleExportXlsx = async () => {
    setExportingExcel(true);
    try {
      await exportDm18ToExcel(activos, retirados, templateBase64);
      onNotify?.('Archivo .xlsx PECS-SSA-DM-18 exportado correctamente.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('Error al exportar el archivo Excel.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    try {
      await exportDm18ToPdf(activos, retirados);
      onNotify?.('Reporte ejecutivo PDF generado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo generar el reporte PDF.', 'error');
    }
  };

  const handleExportJson = () => {
    const payload = {
      activos,
      retirados,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Respaldo_PECS_SSA_DM_18_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Respaldo .json descargado.', 'success');
  };

  const handleImportJson = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}')) as {
          activos?: Dm18Row[];
          retirados?: Dm18Row[];
        };
        const incomingActivos = Array.isArray(parsed.activos) ? parsed.activos : [];
        const incomingRetirados = Array.isArray(parsed.retirados)
          ? parsed.retirados
          : [];
        const extraActivos: Dm18Row[] = [];
        const extraRetirados: Dm18Row[] = [];
        let synced = 0;

        for (const r of incomingActivos) {
          const clean = createEmptyDm18Row(r);
          const matched = workersByNameMap.get(
            normalizeDm18NameKey(clean['NOMBRES Y APELLIDOS'])
          );
          if (matched && onUpdateWorker) {
            await onUpdateWorker(buildWorkerUpdateFromDm18Row(clean, matched), {
              replaceHistoryOnly: true,
            });
            synced += 1;
          } else {
            extraActivos.push(clean);
          }
        }
        for (const r of incomingRetirados) {
          const clean = createEmptyDm18Row(r);
          const matched = workersByNameMap.get(
            normalizeDm18NameKey(clean['NOMBRES Y APELLIDOS'])
          );
          if (matched && onUpdateWorker) {
            await onUpdateWorker(
              buildWorkerUpdateFromDm18Row(clean, matched, 'Retirado', clean._fechaRetiro),
              { replaceHistoryOnly: true }
            );
            synced += 1;
          } else {
            extraRetirados.push(clean);
          }
        }
        persistStandalone(extraActivos, extraRetirados);
        onNotify?.(
          `Respaldo JSON restaurado (${synced} vinculados a Historia Clínica).`,
          'success'
        );
      } catch {
        onNotify?.('El archivo JSON seleccionado no es válido.', 'error');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      {/* Encabezado PECS-SSA-DM-18 integrado a Historia Clínica */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center shadow-sm shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                <EditableText id="dm18.title" defaultText="PECS-SSA-DM-18" />{' '}
                <EditableText
                  id="dm18.subtitle"
                  defaultText="| Exámenes Ocupacionales (56 Columnas)"
                  className="text-emerald-600 dark:text-emerald-400 font-semibold"
                />
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                <span className="font-semibold">PECKSAMBIENTE S.A.</span>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded font-semibold ${
                    templateFileName
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {templateFileName
                    ? `Plantilla: ${templateFileName}`
                    : 'Conectado a nómina e Historia Clínica'}
                </span>
              </div>
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Registro EMO</span>
            </button>
          )}
        </div>

        {/* Sub-navegación de pestañas PECS-SSA-DM-18 */}
        <div className="px-4 sm:px-5 flex items-center gap-1 overflow-x-auto border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
          {(
            [
              { id: 'dashboard', label: 'Dashboard / KPIs', icon: LayoutDashboard },
              { id: 'matrix', label: 'Matriz Excel (56 Columnas)', icon: Table2 },
              { id: 'stats', label: 'Estadísticas (Gráficos)', icon: BarChart3 },
              { id: 'data', label: 'Datos / Plantilla & Exportar', icon: FolderOpen },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`px-3 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: DASHBOARD / KPIs */}
      {subTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-[11px] font-bold uppercase tracking-wide">
                <span>Total Activos</span>
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {kpis.totalActivos}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Personal vigente en nómina
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-emerald-200 dark:border-emerald-900/50 shadow-sm">
              <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-[11px] font-bold uppercase tracking-wide">
                <span>Exámenes Vigentes</span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {kpis.vig}
              </div>
              <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                {kpis.pct}% cumplimiento evaluado
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-amber-200 dark:border-amber-900/50 shadow-sm">
              <div className="flex items-center justify-between text-amber-700 dark:text-amber-400 text-[11px] font-bold uppercase tracking-wide">
                <span>Próximos (≤30 días)</span>
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {kpis.prox}
              </div>
              <div className="text-[11px] text-amber-700/80 dark:text-amber-400/80 mt-0.5">
                Alerta preventiva
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-rose-200 dark:border-rose-900/50 shadow-sm">
              <div className="flex items-center justify-between text-rose-700 dark:text-rose-400 text-[11px] font-bold uppercase tracking-wide">
                <span>Vencidos</span>
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                {kpis.venc}
              </div>
              <div className="text-[11px] text-rose-700/80 dark:text-rose-400/80 mt-0.5">
                Requieren reprogramación
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-[11px] font-bold uppercase tracking-wide">
                <span>Retirados</span>
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-700 dark:text-slate-300 tabular-nums">
                {kpis.totalRetirados}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Hoja RETIRADOS 2026
              </div>
            </div>
          </div>

          {/* Barra de Filtros */}
          <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center gap-2.5">
            <div className="flex-1 min-w-[200px] relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Buscar por nombre, ocupación o área..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <select
              value={filterViewStatus}
              onChange={(e) =>
                setFilterViewStatus(e.target.value as 'ACTIVOS' | 'RETIRADOS')
              }
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
            >
              <option value="ACTIVOS">Hoja: Activos (Ingreso y Periódicos)</option>
              <option value="RETIRADOS">Hoja: Retirados 2026</option>
            </select>

            <select
              value={filterVigencia}
              onChange={(e) => setFilterVigencia(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
            >
              <option value="">Vigencia: Todas</option>
              <option value="VIGENTE">Vigente (Verde)</option>
              <option value="PROXIMO">Próximo a vencer (Ámbar)</option>
              <option value="VENCIDO">Vencido (Rojo)</option>
              <option value="SIN_FECHA">Sin fecha EMO</option>
            </select>

            <select
              value={filterTipo}
              onChange={(e) => setFilterTipo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
            >
              <option value="">Tipo Examen: Todos</option>
              <option value="PREOCUPACIONAL">PREOCUPACIONAL</option>
              <option value="PERIÓDICO">PERIÓDICO</option>
              <option value="RETIRO">RETIRO</option>
              <option value="REINTEGRO">REINTEGRO</option>
              <option value="ESPECIAL">ESPECIAL</option>
            </select>

            <select
              value={filterSexo}
              onChange={(e) => setFilterSexo(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
            >
              <option value="">Sexo: Todos</option>
              <option value="MASCULINO">Masculino</option>
              <option value="FEMENINO">Femenino</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setFilterSearch('');
                setFilterVigencia('');
                setFilterTipo('');
                setFilterSexo('');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
            >
              Limpiar
            </button>
          </div>

          {/* Tabla Resumen Operativa */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Resumen de Trabajadores ({filteredList.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2 no-print">
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold"
                  title="Filas por página"
                >
                  <option value={25}>25 / pág.</option>
                  <option value={50}>50 / pág.</option>
                  <option value={100}>100 / pág.</option>
                  <option value={0}>Todos</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleCopyTsv()}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1"
                >
                  <ClipboardCopy className="w-3 h-3" />
                  <span>Copiar TSV (56 col)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportXlsx()}
                  disabled={exportingExcel}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-bold transition cursor-pointer inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>{exportingExcel ? 'Exportando...' : 'Exportar .xlsx'}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2.5 px-3">N°</th>
                    <th className="py-2.5 px-3">Trabajador</th>
                    <th className="py-2.5 px-3">Ocupación / Área</th>
                    <th className="py-2.5 px-3">Tipo Examen</th>
                    <th className="py-2.5 px-3">Fecha Realizada</th>
                    <th className="py-2.5 px-3">Vencimiento (+12m)</th>
                    <th className="py-2.5 px-3">Vigencia</th>
                    <th className="py-2.5 px-3">IMC / Nutrición</th>
                    <th className="py-2.5 px-3 text-right no-print">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedList.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-8 text-center text-slate-400 dark:text-slate-500"
                      >
                        No hay registros que coincidan con los filtros.
                      </td>
                    </tr>
                  ) : (
                    pagedList.map((r) => {
                      const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
                      const nut = r['VALORACIÓN NUTRICIONAL'] || '-';
                      const nutBad = /OBESIDAD|SOBREPESO|BAJO/.test(nut);
                      const matchedWorker =
                        (r._workerId
                          ? workers.find((w) => w.workerId === r._workerId)
                          : undefined) ||
                        workersByNameMap.get(
                          normalizeDm18NameKey(r['NOMBRES Y APELLIDOS'])
                        );
                      return (
                        <tr
                          key={r._rowUid}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                        >
                          <td className="py-2.5 px-3 font-bold text-slate-500 tabular-nums">
                            {r['N°']}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                            {r['NOMBRES Y APELLIDOS'] || '-'}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {r['OCUPACIÓN'] || '-'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {r['AREA DE TRABAJO'] || ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                              {r['TIPO DE EXÁMEN'] || '—'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                            {r['FECHA REALIZADA'] || '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-semibold tabular-nums">
                            {vig.vence || '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${vig.badgeClass}`}
                            >
                              {vig.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="font-bold tabular-nums">
                              {r['IMC'] || '—'}
                            </span>
                            <span
                              className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                nut === '-'
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                  : nutBad
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                              }`}
                            >
                              {nut}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap no-print space-x-1">
                            {matchedWorker && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenWorkerHistory(matchedWorker.workerId)
                                }
                                className="px-2 py-1 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold hover:bg-indigo-200 dark:hover:bg-indigo-900/70 transition cursor-pointer"
                                title="Abrir Historia Clínica del trabajador"
                              >
                                Ficha
                              </button>
                            )}
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(r, filterViewStatus)}
                                  className="px-2 py-1 rounded bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 text-[10px] font-bold hover:bg-sky-200 transition cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>Editar</span>
                                </button>
                                {filterViewStatus === 'ACTIVOS' ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRetireRow(r);
                                      setRetireDate(
                                        new Date().toISOString().slice(0, 10)
                                      );
                                    }}
                                    className="px-2 py-1 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold hover:bg-amber-200 transition cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <UserMinus className="w-3 h-3" />
                                    <span>Retirar</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleReactivateWorker(r)}
                                    className="px-2 py-1 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold hover:bg-emerald-200 transition cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <UserCheck className="w-3 h-3" />
                                    <span>Reactivar</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteRow(r, filterViewStatus)
                                  }
                                  className="px-2 py-1 rounded bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 text-[10px] font-bold hover:bg-rose-200 transition cursor-pointer"
                                  title="Eliminar registro"
                                >
                                  <Trash2 className="w-3 h-3 inline" />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {pageSize > 0 && totalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  Página {currentPage} de {totalPages} ({filteredList.length} registros)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MATRIZ EXCEL (56 COLUMNAS A-BD) */}
      {subTab === 'matrix' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                Vista Fiel al Excel:{' '}
                <span className="text-emerald-600 dark:text-emerald-400">
                  INGRESO Y PERIÓDICOS 2025-2026 / RETIRADOS 2026
                </span>{' '}
                (Columnas A–BD)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Cabeceras agrupadas (Fila 7) y columnas (Fila 8) fijas con scroll horizontal. Estados clínicos alterados resaltados automáticamente.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                <option value={25}>25 filas</option>
                <option value={50}>50 filas</option>
                <option value={100}>100 filas</option>
                <option value={0}>Todas ({filteredList.length})</option>
              </select>
              <button
                type="button"
                onClick={() => void handleCopyTsv()}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Copiar TSV (A–BD)
              </button>
              <button
                type="button"
                onClick={() => void handleExportXlsx()}
                disabled={exportingExcel}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                {exportingExcel ? 'Descargando...' : 'Descargar .xlsx'}
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="dm18-excel-table-wrap">
              <table className="dm18-excel-table w-max min-w-full border-collapse text-[11px]">
                <thead>
                  <tr className="dm18-group-row">
                    {DM18_COLUMN_GROUPS.map((g) => (
                      <th
                        key={g.id}
                        colSpan={g.end - g.start + 1}
                        className={`${g.headerBgClass} px-2 py-1.5 text-center font-bold border border-white/20 text-[10px] tracking-wide whitespace-nowrap`}
                      >
                        {g.title}
                      </th>
                    ))}
                  </tr>
                  <tr className="dm18-col-row bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                    {DM18_COLUMNS.map((col, idx) => {
                      const stickyClass =
                        idx === 0
                          ? 'dm18-sticky-col-1 bg-slate-200 dark:bg-slate-800 min-w-[48px]'
                          : idx === 1
                            ? 'dm18-sticky-col-2 bg-slate-200 dark:bg-slate-800 min-w-[210px]'
                            : '';
                      return (
                        <th
                          key={col}
                          className={`${stickyClass} px-2 py-2 border border-slate-300 dark:border-slate-700 text-left font-bold whitespace-nowrap`}
                        >
                          {col}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pagedList.length === 0 ? (
                    <tr>
                      <td
                        colSpan={56}
                        className="py-8 text-center text-slate-400 dark:text-slate-500"
                      >
                        Sin datos para mostrar.
                      </td>
                    </tr>
                  ) : (
                    pagedList.map((r) => {
                      const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
                      return (
                        <tr
                          key={r._rowUid}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        >
                          {DM18_COLUMNS.map((col, i) => {
                            const val = r[col] ?? '';
                            let cellClass =
                              'px-2 py-1.5 border border-slate-200 dark:border-slate-800 whitespace-nowrap';
                            if (i === 0) {
                              cellClass +=
                                ' dm18-sticky-col-1 bg-white dark:bg-slate-900 font-bold text-center tabular-nums';
                            } else if (i === 1) {
                              cellClass +=
                                ' dm18-sticky-col-2 bg-white dark:bg-slate-900 font-bold';
                            }
                            if (col === 'FECHA REALIZADA') {
                              if (vig.status === 'VENCIDO') {
                                cellClass +=
                                  ' bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200 font-bold';
                              } else if (vig.status === 'PROXIMO') {
                                cellClass +=
                                  ' bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-bold';
                              } else if (vig.status === 'VIGENTE') {
                                cellClass +=
                                  ' bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 font-bold';
                              }
                            }
                            if (col.startsWith('ESTD') || col === 'ESTADO HGB') {
                              const up = val.toUpperCase();
                              if (/ALTO|ELEVADO|BAJO/.test(up)) {
                                cellClass +=
                                  ' bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 font-bold';
                              } else if (up === 'NORMAL') {
                                cellClass +=
                                  ' text-emerald-700 dark:text-emerald-400 font-semibold';
                              }
                            }
                            if (
                              col === 'VALORACIÓN NUTRICIONAL' &&
                              /OBESIDAD|SOBREPESO/.test(val.toUpperCase())
                            ) {
                              cellClass +=
                                ' bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 font-semibold';
                            }
                            return (
                              <td key={col} className={cellClass}>
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {pageSize > 0 && totalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  Página {currentPage} de {totalPages} ({filteredList.length} filas)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ESTADÍSTICAS COMPLETAS PECS-SSA-DM-18 (56 COLUMNAS / 7 GRUPOS) */}
      {subTab === 'stats' && (
        <div className="space-y-4">
          {/* Sub-vistas estadísticas dentro de DM-18 */}
          <div className="bg-white dark:bg-slate-900 rounded-xl p-2 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                {
                  id: 'general' as const,
                  label: 'General DM-18',
                  icon: <BarChart3 className="w-3.5 h-3.5" />,
                },
                {
                  id: 'companies' as const,
                  label: 'Por Empresa y sus Áreas',
                  icon: <Building2 className="w-3.5 h-3.5" />,
                },
                {
                  id: 'individual' as const,
                  label: 'Individual (Exámenes DM-18)',
                  icon: <UserCheck className="w-3.5 h-3.5" />,
                },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setStatsViewMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer ${
                    statsViewMode === m.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            {statsViewMode !== 'individual' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: `Todos (${activos.length + retirados.length})` },
                    { id: 'ACTIVOS', label: `Activos (${activos.length})` },
                    { id: 'RETIRADOS', label: `Retirados (${retirados.length})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatsScope(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      statsScope === opt.id
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {statsViewMode === 'companies' && (
            <Dm18CompanyAreasStatsPanel
              rows={statsScopedRows}
              workers={workers}
              companyAreas={companyAreas}
              isDark={isDarkTheme}
              onFilterInGeneral={(comp, area) => {
                setStatsCompanyFilter(comp);
                setStatsAreaFilter(area);
                setStatsViewMode('general');
              }}
              onInspectWorker={(workerKey) => {
                setIndividualInitialKey(workerKey);
                setStatsViewMode('individual');
              }}
              onNotify={onNotify}
            />
          )}

          {statsViewMode === 'individual' && (
            <Dm18IndividualStatsPanel
              workers={workers}
              standaloneRows={standaloneRows}
              isDark={isDarkTheme}
              initialPatientKey={individualInitialKey}
              onNotify={onNotify}
            />
          )}

          {statsViewMode === 'general' && (
            <>
          {/* Filtros de Empresa / Área + exportación PDF estadística DM-18 */}
          <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                Filtros DM-18:
              </span>

              <select
                value={statsCompanyFilter}
                onChange={(e) => {
                  setStatsCompanyFilter(e.target.value);
                  setStatsAreaFilter('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="">Empresa: Todas ({statsCompanyOptions.length})</option>
                {statsCompanyOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={statsAreaFilter}
                onChange={(e) => setStatsAreaFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="">Área de Trabajo: Todas ({statsAvailableAreas.length})</option>
                {statsAvailableAreas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>

              {(statsCompanyFilter || statsAreaFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatsCompanyFilter('');
                    setStatsAreaFilter('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Limpiar</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                const scopeLabel =
                  statsScope === 'ALL'
                    ? 'Activos + Retirados'
                    : statsScope === 'ACTIVOS'
                      ? 'Activos'
                      : 'Retirados';
                const extraParts = [scopeLabel];
                if (statsCompanyFilter) extraParts.push(statsCompanyFilter);
                if (statsAreaFilter) extraParts.push(statsAreaFilter);
                void exportDm18FullStatsPdf(fullStats, extraParts.join(' · '));
                onNotify?.('PDF estadístico completo de PECS-SSA-DM-18 generado.', 'success');
              }}
              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Exportar PDF Estadística DM-18</span>
            </button>
          </div>

          {(statsCompanyFilter || statsAreaFilter) && (
            <ScopedWorkersMiniList
              title={`Trabajadores en ${
                [statsCompanyFilter, statsAreaFilter ? `Área: ${statsAreaFilter}` : '']
                  .filter(Boolean)
                  .join(' · ')
              }`}
              subtitle="Primeros 5 trabajadores del filtro seleccionado. Busca por nombre o cédula."
              workers={generalScopedWorkers}
              accent="emerald"
              actionLabel="Ver EMO"
              onSelectWorker={(w) => {
                setIndividualInitialKey(w.key);
                setStatsViewMode('individual');
              }}
            />
          )}

          {/* KPIs Generales de todo el apartado PECS-SSA-DM-18 */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                Total Registros
              </div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {fullStats.total}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {fullStats.activosCount} activos · {fullStats.retiradosCount} ret.
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-emerald-200 dark:border-emerald-900/50 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                Cumplimiento EMO
              </div>
              <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {fullStats.compliancePct}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {fullStats.vigentes} vig · {fullStats.proximos} próx · {fullStats.vencidos} venc
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-sky-200 dark:border-sky-900/50 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-sky-700 dark:text-sky-400">
                Edad &amp; Sexo
              </div>
              <div className="text-2xl font-extrabold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5">
                {fullStats.avgAge !== null ? `${fullStats.avgAge.toFixed(1)}a` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                M: {fullStats.sexCounts.M} · F: {fullStats.sexCounts.F}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-amber-200 dark:border-amber-900/50 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-400">
                IMC Promedio
              </div>
              <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                {fullStats.avgImc !== null ? fullStats.avgImc.toFixed(1) : '—'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Peso: {fullStats.avgPeso ?? '—'} kg · Talla: {fullStats.avgTalla ?? '—'} m
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-rose-200 dark:border-rose-900/50 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-rose-700 dark:text-rose-400">
                Cintura / Talla ≥ 0.50
              </div>
              <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
                {fullStats.cardioRisk.alert + fullStats.cardioRisk.high}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Alerta: {fullStats.cardioRisk.alert} · Alto: {fullStats.cardioRisk.high}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-indigo-200 dark:border-indigo-900/50 shadow-sm">
              <div className="text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
                Diagnósticos &amp; Rec.
              </div>
              <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
                {fullStats.withDiagnosisCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {fullStats.withRecommendationsCount} con recomendaciones
              </div>
            </div>
          </div>

          {/* Gráficos principales (6 gráficos Chart.js) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                1. Cumplimiento / Vigencia de Exámenes
              </h3>
              <div className="h-64 flex items-center justify-center">
                <canvas ref={chartVigenciaRef} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                2. Distribución por Tipo de Examen
              </h3>
              <div className="h-64">
                <canvas ref={chartTipoRef} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                3. Grupo de Edad y Sexo (Apilado)
              </h3>
              <div className="h-64">
                <canvas ref={chartEdadSexoRef} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                4. Valoración Nutricional (IMC)
              </h3>
              <div className="h-64">
                <canvas ref={chartNutricionRef} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                5. Química Sanguínea: Normal vs Alterado
              </h3>
              <div className="h-72">
                <canvas ref={chartQuimicaRef} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
                6. Exámenes Especiales: Normal vs Hallazgo
              </h3>
              <div className="h-72">
                <canvas ref={chartEspecialesRef} />
              </div>
            </div>
          </div>

          {/* Bloque A: Hábitos, Alergias & Biometría Hemática */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Información General · Hábitos, Alergias y Aptitud
              </h3>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Alergias</div>
                  <div className="text-lg font-extrabold text-rose-600 dark:text-rose-400">
                    {fullStats.allergiesReported}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    No refiere: {fullStats.allergiesNone}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Tabaco</div>
                  <div className="text-lg font-extrabold text-amber-600 dark:text-amber-400">
                    {fullStats.tobaccoYes}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    No fuma: {fullStats.tobaccoNo} · S/D: {fullStats.tobaccoMissing}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Alcohol</div>
                  <div className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
                    {fullStats.alcoholYes}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    No consume: {fullStats.alcoholNo} · S/D: {fullStats.alcoholMissing}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-2">
                  Aptitud Ocupacional Registrada
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {Object.entries(fullStats.aptitudeCounts).map(([apt, count]) => (
                    <span
                      key={apt}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200"
                    >
                      {apt}: <strong className="text-emerald-600 dark:text-emerald-400">{count}</strong>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-sky-700 dark:text-sky-400">
                Biometría Hemática &amp; Grupo Sanguíneo
              </h3>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800">
                  <div className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
                    Hemoglobina (HGB)
                  </div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {fullStats.hgb.avg !== null ? `${fullStats.hgb.avg} g/dL` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    Norm: {fullStats.hgb.normal} · Bajo: {fullStats.hgb.low} · Alto: {fullStats.hgb.high}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Hematocrito (HTO)</div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {fullStats.hto.avg !== null ? `${fullStats.hto.avg}%` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">Evaluados: {fullStats.hto.count}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Plaquetas</div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {fullStats.plaquetas.avg !== null ? fullStats.plaquetas.avg : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Evaluados: {fullStats.plaquetas.count}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-2">
                  Distribución por Grupo Sanguíneo
                </div>
                {fullStats.bloodTypes.length === 0 ? (
                  <span className="text-[11px] text-slate-400">Sin grupos sanguíneos registrados.</span>
                ) : (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {fullStats.bloodTypes.map((bt) => (
                      <span
                        key={bt.type}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 font-bold text-rose-700 dark:text-rose-300"
                      >
                        {bt.type}: {bt.count}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bloque B: Química Sanguínea Detallada (10 analitos) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-indigo-700 dark:text-indigo-400">
                Química Sanguínea Completa (10 Analitos PECS-SSA-DM-18)
              </h3>
              <span className="text-[11px] text-slate-500">
                Valores promedio, rangos y % de alteración
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-3">Analito</th>
                    <th className="py-2 px-3 text-center">Evaluados</th>
                    <th className="py-2 px-3 text-center">Normal</th>
                    <th className="py-2 px-3 text-center">Alto / Elevado</th>
                    <th className="py-2 px-3 text-center">Bajo</th>
                    <th className="py-2 px-3 text-center">Sin Dato</th>
                    <th className="py-2 px-3 text-center">Promedio</th>
                    <th className="py-2 px-3 text-center">Mín – Máx</th>
                    <th className="py-2 px-3 text-center">% Alterado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {fullStats.chemistry.map((c) => (
                    <tr key={c.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                        {c.label}
                      </td>
                      <td className="py-2 px-3 text-center tabular-nums">{c.evaluated}</td>
                      <td className="py-2 px-3 text-center font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {c.normal}
                      </td>
                      <td className="py-2 px-3 text-center font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                        {c.high}
                      </td>
                      <td className="py-2 px-3 text-center font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                        {c.low}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-400 tabular-nums">
                        {c.missing}
                      </td>
                      <td className="py-2 px-3 text-center font-semibold tabular-nums">
                        {c.avg !== null ? `${c.avg} ${c.unit}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-500 tabular-nums">
                        {c.min !== null && c.max !== null ? `${c.min} – ${c.max}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold text-[11px] tabular-nums ${
                            c.alteredPct >= 25
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : c.alteredPct > 0
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {c.alteredPct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bloque C: Laboratorio Clínico & Exámenes Especiales */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-purple-700 dark:text-purple-400">
                Laboratorio Clínico (Copro, Uro, Drogas)
              </h3>
              <div className="space-y-2.5">
                {fullStats.laboratory.map((lab) => (
                  <div
                    key={lab.key}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {lab.label}
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                        Realizados: {lab.evaluated} · Alt.: {lab.alteredPct}%
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                        Normal/Neg: {lab.normalOrNegative}
                      </span>
                      <span className="text-rose-600 dark:text-rose-400 font-bold">
                        Hallazgo/Pos: {lab.alteredOrPositive}
                      </span>
                      <span className="text-slate-500">
                        N/A o Sin dato: {lab.notApplicable + lab.missing}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                Exámenes Especiales (9 Pruebas Complementarias)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-2.5">Examen Especial</th>
                      <th className="py-2 px-2.5 text-center">Normal</th>
                      <th className="py-2 px-2.5 text-center">Hallazgo</th>
                      <th className="py-2 px-2.5 text-center">N/A · S/D</th>
                      <th className="py-2 px-2.5 text-center">% Alt.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {fullStats.specialExams.map((s) => (
                      <tr key={s.key}>
                        <td className="py-1.5 px-2.5 font-bold text-slate-800 dark:text-slate-100">
                          {s.label}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {s.normal}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                          {s.altered}
                        </td>
                        <td className="py-1.5 px-2.5 text-center text-slate-400 tabular-nums">
                          {s.notApplicable + s.missing}
                        </td>
                        <td className="py-1.5 px-2.5 text-center font-bold tabular-nums">
                          {s.alteredPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Bloque D: Desglose por Área de Trabajo & Top Diagnósticos / Ocupaciones */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  Estadística PECS-SSA-DM-18 por Área de Trabajo ({fullStats.topAreas.length})
                </h3>
              </div>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 sticky top-0 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2 px-3">Área de Trabajo</th>
                      <th className="py-2 px-3 text-center">Total</th>
                      <th className="py-2 px-3 text-center">Vigentes</th>
                      <th className="py-2 px-3 text-center">Próx.</th>
                      <th className="py-2 px-3 text-center">Venc.</th>
                      <th className="py-2 px-3 text-center">Alt. Quím.</th>
                      <th className="py-2 px-3 text-center">Alt. Esp.</th>
                      <th className="py-2 px-3 text-center">Sobrep./Obes.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {fullStats.topAreas.map((a) => (
                      <tr key={a.area} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                          {a.area}
                        </td>
                        <td className="py-2 px-3 text-center font-bold tabular-nums">{a.total}</td>
                        <td className="py-2 px-3 text-center text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                          {a.vigentes}
                        </td>
                        <td className="py-2 px-3 text-center text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                          {a.proximos}
                        </td>
                        <td className="py-2 px-3 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                          {a.vencidos}
                        </td>
                        <td className="py-2 px-3 text-center tabular-nums">{a.alteredChem}</td>
                        <td className="py-2 px-3 text-center tabular-nums">{a.alteredSpec}</td>
                        <td className="py-2 px-3 text-center tabular-nums">
                          {a.overweightOrObese}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                Top Diagnósticos &amp; Ocupaciones
              </h3>
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-500 uppercase">
                  Diagnósticos / Hallazgos Frecuentes
                </div>
                {fullStats.topDiagnoses.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Sin diagnósticos registrados.</p>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                    {fullStats.topDiagnoses.slice(0, 6).map((d) => (
                      <div
                        key={d.text}
                        className="flex items-center justify-between gap-2 text-[11px] p-1.5 rounded bg-slate-50 dark:bg-slate-800/60"
                      >
                        <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                          {d.text}
                        </span>
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                          {d.count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-500 uppercase">
                  Ocupaciones Principales
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {fullStats.topOccupations.slice(0, 6).map((o) => (
                    <div
                      key={o.name}
                      className="flex items-center justify-between gap-2 text-[11px] p-1.5 rounded bg-slate-50 dark:bg-slate-800/60"
                    >
                      <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                        {o.name}
                      </span>
                      <span className="font-extrabold text-sky-600 dark:text-sky-400 tabular-nums shrink-0">
                        {o.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: DATOS / PLANTILLA & EXPORTAR */}
      {subTab === 'data' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Carga de plantilla oficial Excel */}
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>1. Cargar Plantilla Excel Oficial (.xlsx)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sube tu archivo{' '}
                <strong>
                  PECS-SSA-DM-18. Matriz de Resultados de Exámenes Ocupacionales
                </strong>
                . Sincroniza automáticamente cada trabajador con su Historia Clínica y conserva la plantilla original al exportar.
              </p>

              <div
                onClick={() => excelInputRef.current?.click()}
                onDragOver={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setIsDraggingExcel(true);
                }}
                onDragLeave={() => setIsDraggingExcel(false)}
                onDrop={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setIsDraggingExcel(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleExcelFileUpload(file);
                }}
                className={`border-2 border-dashed rounded-xl p-6 text-center transition cursor-pointer ${
                  isDraggingExcel
                    ? 'border-emerald-500 bg-emerald-100/60 dark:bg-emerald-950/50 ring-2 ring-emerald-500/40'
                    : 'border-emerald-400/70 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                }`}
              >
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleExcelFileUpload(f);
                    e.target.value = '';
                  }}
                />
                {importingExcel ? (
                  <RefreshCw className="w-9 h-9 mx-auto text-emerald-600 dark:text-emerald-400 mb-2 animate-spin" />
                ) : (
                  <Upload className="w-9 h-9 mx-auto text-emerald-600 dark:text-emerald-400 mb-2" />
                )}
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {importingExcel
                    ? 'Procesando y sincronizando matriz Excel...'
                    : 'Arrastra tu archivo .xlsx aquí o haz clic para seleccionar'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Lee automáticamente &apos;INGRESO Y PERIÓDICOS 2025-2026&apos; y &apos;RETIRADOS 2026&apos; desde fila 9
                </p>
              </div>

              {templateFileName && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Archivo base: {templateFileName}</span>
                  </div>
                  {templateSheetNames.length > 0 && (
                    <div className="text-slate-600 dark:text-slate-300">
                      <strong>Hojas detectadas ({templateSheetNames.length}):</strong>{' '}
                      {templateSheetNames.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Exportación y Respaldos */}
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span>2. Exportación Conservando Formato y Respaldos</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleExportXlsx()}
                  disabled={exportingExcel}
                  className="p-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-left transition shadow-sm cursor-pointer"
                >
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar Excel (.xlsx)</span>
                  </div>
                  <div className="text-[10px] opacity-90 mt-0.5">
                    Inyecta en plantilla original con ExcelJS
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyTsv()}
                  className="p-3 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-left transition shadow-sm cursor-pointer"
                >
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Copiar TSV (56 Columnas)</span>
                  </div>
                  <div className="text-[10px] opacity-90 mt-0.5">
                    Listo para pegar en Excel fila 9
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  className="p-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-left transition shadow-sm cursor-pointer"
                >
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Reporte Ejecutivo PDF</span>
                  </div>
                  <div className="text-[10px] opacity-90 mt-0.5">
                    KPIs y tabla principal (jsPDF)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="p-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-left transition shadow-sm cursor-pointer"
                >
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir Vista Actual</span>
                  </div>
                  <div className="text-[10px] opacity-90 mt-0.5">
                    Formato limpio de impresión
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleExportJson}
                  className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-left transition cursor-pointer"
                >
                  <div className="text-xs font-bold">Exportar Respaldo .json</div>
                  <div className="text-[10px] text-slate-500">
                    Guarda activos y retirados
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-left transition cursor-pointer"
                >
                  <div className="text-xs font-bold">Importar Respaldo .json</div>
                  <div className="text-[10px] text-slate-500">
                    Restaura una copia previa
                  </div>
                </button>
                <input
                  ref={jsonInputRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    handleImportJson(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              {standaloneRows.activos.length + standaloneRows.retirados.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    Filas adicionales fuera de nómina:{' '}
                    {standaloneRows.activos.length + standaloneRows.retirados.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      persistStandalone([], []);
                      onNotify?.('Filas adicionales limpiadas.', 'info');
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Limpiar filas extra</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Explorador de otras hojas del Excel cargado */}
          {Object.keys(otherSheetsData).length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Otras Hojas del Excel Cargado
                </h3>
                <select
                  value={selectedOtherSheet}
                  onChange={(e) => setSelectedOtherSheet(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold outline-none"
                >
                  {Object.keys(otherSheetsData).map((sheet) => (
                    <option key={sheet} value={sheet}>
                      {sheet}
                    </option>
                  ))}
                </select>
              </div>
              <div className="max-h-72 overflow-auto border border-slate-200 dark:border-slate-700 rounded-lg">
                <table className="w-max min-w-full text-[11px] border-collapse">
                  <tbody>
                    {(otherSheetsData[selectedOtherSheet] || []).map((row, ri) => (
                      <tr
                        key={ri}
                        className={
                          ri < 2
                            ? 'bg-slate-100 dark:bg-slate-800 font-bold'
                            : 'border-t border-slate-200 dark:border-slate-700'
                        }
                      >
                        {row.slice(0, 18).map((cell, ci) => (
                          <td
                            key={ci}
                            className="px-2 py-1 border-r border-slate-200 dark:border-slate-700 whitespace-nowrap"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal CRUD de 56 Columnas */}
      <Dm18CrudModal
        open={crudModalOpen}
        title={crudModalTitle}
        initialRecord={crudInitialRow}
        workers={workers}
        historicalRows={[...activos, ...retirados]}
        saving={savingCrud}
        onClose={() => setCrudModalOpen(false)}
        onSave={handleSaveCrud}
      />

      {/* Modal Retirar Trabajador */}
      {retireRow && (
        <div
          className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 no-print"
          onClick={() => setRetireRow(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Registrar Retiro de Trabajador
            </h3>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {retireRow['NOMBRES Y APELLIDOS']}
            </p>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                Fecha de Retiro
              </label>
              <input
                type="date"
                value={retireDate}
                onChange={(e) => setRetireDate(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRetireRow(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRetire()}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
              >
                Mover a Retirados 2026
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
