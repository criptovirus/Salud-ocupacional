import { useMemo, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, X } from 'lucide-react';
import type {
  ClinicalReminderItem,
  ClinicalReminderSource,
} from '../utils/clinicalReminders';
import { useProjectTitles } from '../context/ProjectTitlesContext';

interface AlertsShareModalProps {
  open: boolean;
  onClose: () => void;
  reminders: ClinicalReminderItem[];
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const SOURCE_LABELS: Record<ClinicalReminderSource, string> = {
  emo: 'EMO / Exámenes Ocupacionales',
  vacuna: 'Vacunación',
  'cita-medica': 'Citas y Controles Médicos',
  botiquin: 'Botiquines',
  inventario: 'Inventario Médico',
};

export function AlertsShareModal({
  open,
  onClose,
  reminders,
  onNotify,
}: AlertsShareModalProps) {
  const { branding } = useProjectTitles();
  const [selectedSources, setSelectedSources] = useState<Record<ClinicalReminderSource, boolean>>({
    emo: true,
    vacuna: true,
    'cita-medica': true,
    botiquin: true,
    inventario: true,
  });
  const [onlyUrgent, setOnlyUrgent] = useState(true);
  const [phone, setPhone] = useState('');
  const [copied, setCopied] = useState(false);

  const summaryText = useMemo(() => {
    const filtered = reminders.filter((r) => {
      if (!selectedSources[r.source]) return false;
      if (onlyUrgent && r.urgency === 'scheduled') return false;
      return true;
    });

    const todayLabel = new Date().toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    const lines: string[] = [
      `*RESUMEN SEMANAL DE ALERTAS SSO — ${branding.companyName}*`,
      `Fecha: ${todayLabel}`,
      `Total de alertas incluidas: ${filtered.length}`,
      '',
    ];

    if (filtered.length === 0) {
      lines.push('Sin alertas pendientes en las categorías seleccionadas.');
    } else {
      (Object.keys(SOURCE_LABELS) as ClinicalReminderSource[]).forEach((src) => {
        if (!selectedSources[src]) return;
        const group = filtered.filter((r) => r.source === src);
        if (group.length === 0) return;
        lines.push(`*${SOURCE_LABELS[src]} (${group.length}):*`);
        group.slice(0, 8).forEach((item) => {
          const badge =
            item.urgency === 'overdue'
              ? '[VENCIDO]'
              : item.urgency === 'today'
                ? '[HOY]'
                : '[PRÓX.]';
          const who = item.workerName ? ` - ${item.workerName}` : '';
          lines.push(`• ${badge} ${item.title}${who} (${item.timeLabel})`);
        });
        if (group.length > 8) {
          lines.push(`  ...y ${group.length - 8} alerta(s) más en el sistema.`);
        }
        lines.push('');
      });
    }

    lines.push('Generado desde Sistema Documental SSO.');
    return lines.join('\n');
  }, [reminders, selectedSources, onlyUrgent, branding.companyName]);

  if (!open) return null;

  const cleanPhone = phone.replace(/[^\d]/g, '');
  const whatsappHref = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(summaryText)}`;
  const emailSubject = `Resumen de Alertas SSO — ${branding.companyName}`;
  const mailtoHref = `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(
    summaryText.replace(/\*/g, '')
  )}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      onNotify('Resumen de alertas copiado al portapapeles.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('No se pudo copiar automáticamente. Selecciona el texto y copia manualmente.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-2xl overflow-hidden my-auto">
        <div className="bg-navy-900 text-white px-5 py-3.5 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold">Enviar Resumen de Alertas SSO</h3>
            <p className="text-[11px] text-slate-300">
              Comparte pendientes críticos por WhatsApp, correo o copiando el mensaje.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(SOURCE_LABELS) as ClinicalReminderSource[]).map((src) => {
              const count = reminders.filter(
                (r) => r.source === src && (!onlyUrgent || r.urgency !== 'scheduled')
              ).length;
              const active = selectedSources[src];
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() =>
                    setSelectedSources((prev) => ({ ...prev, [src]: !prev[src] }))
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {SOURCE_LABELS[src]} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyUrgent}
                onChange={(e) => setOnlyUrgent(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              <span>Incluir solo vencidas, de hoy y próximas</span>
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Teléfono WhatsApp opcional (ej. 593991234567)"
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white w-full sm:w-72 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <textarea
            readOnly
            value={summaryText}
            rows={10}
            className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-200 resize-none outline-none"
          />

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>{copied ? 'Copiado' : 'Copiar resumen'}</span>
            </button>
            <a
              href={mailtoHref}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Mail className="w-4 h-4" />
              <span>Abrir Correo</span>
            </a>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Enviar por WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
