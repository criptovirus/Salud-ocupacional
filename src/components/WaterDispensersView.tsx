import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Droplets,
  Edit3,
  Eye,
  FileDown,
  FileSpreadsheet,
  MapPin,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  WATER_DISPENSER_ASPECTS,
  type WaterDispenserCatalogItem,
  type WaterDispenserInspection,
  type WaterDispenserItemEntry,
  type WaterDispenserScoreChoice,
} from '../types/sso';
import { EMBEDDED_LOGO_B64 } from '../data/botiquinesLogo';
import {
  computeWaterDispenserScore,
  createEmptyWaterDispenserItems,
  generateWaterDispenserExcel,
  generateWaterDispenserPdf,
  getWaterDispenserRating,
} from '../utils/waterDispensersExactForms';

interface WaterDispensersViewProps {
  inspections: WaterDispenserInspection[];
  catalog: WaterDispenserCatalogItem[];
  operationalAreas?: string[];
  canEdit: boolean;
  onSave: (
    nextInspections: WaterDispenserInspection[],
    nextCatalog: WaterDispenserCatalogItem[]
  ) => Promise<void> | void;
  onRequestConfirm?: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type RatingFilter = 'all' | 'satisfactorio' | 'bueno' | 'regular' | 'malo';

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
        <span className="text-[10px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          {label}
        </span>
        <div className="flex items-center gap-1.5">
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
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={handleFile}
      />
      {value ? (
        <div className="h-20 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-2">
          <img
            src={value}
            alt={label}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          width={360}
          height={90}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerLeave={handleUp}
          className="w-full h-20 rounded-lg bg-white border border-dashed border-slate-300 touch-none cursor-crosshair"
        />
      )}
    </div>
  );
}

export function WaterDispensersView({
  inspections,
  catalog,
  operationalAreas = [],
  canEdit,
  onSave,
  onRequestConfirm,
  onNotify,
}: WaterDispensersViewProps) {
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>('all');

  // Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<WaterDispenserInspection>(() => ({
    id: '',
    responsable: '',
    ubicacion: '',
    fecha: todayIso(),
    hora: nowTime(),
    items: createEmptyWaterDispenserItems(),
    score: 0,
    obsGenerales: '',
  }));
  const [saving, setSaving] = useState(false);

  // Catalog Modal
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [newCatCodigo, setNewCatCodigo] = useState('');
  const [newCatUbicacion, setNewCatUbicacion] = useState('');
  const [newCatResponsable, setNewCatResponsable] = useState('');
  const [newCatArea, setNewCatArea] = useState('');

  // Preview Modal
  const [previewRecord, setPreviewRecord] =
    useState<WaterDispenserInspection | null>(null);

  useEffect(() => {
    const score = computeWaterDispenserScore(draft.items);
    if (score !== draft.score) {
      setDraft((prev) => ({ ...prev, score }));
    }
  }, [draft.items, draft.score]);

  const sortedInspections = useMemo(
    () =>
      [...inspections].sort((a, b) =>
        `${b.fecha || ''} ${b.hora || ''}`.localeCompare(`${a.fecha || ''} ${a.hora || ''}`)
      ),
    [inspections]
  );

  const filteredInspections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedInspections.filter((rec) => {
      if (q) {
        const hay = `${rec.ubicacion} ${rec.responsable} ${rec.codigo || ''} ${rec.obsGenerales || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (ratingFilter === 'satisfactorio' && rec.score < 9) return false;
      if (ratingFilter === 'bueno' && (rec.score < 7 || rec.score > 8)) return false;
      if (ratingFilter === 'regular' && (rec.score < 5 || rec.score > 6)) return false;
      if (ratingFilter === 'malo' && rec.score > 4) return false;
      return true;
    });
  }, [sortedInspections, search, ratingFilter]);

  const kpis = useMemo(() => {
    const total = inspections.length;
    if (total === 0) {
      return { total: 0, avg: '0.0', satisfactory: 0, attention: 0 };
    }
    const sum = inspections.reduce((acc, r) => acc + (r.score ?? 0), 0);
    const satisfactory = inspections.filter((r) => r.score >= 9).length;
    const attention = inspections.filter((r) => r.score <= 6).length;
    return {
      total,
      avg: (sum / total).toFixed(1),
      satisfactory,
      attention,
    };
  }, [inspections]);

  const openNewInspection = () => {
    setEditingId(null);
    setDraft({
      id: `disp-${Date.now()}`,
      responsable: '',
      ubicacion: '',
      fecha: todayIso(),
      hora: nowTime(),
      items: createEmptyWaterDispenserItems(),
      score: 0,
      obsGenerales: '',
      firmaMedicoDataUrl: '',
      firmaAreaDataUrl: '',
    });
    setFormOpen(true);
  };

  const openEditInspection = (rec: WaterDispenserInspection) => {
    setEditingId(rec.id);
    const items: WaterDispenserItemEntry[] = WATER_DISPENSER_ASPECTS.map((aspect, idx) => {
      const existing = rec.items?.[idx];
      return {
        item: idx + 1,
        aspect: existing?.aspect || aspect,
        score: existing?.score || '',
        observation: existing?.observation || '',
      };
    });
    setDraft({
      ...rec,
      items,
      score: computeWaterDispenserScore(items),
    });
    setFormOpen(true);
  };

  const handleSelectCatalog = (catId: string) => {
    const found = catalog.find((c) => c.id === catId);
    if (!found) return;
    setDraft((prev) => ({
      ...prev,
      dispenserId: found.id,
      codigo: found.codigo || prev.codigo,
      ubicacion: found.ubicacion,
      responsable: found.responsable || prev.responsable,
    }));
  };

  const setItemScore = (idx: number, score: WaterDispenserScoreChoice) => {
    setDraft((prev) => {
      const nextItems = prev.items.map((it, i) =>
        i === idx ? { ...it, score: it.score === score ? '' : score } : it
      );
      return {
        ...prev,
        items: nextItems,
        score: computeWaterDispenserScore(nextItems),
      };
    });
  };

  const setItemObs = (idx: number, observation: string) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((it, i) => (i === idx ? { ...it, observation } : it)),
    }));
  };

  const markAllYes = () => {
    setDraft((prev) => {
      const nextItems = prev.items.map((it) => ({ ...it, score: 'SI' as const }));
      return { ...prev, items: nextItems, score: 10 };
    });
  };

  const handleSaveInspection = async () => {
    if (!draft.ubicacion.trim()) {
      onNotify?.('Ingresa o selecciona la ubicación del dispensador.', 'info');
      return;
    }
    if (!draft.responsable.trim()) {
      onNotify?.('Ingresa el nombre del responsable.', 'info');
      return;
    }
    setSaving(true);
    try {
      const finalRecord: WaterDispenserInspection = {
        ...draft,
        ubicacion: draft.ubicacion.trim(),
        responsable: draft.responsable.trim(),
        score: computeWaterDispenserScore(draft.items),
        updatedAt: new Date().toISOString(),
      };
      const nextList = editingId
        ? inspections.map((r) => (r.id === editingId ? finalRecord : r))
        : [finalRecord, ...inspections];
      await onSave(nextList, catalog);
      setFormOpen(false);
      onNotify?.(
        editingId
          ? 'Inspección de dispensador actualizada.'
          : 'Inspección de dispensador registrada.',
        'success'
      );
    } catch {
      onNotify?.('No se pudo guardar la inspección.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInspection = (rec: WaterDispenserInspection) => {
    const doDelete = async () => {
      const nextList = inspections.filter((r) => r.id !== rec.id);
      await onSave(nextList, catalog);
      onNotify?.('Inspección eliminada.', 'info');
    };
    if (onRequestConfirm) {
      onRequestConfirm(
        'Eliminar inspección',
        `¿Deseas eliminar la inspección de "${rec.ubicacion}" (${formatDateDisplay(rec.fecha)})?`,
        () => {
          void doDelete();
        },
        'Eliminar'
      );
    } else {
      void doDelete();
    }
  };

  const handleAddCatalogItem = async () => {
    if (!newCatUbicacion.trim()) {
      onNotify?.('Ingresa la ubicación del dispensador.', 'info');
      return;
    }
    const item: WaterDispenserCatalogItem = {
      id: `dcat-${Date.now()}`,
      codigo: newCatCodigo.trim() || undefined,
      ubicacion: newCatUbicacion.trim(),
      responsable: newCatResponsable.trim(),
      area: newCatArea.trim() || undefined,
    };
    const nextCatalog = [...catalog, item];
    await onSave(inspections, nextCatalog);
    setNewCatCodigo('');
    setNewCatUbicacion('');
    setNewCatResponsable('');
    setNewCatArea('');
    onNotify?.('Dispensador agregado al catálogo.', 'success');
  };

  const handleDeleteCatalogItem = async (id: string) => {
    const nextCatalog = catalog.filter((c) => c.id !== id);
    await onSave(inspections, nextCatalog);
    onNotify?.('Dispensador removido del catálogo.', 'info');
  };

  const liveRating = getWaterDispenserRating(draft.score);

  return (
    <div className="space-y-4">
      {/* Encabezado y KPIs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                Inspección de Dispensadores de Agua
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Formato oficial PECS-SSA-DM-10 · Revisión 02 · Exportación PDF y Excel exacta
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5" />
              Dispensadores ({catalog.length})
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openNewInspection}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold shadow-sm transition-colors"
              >
                <Plus className="w-4 h-4" />
                Nueva Inspección
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Inspecciones Registradas
            </div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {kpis.total}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
              Puntuación Promedio
            </div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-2xl font-black text-sky-600 dark:text-sky-400 tabular-nums">
                {kpis.avg}
              </span>
              <span className="text-xs font-bold text-slate-400">/ 10</span>
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/30 p-3">
            <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
              Satisfactorios (9–10)
            </div>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
              {kpis.satisfactory}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/30 p-3">
            <div className="text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
              Regular / Malo (≤6)
            </div>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums">
              {kpis.attention}
            </div>
          </div>
        </div>
      </div>

      {/* Filtros y tabla historial */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar ubicación, responsable o código..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Todos'],
                ['satisfactorio', 'Satisfactorio'],
                ['bueno', 'Bueno'],
                ['regular', 'Regular'],
                ['malo', 'Insatisfactorio'],
              ] as Array<[RatingFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRatingFilter(id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  ratingFilter === id
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="text-left px-4 py-2.5">Fecha / Hora</th>
                <th className="text-left px-4 py-2.5">Ubicación</th>
                <th className="text-left px-4 py-2.5">Responsable</th>
                <th className="text-center px-4 py-2.5">Puntuación</th>
                <th className="text-center px-4 py-2.5">Evaluación</th>
                <th className="text-right px-4 py-2.5">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredInspections.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                    <Droplets className="w-7 h-7 mx-auto mb-2 text-sky-400 opacity-70" />
                    <div className="font-semibold text-sm">
                      Aún no hay inspecciones de dispensadores registradas
                    </div>
                    <p className="text-xs mt-1">
                      Usa el botón <strong>Nueva Inspección</strong> para completar el formato PECS-SSA-DM-10.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredInspections.map((rec) => {
                  const rating = getWaterDispenserRating(rec.score);
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {formatDateDisplay(rec.fecha)}
                        </div>
                        <div className="text-[10px] text-slate-500">{rec.hora || '—'}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-bold text-slate-800 dark:text-slate-100">
                          {rec.ubicacion}
                        </div>
                        {rec.codigo && (
                          <div className="text-[10px] text-slate-500">Código: {rec.codigo}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                        {rec.responsable || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className="text-sm font-black text-slate-900 dark:text-white tabular-nums">
                          {rec.score}/10
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${rating.badgeClass}`}
                        >
                          {rating.shortLabel}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewRecord(rec)}
                            title="Vista previa oficial"
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void generateWaterDispenserPdf(rec)}
                            title="Descargar PDF exacto"
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600"
                          >
                            <FileDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void generateWaterDispenserExcel(rec)}
                            title="Descargar Excel exacto"
                            className="p-1.5 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-600"
                          >
                            <FileSpreadsheet className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditInspection(rec)}
                                title="Editar inspección"
                                className="p-1.5 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950/50 text-sky-600"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteInspection(rec)}
                                title="Eliminar"
                                className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-4 h-4" />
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
      </div>

      {/* ===================== MODAL FORMULARIO DASHBOARD ===================== */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-sky-50/70 dark:bg-sky-950/30">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  {editingId ? 'Editar Inspección' : 'Nueva Inspección'} — Dispensador de Agua
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  PECS-SSA-DM-10 · Marca SI (1 pt) o NO (0 pts) en cada uno de los 10 aspectos
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Selección rápida de catálogo + metadatos */}
              {catalog.length > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Seleccionar dispensador del catálogo (auto-llena datos)
                  </label>
                  <select
                    value={draft.dispenserId || ''}
                    onChange={(e) => handleSelectCatalog(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="">— Seleccionar o escribir manualmente abajo —</option>
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.codigo ? `[${c.codigo}] ` : ''}
                        {c.ubicacion}
                        {c.responsable ? ` · ${c.responsable}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Responsable *
                  </label>
                  <input
                    type="text"
                    value={draft.responsable}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, responsable: e.target.value }))
                    }
                    placeholder="Nombre completo del responsable"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Ubicación *
                  </label>
                  <input
                    type="text"
                    value={draft.ubicacion}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, ubicacion: e.target.value }))
                    }
                    placeholder="Ej. Área Administrativa / Comedor / Base"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Fecha
                  </label>
                  <input
                    type="date"
                    value={draft.fecha}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, fecha: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Hora
                  </label>
                  <input
                    type="time"
                    value={draft.hora}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, hora: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Puntuación en vivo
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">
                        {draft.score} / 10
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-extrabold ${liveRating.badgeClass}`}
                      >
                        {liveRating.label}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={markAllYes}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold shrink-0"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Todos SI
                  </button>
                </div>
              </div>

              {/* Tabla interactiva de los 10 aspectos */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="w-10 px-2 py-2 text-center">#</th>
                      <th className="text-left px-3 py-2">Aspecto</th>
                      <th className="w-28 px-2 py-2 text-center">Puntuación</th>
                      <th className="px-3 py-2 text-left">Observaciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {draft.items.map((row, idx) => (
                      <tr key={row.item} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-2 py-2 text-center font-bold text-slate-500">
                          {row.item}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-100">
                          {row.aspect}
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setItemScore(idx, 'SI')}
                              className={`px-2.5 py-1 rounded-md border text-[11px] font-extrabold transition-colors ${
                                row.score === 'SI'
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-500 hover:border-emerald-400'
                              }`}
                            >
                              SI
                            </button>
                            <button
                              type="button"
                              onClick={() => setItemScore(idx, 'NO')}
                              className={`px-2.5 py-1 rounded-md border text-[11px] font-extrabold transition-colors ${
                                row.score === 'NO'
                                  ? 'bg-rose-600 border-rose-600 text-white'
                                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-500 hover:border-rose-400'
                              }`}
                            >
                              NO
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={row.observation}
                            onChange={(e) => setItemObs(idx, e.target.value)}
                            placeholder="Opcional..."
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Observaciones generales */}
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Observaciones Generales
                </label>
                <textarea
                  rows={3}
                  value={draft.obsGenerales}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, obsGenerales: e.target.value }))
                  }
                  placeholder="Observaciones adicionales sobre limpieza, cambio de botellón o mantenimiento..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Firmas opcionales */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SignaturePadInput
                  label="Firma — Departamento Médico"
                  value={draft.firmaMedicoDataUrl}
                  onChange={(val) =>
                    setDraft((prev) => ({ ...prev, firmaMedicoDataUrl: val }))
                  }
                />
                <SignaturePadInput
                  label="Firma — Responsable Área de Trabajo"
                  value={draft.firmaAreaDataUrl}
                  onChange={(val) =>
                    setDraft((prev) => ({ ...prev, firmaAreaDataUrl: val }))
                  }
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void generateWaterDispenserPdf(draft)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                <FileDown className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                type="button"
                onClick={() => void generateWaterDispenserExcel(draft)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveInspection()}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-50"
              >
                {saving ? 'Guardando...' : 'Guardar Inspección'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL CATÁLOGO DISPENSADORES ===================== */}
      {catalogOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Catálogo de Dispensadores de Agua
              </h3>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {canEdit && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    placeholder="Código (opcional, ej. DISP-01)"
                    value={newCatCodigo}
                    onChange={(e) => setNewCatCodigo(e.target.value)}
                  />
                  <input
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    placeholder="Ubicación * (ej. Comedor Base)"
                    value={newCatUbicacion}
                    onChange={(e) => setNewCatUbicacion(e.target.value)}
                  />
                  <input
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    placeholder="Responsable por defecto"
                    value={newCatResponsable}
                    onChange={(e) => setNewCatResponsable(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <input
                      list="water-areas-list"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                      placeholder="Área (opcional)"
                      value={newCatArea}
                      onChange={(e) => setNewCatArea(e.target.value)}
                    />
                    <datalist id="water-areas-list">
                      {operationalAreas.map((a) => (
                        <option key={a} value={a} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() => void handleAddCatalogItem()}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shrink-0"
                    >
                      Agregar
                    </button>
                  </div>
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {catalog.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Sin dispensadores registrados en el catálogo.
                  </div>
                ) : (
                  catalog.map((c) => (
                    <div
                      key={c.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white dark:bg-slate-900"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {c.codigo ? `${c.codigo} — ` : ''}
                          {c.ubicacion}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {c.responsable || 'Sin responsable'}
                          {c.area ? ` · ${c.area}` : ''}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCatalogItem(c.id)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL VISTA PREVIA EXACTA ===================== */}
      {previewRecord && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                Vista Previa Oficial — PECS-SSA-DM-10
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void generateWaterDispenserPdf(previewRecord)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold"
                >
                  <FileDown className="w-3.5 h-3.5" /> Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={() => void generateWaterDispenserExcel(previewRecord)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Descargar Excel
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewRecord(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 dark:bg-slate-950">
              <div className="bg-white text-slate-900 shadow-md mx-auto p-5 max-w-[660px] text-[11px] font-sans border border-slate-300">
                {/* Header */}
                <table className="w-full border-collapse border-2 border-black">
                  <tbody>
                    <tr>
                      <td rowSpan={3} className="w-[22%] border-2 border-black p-2 text-center align-middle">
                        <img
                          src={`data:image/png;base64,${EMBEDDED_LOGO_B64}`}
                          alt="PECS"
                          className="max-h-10 mx-auto object-contain"
                        />
                      </td>
                      <td colSpan={3} className="border-2 border-black p-1.5 text-center font-bold text-[13px]">
                        Inspección mensual de dispensadores de agua
                      </td>
                    </tr>
                    <tr>
                      <td rowSpan={2} className="border-2 border-black p-1 text-center align-middle w-[30%]">
                        <div className="font-bold">Documento No.</div>
                        <div>PECS-SSA-DM-10</div>
                      </td>
                      <td className="border-2 border-black px-2 py-1 text-center font-bold w-[24%]">
                        Última actualización:
                      </td>
                      <td className="border-2 border-black px-2 py-1 text-center w-[24%]">
                        1-ene-2024
                      </td>
                    </tr>
                    <tr>
                      <td className="border-2 border-black px-2 py-1 text-center font-bold">
                        Revisión: 02
                      </td>
                      <td className="border-2 border-black px-2 py-1 text-center">
                        Página: 1 de 1
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={2} className="border-2 border-black px-2 py-1.5">
                        <strong>Responsable:</strong> {previewRecord.responsable}
                      </td>
                      <td colSpan={2} className="border-2 border-black px-2 py-1.5">
                        <strong>Ubicación:</strong> {previewRecord.ubicacion}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={2} className="border-2 border-black px-2 py-1.5">
                        <strong>Fecha:</strong> {formatDateDisplay(previewRecord.fecha)}
                      </td>
                      <td colSpan={2} className="border-2 border-black px-2 py-1.5">
                        <strong>Hora:</strong> {previewRecord.hora}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Checklist */}
                <table className="w-full border-collapse border-2 border-black mt-3 text-[10.5px]">
                  <thead>
                    <tr>
                      <th rowSpan={2} className="border border-black w-8 p-1">Ítem</th>
                      <th rowSpan={2} className="border border-black p-1">Aspectos</th>
                      <th colSpan={2} className="border border-black p-1 w-20">Puntuación</th>
                      <th rowSpan={2} className="border border-black p-1 w-[38%]">Observaciones</th>
                    </tr>
                    <tr>
                      <th className="border border-black p-0.5 w-10">SI</th>
                      <th className="border border-black p-0.5 w-10">NO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRecord.items.map((row) => (
                      <tr key={row.item}>
                        <td className="border border-black text-center p-1">{row.item}</td>
                        <td className="border border-black px-1.5 py-1">{row.aspect}</td>
                        <td className="border border-black text-center font-bold text-emerald-700">
                          {row.score === 'SI' ? 'X' : ''}
                        </td>
                        <td className="border border-black text-center font-bold text-rose-700">
                          {row.score === 'NO' ? 'X' : ''}
                        </td>
                        <td className="border border-black px-1.5 py-1 text-[10px]">
                          {row.observation}
                        </td>
                      </tr>
                    ))}
                    <tr className="font-bold border-2 border-black">
                      <td colSpan={2} className="border-2 border-black p-1.5 text-center">
                        PUNTUACIÓN
                      </td>
                      <td colSpan={2} className="border-2 border-black p-1.5 text-center text-[12px]">
                        {previewRecord.score} / 10
                      </td>
                      <td className="border-2 border-black p-1.5 text-center">
                        {getWaterDispenserRating(previewRecord.score).label}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Signatures */}
                <div className="grid grid-cols-2 gap-10 mt-10 px-4 text-center text-[10px] font-bold">
                  <div>
                    <div className="h-12 flex items-end justify-center pb-1">
                      {previewRecord.firmaMedicoDataUrl && (
                        <img src={previewRecord.firmaMedicoDataUrl} alt="Firma Médico" className="max-h-11 object-contain" />
                      )}
                    </div>
                    <div className="border-t-2 border-black pt-1">DEPARTAMENTO MÉDICO</div>
                  </div>
                  <div>
                    <div className="h-12 flex items-end justify-center pb-1">
                      {previewRecord.firmaAreaDataUrl && (
                        <img src={previewRecord.firmaAreaDataUrl} alt="Firma Área" className="max-h-11 object-contain" />
                      )}
                    </div>
                    <div className="border-t-2 border-black pt-1">RESPONSABLE ÁREA DE TRABAJO</div>
                  </div>
                </div>

                {/* Criteria */}
                <div className="mt-6 text-[10px] space-y-0.5">
                  <div className="font-bold text-[10.5px] mb-1">Criterios de Evaluación:</div>
                  <div><strong>Si:</strong> 1 punto</div>
                  <div><strong>No:</strong> 0 puntos</div>
                  <div><strong>Puntuación total:</strong> 10 puntos</div>
                  <div><strong>Puntuación de 0 - 4:</strong> resultado malo o insatisfactorio</div>
                  <div><strong>Puntuación de 5-6:</strong> resultado regular</div>
                  <div><strong>Puntuación de 7-8:</strong> resultado bueno</div>
                  <div><strong>Puntuación de 9-10:</strong> resultado satisfactorio</div>
                </div>

                {/* Observations */}
                <div className="mt-4">
                  <div className="font-bold text-[10px] mb-1">OBSERVACIONES GENERALES:</div>
                  <div className="border-b border-black min-h-[20px] px-1 text-[10px]">
                    {previewRecord.obsGenerales}
                  </div>
                  <div className="border-b border-black h-5" />
                  <div className="border-b border-black h-5" />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
