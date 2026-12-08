import { X } from 'lucide-react';
import type { ToastItem } from '../types/sso';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const tone =
          t.type === 'error'
            ? 'bg-rose-900 border-rose-700 text-white'
            : t.type === 'info'
              ? 'bg-navy-900 border-navy-800 text-white'
              : 'bg-emerald-800 border-emerald-700 text-white';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto border px-4 py-3 rounded-xl shadow-lg text-xs sm:text-sm font-medium flex justify-between items-center gap-3 ${tone}`}
          >
            <span>{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="opacity-75 hover:opacity-100 transition cursor-pointer shrink-0"
              aria-label="Cerrar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
