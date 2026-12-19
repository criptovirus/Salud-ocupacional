import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  MousePointerClick,
  Pencil,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROJECT_TITLES,
  PROJECT_TITLE_DEFINITIONS,
  useProjectTitles,
} from '../context/ProjectTitlesContext';
import type { AppTab } from '../types/sso';

interface ProjectTitlesEditorModalProps {
  open: boolean;
  onClose: () => void;
  navOrder: AppTab[];
  navLabels: Record<AppTab, string>;
  defaultNavLabels: Record<AppTab, string>;
  onSaveNavLabels: (next: Record<AppTab, string>) => Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function ProjectTitlesEditorModal({
  open,
  onClose,
  navOrder,
  navLabels,
  defaultNavLabels,
  onSaveNavLabels,
  onNotify,
}: ProjectTitlesEditorModalProps) {
  const {
    isAdmin,
    titles,
    inlineEditMode,
    setInlineEditMode,
    setBrandingModalOpen,
    saveAllTitles,
    resetAllTitles,
  } = useProjectTitles();

  const [activeTab, setActiveTab] = useState<'titles' | 'menu'>('titles');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftTitles, setDraftTitles] = useState<Record<string, string>>(titles);
  const [draftNav, setDraftNav] = useState<Record<AppTab, string>>(navLabels);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftTitles({ ...DEFAULT_PROJECT_TITLES, ...titles });
      setDraftNav({ ...navLabels });
      setSearchQuery('');
    }
  }, [open, titles, navLabels]);

  const groupedDefinitions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = PROJECT_TITLE_DEFINITIONS.filter((def) => {
      if (!q) return true;
      const cur = (draftTitles[def.id] ?? def.defaultText).toLowerCase();
      return (
        def.label.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q) ||
        def.defaultText.toLowerCase().includes(q) ||
        cur.includes(q)
      );
    });

    const groups = new Map<string, typeof PROJECT_TITLE_DEFINITIONS>();
    filtered.forEach((item) => {
      const list = groups.get(item.category) || [];
      list.push(item);
      groups.set(item.category, list);
    });
    return Array.from(groups.entries());
  }, [searchQuery, draftTitles]);

  if (!open || !isAdmin) return null;

  const handleSaveEverything = async () => {
    setSaving(true);
    try {
      await saveAllTitles(draftTitles);
      const cleanedNav = { ...draftNav };
      (Object.keys(defaultNavLabels) as AppTab[]).forEach((tabId) => {
        cleanedNav[tabId] =
          (cleanedNav[tabId] || '').trim() || defaultNavLabels[tabId];
      });
      await onSaveNavLabels(cleanedNav);
      onNotify?.(
        'Títulos, subtítulos y etiquetas del proyecto guardados y sincronizados.',
        'success'
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleResetAll = async () => {
    setSaving(true);
    try {
      await resetAllTitles();
      await onSaveNavLabels({ ...defaultNavLabels });
      setDraftTitles({ ...DEFAULT_PROJECT_TITLES });
      setDraftNav({ ...defaultNavLabels });
      onNotify?.(
        'Todos los títulos y subtítulos fueron restaurados a los originales.',
        'info'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 dm18-modal-backdrop-enter no-print"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden dm18-modal-card-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Pencil className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                Editor Global de Títulos y Subtítulos del Proyecto
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Exclusivo para Administrador General · Sincronizado en la nube para todo el equipo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                setBrandingModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 transition cursor-pointer"
              title="Configurar empresa, logotipo y códigos documentales"
            >
              <Building2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Empresa, Logo y Códigos</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInlineEditMode(!inlineEditMode);
                if (!inlineEditMode) {
                  onClose();
                  onNotify?.(
                    'Modo edición directa activado: haz clic sobre cualquier título o subtítulo en pantalla para editarlo.',
                    'info'
                  );
                }
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                inlineEditMode
                  ? 'bg-emerald-600 text-white'
                  : 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/50'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              <span>
                {inlineEditMode
                  ? 'Edición directa activa'
                  : 'Editar directo en pantalla'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 cursor-pointer transition"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pestañas + Buscador */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('titles')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === 'titles'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Títulos y Subtítulos ({PROJECT_TITLE_DEFINITIONS.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === 'menu'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Apartados del Menú Lateral
            </button>
          </div>

          {activeTab === 'titles' && (
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar módulo, título o subtítulo..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>
          )}
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {activeTab === 'titles' ? (
            groupedDefinitions.length === 0 ? (
              <p className="text-center text-xs text-slate-500 py-10">
                No se encontraron títulos que coincidan con &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              groupedDefinitions.map(([category, items]) => (
                <div key={category} className="space-y-3">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 border-b border-slate-200 dark:border-slate-800 pb-1.5">
                    {category}
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {items.map((def) => {
                      const val = draftTitles[def.id] ?? def.defaultText;
                      const modified = val !== def.defaultText;
                      return (
                        <div
                          key={def.id}
                          className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              {def.label}
                              <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                                ({def.kind === 'title' ? 'Título' : 'Subtítulo'})
                              </span>
                            </label>
                            {modified && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftTitles((prev) => ({
                                    ...prev,
                                    [def.id]: def.defaultText,
                                  }))
                                }
                                className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                                title="Restaurar texto original"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                <span>Original</span>
                              </button>
                            )}
                          </div>
                          {def.defaultText.length > 75 ? (
                            <textarea
                              rows={2}
                              value={val}
                              onChange={(e) =>
                                setDraftTitles((prev) => ({
                                  ...prev,
                                  [def.id]: e.target.value,
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          ) : (
                            <input
                              type="text"
                              value={val}
                              onChange={(e) =>
                                setDraftTitles((prev) => ({
                                  ...prev,
                                  [def.id]: e.target.value,
                                }))
                              }
                              placeholder={
                                def.defaultText || 'Deja vacío si no deseas mostrar subtítulo'
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(Object.keys(defaultNavLabels) as AppTab[])
                .filter((id) => navOrder.includes(id) || id === 'records')
                .map((tabId) => (
                  <div
                    key={tabId}
                    className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-1.5"
                  >
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Original: {defaultNavLabels[tabId]}
                    </label>
                    <input
                      type="text"
                      value={draftNav[tabId] || ''}
                      onChange={(e) =>
                        setDraftNav((prev) => ({
                          ...prev,
                          [tabId]: e.target.value,
                        }))
                      }
                      maxLength={36}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>
                ))}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/60">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleResetAll()}
            className="px-3 py-2 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Todos</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer hover:opacity-90 transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveEverything()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Guardando...' : 'Guardar Cambios'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
