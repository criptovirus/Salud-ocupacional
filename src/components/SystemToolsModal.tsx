import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  DatabaseBackup,
  Download,
  FileCheck2,
  History,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { type AuditLogEntry } from '../types/sso';
import {
  buildFullBackupPayload,
  downloadFullBackupJson,
  parseFullBackupJson,
  type FullSystemBackupPayload,
} from '../utils/auditLog';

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
  onLogBackupExport?: () => void;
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
  onLogBackupExport,
  onRequestConfirm,
  onNotify,
}: SystemToolsModalProps) {
  const [activeTab, setActiveTab] = useState<'backup' | 'audit'>('backup');
  const [auditSearch, setAuditSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const modules = useMemo(() => {
    const set = new Set<string>();
    auditEntries.forEach((e) => {
      if (e.module) set.add(e.module);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [auditEntries]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditEntries.filter((entry) => {
      if (moduleFilter !== 'all' && entry.module !== moduleFilter) return false;
      if (q) {
        const hay = `${entry.module} ${entry.detail} ${entry.userName} ${entry.userEmail} ${entry.action}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditEntries, auditSearch, moduleFilter]);

  if (!open) return null;

  const handleDownloadFullBackup = () => {
    const payload = buildFullBackupPayload(currentUserLabel, backupSource);
    downloadFullBackupJson(payload);
    onLogBackupExport?.();
    onNotify(
      'Respaldo integral JSON descargado (trabajadores, EMO, certificados, MD-19, vacunas, grupos prioritarios, botiquines, inventario, áreas y pendientes).',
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
      const summary = `${(d.workers || []).length} trabajadores, ${(d.records || []).length} certificados, ${(d.morbidityRecords || []).length} atenciones MD-19, ${(d.inventoryItems || []).length} insumos`;
      onRequestConfirm(
        'Restaurar Respaldo Integral',
        `Se restaurará la copia exportada el ${
          parsed.payload.exportedAt
            ? new Date(parsed.payload.exportedAt).toLocaleString('es-ES')
            : 'fecha desconocida'
        } por ${parsed.payload.exportedBy || 'Usuario'} (${summary}). Esta acción sobrescribirá los registros locales y sincronizará con la nube.`,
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

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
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
                Exportación / restauración completa JSON y trazabilidad de cambios (0 consumo Firebase)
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

        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'backup'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <DatabaseBackup className="w-4 h-4" />
            <span>Respaldo Integral JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'audit'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Bitácora de Auditoría ({auditEntries.length})</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scroll p-5">
          {activeTab === 'backup' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Trabajadores / EMO
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {backupSource.workers.length}
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Certificados
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {backupSource.records.length}
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Atenciones MD-19
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {backupSource.morbidityRecords.length}
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Botiquines / Insumos
                  </span>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {backupSource.botiquinInspections.length} / {backupSource.inventoryItems.length}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-extrabold text-sm">
                    <FileCheck2 className="w-4 h-4" />
                    <span>Exportar Copia de Seguridad Completa</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Descarga un único archivo JSON con todos los módulos del sistema: Directorio e Historias Clínicas (incluidos EMO), Certificados, Matriz MD-19, Inmunizaciones, Grupos Prioritarios, Botiquines, Inventario, Áreas y Pendientes.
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
                    Recupera todos los datos del sistema a partir de un archivo de respaldo previamente descargado. Requiere confirmación explícita antes de aplicar los cambios.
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
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Filtrar por usuario, acción o detalle..."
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
                </div>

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
                        <th className="py-2 px-3 font-bold">Usuario</th>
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
                          <td className="py-2 px-3 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {entry.userName}
                          </td>
                          <td className="py-2 px-3 font-bold whitespace-nowrap">
                            {entry.module}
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
