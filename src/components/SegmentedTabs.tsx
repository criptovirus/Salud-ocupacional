import type { ReactNode } from 'react';

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  icon?: ReactNode;
  title?: string;
}

interface SegmentedTabsProps<T extends string = string> {
  items: ReadonlyArray<SegmentedTabItem<T>>;
  value: T;
  onChange: (id: T) => void;
  /** Responsive grid column class (e.g. "grid-cols-2 sm:grid-cols-4") */
  gridClassName?: string;
  /** Align label + badge left/between (good for filter grids) or centered (good for view tabs) */
  align?: 'center' | 'between';
  /** Compact padding for dense filter bars */
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function SegmentedTabs<T extends string = string>({
  items,
  value,
  onChange,
  gridClassName,
  align = 'center',
  compact = false,
  className = '',
  ariaLabel,
}: SegmentedTabsProps<T>) {
  const defaultGrid =
    items.length <= 2
      ? 'grid-cols-2'
      : items.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : items.length === 4
          ? 'grid-cols-2 sm:grid-cols-4'
          : items.length === 5
            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
            : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`p-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 ${className}`}
    >
      <div className={`grid gap-1 ${gridClassName || defaultGrid}`}>
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={item.title || item.label}
              onClick={() => onChange(item.id)}
              className={`${
                compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
              } rounded-lg font-bold transition-colors duration-200 cursor-pointer flex items-center ${
                align === 'between' ? 'justify-between' : 'justify-center'
              } gap-1.5 min-w-0 ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`px-1.5 py-0.5 min-w-[20px] rounded-full text-[10px] inline-flex items-center justify-center font-extrabold tabular-nums shrink-0 transition-colors duration-200 ${
                    active
                      ? 'bg-white/25 text-white'
                      : 'bg-white/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
