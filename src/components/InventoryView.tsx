import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  History,
  MapPin,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EditableText } from './EditableText';
import { SegmentedTabs } from './SegmentedTabs';
import { BOTIQUINES_DEFAULT_ITEMS } from '../data/botiquinesLogo';
import { useProjectTitles } from '../context/ProjectTitlesContext';
import { getInventarioCodeWithRev } from '../utils/brandingConfig';
import {
  normalizeInventoryItem,
  normalizeInventoryMovement,
} from '../utils/clinicalCloudSync';
import type { InventoryPdfSection } from '../utils/pdfGenerators';
import {
  BOTIQUIN_CLASSES,
  INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  type BotiquinCatalogItem,
  type BotiquinInspection,
  type InventoryBatch,
  type InventoryItem,
  type InventoryMovement,
  type InventoryMovementType,
  type ToastItem,
  type UserAccount,
} from '../types/sso';

type InventorySubTab = 'stock' | 'movements' | 'destinations';

interface InventoryViewProps {
  items: InventoryItem[];
  movements: InventoryMovement[];
  customDestinations: string[];
  operationalAreas: string[];
  botiquinLocations: string[];
  botiquinCatalog: BotiquinCatalogItem[];
  botiquinInspections?: BotiquinInspection[];
  currentUser: UserAccount;
  canEdit: boolean;
  onSaveInventory: (
    nextItems: InventoryItem[],
    nextMovements: InventoryMovement[],
    nextDestinations: string[]
  ) => Promise<void> | void;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (message: string, type?: ToastItem['type']) => void;
}

function getTodayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function getNowHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function formatDateDMY(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function getExpiryStatus(
  expiryDate?: string,
  refDate = getTodayISO()
): 'none' | 'ok' | 'soon' | 'expired' {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return 'none';
  const exp = new Date(`${expiryDate}T00:00:00`);
  const ref = new Date(`${refDate}T00:00:00`);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(ref.getTime())) return 'none';
  const diffDays = Math.ceil((exp.getTime() - ref.getTime()) / 86400000);
  if (diffDays < 0) return 'expired';
  if (diffDays <= 45) return 'soon';
  return 'ok';
}

function sortBatchesByExpiry(batches: InventoryBatch[]): InventoryBatch[] {
  return [...batches].sort((a, b) => {
    if (a.expiryDate && b.expiryDate) return a.expiryDate.localeCompare(b.expiryDate);
    if (a.expiryDate) return -1;
    if (b.expiryDate) return 1;
    return 0;
  });
}

function getItemActiveBatches(item: InventoryItem): InventoryBatch[] {
  if (Array.isArray(item.batches) && item.batches.length > 0) {
    return sortBatchesByExpiry(item.batches.filter((b) => (Number(b.quantity) || 0) > 0));
  }
  if (item.stock > 0 && (item.lote || item.expiryDate)) {
    return [
      {
        id: `legacy_${item.id}`,
        quantity: item.stock,
        ...(item.lote ? { lote: item.lote } : {}),
        ...(item.expiryDate ? { expiryDate: item.expiryDate } : {}),
      },
    ];
  }
  return [];
}

function getItemWorstExpiryStatus(
  item: InventoryItem,
  refDate = getTodayISO()
): 'none' | 'ok' | 'soon' | 'expired' {
  const active = getItemActiveBatches(item);
  if (active.length === 0) return getExpiryStatus(item.expiryDate, refDate);
  let hasSoon = false;
  let hasOk = false;
  for (const b of active) {
    const st = getExpiryStatus(b.expiryDate, refDate);
    if (st === 'expired') return 'expired';
    if (st === 'soon') hasSoon = true;
    else if (st === 'ok') hasOk = true;
  }
  if (hasSoon) return 'soon';
  if (hasOk) return 'ok';
  return 'none';
}

function applyBatchesToItem(
  item: InventoryItem,
  rawBatches: InventoryBatch[],
  nextStock: number,
  updatedAt: string
): InventoryItem {
  const cleaned = sortBatchesByExpiry(
    rawBatches
      .map((b) => ({
        id: b.id,
        quantity: Math.max(0, Number(b.quantity) || 0),
        ...(b.lote && b.lote.trim() ? { lote: b.lote.trim() } : {}),
        ...(b.expiryDate ? { expiryDate: b.expiryDate.slice(0, 10) } : {}),
      }))
      .filter((b) => b.quantity > 0)
  );
  const nearest = cleaned[0];
  return {
    ...item,
    stock: nextStock,
    batches: cleaned.length > 0 ? cleaned : undefined,
    lote: nearest?.lote,
    expiryDate: nearest?.expiryDate,
    updatedAt,
  };
}

function normalizeDestinationSearchKey(raw?: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

interface DestinationSuggestionOption {
  value: string;
  hint?: string;
  badge?: string;
  badgeTone?: 'botiquin' | 'area' | 'history' | 'standard';
  searchText: string;
  priority: number;
}

function getDestinationBadgeClass(tone?: DestinationSuggestionOption['badgeTone']): string {
  if (tone === 'botiquin') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60';
  }
  if (tone === 'area') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300 border border-sky-200 dark:border-sky-700/60';
  }
  return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700';
}

interface InventoryDestinationInputProps {
  value: string;
  onChange: (val: string) => void;
  options: DestinationSuggestionOption[];
  placeholder?: string;
}

function InventoryDestinationInput({
  value,
  onChange,
  options,
  placeholder = '',
}: InventoryDestinationInputProps) {
  const [open, setOpen] = useState(false);
  const [filterByInput, setFilterByInput] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [dropdownStyle, setDropdownStyle] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    dropUp: boolean;
    originX: string;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const filteredOptions = useMemo(() => {
    const q = filterByInput ? normalizeDestinationSearchKey(value) : '';
    if (!q) return options.slice(0, 50);
    const terms = q.split(' ').filter(Boolean);
    const starts: DestinationSuggestionOption[] = [];
    const contains: DestinationSuggestionOption[] = [];

    options.forEach((opt) => {
      const normVal = normalizeDestinationSearchKey(opt.value);
      const normSearch = opt.searchText;
      const allTermsMatch = terms.every((t) => normSearch.includes(t));
      if (!allTermsMatch) return;
      if (normVal.startsWith(q)) {
        starts.push(opt);
      } else {
        contains.push(opt);
      }
    });

    return [...starts, ...contains].slice(0, 50);
  }, [filterByInput, value, options]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [filteredOptions.length, open]);

  const computePlacement = (clickClientX?: number) => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const dropUp = spaceBelow < 220 && spaceAbove > spaceBelow + 24;

    let originX = '50%';
    if (typeof clickClientX === 'number' && rect.width > 0) {
      const clampedX = Math.max(18, Math.min(rect.width - 18, clickClientX - rect.left));
      originX = `${Math.round(clampedX)}px`;
    }

    setDropdownStyle({
      left: rect.left,
      width: rect.width,
      dropUp,
      originX,
      ...(dropUp
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
    });
  };

  useEffect(() => {
    if (!open) return;
    const handleReposition = () => computePlacement();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  const openAtClick = (clientX?: number) => {
    computePlacement(clientX);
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
          computePlacement(e.clientX);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setFilterByInput(true);
          openAtClick();
        }}
        onFocus={() => {
          setFilterByInput(Boolean(value.trim()));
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
        className="w-full px-3 py-2 pr-8 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500 transition"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Mostrar lugares de destino y botiquines"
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

      {open && dropdownStyle && filteredOptions.length > 0 && (
        <div
          style={{
            position: 'fixed',
            top: dropdownStyle.top,
            bottom: dropdownStyle.bottom,
            left: dropdownStyle.left,
            width: dropdownStyle.width,
            transformOrigin: `${dropdownStyle.originX} ${
              dropdownStyle.dropUp ? 'bottom' : 'top'
            }`,
          }}
          className={`z-[70] bg-white dark:bg-slate-900 border border-emerald-500/40 dark:border-emerald-700/60 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 ${
            dropdownStyle.dropUp
              ? 'dm18-dropdown-enter-up'
              : 'dm18-dropdown-enter'
          }`}
        >
          <div className="px-3 py-1.5 bg-emerald-50/85 dark:bg-emerald-950/60 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2 sticky top-0 backdrop-blur-sm z-10">
            <span className="truncate">
              Botiquines y destinos registrados ({filteredOptions.length})
            </span>
            <span className="shrink-0">Clic o Enter</span>
          </div>
          {filteredOptions.map((opt, idx) => {
            const isHighlighted = idx === highlightedIdx;
            const isCurrent =
              normalizeDestinationSearchKey(value) !== '' &&
              normalizeDestinationSearchKey(value) ===
                normalizeDestinationSearchKey(opt.value);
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
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${getDestinationBadgeClass(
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

export function InventoryView({
  items,
  movements,
  customDestinations,
  operationalAreas,
  botiquinLocations,
  botiquinCatalog,
  botiquinInspections = [],
  currentUser,
  canEdit,
  onSaveInventory,
  onRequestConfirm,
  onNotify,
}: InventoryViewProps) {
  const { branding, saveBranding, isAdmin } = useProjectTitles();
  const [subTab, setSubTab] = useState<InventorySubTab>('stock');
  const [docCodeOpen, setDocCodeOpen] = useState(false);
  const [docCodeDraft, setDocCodeDraft] = useState(branding.codes.inventario);
  const [docRevDraft, setDocRevDraft] = useState(branding.codes.inventarioRev);
  const [savingDocCode, setSavingDocCode] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const currentInventoryDocCode = getInventarioCodeWithRev(branding);

  useEffect(() => {
    if (docCodeOpen) {
      setDocCodeDraft(branding.codes.inventario);
      setDocRevDraft(branding.codes.inventarioRev);
    }
  }, [docCodeOpen, branding.codes.inventario, branding.codes.inventarioRev]);

  useEffect(() => {
    if (!actionsMenuOpen && !docCodeOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
        setDocCodeOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActionsMenuOpen(false);
        setDocCodeOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [actionsMenuOpen, docCodeOpen]);

  const handleSaveInventoryDocCode = async () => {
    setSavingDocCode(true);
    try {
      await saveBranding(
        {
          ...branding,
          codes: {
            ...branding.codes,
            inventario: docCodeDraft.trim(),
            inventarioRev: docRevDraft.trim(),
          },
        },
        false
      );
      setDocCodeOpen(false);
      onNotify(
        docCodeDraft.trim() || docRevDraft.trim()
          ? 'Código documental del informe de inventario guardado.'
          : 'Código documental del informe eliminado.',
        'success'
      );
    } finally {
      setSavingDocCode(false);
    }
  };

  // Filters: Existencias
  const [stockSearch, setStockSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stockAlertFilter, setStockAlertFilter] = useState<
    'all' | 'low' | 'available' | 'expiring'
  >('all');

  // Filters: Movimientos
  const [movSearch, setMovSearch] = useState('');
  const [movTypeFilter, setMovTypeFilter] = useState<'all' | InventoryMovementType>('all');
  const [movDestFilter, setMovDestFilter] = useState<string>('ALL');
  const [movDateFrom, setMovDateFrom] = useState('');
  const [movDateTo, setMovDateTo] = useState('');

  // Filters: Destinos
  const [destSearch, setDestSearch] = useState('');

  // Modal: Nuevo / Editar Insumo
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState({
    code: '',
    name: '',
    category: 'Insumos Médicos',
    unit: 'Unidad',
    stock: '0',
    minStock: '5',
    lote: '',
    expiryDate: '',
    location: 'Dispensario Médico / Bodega SSO',
    notes: '',
  });
  const [itemBatchesDraft, setItemBatchesDraft] = useState<
    Array<{ id: string; quantity: string; lote: string; expiryDate: string }>
  >([]);

  // Modal: Registrar Entrada o Salida
  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movForm, setMovForm] = useState({
    type: 'salida' as InventoryMovementType,
    itemId: '',
    quantity: '1',
    fecha: getTodayISO(),
    hora: getNowHHMM(),
    destination: '',
    botiquinPlaca: '',
    botiquinClase: '',
    originOrSupplier: '',
    responsible: currentUser.fullName || '',
    reference: '',
    lote: '',
    expiryDate: '',
    batchId: '',
    notes: '',
  });
  const [manualPlacaMode, setManualPlacaMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const destinationSuggestions = useMemo<DestinationSuggestionOption[]>(() => {
    const map = new Map<string, DestinationSuggestionOption>();

    const upsertOption = (
      rawVal: string | undefined,
      meta: {
        hint?: string;
        badge?: string;
        badgeTone?: DestinationSuggestionOption['badgeTone'];
        extraSearch?: string[];
        priority: number;
      }
    ) => {
      const clean = String(rawVal || '').trim();
      if (!clean) return;
      const key = normalizeDestinationSearchKey(clean);
      if (!key) return;
      const extraText = (meta.extraSearch || []).filter(Boolean).join(' ');
      const searchText = normalizeDestinationSearchKey(
        `${clean} ${meta.hint || ''} ${meta.badge || ''} ${extraText}`
      );
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          value: clean,
          hint: meta.hint,
          badge: meta.badge,
          badgeTone: meta.badgeTone,
          searchText,
          priority: meta.priority,
        });
      } else {
        const mergedHint = existing.hint || meta.hint;
        const keepNewBadge = meta.priority < existing.priority;
        map.set(key, {
          value: existing.value,
          hint: mergedHint,
          badge: keepNewBadge ? meta.badge || existing.badge : existing.badge || meta.badge,
          badgeTone: keepNewBadge
            ? meta.badgeTone || existing.badgeTone
            : existing.badgeTone || meta.badgeTone,
          searchText: `${existing.searchText} ${searchText}`,
          priority: Math.min(existing.priority, meta.priority),
        });
      }
    };

    const registerBotiquinKit = (kit: {
      clasificacion?: string;
      registroPlaca?: string;
      ubicacion?: string;
      responsable?: string;
    }) => {
      const placa = String(kit.registroPlaca || '').trim();
      const ubic = String(kit.ubicacion || '').trim();
      const cls = String(kit.clasificacion || '').trim();
      const resp = String(kit.responsable || '').trim();
      const baseLabel = [placa, ubic].filter(Boolean).join(' - ');
      if (!baseLabel) return;
      const value = /^botiqu[ií]n\b/i.test(baseLabel)
        ? baseLabel
        : `Botiquín ${baseLabel}`;
      const hintParts = [
        cls || 'Botiquín registrado',
        ubic && !placa ? '' : ubic ? `Ubicación: ${ubic}` : '',
        resp ? `Resp: ${resp}` : '',
      ].filter(Boolean);

      upsertOption(value, {
        hint: hintParts.join(' · '),
        badge: 'Botiquín',
        badgeTone: 'botiquin',
        extraSearch: ['botiquin', placa, ubic, cls, resp],
        priority: 1,
      });
    };

    // 1. Botiquines registrados en catálogo e inspecciones
    botiquinCatalog.forEach(registerBotiquinKit);
    botiquinInspections.forEach(registerBotiquinKit);

    // 2. Ubicaciones de botiquines configuradas (solo si no existe un kit con placa para esa misma ubicación)
    const ubicWithKitPlate = new Set<string>();
    [...botiquinCatalog, ...botiquinInspections].forEach((kit) => {
      const ubic = String(kit.ubicacion || '').trim();
      const placa = String(kit.registroPlaca || '').trim();
      if (ubic && placa) {
        ubicWithKitPlate.add(normalizeDestinationSearchKey(ubic));
      }
    });
    botiquinLocations.forEach((loc) => {
      const locKey = normalizeDestinationSearchKey(loc);
      if (ubicWithKitPlate.has(locKey)) return;
      upsertOption(loc, {
        hint: 'Ubicación registrada de botiquines',
        badge: 'Botiquín / Ubic.',
        badgeTone: 'botiquin',
        extraSearch: ['botiquin', loc],
        priority: 2,
      });
    });

    // 3. Áreas operativas
    operationalAreas.forEach((area) => {
      upsertOption(area, {
        hint: 'Área operativa de la empresa',
        badge: 'Área',
        badgeTone: 'area',
        priority: 3,
      });
    });

    // 4. Destinos frecuentes / guardados
    upsertOption('Dispensario Médico', {
      hint: 'Atención interna de salud ocupacional',
      badge: 'Estándar',
      badgeTone: 'standard',
      priority: 4,
    });
    upsertOption('Atención Médica Ocupacional', {
      hint: 'Consumo en consultas o curaciones',
      badge: 'Estándar',
      badgeTone: 'standard',
      priority: 4,
    });
    customDestinations.forEach((dest) => {
      upsertOption(dest, {
        hint: 'Destino registrado anteriormente',
        badge: 'Frecuente',
        badgeTone: 'history',
        priority: 5,
      });
    });
    movements.forEach((m) => {
      if (m.destination) {
        upsertOption(m.destination, {
          hint: 'Usado en salidas anteriores',
          badge: 'Historial',
          badgeTone: 'history',
          priority: 5,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.value.localeCompare(b.value);
    });
  }, [
    customDestinations,
    movements,
    operationalAreas,
    botiquinLocations,
    botiquinCatalog,
    botiquinInspections,
  ]);

  const registeredKitsList = useMemo(() => {
    const map = new Map<string, { placa: string; clase: string; ubicacion: string }>();
    [...botiquinCatalog, ...botiquinInspections].forEach((kit) => {
      const placa = String(kit.registroPlaca || '').trim();
      const clase = String(kit.clasificacion || '').trim();
      const ubicacion = String(kit.ubicacion || '').trim();
      if (!placa) return;
      const key = normalizeDestinationSearchKey(placa);
      if (!key) return;
      const prev = map.get(key);
      map.set(key, {
        placa: prev?.placa || placa,
        clase: clase || prev?.clase || '',
        ubicacion: ubicacion || prev?.ubicacion || '',
      });
    });
    return Array.from(map.values()).sort((a, b) =>
      a.placa.localeCompare(b.placa, 'es', { sensitivity: 'base' })
    );
  }, [botiquinCatalog, botiquinInspections]);

  const filteredKitsBySelectedClass = useMemo(() => {
    const selectedClassNorm = normalizeDestinationSearchKey(movForm.botiquinClase);
    if (!selectedClassNorm) return registeredKitsList;
    return registeredKitsList.filter(
      (kit) => normalizeDestinationSearchKey(kit.clase) === selectedClassNorm
    );
  }, [registeredKitsList, movForm.botiquinClase]);

  const kitPlatesByLocation = useMemo(() => {
    const map = new Map<string, Set<string>>();
    [...botiquinCatalog, ...botiquinInspections].forEach((kit) => {
      const ubic = String(kit.ubicacion || '').trim();
      const placa = String(kit.registroPlaca || '').trim();
      if (!ubic || !placa) return;
      const key = normalizeDestinationSearchKey(ubic);
      if (!key) return;
      const set = map.get(key) || new Set<string>();
      set.add(placa);
      map.set(key, set);
    });
    return map;
  }, [botiquinCatalog, botiquinInspections]);

  const resolveDestinationWithKitPlate = (
    rawDestination: string | undefined,
    reference?: string,
    explicitPlaca?: string,
    explicitClase?: string
  ): string => {
    const dest = String(rawDestination || '').trim();
    const placa = String(explicitPlaca || '').trim();
    const clase = String(explicitClase || '').trim();

    let base = dest;
    if (!base && placa) {
      base = `Botiquín ${placa}`;
    }
    if (!base) return '';

    const extras: string[] = [];
    const baseNorm = normalizeDestinationSearchKey(base);

    if (placa) {
      if (!baseNorm.includes(normalizeDestinationSearchKey(placa))) {
        extras.push(`Placa: ${placa}`);
      }
    } else {
      const refMatch = String(reference || '').match(/reposici[oó]n autom[aá]tica\s*\(([^)]+)\)/i);
      if (refMatch && refMatch[1]) {
        const refKit = refMatch[1].trim();
        const refNorm = normalizeDestinationSearchKey(refKit);
        if (refNorm && !baseNorm.includes(refNorm)) {
          extras.push(`Placa: ${refKit}`);
        }
      } else {
        const strippedDest = base.replace(/^botiqu[ií]n\s*[-:·]?\s*/i, '').trim();
        const lookupKey = normalizeDestinationSearchKey(strippedDest);
        const plates = kitPlatesByLocation.get(lookupKey) || kitPlatesByLocation.get(baseNorm);
        if (plates && plates.size > 0) {
          const missingPlates = Array.from(plates).filter(
            (p) => !baseNorm.includes(normalizeDestinationSearchKey(p))
          );
          if (missingPlates.length > 0) {
            const labelPrefix = missingPlates.length === 1 ? 'Placa' : 'Placas';
            extras.push(`${labelPrefix}: ${missingPlates.join(', ')}`);
          }
        }
      }
    }

    if (clase && !baseNorm.includes(normalizeDestinationSearchKey(clase))) {
      extras.push(`Clase: ${clase}`);
    }

    return extras.length > 0 ? `${base} (${extras.join(' · ')})` : base;
  };

  const categoriesList = useMemo(() => {
    const set = new Set<string>(INVENTORY_CATEGORIES);
    items.forEach((it) => {
      if (it.category) set.add(it.category);
    });
    return Array.from(set);
  }, [items]);

  const summary = useMemo(() => {
    let totalUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let expiringCount = 0;

    items.forEach((it) => {
      totalUnits += it.stock;
      if (it.stock <= 0) outOfStockCount += 1;
      else if (it.minStock > 0 && it.stock <= it.minStock) lowStockCount += 1;
      const exp = getItemWorstExpiryStatus(it);
      if (exp === 'expired' || exp === 'soon') expiringCount += 1;
    });

    const today = getTodayISO();
    const thisMonth = today.slice(0, 7);
    let entriesMonth = 0;
    let exitsMonth = 0;
    movements.forEach((m) => {
      if ((m.fecha || '').startsWith(thisMonth)) {
        if (m.type === 'entrada') entriesMonth += m.quantity;
        else exitsMonth += m.quantity;
      }
    });

    return {
      totalItems: items.length,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      expiringCount,
      entriesMonth,
      exitsMonth,
      totalMovements: movements.length,
    };
  }, [items, movements]);

  const filteredItems = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return [...items]
      .filter((it) => {
        if (categoryFilter !== 'ALL' && it.category !== categoryFilter) {
          return false;
        }
        if (stockAlertFilter === 'low') {
          if (!(it.stock <= 0 || (it.minStock > 0 && it.stock <= it.minStock))) {
            return false;
          }
        } else if (stockAlertFilter === 'available') {
          if (it.stock <= 0) return false;
        } else if (stockAlertFilter === 'expiring') {
          const exp = getItemWorstExpiryStatus(it);
          if (exp !== 'expired' && exp !== 'soon') return false;
        }
        if (!q) return true;
        return (
          it.name.toLowerCase().includes(q) ||
          (it.code || '').toLowerCase().includes(q) ||
          it.category.toLowerCase().includes(q) ||
          (it.lote || '').toLowerCase().includes(q) ||
          (it.batches || []).some(
            (b) =>
              (b.lote || '').toLowerCase().includes(q) ||
              (b.expiryDate || '').includes(q)
          ) ||
          (it.location || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items, stockSearch, categoryFilter, stockAlertFilter]);

  const movementDestinations = useMemo(() => {
    const set = new Set<string>();
    movements.forEach((m) => {
      if (m.destination) set.add(m.destination);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [movements]);

  const filteredMovements = useMemo(() => {
    const q = movSearch.trim().toLowerCase();
    return [...movements]
      .filter((m) => {
        if (movTypeFilter !== 'all' && m.type !== movTypeFilter) return false;
        if (movDestFilter !== 'ALL' && (m.destination || '') !== movDestFilter) {
          return false;
        }
        if (movDateFrom && (m.fecha || '') < movDateFrom) return false;
        if (movDateTo && (m.fecha || '') > movDateTo) return false;
        if (!q) return true;
        return (
          m.itemName.toLowerCase().includes(q) ||
          (m.destination || '').toLowerCase().includes(q) ||
          (m.originOrSupplier || '').toLowerCase().includes(q) ||
          (m.responsible || '').toLowerCase().includes(q) ||
          (m.reference || '').toLowerCase().includes(q) ||
          (m.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        `${b.fecha}|${b.hora || ''}|${b.createdAt}`.localeCompare(
          `${a.fecha}|${a.hora || ''}|${a.createdAt}`
        )
      );
  }, [movements, movSearch, movTypeFilter, movDestFilter, movDateFrom, movDateTo]);

  const exitsByDestination = useMemo(() => {
    interface DestSummary {
      destination: string;
      dispatchCount: number;
      totalUnits: number;
      lastDate: string;
      itemsMap: Map<string, { itemName: string; unit: string; totalQty: number; lastDate: string }>;
    }
    const map = new Map<string, DestSummary>();

    movements.forEach((m) => {
      if (m.type !== 'salida') return;
      const destName =
        resolveDestinationWithKitPlate(
          m.destination,
          m.reference,
          m.botiquinPlaca,
          m.botiquinClase
        ) || 'Destino sin especificar';
      const key = destName.toUpperCase();
      const entry = map.get(key) || {
        destination: destName,
        dispatchCount: 0,
        totalUnits: 0,
        lastDate: '',
        itemsMap: new Map(),
      };
      entry.dispatchCount += 1;
      entry.totalUnits += m.quantity;
      if ((m.fecha || '') > entry.lastDate) entry.lastDate = m.fecha || '';

      const itemKey = m.itemName.toUpperCase();
      const prevItem = entry.itemsMap.get(itemKey) || {
        itemName: m.itemName,
        unit: m.unit,
        totalQty: 0,
        lastDate: '',
      };
      prevItem.totalQty += m.quantity;
      if ((m.fecha || '') > prevItem.lastDate) prevItem.lastDate = m.fecha || '';
      entry.itemsMap.set(itemKey, prevItem);
      map.set(key, entry);
    });

    const q = destSearch.trim().toLowerCase();
    return Array.from(map.values())
      .map((entry) => ({
        destination: entry.destination,
        dispatchCount: entry.dispatchCount,
        totalUnits: entry.totalUnits,
        lastDate: entry.lastDate,
        items: Array.from(entry.itemsMap.values()).sort(
          (a, b) => b.totalQty - a.totalQty
        ),
      }))
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.destination.toLowerCase().includes(q) ||
          entry.items.some((i) => i.itemName.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.totalUnits - a.totalUnits);
  }, [movements, destSearch, kitPlatesByLocation]);

  const openNewItemModal = () => {
    setEditingItemId(null);
    setItemForm({
      code: '',
      name: '',
      category: 'Insumos Médicos',
      unit: 'Unidad',
      stock: '0',
      minStock: '5',
      lote: '',
      expiryDate: '',
      location: 'Dispensario Médico / Bodega SSO',
      notes: '',
    });
    setItemBatchesDraft([]);
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: InventoryItem) => {
    setEditingItemId(item.id);
    setItemForm({
      code: item.code || '',
      name: item.name,
      category: item.category || 'Insumos Médicos',
      unit: item.unit || 'Unidad',
      stock: String(item.stock),
      minStock: String(item.minStock),
      lote: item.lote || '',
      expiryDate: item.expiryDate || '',
      location: item.location || '',
      notes: item.notes || '',
    });
    const active = getItemActiveBatches(item);
    setItemBatchesDraft(
      active.map((b) => ({
        id: b.id,
        quantity: String(b.quantity),
        lote: b.lote || '',
        expiryDate: b.expiryDate || '',
      }))
    );
    setItemModalOpen(true);
  };

  const openMovementModal = (
    type: InventoryMovementType,
    preselectedItemId?: string
  ) => {
    if (items.length === 0) {
      onNotify(
        'Primero agrega al menos un insumo al inventario para registrar entradas o salidas.',
        'info'
      );
      openNewItemModal();
      return;
    }
    const chosenId = preselectedItemId || items[0]?.id || '';
    setMovForm({
      type,
      itemId: chosenId,
      quantity: '1',
      fecha: getTodayISO(),
      hora: getNowHHMM(),
      destination: '',
      botiquinPlaca: '',
      botiquinClase: '',
      originOrSupplier: '',
      responsible: currentUser.fullName || '',
      reference: '',
      lote: '',
      expiryDate: '',
      batchId: '',
      notes: '',
    });
    setManualPlacaMode(false);
    setMovModalOpen(true);
  };

  const handleSaveItem = async () => {
    const cleanName = itemForm.name.trim();
    if (!cleanName) {
      onNotify('Ingresa el nombre del insumo.', 'error');
      return;
    }
    const parsedStock = Number(itemForm.stock);
    const parsedMin = Number(itemForm.minStock);
    if (Number.isNaN(parsedStock) || parsedStock < 0) {
      onNotify('La cantidad en stock debe ser 0 o mayor.', 'error');
      return;
    }
    if (Number.isNaN(parsedMin) || parsedMin < 0) {
      onNotify('El stock mínimo debe ser 0 o mayor.', 'error');
      return;
    }

    const duplicate = items.find(
      (it) =>
        it.id !== editingItemId &&
        it.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      onNotify(
        `Ya existe un insumo llamado "${duplicate.name}". Edítalo o registra una entrada sobre ese insumo.`,
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      let nextItems: InventoryItem[];
      let nextMovements = [...movements];

      const cleanedDraftBatches: InventoryBatch[] = sortBatchesByExpiry(
        itemBatchesDraft
          .map((b) => ({
            id: b.id || `LOT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            quantity: Math.max(0, Number(b.quantity) || 0),
            ...(b.lote.trim() ? { lote: b.lote.trim() } : {}),
            ...(b.expiryDate ? { expiryDate: b.expiryDate } : {}),
          }))
          .filter((b) => b.quantity > 0 || b.lote || b.expiryDate)
      );
      const useBatches = cleanedDraftBatches.length > 0;
      const batchesTotalQty = cleanedDraftBatches.reduce((sum, b) => sum + b.quantity, 0);
      const finalStock = useBatches ? batchesTotalQty : parsedStock;
      const nearestBatch =
        cleanedDraftBatches.find((b) => b.quantity > 0) || cleanedDraftBatches[0];
      const finalLote = useBatches ? nearestBatch?.lote : itemForm.lote.trim() || undefined;
      const finalExpiry = useBatches
        ? nearestBatch?.expiryDate
        : itemForm.expiryDate || undefined;

      if (editingItemId) {
        nextItems = items.map((it) =>
          it.id === editingItemId
            ? {
                ...it,
                ...(itemForm.code.trim() ? { code: itemForm.code.trim() } : { code: undefined }),
                name: cleanName,
                category: itemForm.category.trim() || 'Insumos Médicos',
                unit: itemForm.unit.trim() || 'Unidad',
                stock: finalStock,
                minStock: parsedMin,
                lote: finalLote,
                expiryDate: finalExpiry,
                batches: useBatches
                  ? cleanedDraftBatches.filter((b) => b.quantity > 0)
                  : undefined,
                ...(itemForm.location.trim()
                  ? { location: itemForm.location.trim() }
                  : { location: undefined }),
                ...(itemForm.notes.trim() ? { notes: itemForm.notes.trim() } : { notes: undefined }),
                updatedAt: nowIso,
              }
            : it
        );
      } else {
        const newId = `INV-ITEM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newItem: InventoryItem = {
          id: newId,
          ...(itemForm.code.trim() ? { code: itemForm.code.trim() } : {}),
          name: cleanName,
          category: itemForm.category.trim() || 'Insumos Médicos',
          unit: itemForm.unit.trim() || 'Unidad',
          stock: finalStock,
          minStock: parsedMin,
          ...(finalLote ? { lote: finalLote } : {}),
          ...(finalExpiry ? { expiryDate: finalExpiry } : {}),
          ...(useBatches
            ? { batches: cleanedDraftBatches.filter((b) => b.quantity > 0) }
            : {}),
          ...(itemForm.location.trim() ? { location: itemForm.location.trim() } : {}),
          ...(itemForm.notes.trim() ? { notes: itemForm.notes.trim() } : {}),
          updatedAt: nowIso,
        };
        nextItems = [newItem, ...items];

        // Si inicia con stock > 0, registra automáticamente el movimiento de entrada inicial
        if (finalStock > 0) {
          const initialMov: InventoryMovement = {
            id: `INV-MOV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            itemId: newId,
            itemName: cleanName,
            unit: newItem.unit,
            type: 'entrada',
            quantity: finalStock,
            stockBefore: 0,
            stockAfter: finalStock,
            fecha: getTodayISO(),
            hora: getNowHHMM(),
            originOrSupplier: itemForm.location.trim() || 'Ingreso inicial',
            ...(finalLote ? { lote: finalLote } : {}),
            ...(finalExpiry ? { expiryDate: finalExpiry } : {}),
            responsible: currentUser.fullName || '',
            reference: 'Saldo inicial de inventario',
            createdBy: currentUser.email || currentUser.fullName,
            createdAt: nowIso,
          };
          nextMovements = [initialMov, ...nextMovements];
        }
      }

      await onSaveInventory(nextItems, nextMovements, customDestinations);
      setItemModalOpen(false);
      onNotify(
        editingItemId
          ? `Insumo "${cleanName}" actualizado.`
          : `Insumo "${cleanName}" agregado al inventario.`,
        'success'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMovement = async () => {
    const targetItem = items.find((i) => i.id === movForm.itemId);
    if (!targetItem) {
      onNotify('Selecciona un insumo válido.', 'error');
      return;
    }

    const qty = Number(movForm.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      onNotify('La cantidad debe ser un número mayor a 0.', 'error');
      return;
    }

    if (!movForm.fecha) {
      onNotify('Indica la fecha del movimiento.', 'error');
      return;
    }

    const cleanPlaca = movForm.botiquinPlaca.trim();
    const cleanClase = movForm.botiquinClase.trim();
    const rawDestInput = movForm.destination.trim();
    const cleanDest =
      movForm.type === 'salida'
        ? resolveDestinationWithKitPlate(
            rawDestInput,
            movForm.reference,
            cleanPlaca,
            cleanClase
          )
        : rawDestInput;
    if (movForm.type === 'salida' && !cleanDest) {
      onNotify(
        'Indica a qué lugar o placa de botiquín se dirige el insumo.',
        'error'
      );
      return;
    }

    if (movForm.type === 'salida' && qty > targetItem.stock) {
      onNotify(
        `No hay stock suficiente de "${targetItem.name}". Disponible: ${targetItem.stock} ${targetItem.unit}.`,
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const stockBefore = targetItem.stock;
      const stockAfter =
        movForm.type === 'entrada' ? stockBefore + qty : stockBefore - qty;

      const movLoteInput = movForm.lote.trim();
      const movExpiryInput = movForm.expiryDate || '';
      let loggedLote = movLoteInput || undefined;
      let loggedExpiry = movExpiryInput || undefined;

      const existingBatches = getItemActiveBatches(targetItem);
      let nextBatches: InventoryBatch[] = [...existingBatches];

      if (movForm.type === 'entrada') {
        if (movLoteInput || movExpiryInput || existingBatches.length > 0) {
          const matchIdx = nextBatches.findIndex(
            (b) =>
              (b.lote || '').trim().toLowerCase() === movLoteInput.toLowerCase() &&
              (b.expiryDate || '') === movExpiryInput
          );
          if (matchIdx >= 0) {
            nextBatches[matchIdx] = {
              ...nextBatches[matchIdx],
              quantity: nextBatches[matchIdx].quantity + qty,
            };
          } else {
            nextBatches.push({
              id: `LOT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              quantity: qty,
              ...(movLoteInput ? { lote: movLoteInput } : {}),
              ...(movExpiryInput ? { expiryDate: movExpiryInput } : {}),
            });
          }
        }
      } else if (nextBatches.length > 0) {
        let remaining = qty;
        if (movForm.batchId) {
          const targetIdx = nextBatches.findIndex((b) => b.id === movForm.batchId);
          if (targetIdx >= 0) {
            const chosen = nextBatches[targetIdx];
            loggedLote = chosen.lote;
            loggedExpiry = chosen.expiryDate;
            const take = Math.min(remaining, chosen.quantity);
            nextBatches[targetIdx] = { ...chosen, quantity: chosen.quantity - take };
            remaining -= take;
          }
        }
        // FEFO automático para el resto (sale primero lo más próximo a vencer)
        nextBatches = sortBatchesByExpiry(nextBatches);
        for (let i = 0; i < nextBatches.length && remaining > 0; i += 1) {
          if (nextBatches[i].quantity <= 0) continue;
          if (!loggedLote && nextBatches[i].lote) loggedLote = nextBatches[i].lote;
          if (!loggedExpiry && nextBatches[i].expiryDate) {
            loggedExpiry = nextBatches[i].expiryDate;
          }
          const take = Math.min(remaining, nextBatches[i].quantity);
          nextBatches[i] = { ...nextBatches[i], quantity: nextBatches[i].quantity - take };
          remaining -= take;
        }
      }

      const movement: InventoryMovement = {
        id: `INV-MOV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: targetItem.id,
        itemName: targetItem.name,
        unit: targetItem.unit,
        type: movForm.type,
        quantity: qty,
        stockBefore,
        stockAfter,
        fecha: movForm.fecha,
        ...(movForm.hora ? { hora: movForm.hora } : {}),
        ...(movForm.type === 'salida' && cleanDest ? { destination: cleanDest } : {}),
        ...(movForm.type === 'salida' && cleanPlaca ? { botiquinPlaca: cleanPlaca } : {}),
        ...(movForm.type === 'salida' && cleanClase ? { botiquinClase: cleanClase } : {}),
        ...(movForm.type === 'entrada' && movForm.originOrSupplier.trim()
          ? { originOrSupplier: movForm.originOrSupplier.trim() }
          : {}),
        ...(loggedLote ? { lote: loggedLote } : {}),
        ...(loggedExpiry ? { expiryDate: loggedExpiry } : {}),
        ...(movForm.responsible.trim()
          ? { responsible: movForm.responsible.trim() }
          : {}),
        ...(movForm.reference.trim()
          ? { reference: movForm.reference.trim() }
          : {}),
        ...(movForm.notes.trim() ? { notes: movForm.notes.trim() } : {}),
        createdBy: currentUser.email || currentUser.fullName,
        createdAt: nowIso,
      };

      const nextItems = items.map((it) => {
        if (it.id !== targetItem.id) return it;
        if (nextBatches.length > 0 || (it.batches && it.batches.length > 0)) {
          return applyBatchesToItem(it, nextBatches, stockAfter, nowIso);
        }
        return {
          ...it,
          stock: stockAfter,
          ...(movForm.type === 'entrada' && movLoteInput ? { lote: movLoteInput } : {}),
          ...(movForm.type === 'entrada' && movExpiryInput
            ? { expiryDate: movExpiryInput }
            : {}),
          updatedAt: nowIso,
        };
      });

      const nextDestinations =
        movForm.type === 'salida' &&
        cleanDest &&
        !customDestinations.some((d) => d.toLowerCase() === cleanDest.toLowerCase())
          ? [...customDestinations, cleanDest]
          : customDestinations;

      const nextMovements = [movement, ...movements];
      await onSaveInventory(nextItems, nextMovements, nextDestinations);
      setMovModalOpen(false);
      onNotify(
        movForm.type === 'entrada'
          ? `Entrada registrada: +${qty} ${targetItem.unit} de ${targetItem.name}.`
          : `Salida registrada hacia "${cleanDest}": -${qty} ${targetItem.unit} de ${targetItem.name}.`,
        'success'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = (item: InventoryItem) => {
    onRequestConfirm(
      'Eliminar insumo',
      `¿Eliminar "${item.name}" del catálogo de inventario? Su historial de movimientos previos permanecerá visible en el registro.`,
      () => {
        const nextItems = items.filter((it) => it.id !== item.id);
        void onSaveInventory(nextItems, movements, customDestinations);
        onNotify(`Insumo "${item.name}" eliminado del catálogo.`, 'info');
      },
      'Eliminar'
    );
  };

  const handleRevertMovement = (mov: InventoryMovement) => {
    const targetItem = items.find((i) => i.id === mov.itemId);
    const deltaText =
      mov.type === 'entrada'
        ? `restará ${mov.quantity} ${mov.unit} al stock actual`
        : `devolverá ${mov.quantity} ${mov.unit} al stock actual`;

    onRequestConfirm(
      'Anular movimiento de inventario',
      `¿Anular esta ${mov.type} de ${mov.quantity} ${mov.unit} de "${mov.itemName}" del ${formatDateDMY(mov.fecha)}? Esta acción ${deltaText}.`,
      () => {
        const nextMovements = movements.filter((m) => m.id !== mov.id);
        const nextItems = targetItem
          ? items.map((it) => {
              if (it.id !== mov.itemId) return it;
              const adjusted =
                mov.type === 'entrada'
                  ? Math.max(0, it.stock - mov.quantity)
                  : it.stock + mov.quantity;
              return { ...it, stock: adjusted, updatedAt: new Date().toISOString() };
            })
          : items;
        void onSaveInventory(nextItems, nextMovements, customDestinations);
        onNotify('Movimiento anulado y stock actualizado.', 'info');
      },
      'Anular movimiento'
    );
  };

  const handleSeedBaseCatalog = async () => {
    const existingNames = new Set(items.map((i) => i.name.trim().toLowerCase()));
    const nowIso = new Date().toISOString();
    const additions: InventoryItem[] = [];
    BOTIQUINES_DEFAULT_ITEMS.forEach((base, idx) => {
      const cleanName = base.name.trim();
      if (!cleanName || existingNames.has(cleanName.toLowerCase())) return;
      existingNames.add(cleanName.toLowerCase());
      additions.push({
        id: `INV-BASE-${Date.now()}-${idx}`,
        name: cleanName,
        category: 'Reposición Botiquines',
        unit: 'Unidad',
        stock: 0,
        minStock: base.minQty,
        location: 'Dispensario Médico / Bodega SSO',
        updatedAt: nowIso,
      });
    });

    if (additions.length === 0) {
      onNotify('Todos los insumos base ya están cargados en el inventario.', 'info');
      return;
    }

    await onSaveInventory([...items, ...additions], movements, customDestinations);
    onNotify(
      `Se agregaron ${additions.length} insumos base de primeros auxilios con stock inicial 0.`,
      'success'
    );
  };

  const buildReportFilterNote = (section: InventoryPdfSection): string => {
    const noteParts: string[] = [];
    if (section === 'stock' || section === 'all') {
      if (categoryFilter !== 'ALL') noteParts.push(`Categoría: ${categoryFilter}`);
      if (stockAlertFilter !== 'all') {
        const alertLabels: Record<'low' | 'available' | 'expiring', string> = {
          low: 'Stock bajo o agotado',
          available: 'Con existencia',
          expiring: 'Caducados o próximos',
        };
        noteParts.push(`Estado: ${alertLabels[stockAlertFilter]}`);
      }
      if (stockSearch.trim()) noteParts.push(`Búsqueda insumos: "${stockSearch.trim()}"`);
    }
    if (section === 'movements' || section === 'all') {
      if (movTypeFilter !== 'all') {
        noteParts.push(
          `Movimiento: ${movTypeFilter === 'entrada' ? 'Solo Entradas' : 'Solo Salidas'}`
        );
      }
      if (movDestFilter !== 'ALL') noteParts.push(`Destino: ${movDestFilter}`);
      if (movDateFrom || movDateTo) {
        noteParts.push(
          `Rango fechas: ${movDateFrom ? formatDateDMY(movDateFrom) : '...'} a ${
            movDateTo ? formatDateDMY(movDateTo) : '...'
          }`
        );
      }
      if (movSearch.trim()) noteParts.push(`Búsqueda mov.: "${movSearch.trim()}"`);
    }
    if (section === 'destinations' || section === 'all') {
      if (destSearch.trim()) noteParts.push(`Búsqueda lugar: "${destSearch.trim()}"`);
    }
    return noteParts.join(' · ');
  };

  const buildMovementsForExport = () =>
    filteredMovements.map((mv) =>
      mv.type === 'salida'
        ? {
            ...mv,
            destination:
              resolveDestinationWithKitPlate(
                mv.destination,
                mv.reference,
                mv.botiquinPlaca,
                mv.botiquinClase
              ) || mv.destination,
          }
        : mv
    );

  const buildItemsForExport = () =>
    filteredItems.map((it) => {
      const active = getItemActiveBatches(it);
      if (active.length <= 1) return it;
      const summaryLabel = active
        .map((b) => {
          const parts = [
            b.lote || 'S/L',
            `${b.quantity}u`,
            b.expiryDate ? formatDateDMY(b.expiryDate) : 'Sin cad.',
          ];
          return parts.join(' ');
        })
        .join(' | ');
      return {
        ...it,
        lote: summaryLabel,
        expiryDate: active[0]?.expiryDate || it.expiryDate,
      };
    });

  const handleExportExcel = async (section: InventoryPdfSection = 'all') => {
    const { generateInventoryExcel } = await import('../utils/inventoryExport');
    await generateInventoryExcel({
      section,
      items: buildItemsForExport(),
      movements: buildMovementsForExport(),
      exitsByDestination,
      generatedBy: currentUser.fullName || currentUser.email || 'Usuario SSO',
      filterNote: buildReportFilterNote(section),
      documentCode: currentInventoryDocCode,
    });

    const msgBySection: Record<InventoryPdfSection, string> = {
      stock: 'Excel de Existencias de inventario descargado.',
      movements: 'Excel de Entradas y Salidas descargado.',
      destinations: 'Excel de Salidas por Lugar de destino descargado.',
      all: 'Informe Excel de inventario descargado con el mismo diseño del PDF.',
    };
    onNotify(msgBySection[section], 'success');
  };

  const handleExportPdf = async (section: InventoryPdfSection) => {
    const { generateInventoryPdf } = await import('../utils/pdfGenerators');
    await generateInventoryPdf({
      section,
      items: buildItemsForExport(),
      movements: buildMovementsForExport(),
      exitsByDestination,
      generatedBy: currentUser.fullName || currentUser.email || 'Usuario SSO',
      filterNote: buildReportFilterNote(section),
      documentCode: currentInventoryDocCode,
    });

    const msgBySection: Record<InventoryPdfSection, string> = {
      stock: 'PDF de Existencias de inventario descargado.',
      movements: 'PDF de Entradas y Salidas descargado.',
      destinations: 'PDF de Salidas por Lugar de destino descargado.',
      all: 'PDF completo de inventario descargado.',
    };
    onNotify(msgBySection[section], 'success');
  };

  const handleExportInventoryBackup = () => {
    const payload = {
      module: 'inventario',
      version: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: currentUser.fullName || currentUser.email || 'Usuario SSO',
      documentCode: currentInventoryDocCode || '',
      inventoryItems: items,
      inventoryMovements: movements,
      inventoryDestinations: customDestinations,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Respaldo_Inventario_${getTodayISO()}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify(
      `Respaldo JSON del inventario descargado (${items.length} insumos · ${movements.length} movimientos).`,
      'success'
    );
  };

  const handleImportInventoryBackup = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canEdit) {
      onNotify('No tienes permisos para restaurar el respaldo de inventario.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || ''));
        const source =
          parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object'
            ? parsed.data
            : parsed;

        const rawItems = source?.inventoryItems ?? source?.items;
        const rawMovements = source?.inventoryMovements ?? source?.movements;
        const rawDestinations = source?.inventoryDestinations ?? source?.customDestinations;

        if (!Array.isArray(rawItems)) {
          onNotify(
            'El archivo seleccionado no es un respaldo válido de Inventario.',
            'error'
          );
          return;
        }

        const nextItems = rawItems.map((it: unknown, idx: number) =>
          normalizeInventoryItem(it, idx)
        );
        const nextMovements = Array.isArray(rawMovements)
          ? rawMovements.map((mv: unknown, idx: number) =>
              normalizeInventoryMovement(mv, idx)
            )
          : [];
        const nextDestinations = Array.isArray(rawDestinations)
          ? Array.from(
              new Set(
                rawDestinations
                  .map((d: unknown) => String(d || '').trim())
                  .filter(Boolean)
              )
            )
          : customDestinations;

        onRequestConfirm(
          'Restaurar Respaldo de Inventario',
          `Se reemplazarán los datos actuales del inventario por ${nextItems.length} insumo(s), ${nextMovements.length} movimiento(s) y ${nextDestinations.length} destino(s) del archivo "${file.name}". ¿Deseas continuar?`,
          () => {
            void (async () => {
              await onSaveInventory(nextItems, nextMovements, nextDestinations);
              onNotify(
                `Respaldo de inventario restaurado (${nextItems.length} insumos · ${nextMovements.length} movimientos).`,
                'success'
              );
            })();
          },
          'Sí, restaurar'
        );
      } catch {
        onNotify('No se pudo leer el archivo JSON de respaldo.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const selectedMovItem = useMemo(
    () => items.find((i) => i.id === movForm.itemId) || null,
    [items, movForm.itemId]
  );

  const projectedStock = useMemo(() => {
    if (!selectedMovItem) return null;
    const q = Number(movForm.quantity);
    if (!Number.isFinite(q) || q <= 0) return selectedMovItem.stock;
    return movForm.type === 'entrada'
      ? selectedMovItem.stock + q
      : selectedMovItem.stock - q;
  }, [selectedMovItem, movForm.quantity, movForm.type]);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <EditableText
            id="inventory.title"
            defaultText="Inventario de Insumos"
            as="h1"
            className="text-xl font-bold text-slate-900 dark:text-white tracking-tight"
          />
          <EditableText
            id="inventory.subtitle"
            defaultText=""
            as="p"
            hideWhenEmpty
            className="text-xs text-slate-500 dark:text-slate-400"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.totalItems} insumo(s) · {summary.totalUnits} unidad(es) disponibles ·{' '}
            {summary.lowStockCount + summary.outOfStockCount} con stock crítico ·{' '}
            {summary.totalMovements} movimiento(s) registrados
          </p>
          {currentInventoryDocCode && (
            <p className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300">
              Código informe: {currentInventoryDocCode}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => openMovementModal('entrada')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>Registrar Entrada</span>
              </button>
              <button
                type="button"
                onClick={() => openMovementModal('salida')}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Registrar Salida</span>
              </button>
              <button
                type="button"
                onClick={openNewItemModal}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white hover:opacity-90 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo Insumo</span>
              </button>
            </>
          )}

          <div ref={actionsMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                if (docCodeOpen) {
                  setDocCodeOpen(false);
                }
                setActionsMenuOpen((prev) => !prev);
              }}
              aria-expanded={actionsMenuOpen}
              aria-haspopup="menu"
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
            >
              <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>Más opciones</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  actionsMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {actionsMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-56 z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 overflow-hidden"
              >
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Exportar y Configurar
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void handleExportPdf('all');
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 cursor-pointer transition"
                  title="Descargar PDF con Existencias, Entradas/Salidas y Salidas por Lugar"
                >
                  <span className="w-7 h-7 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </span>
                  <span>PDF Completo</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void handleExportExcel();
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-2.5 cursor-pointer transition"
                >
                  <span className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-4 h-4" />
                  </span>
                  <span>Exportar Excel</span>
                </button>
                <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Respaldo de Datos
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    handleExportInventoryBackup();
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-2.5 cursor-pointer transition"
                  title="Descargar respaldo JSON con insumos, movimientos y destinos"
                >
                  <span className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <Download className="w-4 h-4" />
                  </span>
                  <span>Descargar Respaldo</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      backupFileInputRef.current?.click();
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-2.5 cursor-pointer transition"
                    title="Restaurar respaldo JSON de inventario o respaldo integral SSO"
                  >
                    <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </span>
                    <span>Restaurar Respaldo</span>
                  </button>
                )}
                {isAdmin && (
                  <>
                    <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        setDocCodeOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/40 flex items-center gap-2.5 cursor-pointer transition"
                      title="Configurar código documental del informe PDF y Excel"
                    >
                      <span className="w-7 h-7 rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                        <FileCode2 className="w-4 h-4" />
                      </span>
                      <span>{currentInventoryDocCode ? 'Editar Código' : 'Código Informe'}</span>
                    </button>
                  </>
                )}
              </div>
            )}

            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportInventoryBackup}
            />

            {isAdmin && docCodeOpen && (
              <div className="absolute right-0 mt-2 w-72 z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Código del Informe
                  </span>
                  <button
                    type="button"
                    onClick={() => setDocCodeOpen(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Cerrar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Código documental
                    </label>
                    <input
                      type="text"
                      value={docCodeDraft}
                      onChange={(e) => setDocCodeDraft(e.target.value)}
                      placeholder="Ej. PECS-SSA-INV-01"
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Revisión (opcional)
                    </label>
                    <input
                      type="text"
                      value={docRevDraft}
                      onChange={(e) => setDocRevDraft(e.target.value)}
                      placeholder="Ej. Rev. 01"
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDocCodeOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={savingDocCode}
                    onClick={() => void handleSaveInventoryDocCode()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                  >
                    {savingDocCode ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
            Insumos en Catálogo
          </span>
          <strong className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums block mt-1">
            {summary.totalItems}
          </strong>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums block mt-0.5">
            {summary.totalUnits} unidades en existencia
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
            Alertas de Stock
          </span>
          <strong
            className={`text-2xl font-bold tabular-nums block mt-1 ${
              summary.lowStockCount + summary.outOfStockCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {summary.lowStockCount + summary.outOfStockCount}
          </strong>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums block mt-0.5">
            {summary.outOfStockCount} agotado(s) · {summary.lowStockCount} bajo mínimo
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
            Entradas del Mes
          </span>
          <strong className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums block mt-1">
            +{summary.entriesMonth}
          </strong>
          <span className="text-xs text-slate-500 dark:text-slate-400 block mt-0.5">
            Unidades ingresadas este mes
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
            Salidas del Mes
          </span>
          <strong className="text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums block mt-1">
            -{summary.exitsMonth}
          </strong>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums block mt-0.5">
            {exitsByDestination.length} lugar(es) de destino atendidos
          </span>
        </div>
      </div>

      {/* Sub-navigation Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          ariaLabel="Secciones de inventario"
          value={subTab}
          onChange={setSubTab}
          gridClassName="grid-cols-1 sm:grid-cols-3"
          className="w-full sm:w-auto sm:min-w-[540px]"
          items={[
            {
              id: 'stock',
              label: 'Existencias',
              count: items.length,
              icon: <Package className="w-3.5 h-3.5" />,
            },
            {
              id: 'movements',
              label: 'Entradas y Salidas',
              count: movements.length,
              icon: <History className="w-3.5 h-3.5" />,
            },
            {
              id: 'destinations',
              label: 'Salidas por Lugar',
              count: exitsByDestination.length,
              icon: <MapPin className="w-3.5 h-3.5" />,
            },
          ]}
        />

        {canEdit && items.length === 0 && (
          <button
            type="button"
            onClick={() => void handleSeedBaseCatalog()}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition whitespace-nowrap shrink-0"
          >
            Cargar insumos base de botiquín (stock 0)
          </button>
        )}
      </div>

      {/* TAB 1: EXISTENCIAS */}
      {subTab === 'stock' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Buscar insumo por nombre, código, lote o ubicación..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-semibold"
              >
                <option value="ALL">Todas las categorías</option>
                {categoriesList.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={stockAlertFilter}
                onChange={(e) =>
                  setStockAlertFilter(
                    e.target.value as 'all' | 'low' | 'available' | 'expiring'
                  )
                }
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-semibold"
              >
                <option value="all">Todos los estados</option>
                <option value="low">Stock bajo o agotado</option>
                <option value="available">Con existencia</option>
                <option value="expiring">Caducados o próximos (≤45d)</option>
              </select>

              <button
                type="button"
                onClick={() => void handleExportPdf('stock')}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span>PDF Existencias</span>
              </button>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Package className="w-10 h-10 text-slate-400 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Aún no hay insumos en el inventario
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Agrega insumos médicos, materiales de curación o equipos para controlar sus entradas, salidas, fechas y lugares de destino.
                </p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={openNewItemModal}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Registrar primer insumo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSeedBaseCatalog()}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Importar catálogo base (stock 0)
                  </button>
                </div>
              )}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No hay insumos que coincidan con los filtros seleccionados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-4 font-bold">Insumo</th>
                    <th className="py-2.5 px-3 font-bold">Categoría / Ubicación</th>
                    <th className="py-2.5 px-3 font-bold text-right">Stock Actual</th>
                    <th className="py-2.5 px-3 font-bold text-right">Mínimo</th>
                    <th className="py-2.5 px-3 font-bold">Estado</th>
                    <th className="py-2.5 px-3 font-bold">Lote / Caducidad</th>
                    {canEdit && <th className="py-2.5 px-4 font-bold text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredItems.map((item) => {
                    const isOut = item.stock <= 0;
                    const isLow = !isOut && item.minStock > 0 && item.stock <= item.minStock;
                    const expState = getExpiryStatus(item.expiryDate);

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.code ? `${item.code} · ` : ''}
                            {item.unit}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {item.category}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                            {item.location || 'Almacén principal'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {item.stock}
                          </span>{' '}
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.unit}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                          {item.minStock}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isOut ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-bold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Agotado</span>
                            </span>
                          ) : isLow ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-bold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Stock bajo</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Disponible</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {(() => {
                            const activeBatches = getItemActiveBatches(item);
                            if (activeBatches.length > 1) {
                              return (
                                <div className="space-y-1">
                                  {activeBatches.map((batch) => {
                                    const bState = getExpiryStatus(batch.expiryDate);
                                    return (
                                      <div
                                        key={batch.id}
                                        className={`text-[11px] tabular-nums leading-tight ${
                                          bState === 'expired'
                                            ? 'text-rose-600 dark:text-rose-400 font-bold'
                                            : bState === 'soon'
                                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                              : 'text-slate-600 dark:text-slate-300'
                                        }`}
                                      >
                                        <span className="font-bold">{batch.quantity}</span>{' '}
                                        {batch.lote ? `· Lote ${batch.lote}` : '· S/L'} ·{' '}
                                        {batch.expiryDate
                                          ? `Cad: ${formatDateDMY(batch.expiryDate)}`
                                          : 'Sin cad.'}
                                        {bState === 'expired'
                                          ? ' (Cad.)'
                                          : bState === 'soon'
                                            ? ' (Próx.)'
                                            : ''}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            }
                            return (
                              <>
                                <div className="text-slate-700 dark:text-slate-200 tabular-nums">
                                  {item.lote ? `Lote ${item.lote}` : 'Sin lote'}
                                </div>
                                {item.expiryDate ? (
                                  <div
                                    className={`text-[11px] tabular-nums font-semibold ${
                                      expState === 'expired'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : expState === 'soon'
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    Cad: {formatDateDMY(item.expiryDate)}
                                    {expState === 'expired'
                                      ? ' (Caducado)'
                                      : expState === 'soon'
                                        ? ' (Por vencer)'
                                        : ''}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-slate-400">Sin caducidad</div>
                                )}
                              </>
                            );
                          })()}
                        </td>
                        {canEdit && (
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openMovementModal('entrada', item.id)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                                title="Registrar entrada de este insumo"
                              >
                                <ArrowDownLeft className="w-3 h-3" />
                                <span>Entrada</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openMovementModal('salida', item.id)}
                                disabled={item.stock <= 0}
                                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed"
                                title="Registrar salida y lugar de destino"
                              >
                                <ArrowUpRight className="w-3 h-3" />
                                <span>Salida</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditItemModal(item)}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                                title="Editar insumo"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item)}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                title="Eliminar insumo"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

      {/* TAB 2: MOVIMIENTOS (ENTRADAS Y SALIDAS) */}
      {subTab === 'movements' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={movSearch}
                onChange={(e) => setMovSearch(e.target.value)}
                placeholder="Buscar insumo, lugar de destino, responsable..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <select
              value={movTypeFilter}
              onChange={(e) =>
                setMovTypeFilter(e.target.value as 'all' | InventoryMovementType)
              }
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-semibold"
            >
              <option value="all">Entradas y Salidas</option>
              <option value="entrada">Solo Entradas</option>
              <option value="salida">Solo Salidas</option>
            </select>

            <select
              value={movDestFilter}
              onChange={(e) => setMovDestFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-semibold max-w-[200px]"
            >
              <option value="ALL">Todos los destinos</option>
              {movementDestinations.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={movDateFrom}
              onChange={(e) => setMovDateFrom(e.target.value)}
              aria-label="Fecha desde"
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 tabular-nums"
            />

            <input
              type="date"
              value={movDateTo}
              onChange={(e) => setMovDateTo(e.target.value)}
              aria-label="Fecha hasta"
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 tabular-nums"
            />

            <button
              type="button"
              onClick={() => void handleExportPdf('movements')}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>PDF Entradas y Salidas</span>
            </button>
          </div>

          {filteredMovements.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <History className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                No existen movimientos registrados con los filtros actuales.
              </p>
              {canEdit && (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openMovementModal('entrada')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Registrar Entrada
                  </button>
                  <button
                    type="button"
                    onClick={() => openMovementModal('salida')}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Registrar Salida
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-4 font-bold">Fecha y Hora</th>
                    <th className="py-2.5 px-3 font-bold">Movimiento</th>
                    <th className="py-2.5 px-3 font-bold">Insumo</th>
                    <th className="py-2.5 px-3 font-bold text-right">Cantidad</th>
                    <th className="py-2.5 px-3 font-bold text-right">Stock (Antes → Desp.)</th>
                    <th className="py-2.5 px-3 font-bold">Lugar de Destino / Origen</th>
                    <th className="py-2.5 px-3 font-bold">Responsable / Ref.</th>
                    {canEdit && <th className="py-2.5 px-4 font-bold text-right">Acción</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredMovements.map((mov) => {
                    const isEntry = mov.type === 'entrada';
                    return (
                      <tr
                        key={mov.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-4 tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {formatDateDMY(mov.fecha)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {mov.hora || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isEntry ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                              <span>Entrada</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400">
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              <span>Salida</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {mov.itemName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {mov.unit}
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right tabular-nums whitespace-nowrap font-bold ${
                            isEntry
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {isEntry ? `+${mov.quantity}` : `-${mov.quantity}`} {mov.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {mov.stockBefore} → <strong className="text-slate-900 dark:text-white">{mov.stockAfter}</strong>
                        </td>
                        <td className="py-2.5 px-3">
                          {isEntry ? (
                            <div className="text-slate-700 dark:text-slate-200 font-medium">
                              {mov.originOrSupplier || 'Ingreso a bodega'}
                            </div>
                          ) : (
                            <div className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span>
                                {resolveDestinationWithKitPlate(
                                  mov.destination,
                                  mov.reference,
                                  mov.botiquinPlaca,
                                  mov.botiquinClase
                                ) || 'Destino no indicado'}
                              </span>
                            </div>
                          )}
                          {mov.notes && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                              {mov.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {mov.responsible || '—'}
                          </div>
                          {mov.reference && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Ref: {mov.reference}
                            </div>
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleRevertMovement(mov)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                              title="Anular movimiento y revertir stock"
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
        </div>
      )}

      {/* TAB 3: SALIDAS POR LUGAR DE DESTINO */}
      {subTab === 'destinations' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={destSearch}
                onChange={(e) => setDestSearch(e.target.value)}
                placeholder="Buscar lugar de destino o insumo despachado..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {exitsByDestination.length} lugar(es) con despachos registrados
              </span>
              <button
                type="button"
                onClick={() => void handleExportPdf('destinations')}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span>PDF Salidas por Lugar</span>
              </button>
            </div>
          </div>

          {exitsByDestination.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
              <MapPin className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Aún no se han registrado salidas de insumos hacia ningún lugar.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {exitsByDestination.map((dest) => (
                <div
                  key={dest.destination}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{dest.destination}</span>
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {dest.dispatchCount} despacho(s) · {dest.totalUnits} unidad(es) entregadas · Última salida: {formatDateDMY(dest.lastDate)}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <th className="py-1.5 font-semibold">Insumo</th>
                          <th className="py-1.5 font-semibold text-right">Cantidad</th>
                          <th className="py-1.5 font-semibold text-right">Última fecha</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {dest.items.map((it) => (
                          <tr key={it.itemName}>
                            <td className="py-1.5 font-semibold text-slate-800 dark:text-slate-200">
                              {it.itemName}
                            </td>
                            <td className="py-1.5 text-right tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                              {it.totalQty} {it.unit}
                            </td>
                            <td className="py-1.5 text-right tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatDateDMY(it.lastDate)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: NUEVO / EDITAR INSUMO */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingItemId ? 'Editar Insumo' : 'Agregar Nuevo Insumo'}
              </h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs max-h-[75vh] overflow-y-auto custom-scroll">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre del insumo *
                  </label>
                  <input
                    type="text"
                    value={itemForm.name}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="Ej. Gasas estériles 10x10 cm"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Código (opcional)
                  </label>
                  <input
                    type="text"
                    value={itemForm.code}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, code: e.target.value }))
                    }
                    placeholder="Ej. INS-001"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Categoría
                  </label>
                  <select
                    value={itemForm.category}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, category: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                  >
                    {INVENTORY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Unidad de medida
                  </label>
                  <select
                    value={itemForm.unit}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, unit: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {editingItemId ? 'Stock actual' : 'Stock inicial'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={itemBatchesDraft.length > 0}
                    value={itemForm.stock}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, stock: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-bold tabular-nums disabled:opacity-50"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700 dark:text-slate-300">
                      Stock mínimo
                    </label>
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={itemForm.minStock}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, minStock: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Lote (opcional)
                  </label>
                  <input
                    type="text"
                    disabled={itemBatchesDraft.length > 0}
                    value={itemForm.lote}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, lote: e.target.value }))
                    }
                    placeholder={itemBatchesDraft.length > 0 ? 'Por lotes abajo' : 'Ej. L2026-04'}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Caducidad
                  </label>
                  <input
                    type="date"
                    disabled={itemBatchesDraft.length > 0}
                    value={itemForm.expiryDate}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, expiryDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white tabular-nums disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Lotes y múltiples fechas de caducidad */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-100 block">
                      Lotes y fechas de caducidad
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Agrega varias fechas de vencimiento para este mismo insumo.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setItemBatchesDraft((prev) => {
                        if (prev.length === 0 && (itemForm.stock || itemForm.lote || itemForm.expiryDate)) {
                          const existingQty = Math.max(0, Number(itemForm.stock) || 0);
                          return [
                            {
                              id: `LOT-${Date.now()}-1`,
                              quantity: String(existingQty || 1),
                              lote: itemForm.lote || '',
                              expiryDate: itemForm.expiryDate || '',
                            },
                            {
                              id: `LOT-${Date.now()}-2`,
                              quantity: '1',
                              lote: '',
                              expiryDate: '',
                            },
                          ];
                        }
                        return [
                          ...prev,
                          {
                            id: `LOT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            quantity: '1',
                            lote: '',
                            expiryDate: '',
                          },
                        ];
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar fecha / lote</span>
                  </button>
                </div>

                {itemBatchesDraft.length > 0 && (
                  <div className="space-y-2">
                    {itemBatchesDraft.map((batch, bIdx) => (
                      <div
                        key={batch.id}
                        className="grid grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="number"
                          min={0}
                          value={batch.quantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setItemBatchesDraft((prev) => {
                              const next = prev.map((row, idx) =>
                                idx === bIdx ? { ...row, quantity: val } : row
                              );
                              const total = next.reduce(
                                (sum, row) => sum + Math.max(0, Number(row.quantity) || 0),
                                0
                              );
                              setItemForm((f) => ({ ...f, stock: String(total) }));
                              return next;
                            });
                          }}
                          placeholder="Cant."
                          title="Cantidad en este lote"
                          className="col-span-3 sm:col-span-2 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-bold tabular-nums text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={batch.lote}
                          onChange={(e) =>
                            setItemBatchesDraft((prev) =>
                              prev.map((row, idx) =>
                                idx === bIdx ? { ...row, lote: e.target.value } : row
                              )
                            )
                          }
                          placeholder="Lote (opc.)"
                          className="col-span-4 sm:col-span-4 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="date"
                          value={batch.expiryDate}
                          onChange={(e) =>
                            setItemBatchesDraft((prev) =>
                              prev.map((row, idx) =>
                                idx === bIdx ? { ...row, expiryDate: e.target.value } : row
                              )
                            )
                          }
                          className="col-span-4 sm:col-span-5 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs tabular-nums text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setItemBatchesDraft((prev) => {
                              const next = prev.filter((_, idx) => idx !== bIdx);
                              if (next.length > 0) {
                                const total = next.reduce(
                                  (sum, row) => sum + Math.max(0, Number(row.quantity) || 0),
                                  0
                                );
                                setItemForm((f) => ({ ...f, stock: String(total) }));
                              }
                              return next;
                            })
                          }
                          className="col-span-1 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                          title="Quitar lote"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums pt-0.5">
                      Total sumado de lotes:{' '}
                      <strong>
                        {itemBatchesDraft.reduce(
                          (sum, row) => sum + Math.max(0, Number(row.quantity) || 0),
                          0
                        )}{' '}
                        {itemForm.unit}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ubicación en almacén / bodega
                </label>
                <input
                  type="text"
                  value={itemForm.location}
                  onChange={(e) =>
                    setItemForm((prev) => ({ ...prev, location: e.target.value }))
                  }
                  placeholder="Ej. Dispensario Médico / Estante B2"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones
                </label>
                <textarea
                  rows={2}
                  value={itemForm.notes}
                  onChange={(e) =>
                    setItemForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Presentación, dosis, notas adicionales..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveItem()}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {saving
                  ? 'Guardando...'
                  : editingItemId
                    ? 'Guardar cambios'
                    : 'Agregar insumo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR ENTRADA O SALIDA */}
      {movModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {movForm.type === 'entrada'
                  ? 'Registrar Entrada de Insumo'
                  : 'Registrar Salida y Destino de Insumo'}
              </h2>
              <button
                type="button"
                onClick={() => setMovModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs max-h-[75vh] overflow-y-auto custom-scroll">
              {/* Selector Entrada / Salida */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() =>
                    setMovForm((prev) => ({ ...prev, type: 'entrada' }))
                  }
                  className={`py-2 px-3 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    movForm.type === 'entrada'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>Entrada (Ingreso)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMovForm((prev) => ({ ...prev, type: 'salida' }))
                  }
                  className={`py-2 px-3 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    movForm.type === 'salida'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" />
                  <span>Salida (Despacho)</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Insumo *
                  </label>
                  <select
                    value={movForm.itemId}
                    onChange={(e) => {
                      const nextIt = items.find((i) => i.id === e.target.value);
                      setMovForm((prev) => ({
                        ...prev,
                        itemId: e.target.value,
                        lote: nextIt?.lote || prev.lote,
                        expiryDate: nextIt?.expiryDate || prev.expiryDate,
                      }));
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                  >
                    {items
                      .slice()
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} (Stock: {it.stock} {it.unit})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cantidad *
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={movForm.quantity}
                    onChange={(e) =>
                      setMovForm((prev) => ({ ...prev, quantity: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-bold tabular-nums"
                  />
                </div>
              </div>

              {selectedMovItem && (
                <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">
                    Disponible ahora:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {selectedMovItem.stock} {selectedMovItem.unit}
                    </strong>
                  </span>
                  <span
                    className={`font-bold ${
                      projectedStock !== null && projectedStock < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : movForm.type === 'entrada'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    Stock resultante: {projectedStock} {selectedMovItem.unit}
                    {projectedStock !== null && projectedStock < 0
                      ? ' (Supera el disponible)'
                      : ''}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {movForm.type === 'salida' ? 'Fecha de salida *' : 'Fecha de ingreso *'}
                  </label>
                  <input
                    type="date"
                    value={movForm.fecha}
                    onChange={(e) =>
                      setMovForm((prev) => ({ ...prev, fecha: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Hora
                  </label>
                  <input
                    type="time"
                    value={movForm.hora}
                    onChange={(e) =>
                      setMovForm((prev) => ({ ...prev, hora: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white tabular-nums"
                  />
                </div>
              </div>

              {movForm.type === 'salida' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Lugar de destino (¿A qué lugar se dirige?) *
                    </label>
                    <InventoryDestinationInput
                      value={movForm.destination}
                      onChange={(val) => {
                        const valNorm = normalizeDestinationSearchKey(val);
                        const matchedKit = registeredKitsList.find((k) => {
                          const pNorm = normalizeDestinationSearchKey(k.placa);
                          return pNorm && valNorm.includes(pNorm);
                        });
                        setMovForm((prev) => ({
                          ...prev,
                          destination: val,
                          ...(matchedKit
                            ? {
                                botiquinPlaca: matchedKit.placa,
                                botiquinClase: matchedKit.clase || prev.botiquinClase,
                              }
                            : {}),
                        }));
                      }}
                      options={destinationSuggestions}
                      placeholder="Escribe para buscar botiquín registrado, placa, área o destino..."
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Clase de botiquín
                      </label>
                      <select
                        value={movForm.botiquinClase}
                        onChange={(e) => {
                          const nextClass = e.target.value;
                          const nextClassNorm = normalizeDestinationSearchKey(nextClass);
                          setManualPlacaMode(false);
                          setMovForm((prev) => {
                            const currentPlacaNorm = normalizeDestinationSearchKey(
                              prev.botiquinPlaca
                            );
                            const stillValid =
                              !nextClassNorm ||
                              registeredKitsList.some(
                                (k) =>
                                  normalizeDestinationSearchKey(k.clase) === nextClassNorm &&
                                  normalizeDestinationSearchKey(k.placa) === currentPlacaNorm
                              );
                            return {
                              ...prev,
                              botiquinClase: nextClass,
                              botiquinPlaca: stillValid ? prev.botiquinPlaca : '',
                            };
                          });
                        }}
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                      >
                        <option value="">No aplica / Todas las clases...</option>
                        {BOTIQUIN_CLASSES.map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-semibold text-slate-700 dark:text-slate-300">
                          Placa del botiquín
                          {movForm.botiquinClase && (
                            <span className="ml-1.5 text-[10px] font-bold text-slate-400 dark:text-slate-500">
                              ({filteredKitsBySelectedClass.length})
                            </span>
                          )}
                        </label>
                        {manualPlacaMode && filteredKitsBySelectedClass.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setManualPlacaMode(false)}
                            className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                          >
                            Ver lista
                          </button>
                        )}
                      </div>
                      {!manualPlacaMode && filteredKitsBySelectedClass.length > 0 ? (
                        <select
                          value={movForm.botiquinPlaca}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__MANUAL__') {
                              setManualPlacaMode(true);
                              setMovForm((prev) => ({ ...prev, botiquinPlaca: '' }));
                              return;
                            }
                            const matchedKit = filteredKitsBySelectedClass.find(
                              (k) => k.placa === val
                            );
                            setMovForm((prev) => ({
                              ...prev,
                              botiquinPlaca: val,
                              ...(matchedKit?.clase ? { botiquinClase: matchedKit.clase } : {}),
                              ...(matchedKit &&
                              (!prev.destination.trim() ||
                                /^botiqu[ií]n\b/i.test(prev.destination.trim()))
                                ? {
                                    destination: `Botiquín ${[
                                      matchedKit.placa,
                                      matchedKit.ubicacion,
                                    ]
                                      .filter(Boolean)
                                      .join(' - ')}`,
                                  }
                                : {}),
                            }));
                          }}
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        >
                          <option value="">
                            {movForm.botiquinClase
                              ? 'Seleccionar placa de esta clase...'
                              : 'Seleccionar placa registrada...'}
                          </option>
                          {filteredKitsBySelectedClass.map((kit) => (
                            <option key={`${kit.clase}-${kit.placa}`} value={kit.placa}>
                              {[kit.placa, kit.ubicacion].filter(Boolean).join(' — ')}
                            </option>
                          ))}
                          <option value="__MANUAL__">+ Otra placa (escribir manualmente)</option>
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={movForm.botiquinPlaca}
                          onChange={(e) => {
                            const placaVal = e.target.value;
                            const matchedKit = registeredKitsList.find(
                              (k) =>
                                normalizeDestinationSearchKey(k.placa) ===
                                normalizeDestinationSearchKey(placaVal)
                            );
                            setMovForm((prev) => ({
                              ...prev,
                              botiquinPlaca: placaVal,
                              ...(matchedKit?.clase ? { botiquinClase: matchedKit.clase } : {}),
                              ...(matchedKit &&
                              (!prev.destination.trim() ||
                                /^botiqu[ií]n\b/i.test(prev.destination.trim()))
                                ? {
                                    destination: `Botiquín ${[
                                      matchedKit.placa,
                                      matchedKit.ubicacion,
                                    ]
                                      .filter(Boolean)
                                      .join(' - ')}`,
                                  }
                                : {}),
                            }));
                          }}
                          placeholder={
                            movForm.botiquinClase && filteredKitsBySelectedClass.length === 0
                              ? 'Sin placas registradas — escribe una...'
                              : 'Ej. PBA-1234 / BOT-01 (opcional)'
                          }
                          className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        />
                      )}
                    </div>
                  </div>
                  {selectedMovItem && getItemActiveBatches(selectedMovItem).length > 1 && (
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Lote / Fecha de caducidad a descontar
                      </label>
                      <select
                        value={movForm.batchId}
                        onChange={(e) =>
                          setMovForm((prev) => ({ ...prev, batchId: e.target.value }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                      >
                        <option value="">
                          Automático (primero lo más próximo a vencer)
                        </option>
                        {getItemActiveBatches(selectedMovItem).map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.quantity} {selectedMovItem.unit} ·{' '}
                            {b.lote ? `Lote ${b.lote}` : 'Sin lote'} ·{' '}
                            {b.expiryDate
                              ? `Cad: ${formatDateDMY(b.expiryDate)}`
                              : 'Sin caducidad'}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Proveedor / Origen
                    </label>
                    <input
                      type="text"
                      value={movForm.originOrSupplier}
                      onChange={(e) =>
                        setMovForm((prev) => ({
                          ...prev,
                          originOrSupplier: e.target.value,
                        }))
                      }
                      placeholder="Ej. Farmacia / Compra directa"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Lote (nuevo o existente)
                    </label>
                    <input
                      type="text"
                      value={movForm.lote}
                      onChange={(e) =>
                        setMovForm((prev) => ({ ...prev, lote: e.target.value }))
                      }
                      placeholder="Opcional"
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Caducidad (de este lote)
                    </label>
                    <input
                      type="date"
                      value={movForm.expiryDate}
                      onChange={(e) =>
                        setMovForm((prev) => ({
                          ...prev,
                          expiryDate: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {movForm.type === 'salida'
                      ? 'Recibido por / Responsable'
                      : 'Registrado por / Responsable'}
                  </label>
                  <input
                    type="text"
                    value={movForm.responsible}
                    onChange={(e) =>
                      setMovForm((prev) => ({ ...prev, responsible: e.target.value }))
                    }
                    placeholder="Nombre del responsable"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {movForm.type === 'salida'
                      ? 'Motivo / Acta de entrega'
                      : 'N° Factura / Guía'}
                  </label>
                  <input
                    type="text"
                    value={movForm.reference}
                    onChange={(e) =>
                      setMovForm((prev) => ({ ...prev, reference: e.target.value }))
                    }
                    placeholder={
                      movForm.type === 'salida'
                        ? 'Ej. Reposición mensual / Emergencia'
                        : 'Ej. FAC-001-234'
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones
                </label>
                <textarea
                  rows={2}
                  value={movForm.notes}
                  onChange={(e) =>
                    setMovForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Detalles adicionales del movimiento..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMovModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveMovement()}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                  movForm.type === 'entrada'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-amber-600 hover:bg-amber-500'
                }`}
              >
                {saving
                  ? 'Guardando...'
                  : movForm.type === 'entrada'
                    ? 'Guardar Entrada'
                    : 'Guardar Salida'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
