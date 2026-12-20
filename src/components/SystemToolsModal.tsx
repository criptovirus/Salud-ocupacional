import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileCheck2,
  FileSpreadsheet,
  History,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ROLE_LABELS, type AuditLogEntry } from '../types/sso';
import {
  BACKUP_SCHEMA_VERSION,
  buildFullBackupPayload,
  downloadAuditLogCsv,
  downloadFullBackupJson,
  parseFullBackupJson,
  type FullSystemBackupPayload,
} from '../utils/auditLog';
import { SegmentedTabs } from './SegmentedTabs';

interface SystemToolsModalProps {
  open: boolean;
  onClose: () => void;
  auditEntries: AuditLogEntry[];
  isAdmin: boolean;
  canEdit: boolean;
  backupSource: FullSystemBackupPayload['data'];
  currentUserLabel: string;
  onClearAuditLog: () => void;
  onRestoreBackup: (payload: FullSystemBackupPayload) => Promise<void> | void;
  onClearDirectoryAndImmunizations?: () => void;
  onLogBackupExport?: (summaryDetail?: string) => void;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const ACTION_BADGES: Record<AuditLogEntry['action'], string> = {
  create: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300',
  update: 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300',
  delete: 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300',
  backup: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300',
  restore: 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
};

const ACTION_LABELS: Record<AuditLogEntry['action'], string> = {
  create: 'Creación',
  update: 'Edición',
  delete: 'Eliminación',
  backup: 'Respaldo',
  restore: 'Restauración',
};

function normalizeAuditModuleLabel(rawModule?: string): string {
  const m = String(rawModule || '').trim();
  if (!m) return '';
  if (
    m === 'Historia Clínica (PECS-SSA-DM-18)' ||
    m === 'PECS-SSA-DM-18' ||
    m === 'PECS-SSA-DM-18 (56 Columnas)'
  ) {
    return 'Exámenes Ocupacionales';
  }
  return m;
}

export function SystemToolsModal({
  open,
  onClose,
  auditEntries,
  isAdmin,
  canEdit,
  backupSource,
  currentUserLabel,
  onClearAuditLog,
  onRestoreBackup,
  onClearDirectoryAndImmunizations,
  onLogBackupExport,
  onRequestConfirm,
  onNotify,
}: SystemToolsModalProps) {
  const [activeTab, setActiveTab] = useState<'backup' | 'audit'>('backup');
  const [auditSearch, setAuditSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState<'all' | AuditLogEntry['action']>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const metrics = useMemo(() => {
    const linkedEmoCount = (backupSource.workers || []).reduce(
      (sum, w) => sum + (Array.isArray(w.emoRecords) ? w.emoRecords.length : 0),
      0
    );
    const standaloneEmoCount =
      (backupSource.dm18StandaloneRows?.activos?.length || 0) +
      (backupSource.dm18StandaloneRows?.retirados?.length || 0);
    const totalAreas = (backupSource.companyAreas || []).reduce(
      (sum, c) => sum + (Array.isArray(c.areas) ? c.areas.length : 0),
      0
    );
    const phraseCount = Object.values(backupSource.fieldPhraseHistory || {}).reduce(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0
    );
    const titlesCount = Object.keys(backupSource.projectTitles || {}).length;
    const pendActivities = (backupSource.pendSections || []).reduce(
      (sum, sec) =>
        sum +
        sec.subsections.reduce((s2, sub) => s2 + (sub.activities?.length || 0), 0),
      0
    );

    return {
      workers: backupSource.workers.length,
      linkedEmoCount,
      standaloneEmoCount,
      totalEmo: linkedEmoCount + standaloneEmoCount,
      records: backupSource.records.length,
      morbidity: backupSource.morbidityRecords.length,
      immunizations: backupSource.immunizationWorkers.length,
      priority: backupSource.priorityWorkers.length,
      botiquinInspections: backupSource.botiquinInspections.length,
      botiquinCatalog: backupSource.botiquinCatalog.length,
      inventoryItems: backupSource.inventoryItems.length,
      inventoryMovements: backupSource.inventoryMovements.length,
      companies: backupSource.companyAreas.length,
      totalAreas,
      pendActivities,
      pendNotes: backupSource.pendQuickNotes.length,
      teamUsers: backupSource.teamUsers?.length || 0,
      titlesCount,
      phraseCount,
      auditCount: auditEntries.length,
    };
  }, [backupSource, auditEntries.length]);

  const moduleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    auditEntries.forEach((e) => {
      const label = normalizeAuditModuleLabel(e.module);
      if (label) {
        counts.set(label, (counts.get(label) || 0) + 1);
      }
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [auditEntries]);

  const modules = useMemo(() => moduleCounts.map(([m]) => m).sort((a, b) => a.localeCompare(b)), [moduleCounts]);

  const roles = useMemo(() => {
    const set = new Set<string>();
    auditEntries.forEach((e) => {
      if (e.userRole) set.add(e.userRole);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [auditEntries]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
    return auditEntries.filter((entry) => {
      const modLabel = normalizeAuditModuleLabel(entry.module);
      if (moduleFilter !== 'all' && modLabel !== moduleFilter) return false;
      if (roleFilter !== 'all' && entry.userRole !== roleFilter) return false;
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (fromMs !== null || toMs !== null) {
        const entryMs = new Date(entry.timestamp).getTime();
        if (Number.isFinite(entryMs)) {
          if (fromMs !== null && entryMs < fromMs) return false;
          if (toMs !== null && entryMs > toMs) return false;
        }
      }
      if (q) {
        const roleLabel = ROLE_LABELS[entry.userRole] || entry.userRole || '';
        const actionLabel = ACTION_LABELS[entry.action] || entry.action;
        const hay = `${modLabel} ${entry.detail} ${entry.userName} ${entry.userEmail} ${roleLabel} ${actionLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditEntries, auditSearch, moduleFilter, roleFilter, actionFilter, dateFrom, dateTo]);

  if (!open) return null;

  const includedModules = [
    { label: 'Directorio e Historias Clínicas', detail: `${metrics.workers} trab.` },
    {
      label: 'Exámenes Ocupacionales DM-18',
      detail: `${metrics.totalEmo} EMO (${metrics.standaloneEmoCount} indep.)`,
    },
    { label: 'Certificados de Alto Riesgo', detail: `${metrics.records} reg.` },
    { label: 'Morbilidad MD-19', detail: `${metrics.morbidity} atenc.` },
    {
      label: 'Inmunizaciones y Esquema',
      detail: `${metrics.immunizations} trab. / ${backupSource.vaccineScheme.length} vac.`,
    },
    {
      label: 'Grupos Prioritarios y Catálogos',
      detail: `${metrics.priority} trab. / ${backupSource.diagnosisCatalog.length} diag.`,
    },
    {
      label: 'Botiquines (Inspecciones y Catálogo)',
      detail: `${metrics.botiquinInspections} insp. / ${metrics.botiquinCatalog} bot.`,
    },
    {
      label: 'Inventario (Insumos y Movimientos)',
      detail: `${metrics.inventoryItems} ins. / ${metrics.inventoryMovements} mov.`,
    },
    {
      label: 'Empresas y Áreas Operativas',
      detail: `${metrics.companies} emp. / ${metrics.totalAreas} áreas`,
    },
    {
      label: 'Pendientes y Notas Rápidas',
      detail: `${metrics.pendActivities} act. / ${metrics.pendNotes} notas`,
    },
    {
      label: 'Empresa, Logo, Códigos y Títulos',
      detail: `${metrics.titlesCount} títulos${backupSource.branding ? ' + marca' : ''}`,
    },
    {
      label: 'Equipo, Frases Autocompletado y Bitácora',
      detail: `${metrics.teamUsers} eq. / ${metrics.phraseCount} frases / ${metrics.auditCount} mov.`,
    },
  ];

  const handleDownloadFullBackup = () => {
    const payload = buildFullBackupPayload(currentUserLabel, backupSource);
    downloadFullBackupJson(payload);
    const detail = `Respaldo v${BACKUP_SCHEMA_VERSION}: ${metrics.workers} trab., ${metrics.totalEmo} EMO DM-18 (${metrics.standaloneEmoCount} indep.), ${metrics.records} cert., ${metrics.morbidity} MD-19, ${metrics.botiquinInspections} insp. botiquines, ${metrics.botiquinCatalog} cat. botiquines, ${metrics.inventoryItems} insumos, ${metrics.companies} empresas/${metrics.totalAreas} áreas, ${metrics.titlesCount} títulos y ${metrics.phraseCount} frases.`;
    onLogBackupExport?.(detail);
    onNotify(
      `Respaldo integral JSON v${BACKUP_SCHEMA_VERSION} descargado con todos los módulos del sistema (incluyendo EMO DM-18, Empresas/Áreas, Botiquines, Inventario, Títulos y Bitácora).`,
      'success'
    );
  };

  const handleBackupFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseFullBackupJson(text);
      if (!parsed.ok) {
        onNotify(parsed.error, 'error');
        return;
      }

      const d = parsed.payload.data;
      const dm18ExtraCount =
        (d.dm18StandaloneRows?.activos?.length || 0) +
        (d.dm18StandaloneRows?.retirados?.length || 0);
      const summaryParts = [
        `${(d.workers || []).length} trabajadores`,
        dm18ExtraCount > 0 ? `${dm18ExtraCount} DM-18 indep.` : null,
        `${(d.records || []).length} certificados`,
        `${(d.morbidityRecords || []).length} MD-19`,
        `${(d.botiquinInspections || []).length} botiquines`,
        `${(d.inventoryItems || []).length} insumos`,
        `${(d.companyAreas || []).length} empresas`,
        d.projectTitles ? `${Object.keys(d.projectTitles).length} títulos` : null,
        d.navLabels ? 'menú personalizado' : null,
        d.fieldPhraseHistory ? 'frases de autocompletado' : null,
        Array.isArray(d.auditLog) && d.auditLog.length > 0
          ? `${d.auditLog.length} mov. bitácora`
          : null,
      ].filter(Boolean);

      onRequestConfirm(
        `Restaurar Respaldo Integral (v${parsed.payload.schemaVersion})`,
        `Se restaurará la copia exportada el ${
          parsed.payload.exportedAt
            ? new Date(parsed.payload.exportedAt).toLocaleString('es-ES')
            : 'fecha desconocida'
        } por ${parsed.payload.exportedBy || 'Usuario'} (${summaryParts.join(', ')}). Esta acción actualizará los registros locales y sincronizará con la nube.`,
        async () => {
          setRestoring(true);
          try {
            await onRestoreBackup(parsed.payload);
          } finally {
            setRestoring(false);
          }
        },
        'Sí, restaurar respaldo'
      );
    } catch {
      onNotify('No se pudo leer el archivo JSON de respaldo.', 'error');
    }
  };

  const handleExportAuditCsv = () => {
    if (filteredAudit.length === 0) {
      onNotify('No hay registros en la bitácora para exportar.', 'info');
      return;
    }
    downloadAuditLogCsv(filteredAudit);
    onNotify(`Bitácora exportada (${filteredAudit.length} registros CSV).`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                Respaldo Integral y Bitácora de Auditoría
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Esquema completo v{BACKUP_SCHEMA_VERSION} · Incluye EMO DM-18, Empresas/Áreas, Botiquines, Inventario, Títulos y Menú
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            aria-label="Cerrar herramientas del sistema"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800">
          <SegmentedTabs
            ariaLabel="Secciones de herramientas del sistema"
            value={activeTab}
            onChange={setActiveTab}
            gridClassName="grid-cols-1 sm:grid-cols-2"
            items={[
              {
                id: 'backup',
                label: 'Respaldo Integral JSON',
                icon: <DatabaseBackup className="w-4 h-4" />,
              },
              {
                id: 'audit',
                label: 'Bitácora de Auditoría',
                count: auditEntries.length,
                icon: <History className="w-4 h-4" />,
              },
            ]}
          />
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-5">
          {activeTab === 'backup' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Trabajadores / EMO DM-18
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.workers}{' '}
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      / {metrics.totalEmo}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Certificados / MD-19
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.records}{' '}
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      / {metrics.morbidity}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Botiquines (Insp. / Cat.)
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.botiquinInspections}{' '}
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      / {metrics.botiquinCatalog}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Inventario (Ins. / Mov.)
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.inventoryItems}{' '}
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      / {metrics.inventoryMovements}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Empresas / Áreas
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.companies}{' '}
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      / {metrics.totalAreas}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Vacunas / Prioritarios
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.immunizations}{' '}
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      / {metrics.priority}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Pendientes / Notas
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.pendActivities}{' '}
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      / {metrics.pendNotes}
                    </span>
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Títulos / Frases Auto.
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {metrics.titlesCount}{' '}
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      / {metrics.phraseCount}
                    </span>
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30">
                <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-2.5">
                  Módulos y configuraciones incluidos en el respaldo JSON v{BACKUP_SCHEMA_VERSION}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 text-xs">
                  {includedModules.map((mod) => (
                    <div
                      key={mod.label}
                      className="flex items-center justify-between gap-2 py-0.5 text-slate-700 dark:text-slate-200"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate font-medium">{mod.label}</span>
                      </span>
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                        {mod.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-extrabold text-sm">
                    <FileCheck2 className="w-4 h-4" />
                    <span>Exportar Copia de Seguridad Completa</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Descarga un único archivo JSON v{BACKUP_SCHEMA_VERSION} con todos los datos clínicos, Exámenes Ocupacionales, botiquines, inventario, empresas y áreas, títulos/subtítulos personalizados, menú lateral, frases de autocompletado y bitácora de auditoría.
                  </p>
                  <button
                    type="button"
                    onClick={handleDownloadFullBackup}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Descargar Respaldo JSON</span>
                  </button>
                </div>

                <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/20 space-y-3">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-extrabold text-sm">
                    <Upload className="w-4 h-4" />
                    <span>Restaurar Copia desde Archivo JSON</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Compatible con respaldos v1 y v{BACKUP_SCHEMA_VERSION}. Recupera todos los módulos, configuraciones de interfaz y fusiona el historial de auditoría sin duplicados. Requiere confirmación explícita antes de aplicar cambios.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleBackupFileSelected(e)}
                    className="hidden"
                  />
                  {canEdit ? (
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition disabled:opacity-60"
                    >
                      <Upload className="w-4 h-4" />
                      <span>
                        {restoring ? 'Restaurando...' : 'Cargar y Restaurar JSON'}
                      </span>
                    </button>
                  ) : (
                    <span className="inline-block text-[11px] font-semibold text-slate-500">
                      Solo usuarios con permisos de edición pueden restaurar respaldos.
                    </span>
                  )}
                </div>
              </div>

              {isAdmin && onClearDirectoryAndImmunizations && (
                <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-extrabold text-sm">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Vaciar Directorio de Trabajadores e Inmunizaciones</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Elimina todos los registros de <strong>Directorio de Trabajadores</strong> ({metrics.workers} trab. y {metrics.linkedEmoCount} EMO DM-18 vinculados) e <strong>Inmunizaciones</strong> ({metrics.immunizations} trab.) tanto en este navegador como en Firebase. Mantiene intacto el catálogo de vacunas y los demás módulos. Recomendamos descargar primero el respaldo JSON.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearDirectoryAndImmunizations}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Vaciar ambos módulos</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Filtrar por usuario, correo, rol, módulo o detalle..."
                      className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <select
                    value={moduleFilter}
                    onChange={(e) => setModuleFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold"
                  >
                    <option value="all">Todos los módulos</option>
                    {modules.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold"
                  >
                    <option value="all">Todos los roles</option>
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r as keyof typeof ROLE_LABELS] || r}
                      </option>
                    ))}
                  </select>
                  <select
                    value={actionFilter}
                    onChange={(e) =>
                      setActionFilter(e.target.value as 'all' | AuditLogEntry['action'])
                    }
                    className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold"
                  >
                    <option value="all">Todas las acciones</option>
                    <option value="create">Creación</option>
                    <option value="update">Edición</option>
                    <option value="delete">Eliminación</option>
                    <option value="backup">Respaldo</option>
                    <option value="restore">Restauración</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Desde:</span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="px-2 py-1 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500">Hasta:</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="px-2 py-1 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExportAuditCsv}
                    className="px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Exportar CSV</span>
                  </button>

                  {isAdmin && auditEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onRequestConfirm(
                          'Limpiar Bitácora Local',
                          '¿Deseas vaciar el historial local de movimientos registrados en este navegador?',
                          onClearAuditLog,
                          'Sí, limpiar'
                        )
                      }
                      className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Limpiar bitácora</span>
                    </button>
                  )}
                </div>
              </div>

              {moduleCounts.length > 0 && (
                <SegmentedTabs
                  ariaLabel="Filtrar auditoría por módulo"
                  compact
                  align="between"
                  gridClassName="grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
                  value={moduleFilter}
                  onChange={setModuleFilter}
                  items={[
                    { id: 'all', label: 'Todos', count: auditEntries.length },
                    ...moduleCounts.map(([modName, count]) => ({
                      id: modName,
                      label: modName,
                      count,
                    })),
                  ]}
                />
              )}

              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Mostrando {filteredAudit.length} de {auditEntries.length} movimientos registrados (sincronizados en la nube y local).
              </div>

              {filteredAudit.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No hay movimientos registrados que coincidan con el filtro.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2 px-3 font-bold">Fecha / Hora</th>
                        <th className="py-2 px-3 font-bold">Usuario / Rol</th>
                        <th className="py-2 px-3 font-bold">Módulo</th>
                        <th className="py-2 px-3 font-bold">Acción</th>
                        <th className="py-2 px-3 font-bold">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredAudit.map((entry) => (
                        <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 tabular-nums whitespace-nowrap text-slate-500 dark:text-slate-400">
                            {new Date(entry.timestamp).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {entry.userName}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {ROLE_LABELS[entry.userRole] || entry.userRole}
                              {entry.userEmail ? ` · ${entry.userEmail}` : ''}
                            </div>
                          </td>
                          <td className="py-2 px-3 font-bold whitespace-nowrap text-slate-700 dark:text-slate-200">
                            {normalizeAuditModuleLabel(entry.module)}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${ACTION_BADGES[entry.action]}`}
                            >
                              {ACTION_LABELS[entry.action]}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                            {entry.detail}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
