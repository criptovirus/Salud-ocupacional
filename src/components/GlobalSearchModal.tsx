import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BriefcaseMedical,
  ClipboardList,
  HeartPulse,
  ListTodo,
  Package,
  Search,
  Syringe,
  Users,
  X,
} from 'lucide-react';
import {
  getWorkAreaLabel,
  type AppTab,
  type BotiquinInspection,
  type CertificateRecord,
  type InventoryItem,
  type Md19Record,
  type PendSection,
  type PriorityWorkerRecord,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';

interface GlobalSearchResult {
  id: string;
  category:
    | 'workers'
    | 'certificates'
    | 'morbidity'
    | 'immunizations'
    | 'priority'
    | 'tasks'
    | 'botiquines'
    | 'inventory';
  title: string;
  subtitle: string;
  badge?: string;
  onSelect: () => void;
}

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  workers: WorkerProfile[];
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  pendSections: PendSection[];
  botiquinInspections: BotiquinInspection[];
  inventoryItems: InventoryItem[];
  onNavigateTab: (
    tab: AppTab,
    target?: {
      workerId?: string;
      cedula?: string;
      workerName?: string;
      historyWorkerId?: string;
    }
  ) => void;
  onPreviewCertificate: (cert: CertificateRecord) => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  workers,
  certificates,
  morbidityRecords,
  immunizationWorkers,
  priorityWorkers,
  pendSections,
  botiquinInspections,
  inventoryItems,
  onNavigateTab,
  onPreviewCertificate,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 40);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const results = useMemo<GlobalSearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const out: GlobalSearchResult[] = [];

    // 1. Trabajadores -> Historia Clínica
    let count = 0;
    for (const w of workers) {
      if (count >= 6) break;
      const area = getWorkAreaLabel(w);
      const hay = `${w.workerName} ${w.workerId} ${w.workerRole} ${area} ${w.company || ''}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `w-${w.workerId}`,
          category: 'workers',
          title: w.workerName,
          subtitle: `CI: ${w.workerId} · ${w.workerRole || 'Sin cargo'}${area ? ` · ${area}` : ''}`,
          badge: w.estado === 'Retirado' ? 'Retirado' : 'Historia Clínica',
          onSelect: () => {
            onNavigateTab('clinical-history', { historyWorkerId: w.workerId });
            onClose();
          },
        });
        count++;
      }
    }

    // 2. Certificados de Alto Riesgo
    count = 0;
    for (const c of certificates) {
      if (count >= 5) break;
      const hay = `${c.regNumber} ${c.workerName} ${c.workerId} ${c.projectArea || ''} ${(c.risks || []).join(' ')} ${c.aptitude}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `cert-${c.id}`,
          category: 'certificates',
          title: `${c.regNumber} · ${c.workerName}`,
          subtitle: `${(c.risks || []).join(', ')} · Vigencia: ${c.expiryDate || '—'}`,
          badge: c.aptitude,
          onSelect: () => {
            onPreviewCertificate(c);
            onClose();
          },
        });
        count++;
      }
    }

    // 3. Morbilidad MD-19
    count = 0;
    for (const r of morbidityRecords) {
      if (count >= 5) break;
      const hay = `${r.nombre} ${r.dx || ''} ${r.area || ''} ${r.fecha || ''} ${r.mes || ''} ${r.med || ''}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `morb-${r.id}`,
          category: 'morbidity',
          title: `${r.nombre} — ${r.dx || 'Consulta médica'}`,
          subtitle: `${r.fecha || r.mes} · ${r.area || 'Área operativa'}${r.med ? ` · ${r.med}` : ''}`,
          badge: 'MD-19',
          onSelect: () => {
            onNavigateTab('morbidity');
            onClose();
          },
        });
        count++;
      }
    }

    // 4. Inmunizaciones
    count = 0;
    for (const iw of immunizationWorkers) {
      if (count >= 5) break;
      const hay = `${iw.nombre} ${iw.cedula} ${iw.cargo} ${iw.area} ${iw.estadoDoc || ''}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `imm-${iw.id}`,
          category: 'immunizations',
          title: iw.nombre,
          subtitle: `CI: ${iw.cedula || '—'} · ${iw.area || iw.cargo || ''}`,
          badge: iw.estadoDoc || 'Inmunizaciones',
          onSelect: () => {
            onNavigateTab('immunizations', {
              workerId: iw.id,
              cedula: iw.cedula,
              workerName: iw.nombre,
            });
            onClose();
          },
        });
        count++;
      }
    }

    // 5. Grupos Prioritarios
    count = 0;
    for (const pw of priorityWorkers) {
      if (count >= 5) break;
      const diagSummary = (pw.evoluciones || [])
        .map((ev) => ev.diagnostico || '')
        .join(' ');
      const hay = `${pw.nombre} ${pw.cedula} ${pw.grupos.join(' ')} ${pw.area || ''} ${pw.antPersonales || ''} ${diagSummary}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `pg-${pw.id}`,
          category: 'priority',
          title: pw.nombre,
          subtitle: `${pw.grupos.join(', ') || 'Grupo prioritario'} · Prioridad ${pw.prioridad}`,
          badge: pw.proximaCita ? `Cita ${pw.proximaCita}` : 'Seguimiento',
          onSelect: () => {
            onNavigateTab('priority-groups', {
              workerId: pw.id,
              cedula: pw.cedula,
              workerName: pw.nombre,
            });
            onClose();
          },
        });
        count++;
      }
    }

    // 6. Actividades Pendientes
    count = 0;
    for (const sec of pendSections) {
      for (const sub of sec.subsections) {
        for (const act of sub.activities) {
          if (count >= 5) break;
          const hay = `${act.title} ${act.desc} ${sec.name} ${sub.name}`.toLowerCase();
          if (hay.includes(q)) {
            out.push({
              id: `act-${act.id}`,
              category: 'tasks',
              title: act.title,
              subtitle: `${sec.name} › ${sub.name} · Avance ${act.progress}%`,
              badge: act.priority,
              onSelect: () => {
                onNavigateTab('pending-tasks');
                onClose();
              },
            });
            count++;
          }
        }
      }
    }

    // 7. Botiquines
    count = 0;
    for (const insp of botiquinInspections) {
      if (count >= 4) break;
      const hay = `${insp.ubicacion} ${insp.registroPlaca || ''} ${insp.responsable} ${insp.fecha} ${insp.obsGenerales || ''}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `bot-${insp.id}`,
          category: 'botiquines',
          title: `Botiquín ${insp.registroPlaca || insp.ubicacion}`,
          subtitle: `${insp.ubicacion} · Inspección ${insp.fecha} · Resp.: ${insp.responsable}`,
          badge: 'Botiquines',
          onSelect: () => {
            onNavigateTab('botiquines');
            onClose();
          },
        });
        count++;
      }
    }

    // 8. Inventario Médico
    count = 0;
    for (const item of inventoryItems) {
      if (count >= 5) break;
      const hay = `${item.name} ${item.category} ${item.code || ''} ${item.lote || ''} ${item.location || ''} ${item.notes || ''}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          id: `inv-${item.id}`,
          category: 'inventory',
          title: item.name,
          subtitle: `${item.category} · Stock: ${item.stock} ${item.unit}${item.expiryDate ? ` · Cad: ${item.expiryDate}` : ''}`,
          badge: item.stock <= item.minStock ? 'Stock bajo' : 'Inventario',
          onSelect: () => {
            onNavigateTab('inventory');
            onClose();
          },
        });
        count++;
      }
    }

    return out;
  }, [
    query,
    workers,
    certificates,
    morbidityRecords,
    immunizationWorkers,
    priorityWorkers,
    pendSections,
    botiquinInspections,
    inventoryItems,
    onNavigateTab,
    onPreviewCertificate,
    onClose,
  ]);

  if (!open) return null;

  const categoryIcon = (cat: GlobalSearchResult['category']) => {
    switch (cat) {
      case 'workers':
        return <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'certificates':
        return <Award className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
      case 'morbidity':
        return <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case 'immunizations':
        return <Syringe className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'priority':
        return <HeartPulse className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
      case 'tasks':
        return <ListTodo className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
      case 'botiquines':
        return <BriefcaseMedical className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />;
      case 'inventory':
        return <Package className="w-4 h-4 text-violet-600 dark:text-violet-400" />;
    }
  };

  const categoryLabel = (cat: GlobalSearchResult['category']) => {
    switch (cat) {
      case 'workers':
        return 'Historia Clínica';
      case 'certificates':
        return 'Certificados';
      case 'morbidity':
        return 'MD-19';
      case 'immunizations':
        return 'Vacunas';
      case 'priority':
        return 'Grupos Prioritarios';
      case 'tasks':
        return 'Pendientes';
      case 'botiquines':
        return 'Botiquines';
      case 'inventory':
        return 'Inventario';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-start justify-center p-4 pt-12 sm:pt-20"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <Search className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar trabajador, cédula, diagnóstico CIE-10, certificado, vacuna, botiquín o insumo..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-500 dark:text-slate-400">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            aria-label="Cerrar búsqueda"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto custom-scroll p-3">
          {!query.trim() ? (
            <div className="py-10 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Buscador Global SSO (Ctrl + K)
              </p>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                Escribe un nombre, cédula, diagnóstico, vacuna, placa de botiquín, actividad pendiente o medicamento para ir directo al registro.
              </p>
            </div>
          ) : results.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No se encontraron coincidencias para &quot;{query.trim()}&quot;.
            </div>
          ) : (
            <div className="space-y-1.5">
              {results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onSelect}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                      {categoryIcon(item.category)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {categoryLabel(item.category)}
                    </span>
                    {item.badge && (
                      <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                        {item.badge}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
