import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
  type InputHTMLAttributes,
} from 'react';
import { History, X } from 'lucide-react';
import { filterPhraseSuggestions } from '../utils/fieldSuggestions';

interface BaseAutocompleteProps {
  value: string;
  onValueChange: (nextValue: string) => void;
  suggestions: string[];
  onRemoveSuggestion?: (phrase: string) => void;
  wrapperClassName?: string;
}

type AutocompleteInputProps = BaseAutocompleteProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
    onEnterWhenClosed?: () => void;
  };

type AutocompleteTextareaProps = BaseAutocompleteProps &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>;

export function AutocompleteInput({
  value,
  onValueChange,
  suggestions,
  onRemoveSuggestion,
  wrapperClassName = '',
  onEnterWhenClosed,
  onFocus,
  onBlur,
  onKeyDown,
  ...inputProps
}: AutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimerRef = useRef<number | null>(null);

  const matchResult = useMemo(
    () => filterPhraseSuggestions(suggestions, value, 8),
    [suggestions, value]
  );

  const showDropdown = open && matchResult.items.length > 0;

  const handleSelect = (phrase: string) => {
    const nextVal = matchResult.prefix
      ? `${matchResult.prefix}${phrase}`
      : phrase;
    onValueChange(nextVal);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (showDropdown) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          prev + 1 >= matchResult.items.length ? 0 : prev + 1
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          prev <= 0 ? matchResult.items.length - 1 : prev - 1
        );
        return;
      }
      if (e.key === 'Enter' && activeIndex >= 0 && matchResult.items[activeIndex]) {
        e.preventDefault();
        handleSelect(matchResult.items[activeIndex]);
        return;
      }
      if (e.key === 'Escape') {
        setOpen(false);
        setActiveIndex(-1);
        return;
      }
    } else if (e.key === 'Enter' && onEnterWhenClosed) {
      e.preventDefault();
      onEnterWhenClosed();
      return;
    }

    if (e.key === 'Enter' && onEnterWhenClosed && activeIndex < 0) {
      e.preventDefault();
      setOpen(false);
      onEnterWhenClosed();
      return;
    }

    if (onKeyDown) onKeyDown(e);
  };

  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        {...inputProps}
        autoComplete="off"
        value={value}
        onChange={(e) => {
          onValueChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={(e) => {
          if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
          setOpen(true);
          if (onFocus) onFocus(e);
        }}
        onBlur={(e) => {
          blurTimerRef.current = window.setTimeout(() => {
            setOpen(false);
            setActiveIndex(-1);
          }, 160);
          if (onBlur) onBlur(e);
        }}
        onKeyDown={handleKeyDown}
      />

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xl max-h-52 overflow-y-auto custom-scroll divide-y divide-slate-100 dark:divide-slate-800">
          {matchResult.items.map((phrase, idx) => (
            <div
              key={phrase}
              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition ${
                idx === activeIndex
                  ? 'bg-emerald-50 dark:bg-slate-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(phrase);
                }}
                className="flex-1 text-left flex items-center gap-2 min-w-0 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                  {phrase}
                </span>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(phrase);
                  }}
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                >
                  Usar
                </button>
                {onRemoveSuggestion && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onRemoveSuggestion(phrase);
                    }}
                    className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                    title="Quitar sugerencia guardada"
                    aria-label={`Quitar sugerencia ${phrase}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AutocompleteTextarea({
  value,
  onValueChange,
  suggestions,
  onRemoveSuggestion,
  wrapperClassName = '',
  onFocus,
  onBlur,
  onKeyDown,
  ...textareaProps
}: AutocompleteTextareaProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimerRef = useRef<number | null>(null);

  const matchResult = useMemo(
    () => filterPhraseSuggestions(suggestions, value, 8),
    [suggestions, value]
  );

  const showDropdown = open && matchResult.items.length > 0;

  const handleSelect = (phrase: string) => {
    const nextVal = matchResult.prefix
      ? `${matchResult.prefix}${phrase}`
      : phrase;
    onValueChange(nextVal);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showDropdown) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          prev + 1 >= matchResult.items.length ? 0 : prev + 1
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          prev <= 0 ? matchResult.items.length - 1 : prev - 1
        );
        return;
      }
      if (e.key === 'Enter' && activeIndex >= 0 && matchResult.items[activeIndex]) {
        e.preventDefault();
        handleSelect(matchResult.items[activeIndex]);
        return;
      }
      if (e.key === 'Escape') {
        setOpen(false);
        setActiveIndex(-1);
        return;
      }
    }

    if (onKeyDown) onKeyDown(e);
  };

  return (
    <div className={`relative ${wrapperClassName}`}>
      <textarea
        {...textareaProps}
        value={value}
        onChange={(e) => {
          onValueChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={(e) => {
          if (blurTimerRef.current) window.clearTimeout(blurTimerRef.current);
          setOpen(true);
          if (onFocus) onFocus(e);
        }}
        onBlur={(e) => {
          blurTimerRef.current = window.setTimeout(() => {
            setOpen(false);
            setActiveIndex(-1);
          }, 160);
          if (onBlur) onBlur(e);
        }}
        onKeyDown={handleKeyDown}
      />

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xl max-h-52 overflow-y-auto custom-scroll divide-y divide-slate-100 dark:divide-slate-800">
          {matchResult.items.map((phrase, idx) => (
            <div
              key={phrase}
              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition ${
                idx === activeIndex
                  ? 'bg-emerald-50 dark:bg-slate-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(phrase);
                }}
                className="flex-1 text-left flex items-center gap-2 min-w-0 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                  {phrase}
                </span>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(phrase);
                  }}
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                >
                  Usar
                </button>
                {onRemoveSuggestion && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onRemoveSuggestion(phrase);
                    }}
                    className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                    title="Quitar sugerencia guardada"
                    aria-label={`Quitar sugerencia ${phrase}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
