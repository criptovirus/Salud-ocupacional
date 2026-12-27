import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  FileDown,
  FileSpreadsheet,
  MapPin,
  Plus,
  Search,
  Tent,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type {
  ComplianceCatalogItem,
  ComplianceChecklistItem,
  ComplianceChoice,
  ComplianceInspectionRecord,
} from '../types/sso';
import { EMBEDDED_LOGO_B64 } from '../data/botiquinesLogo';
import {
  COMPLIANCE_BANNER_HEX,
  COMPLIANCE_FORM_META,
  computeComplianceStats,
  createEmptyComplianceItems,
  generateCampInspectionPdf,
  generateComplianceInspectionExcel,
  generateKitchenInspectionPdf,
} from '../utils/checklistInspectionsExactForms';

export interface ComplianceInspectionViewProps {
  formCode: 'PECS-RE-SSA-28' | 'PECS-RE-SSA-27';
  inspections: ComplianceInspectionRecord[];
  catalog: ComplianceCatalogItem[];
  operationalAreas?: string[];
  canEdit: boolean;
  onSave: (
    nextInspections: ComplianceInspectionRecord[],
    nextCatalog: ComplianceCatalogItem[]
  ) => Promise<void> | void;
  onRequestConfirm?: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type ComplianceBandFilter = 'all' | 'high' | 'mid' | 'low';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDateDisplay(iso?: string): string {
  const s = String(iso || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s || '—';
}

function getComplianceBadge(pct: number, applicable: number): {
  label: string;
  className: string;
} {
  if (applicable === 0) {
    return {
      label: 'Sin evaluar',
      className:
        'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    };
  }
  if (pct >= 90) {
    return {
      label: `${pct}% Óptimo`,
      className:
        'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    };
  }
  if (pct >= 70) {
    return {
      label: `${pct}% Regular`,
      className:
        'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    };
  }
  return {
    label: `${pct}% Crítico`,
    className:
      'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  };
}

function normalizeRecordItems(
  formCode: 'PECS-RE-SSA-28' | 'PECS-RE-SSA-27',
  existing: ComplianceChecklistItem[]
): ComplianceChecklistItem[] {
  const byNum = new Map<number, ComplianceChecklistItem>();
  existing.forEach((it) => byNum.set(it.item, it));
  return COMPLIANCE_FORM_META[formCode].template.map((tpl) => {
    const prev = byNum.get(tpl.item);
    return {
      item: tpl.item,
      aspect: tpl.aspect,
      section: tpl.section,
      ...(tpl.subsection ? { subsection: tpl.subsection } : {}),
      status: prev?.status || '',
      observation: prev?.observation || '',
    };
  });
}

function SignaturePadInput({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value?: string;
  disabled?: boolean;
  onChange: (dataUrl: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvasRef.current!.width,
      y: ((e.clientY - rect.top) / rect.height) * canvasRef.current!.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || !canvasRef.current) return;
    drawingRef.current = true;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUp = () => {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    onChange(canvasRef.current.toDataURL('image/png'));
  };

  const clear = () => {
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    onChange('');
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onChange(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 truncate">
          {label}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {!disabled && (
            <>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
              >
                <Upload className="w-2.5 h-2.5" /> Subir
              </button>
              <button
                type="button"
                onClick={clear}
                className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-bold text-rose-600 hover:bg-rose-50"
              >
                Limpiar
              </button>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg"
            onChange={handleFile}
            className="hidden"
          />
        </div>
      </div>

      {value ? (
        <div className="h-20 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 overflow-hidden">
          <img src={value} alt={label} className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          width={320}
          height={90}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerLeave={handleUp}
          className={`w-full h-20 rounded-lg bg-white border border-dashed border-slate-300 touch-none ${
            disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-crosshair'
          }`}
        />
      )}
    </div>
  );
}

interface SectionGroup {
  key: string;
  section: string;
  subsection?: string;
  items: { item: ComplianceChecklistItem; index: number }[];
}

function groupChecklistItems(items: ComplianceChecklistItem[]): SectionGroup[] {
  const groups: SectionGroup[] = [];
  items.forEach((it, index) => {
    const key = `${it.section}__${it.subsection || ''}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.items.push({ item: it, index });
    } else {
      groups.push({
        key,
        section: it.section,
        subsection: it.subsection,
        items: [{ item: it, index }],
      });
    }
  });
  return groups;
}

export function ComplianceInspectionView({
  formCode,
  inspections,
  catalog,
  operationalAreas = [],
  canEdit,
  onSave,
  onRequestConfirm,
  onNotify,
}: ComplianceInspectionViewProps) {
  const meta = COMPLIANCE_FORM_META[formCode];
  const isKitchen = formCode === 'PECS-RE-SSA-28';

  const theme = isKitchen
    ? {
        iconBg: 'bg-amber-600 shadow-amber-600/20',
        primaryBtn: 'bg-amber-600 hover:bg-amber-700',
        accentText: 'text-amber-700 dark:text-amber-300',
        accentRing: 'focus:ring-amber-500/40',
        accentSoft: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800',
        kpiBar: 'text-amber-600 dark:text-amber-400',
        icon: <UtensilsCrossed className="w-5 h-5" />,
        subtitle:
          'Control de higiene del personal, cocina, equipos, almacenamiento y comedores',
        catalogLabel: 'Lugares / Comedores',
        catalogSingular: 'Lugar / Comedor',
        placePlaceholder: 'Ej. Cocina Principal / Comedor Campamento',
      }
    : {
        iconBg: 'bg-teal-600 shadow-teal-600/20',
        primaryBtn: 'bg-teal-600 hover:bg-teal-700',
        accentText: 'text-teal-700 dark:text-teal-300',
        accentRing: 'focus:ring-teal-500/40',
        accentSoft: 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800',
        kpiBar: 'text-teal-600 dark:text-teal-400',
        icon: <Tent className="w-5 h-5" />,
        subtitle:
          'Verificación de áreas aledañas, dormitorios, lavandería y planta envasadora de agua',
        catalogLabel: 'Campamentos / Bloques',
        catalogSingular: 'Campamento / Bloque',
        placePlaceholder: 'Ej. Campamento Central / Bloque A',
      };

  const [search, setSearch] = useState('');
  const [bandFilter, setBandFilter] = useState<ComplianceBandFilter>('all');
  const [isExporting, setIsExporting] = useState<string | null>(null);

  // Entry editor modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<ComplianceInspectionRecord>(() => ({
    id: '',
    formCode,
    responsable: '',
    lugar: '',
    fecha: todayIso(),
    hora: nowTime(),
    items: createEmptyComplianceItems(formCode),
    obsGenerales: '',
  }));

  // Reset open modals if user switches between Cocina y Comedor and Campamento tabs
  useEffect(() => {
    setEditorOpen(false);
    setPreviewRecord(null);
    setCatalogOpen(false);
    setSearch('');
    setBandFilter('all');
  }, [formCode]);

  // Catalog modal
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [newPlace, setNewPlace] = useState<{
    codigo: string;
    lugar: string;
    responsable: string;
    area: string;
  }>({ codigo: '', lugar: '', responsable: '', area: '' });

  // Preview modal
  const [previewRecord, setPreviewRecord] = useState<ComplianceInspectionRecord | null>(null);

  const sortedInspections = useMemo(() => {
    return [...inspections].sort((a, b) =>
      `${b.fecha || ''} ${b.hora || ''}`.localeCompare(`${a.fecha || ''} ${a.hora || ''}`)
    );
  }, [inspections]);

  const enriched = useMemo(
    () =>
      sortedInspections.map((rec) => ({
        record: rec,
        stats: computeComplianceStats(rec.items),
      })),
    [sortedInspections]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ record, stats }) => {
      if (bandFilter === 'high' && (stats.applicable === 0 || stats.pct < 90)) return false;
      if (bandFilter === 'mid' && (stats.applicable === 0 || stats.pct < 70 || stats.pct >= 90))
        return false;
      if (bandFilter === 'low' && (stats.applicable === 0 || stats.pct >= 70)) return false;
      if (!q) return true;
      return (
        record.lugar.toLowerCase().includes(q) ||
        record.responsable.toLowerCase().includes(q) ||
        (record.codigo || '').toLowerCase().includes(q) ||
        (record.obsGenerales || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, search, bandFilter]);

  const kpis = useMemo(() => {
    const total = enriched.length;
    const withData = enriched.filter((e) => e.stats.applicable > 0);
    const avgPct =
      withData.length > 0
        ? Math.round(
            withData.reduce((acc, e) => acc + e.stats.pct, 0) / withData.length
          )
        : 0;
    const totalNc = enriched.reduce((acc, e) => acc + e.stats.nc, 0);
    const compliantCount = withData.filter((e) => e.stats.pct >= 90).length;
    return { total, avgPct, totalNc, compliantCount };
  }, [enriched]);

  const liveStats = useMemo(
    () => computeComplianceStats(formState.items),
    [formState.items]
  );

  const groupedFormItems = useMemo(
    () => groupChecklistItems(formState.items),
    [formState.items]
  );

  const openCreateModal = () => {
    if (!canEdit) return;
    setEditingId(null);
    setFormState({
      id: `${isKitchen ? 'cocina' : 'camp'}-${Date.now()}`,
      formCode,
      catalogId: undefined,
      codigo: '',
      responsable: '',
      lugar: '',
      fecha: todayIso(),
      hora: nowTime(),
      items: createEmptyComplianceItems(formCode),
      obsGenerales: '',
      firmaMedicoDataUrl: undefined,
      firmaSsaDataUrl: undefined,
      firmaAreaDataUrl: undefined,
    });
    setEditorOpen(true);
  };

  const openEditModal = (rec: ComplianceInspectionRecord) => {
    setEditingId(rec.id);
    setFormState({
      ...rec,
      formCode,
      items: normalizeRecordItems(formCode, rec.items),
    });
    setEditorOpen(true);
  };

  const handleSelectCatalog = (catId: string) => {
    const found = catalog.find((c) => c.id === catId);
    if (!found) {
      setFormState((p) => ({ ...p, catalogId: undefined }));
      return;
    }
    setFormState((p) => ({
      ...p,
      catalogId: found.id,
      codigo: found.codigo || '',
      lugar: found.lugar,
      responsable: found.responsable || p.responsable,
    }));
  };

  const setItemChoice = (index: number, choice: ComplianceChoice) => {
    setFormState((prev) => {
      const next = prev.items.map((it, idx) =>
        idx === index
          ? { ...it, status: it.status === choice ? ('' as ComplianceChoice) : choice }
          : it
      );
      return { ...prev, items: next };
    });
  };

  const setItemObservation = (index: number, obs: string) => {
    setFormState((prev) => ({
      ...prev,
      items: prev.items.map((it, idx) =>
        idx === index ? { ...it, observation: obs } : it
      ),
    }));
  };

  const markIndicesCompliant = (indices?: number[]) => {
    const target = indices ? new Set(indices) : null;
    setFormState((prev) => ({
      ...prev,
      items: prev.items.map((it, idx) =>
        !target || target.has(idx) ? { ...it, status: 'C' as ComplianceChoice } : it
      ),
    }));
  };

  const handleSaveInspection = async () => {
    if (!canEdit) return;
    if (!formState.lugar.trim()) {
      onNotify?.(`Ingresa el lugar o selecciona un registro del catálogo.`, 'error');
      return;
    }
    if (!formState.responsable.trim()) {
      onNotify?.('Ingresa el nombre del responsable.', 'error');
      return;
    }
    const cleanRec: ComplianceInspectionRecord = {
      ...formState,
      formCode,
      lugar: formState.lugar.trim(),
      responsable: formState.responsable.trim(),
      fecha: formState.fecha || todayIso(),
      hora: formState.hora || nowTime(),
      updatedAt: new Date().toISOString(),
    };
    const nextList = editingId
      ? inspections.map((r) => (r.id === editingId ? cleanRec : r))
      : [cleanRec, ...inspections];
    await onSave(nextList, catalog);
    setEditorOpen(false);
    onNotify?.(
      editingId
        ? `${meta.shortTitle}: inspección actualizada.`
        : `${meta.shortTitle}: inspección guardada.`,
      'success'
    );
  };

  const handleDeleteInspection = (rec: ComplianceInspectionRecord) => {
    if (!canEdit) return;
    const doDelete = async () => {
      await onSave(
        inspections.filter((r) => r.id !== rec.id),
        catalog
      );
      onNotify?.('Inspección eliminada.', 'info');
    };
    if (onRequestConfirm) {
      onRequestConfirm(
        'Eliminar inspección',
        `¿Deseas eliminar la inspección de "${rec.lugar}" del ${formatDateDisplay(rec.fecha)}?`,
        doDelete,
        'Eliminar'
      );
    } else {
      void doDelete();
    }
  };

  const handleAddCatalogItem = async () => {
    if (!canEdit) return;
    if (!newPlace.lugar.trim()) {
      onNotify?.('Ingresa el nombre del lugar.', 'error');
      return;
    }
    const item: ComplianceCatalogItem = {
      id: `cat-${Date.now()}`,
      ...(newPlace.codigo.trim() ? { codigo: newPlace.codigo.trim() } : {}),
      lugar: newPlace.lugar.trim(),
      responsable: newPlace.responsable.trim(),
      ...(newPlace.area.trim() ? { area: newPlace.area.trim() } : {}),
    };
    await onSave(inspections, [...catalog, item]);
    setNewPlace({ codigo: '', lugar: '', responsable: '', area: '' });
    onNotify?.(`${theme.catalogSingular} agregado al catálogo.`, 'success');
  };

  const handleDeleteCatalogItem = async (id: string) => {
    if (!canEdit) return;
    await onSave(
      inspections,
      catalog.filter((c) => c.id !== id)
    );
    onNotify?.('Registro eliminado del catálogo.', 'info');
  };

  const handleDownloadPdf = async (rec: ComplianceInspectionRecord) => {
    const key = `pdf-${rec.id}`;
    setIsExporting(key);
    try {
      const normalized: ComplianceInspectionRecord = {
        ...rec,
        formCode,
        items: normalizeRecordItems(formCode, rec.items),
      };
      if (isKitchen) {
        await generateKitchenInspectionPdf(normalized);
      } else {
        await generateCampInspectionPdf(normalized);
      }
      onNotify?.(`PDF ${formCode} generado correctamente.`, 'success');
    } catch (err) {
      onNotify?.(
        `No se pudo generar el PDF: ${err instanceof Error ? err.message : String(err)}`,
        'error'
      );
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadExcel = async (rec: ComplianceInspectionRecord) => {
    const key = `xls-${rec.id}`;
    setIsExporting(key);
    try {
      const normalized: ComplianceInspectionRecord = {
        ...rec,
        formCode,
        items: normalizeRecordItems(formCode, rec.items),
      };
      await generateComplianceInspectionExcel(normalized);
      onNotify?.(`Excel ${formCode} generado correctamente.`, 'success');
    } catch (err) {
      onNotify?.(
        `No se pudo generar el Excel: ${err instanceof Error ? err.message : String(err)}`,
        'error'
      );
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-11 h-11 rounded-xl ${theme.iconBg} text-white flex items-center justify-center shrink-0 shadow-sm`}
          >
            {theme.icon}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                {meta.title}
              </h2>
              <span
                className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md border ${theme.accentSoft} ${theme.accentText}`}
              >
                {meta.code} · Rev. {meta.revision}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {theme.subtitle} ({meta.template.length} ítems · {meta.lastUpdated})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <MapPin className="w-3.5 h-3.5" />
            {theme.catalogLabel} ({catalog.length})
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreateModal}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ${theme.primaryBtn} text-white text-xs font-extrabold shadow-sm transition-colors`}
            >
              <Plus className="w-4 h-4" />
              Nueva inspección
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Inspecciones
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
            {kpis.total}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {catalog.length} {catalog.length === 1 ? 'lugar registrado' : 'lugares registrados'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Cumplimiento Prom.
          </div>
          <div className={`text-2xl font-extrabold mt-1 tabular-nums ${theme.kpiBar}`}>
            {kpis.total > 0 ? `${kpis.avgPct}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Sobre ítems aplicables (C / C+NC)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>No Cumple (NC)</span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
            {kpis.totalNc}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Hallazgos acumulados
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Óptimas (≥90%)</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {kpis.compliantCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            De {kpis.total} {kpis.total === 1 ? 'registro' : 'registros'}
          </div>
        </div>
      </div>

      {/* Filters & History Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por lugar, responsable, código u observación..."
              className={`w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 ${theme.accentRing}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'high', label: '≥90%' },
                { id: 'mid', label: '70–89%' },
                { id: 'low', label: '<70%' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBandFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                  bandFilter === opt.id
                    ? `${theme.primaryBtn} text-white border-transparent`
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {inspections.length === 0
                  ? `Aún no hay inspecciones de ${meta.shortTitle}`
                  : 'Ningún registro coincide con los filtros'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {inspections.length === 0
                  ? `Crea la primera inspección oficial ${meta.code} para generar su PDF y Excel exactos.`
                  : 'Ajusta la búsqueda o el filtro de cumplimiento.'}
              </p>
            </div>
            {canEdit && inspections.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ${theme.primaryBtn} text-white text-xs font-extrabold`}
              >
                <Plus className="w-4 h-4" /> Registrar primera inspección
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Fecha / Hora</th>
                  <th className="py-2.5 px-4">Lugar</th>
                  <th className="py-2.5 px-4">Responsable</th>
                  <th className="py-2.5 px-4 text-center">C / NC / NA</th>
                  <th className="py-2.5 px-4 text-center">Cumplimiento</th>
                  <th className="py-2.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filtered.map(({ record, stats }) => {
                  const badge = getComplianceBadge(stats.pct, stats.applicable);
                  return (
                    <tr
                      key={record.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {formatDateDisplay(record.fecha)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {record.hora || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {record.lugar}
                        </div>
                        {record.codigo && (
                          <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Cód: {record.codigo}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-medium">
                        {record.responsable}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap font-bold tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {stats.c}
                        </span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className="text-rose-600 dark:text-rose-400">
                          {stats.nc}
                        </span>
                        <span className="text-slate-400 mx-1">/</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {stats.na}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Vista previa del formato oficial"
                            onClick={() => setPreviewRecord(record)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Descargar PDF exacto"
                            disabled={isExporting === `pdf-${record.id}`}
                            onClick={() => void handleDownloadPdf(record)}
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Descargar Excel exacto"
                            disabled={isExporting === `xls-${record.id}`}
                            onClick={() => void handleDownloadExcel(record)}
                            className="p-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                title="Editar inspección"
                                onClick={() => openEditModal(record)}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Eliminar inspección"
                                onClick={() => handleDeleteInspection(record)}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Editor de Inspección */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl ${theme.iconBg} text-white flex items-center justify-center shrink-0`}
                >
                  {theme.icon}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                    {editingId ? 'Editar' : 'Nueva'} {meta.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Formato oficial {meta.code} · Rev. {meta.revision} ({meta.lastUpdated})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-4 sm:p-5 space-y-5 flex-1">
              {/* General Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50/80 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                {catalog.length > 0 && (
                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                      Seleccionar desde catálogo (autocompleta datos)
                    </label>
                    <select
                      value={formState.catalogId || ''}
                      onChange={(e) => handleSelectCatalog(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                    >
                      <option value="">— Ingreso manual —</option>
                      {catalog.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.codigo ? `[${c.codigo}] ` : ''}
                          {c.lugar}
                          {c.responsable ? ` · ${c.responsable}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Responsable *
                  </label>
                  <input
                    type="text"
                    value={formState.responsable}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, responsable: e.target.value }))
                    }
                    placeholder="Nombre del responsable"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Lugar *
                  </label>
                  <input
                    type="text"
                    value={formState.lugar}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, lugar: e.target.value }))
                    }
                    placeholder={theme.placePlaceholder}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={formState.fecha}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, fecha: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Hora
                  </label>
                  <input
                    type="time"
                    value={formState.hora}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, hora: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Código interno (opcional)
                  </label>
                  <input
                    type="text"
                    value={formState.codigo || ''}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, codigo: e.target.value }))
                    }
                    placeholder="Ej. COM-01 / CAMP-01"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Live Compliance Strip */}
              <div className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur rounded-xl border border-slate-200 dark:border-slate-700 p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    C: {liveStats.c}
                  </span>
                  <span className="text-rose-700 dark:text-rose-400">
                    NC: {liveStats.nc}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">
                    NA: {liveStats.na}
                  </span>
                  <span className="text-slate-400">
                    Pend.: {liveStats.pending}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[11px] ${
                      getComplianceBadge(liveStats.pct, liveStats.applicable).className
                    }`}
                  >
                    {liveStats.applicable > 0
                      ? `${liveStats.pct}% Cumplimiento`
                      : 'Sin calificar'}
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => markIndicesCompliant()}
                    className="px-3 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-100"
                  >
                    Marcar todos C
                  </button>
                )}
              </div>

              {/* Checklist grouped by section */}
              <div className="space-y-4">
                {groupedFormItems.map((group) => {
                  const groupIndices = group.items.map((x) => x.index);
                  return (
                    <div
                      key={group.key}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      <div
                        className="px-4 py-2 flex items-center justify-between gap-2 border-b border-slate-300/60 text-slate-900"
                        style={{ backgroundColor: COMPLIANCE_BANNER_HEX }}
                      >
                        <div className="text-xs font-extrabold tracking-tight">
                          {group.section}
                          {group.subsection ? (
                            <span className="font-semibold opacity-80">
                              {' '}
                              / {group.subsection}
                            </span>
                          ) : null}
                          <span className="ml-2 text-[10px] font-bold opacity-75">
                            ({group.items.length} ítems)
                          </span>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => markIndicesCompliant(groupIndices)}
                            className="px-2 py-0.5 rounded bg-white/80 hover:bg-white text-[10px] font-extrabold text-slate-800 border border-slate-400/40"
                          >
                            Todos C
                          </button>
                        )}
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {group.items.map(({ item, index }) => (
                          <div
                            key={item.item}
                            className="p-3 flex flex-col lg:flex-row lg:items-center gap-2.5 bg-white dark:bg-slate-900"
                          >
                            <div className="flex items-start gap-2.5 flex-1 min-w-0">
                              <span className="w-7 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-extrabold text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0 tabular-nums">
                                {item.item}
                              </span>
                              <p className="text-xs text-slate-800 dark:text-slate-200 leading-snug">
                                {item.aspect}
                              </p>
                            </div>
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
                                {(['C', 'NC', 'NA'] as const).map((choice) => {
                                  const active = item.status === choice;
                                  const activeCls =
                                    choice === 'C'
                                      ? 'bg-emerald-600 text-white'
                                      : choice === 'NC'
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-slate-600 text-white';
                                  return (
                                    <button
                                      key={choice}
                                      type="button"
                                      disabled={!canEdit}
                                      onClick={() => setItemChoice(index, choice)}
                                      className={`w-10 py-1.5 text-[11px] font-extrabold transition-colors ${
                                        active
                                          ? activeCls
                                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                                      }`}
                                    >
                                      {choice}
                                    </button>
                                  );
                                })}
                              </div>
                              <input
                                type="text"
                                disabled={!canEdit}
                                value={item.observation}
                                onChange={(e) =>
                                  setItemObservation(index, e.target.value)
                                }
                                placeholder="Observación..."
                                className="flex-1 sm:w-48 lg:w-52 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-800 dark:text-slate-100"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Observaciones Generales */}
              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                  Observaciones Generales
                </label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={formState.obsGenerales}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, obsGenerales: e.target.value }))
                  }
                  placeholder="Hallazgos generales, acciones correctivas, responsables y plazos..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100"
                />
              </div>

              {/* 3 Signatures */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <SignaturePadInput
                  label={meta.sigLabels[0]}
                  value={formState.firmaMedicoDataUrl}
                  disabled={!canEdit}
                  onChange={(url) =>
                    setFormState((p) => ({ ...p, firmaMedicoDataUrl: url || undefined }))
                  }
                />
                <SignaturePadInput
                  label={meta.sigLabels[1]}
                  value={formState.firmaSsaDataUrl}
                  disabled={!canEdit}
                  onChange={(url) =>
                    setFormState((p) => ({ ...p, firmaSsaDataUrl: url || undefined }))
                  }
                />
                <SignaturePadInput
                  label={meta.sigLabels[2]}
                  value={formState.firmaAreaDataUrl}
                  disabled={!canEdit}
                  onChange={(url) =>
                    setFormState((p) => ({ ...p, firmaAreaDataUrl: url || undefined }))
                  }
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(formState)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold hover:bg-rose-100"
                >
                  <FileDown className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadExcel(formState)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  Cancelar
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void handleSaveInspection()}
                    className={`px-5 py-2 rounded-xl ${theme.primaryBtn} text-white text-xs font-extrabold shadow-sm`}
                  >
                    Guardar Inspección
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Catálogo de Lugares */}
      {catalogOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-4 h-4" />
                Catálogo de {theme.catalogLabel}
              </h3>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {canEdit && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <input
                    type="text"
                    value={newPlace.codigo}
                    onChange={(e) =>
                      setNewPlace((p) => ({ ...p, codigo: e.target.value }))
                    }
                    placeholder="Código (ej. COM-01)"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <input
                    type="text"
                    value={newPlace.lugar}
                    onChange={(e) =>
                      setNewPlace((p) => ({ ...p, lugar: e.target.value }))
                    }
                    placeholder={`${theme.catalogSingular} *`}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <input
                    type="text"
                    value={newPlace.responsable}
                    onChange={(e) =>
                      setNewPlace((p) => ({ ...p, responsable: e.target.value }))
                    }
                    placeholder="Responsable habitual"
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  {operationalAreas.length > 0 ? (
                    <select
                      value={newPlace.area}
                      onChange={(e) =>
                        setNewPlace((p) => ({ ...p, area: e.target.value }))
                      }
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">Área (opcional)</option>
                      {operationalAreas.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={newPlace.area}
                      onChange={(e) =>
                        setNewPlace((p) => ({ ...p, area: e.target.value }))
                      }
                      placeholder="Área (opcional)"
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => void handleAddCatalogItem()}
                    className={`sm:col-span-2 py-2 rounded-lg ${theme.primaryBtn} text-white text-xs font-extrabold`}
                  >
                    + Agregar al catálogo
                  </button>
                </div>
              )}

              {catalog.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No hay {theme.catalogLabel.toLowerCase()} registrados aún.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {catalog.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 flex items-center justify-between gap-2 bg-white dark:bg-slate-900"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {c.codigo ? `[${c.codigo}] ` : ''}
                          {c.lugar}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {c.responsable || 'Sin responsable'}
                          {c.area ? ` · ${c.area}` : ''}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCatalogItem(c.id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Vista Previa del Formato Oficial */}
      {previewRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Vista previa oficial · {meta.code}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {previewRecord.lugar} — {formatDateDisplay(previewRecord.fecha)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(previewRecord)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  <FileDown className="w-3.5 h-3.5" /> Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadExcel(previewRecord)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Descargar Excel
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewRecord(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-3 sm:p-6 flex-1">
              <div className="bg-white text-slate-900 mx-auto max-w-[780px] shadow-md border border-slate-300 p-4 sm:p-6 text-[10px] leading-tight">
                {/* Official Header */}
                <table className="w-full border-collapse border-2 border-black mb-0">
                  <tbody>
                    <tr>
                      <td
                        rowSpan={3}
                        className="border border-black p-1.5 w-[26%] text-center align-middle"
                      >
                        <img
                          src={`data:image/png;base64,${EMBEDDED_LOGO_B64}`}
                          alt="PECS"
                          className="h-10 mx-auto object-contain"
                        />
                      </td>
                      <td
                        colSpan={3}
                        className="border border-black py-1 px-2 text-center font-bold text-xs"
                      >
                        {meta.title}
                      </td>
                    </tr>
                    <tr>
                      <td
                        rowSpan={2}
                        className="border border-black py-1 px-2 text-center w-[38%]"
                      >
                        <div className="font-bold">{meta.docLabel}</div>
                        <div>{meta.code}</div>
                      </td>
                      <td className="border border-black py-0.5 px-2 text-center font-bold w-[18%]">
                        Última Actualización:
                      </td>
                      <td className="border border-black py-0.5 px-2 text-center w-[18%]">
                        {meta.lastUpdated}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black py-0.5 px-2 text-center font-bold">
                        Revisión: {meta.revision}
                      </td>
                      <td className="border border-black py-0.5 px-2 text-center">
                        Página 1 de {isKitchen ? '2' : '1'}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Metadata rows */}
                <table className="w-full border-collapse border-x-2 border-b-2 border-black mb-2">
                  <tbody>
                    <tr>
                      <td colSpan={3} className="border border-black py-1 px-1.5">
                        <strong>Responsable:</strong> {previewRecord.responsable || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-black py-1 px-1.5 w-[50%]">
                        <strong>Lugar:</strong> {previewRecord.lugar || '—'}
                      </td>
                      <td className="border border-black py-1 px-1.5 w-[25%]">
                        <strong>Hora:</strong> {previewRecord.hora || '—'}
                      </td>
                      <td className="border border-black py-1 px-1.5 w-[25%]">
                        <strong>Fecha:</strong> {formatDateDisplay(previewRecord.fecha)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Checklist table */}
                {(() => {
                  const previewItems = normalizeRecordItems(formCode, previewRecord.items);
                  const previewStats = computeComplianceStats(previewItems);
                  const previewGroups = groupChecklistItems(previewItems);
                  return (
                    <>
                      <table className="w-full border-collapse border-2 border-black">
                        <thead>
                          <tr className="font-bold text-center">
                            <th className="border border-black py-1 w-[5%]">Ítem</th>
                            <th className="border border-black py-1 w-[52%]">Aspectos</th>
                            <th className="border border-black py-1 w-[5%]">C</th>
                            <th className="border border-black py-1 w-[5%]">NC</th>
                            <th className="border border-black py-1 w-[5%]">NA</th>
                            <th className="border border-black py-1 w-[28%]">
                              Observaciones
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {previewGroups.map((g) => (
                            <FragmentRows key={g.key} group={g} />
                          ))}
                          {!isKitchen && (
                            <tr className="font-bold">
                              <td
                                colSpan={2}
                                className="border border-black py-1 text-center"
                              >
                                PUNTUACIÓN
                              </td>
                              <td className="border border-black py-1 text-center">
                                {previewStats.c}
                              </td>
                              <td className="border border-black py-1 text-center">
                                {previewStats.nc}
                              </td>
                              <td className="border border-black py-1 text-center">
                                {previewStats.na}
                              </td>
                              <td className="border border-black py-1 px-1 text-center">
                                {previewStats.applicable > 0
                                  ? `${previewStats.pct}% Cumplimiento`
                                  : ''}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>

                      {/* Observaciones Generales (Cocina arriba de firmas, Campamento abajo) */}
                      {isKitchen && (
                        <div className="border-x-2 border-b-2 border-black mt-0">
                          <div className="font-bold text-center border-b border-black py-0.5">
                            Observaciones Generales
                          </div>
                          <div className="p-2 min-h-[54px] whitespace-pre-wrap">
                            {previewRecord.obsGenerales || ''}
                          </div>
                        </div>
                      )}

                      {/* Signatures */}
                      {isKitchen ? (
                        <div className="mt-8 space-y-6 px-4">
                          <div className="grid grid-cols-2 gap-16">
                            <PreviewSig
                              label={meta.sigLabels[0]}
                              src={previewRecord.firmaMedicoDataUrl}
                            />
                            <PreviewSig
                              label={meta.sigLabels[2]}
                              src={previewRecord.firmaAreaDataUrl}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-16">
                            <PreviewSig
                              label={meta.sigLabels[1]}
                              src={previewRecord.firmaSsaDataUrl}
                            />
                            <div />
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-6 mt-8 px-2">
                          <PreviewSig
                            label={meta.sigLabels[0]}
                            src={previewRecord.firmaMedicoDataUrl}
                          />
                          <PreviewSig
                            label={meta.sigLabels[1]}
                            src={previewRecord.firmaSsaDataUrl}
                          />
                          <PreviewSig
                            label={meta.sigLabels[2]}
                            src={previewRecord.firmaAreaDataUrl}
                          />
                        </div>
                      )}

                      {/* Legend */}
                      <div className="mt-4 text-[9px] space-y-0.5 px-1">
                        <div>
                          <strong>C:</strong> Cumple
                        </div>
                        <div>
                          <strong>NC:</strong> No Cumple
                        </div>
                        <div>
                          <strong>N/A:</strong> No Aplica
                        </div>
                      </div>

                      {!isKitchen && (
                        <div className="border-2 border-black mt-3">
                          <div className="font-bold px-1.5 py-0.5 border-b border-black text-[9px]">
                            OBSERVACIONES GENERALES:
                          </div>
                          <div className="p-2 min-h-[54px] whitespace-pre-wrap">
                            {previewRecord.obsGenerales || ''}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FragmentRows({ group }: { group: SectionGroup }) {
  return (
    <>
      <tr>
        <td
          colSpan={6}
          className="border border-black py-0.5 px-1.5 text-center font-bold"
          style={{ backgroundColor: COMPLIANCE_BANNER_HEX }}
        >
          {group.subsection ? `${group.section} — ${group.subsection}` : group.section}
        </td>
      </tr>
      {group.items.map(({ item }) => (
        <tr key={item.item}>
          <td className="border border-black py-0.5 text-center tabular-nums">
            {item.item}
          </td>
          <td className="border border-black py-0.5 px-1.5">{item.aspect}</td>
          <td className="border border-black py-0.5 text-center font-bold">
            {item.status === 'C' ? 'X' : ''}
          </td>
          <td className="border border-black py-0.5 text-center font-bold">
            {item.status === 'NC' ? 'X' : ''}
          </td>
          <td className="border border-black py-0.5 text-center font-bold">
            {item.status === 'NA' ? 'X' : ''}
          </td>
          <td className="border border-black py-0.5 px-1">{item.observation}</td>
        </tr>
      ))}
    </>
  );
}

function PreviewSig({ label, src }: { label: string; src?: string }) {
  return (
    <div className="text-center">
      <div className="h-10 flex items-end justify-center mb-0.5">
        {src ? (
          <img src={src} alt={label} className="max-h-10 max-w-full object-contain" />
        ) : null}
      </div>
      <div className="border-t-2 border-black pt-0.5 font-bold text-[9px]">
        {label}
      </div>
    </div>
  );
}
