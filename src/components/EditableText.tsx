import { useEffect, useState, type ElementType, type MouseEvent } from 'react';
import { Check, Pencil, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_PROJECT_TITLES,
  useProjectTitles,
} from '../context/ProjectTitlesContext';

interface EditableTextProps {
  id: string;
  defaultText?: string;
  as?: ElementType;
  className?: string;
  suffix?: string;
  hideWhenEmpty?: boolean;
  darkSurface?: boolean;
}

export function EditableText({
  id,
  defaultText = '',
  as: Tag = 'span',
  className = '',
  suffix = '',
  hideWhenEmpty = false,
  darkSurface = false,
}: EditableTextProps) {
  const { isAdmin, inlineEditMode, getTitle, updateTitle } = useProjectTitles();
  const currentValue = getTitle(id, defaultText);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(currentValue);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) setDraft(currentValue);
  }, [currentValue, editing]);

  useEffect(() => {
    if (!inlineEditMode) setEditing(false);
  }, [inlineEditMode]);

  const canEditHere = isAdmin && inlineEditMode;

  if (hideWhenEmpty && !currentValue && !canEditHere) {
    return null;
  }

  const handleOpenEdit = (e: MouseEvent) => {
    if (!canEditHere) return;
    e.preventDefault();
    e.stopPropagation();
    setDraft(currentValue);
    setEditing(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateTitle(id, draft.trim());
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleResetOne = async () => {
    const def = DEFAULT_PROJECT_TITLES[id] ?? defaultText;
    setSaving(true);
    try {
      await updateTitle(id, def);
      setDraft(def);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (editing && canEditHere) {
    return (
      <span
        className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-2 border-emerald-500 px-2 py-1 shadow-md z-30 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSave();
            } else if (e.key === 'Escape') {
              setEditing(false);
            }
          }}
          placeholder={defaultText || 'Escribe título o subtítulo...'}
          className="min-w-[200px] sm:min-w-[280px] bg-transparent text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
        />
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
          title="Guardar cambio"
        >
          <Check className="w-3 h-3" />
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleResetOne()}
          className="p-1 rounded bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 cursor-pointer"
          title="Restaurar original"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="p-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 cursor-pointer"
          title="Cancelar"
        >
          <X className="w-3 h-3" />
        </button>
      </span>
    );
  }

  return (
    <Tag
      onClick={canEditHere ? handleOpenEdit : undefined}
      title={canEditHere ? 'Clic para editar este título o subtítulo' : undefined}
      className={`${className} ${
        canEditHere
          ? `cursor-pointer rounded-md outline-dashed outline-1 outline-emerald-500/70 hover:outline-2 hover:outline-emerald-400 px-1 -mx-1 transition ${
              darkSurface
                ? 'hover:bg-white/10'
                : 'hover:bg-emerald-500/10'
            }`
          : ''
      }`}
    >
      {currentValue || (canEditHere ? `(Sin texto · ${id})` : '')}
      {suffix}
      {canEditHere && (
        <Pencil
          className="w-3 h-3 inline-block ml-1.5 text-emerald-500 align-middle opacity-80"
          aria-hidden="true"
        />
      )}
    </Tag>
  );
}
