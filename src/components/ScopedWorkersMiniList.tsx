import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search, UserCheck, Users, X } from 'lucide-react';

export interface ScopedWorkerMiniItem {
  key: string;
  workerId: string;
  name: string;
  company?: string;
  area: string;
  cargo?: string;
  estado?: 'Activo' | 'Retirado';
  emoStatus?: 'VIGENTE' | 'PROXIMO' | 'VENCIDO' | 'SIN_FECHA';
  emoLabel?: string;
}

function normSearch(val: string | undefined | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function getEmoStatusBadgeClass(status?: ScopedWorkerMiniItem['emoStatus']): string {
  switch (status) {
    case 'VIGENTE':
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'PROXIMO':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'VENCIDO':
      return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

function getEmoStatusShortText(
  status?: ScopedWorkerMiniItem['emoStatus'],
  label?: string
): string {
  if (label) return label;
  switch (status) {
    case 'VIGENTE':
      return 'EMO Vigente';
    case 'PROXIMO':
      return 'Próximo';
    case 'VENCIDO':
      return 'Vencido';
    default:
      return 'Sin EMO';
  }
}

interface ScopedWorkersMiniListProps {
  title: string;
  subtitle?: string;
  workers: ScopedWorkerMiniItem[];
  accent?: 'emerald' | 'sky';
  actionLabel?: string;
  defaultOpen?: boolean;
  onSelectWorker?: (worker: ScopedWorkerMiniItem) => void;
  onClearArea?: () => void;
  emptyMessage?: string;
}

export function ScopedWorkersMiniList({
  title,
  subtitle,
  workers,
  accent = 'emerald',
  actionLabel = 'Ver ficha',
  defaultOpen = false,
  onSelectWorker,
  onClearArea,
  emptyMessage = 'No hay trabajadores registrados en este filtro.',
}: ScopedWorkersMiniListProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setSearch('');
    setShowAll(false);
  }, [title]);

  const filtered = useMemo(() => {
    const q = normSearch(search);
    if (!q) return workers;
    const terms = q.split(' ').filter(Boolean);
    return workers.filter((w) => {
      const hay = normSearch(`${w.name} ${w.workerId} ${w.cargo || ''} ${w.area}`);
      return terms.every((t) => hay.includes(t));
    });
  }, [workers, search]);

  const visibleWorkers = useMemo(() => {
    return showAll ? filtered : filtered.slice(0, 5);
  }, [filtered, showAll]);

  const borderAccent =
    accent === 'sky'
      ? 'border-sky-200 dark:border-sky-900/60'
      : 'border-emerald-200 dark:border-emerald-900/60';
  const headerAccent =
    accent === 'sky'
      ? 'bg-sky-50/70 dark:bg-sky-950/30 text-sky-800 dark:text-sky-300'
      : 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300';
  const iconAccent = accent === 'sky' ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400';

  return (
    <div
      className={`bg-white dark:bg-slate-900 rounded-xl border ${borderAccent} shadow-sm overflow-hidden`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          }
        }}
        className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none transition-colors ${headerAccent} ${
          isOpen ? 'border-b border-slate-100 dark:border-slate-800' : ''
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Users className={`w-4 h-4 shrink-0 ${iconAccent}`} />
            <h4 className="text-xs font-extrabold truncate">{title}</h4>
            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-white/90 dark:bg-slate-900/80 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 tabular-nums shrink-0">
              {workers.length} trab.
            </span>
          </div>
          {subtitle && isOpen && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onClearArea && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearArea();
              }}
              className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer transition"
            >
              Ver toda la empresa
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen((prev) => !prev);
            }}
            aria-label={isOpen ? 'Cerrar lista de trabajadores' : 'Abrir lista de trabajadores'}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 cursor-pointer transition"
          >
            {isOpen ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Cerrar</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Abrir</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Contenido desplegable */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          {/* Buscador rápido de nombres */}
          <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setShowAll(false);
                }}
                placeholder="Buscar trabajador por nombre o cédula..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              Mostrando {visibleWorkers.length} de {filtered.length}
            </span>
          </div>

          {/* Lista compacta (primeros 5 por defecto) */}
          {visibleWorkers.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-400 dark:text-slate-500">
              {search ? 'Sin trabajadores que coincidan con la búsqueda.' : emptyMessage}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto custom-scroll">
              {visibleWorkers.map((w, idx) => (
                <div
                  key={`${w.key}-${idx}`}
                  className="px-3.5 py-2 flex items-center justify-between gap-2.5 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-extrabold text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0 tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {w.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        <span className="font-mono">{w.workerId || '—'}</span>
                        {w.area ? ` · ${w.area}` : ''}
                        {w.cargo ? ` · ${w.cargo}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {w.estado === 'Retirado' && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                        Retirado
                      </span>
                    )}
                    {w.emoStatus && (
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${getEmoStatusBadgeClass(
                          w.emoStatus
                        )}`}
                      >
                        {getEmoStatusShortText(w.emoStatus, w.emoLabel)}
                      </span>
                    )}
                    {onSelectWorker && (
                      <button
                        type="button"
                        onClick={() => onSelectWorker(w)}
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <UserCheck className="w-3 h-3" />
                        <span>{actionLabel}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {filtered.length > 5 && (
            <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">
                {showAll
                  ? `Lista expandida (${filtered.length} trabajadores)`
                  : `Mostrando los primeros 5 de ${filtered.length} trabajadores`}
              </span>
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {showAll ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Mostrar solo 5</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Ver todos ({filtered.length})</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
