import type {
  AppTab,
  AuditLogEntry,
  BotiquinCatalogItem,
  BotiquinInspection,
  CertificateRecord,
  CompanyAreasItem,
  InventoryItem,
  InventoryMovement,
  Md19Record,
  PendQuickNote,
  PendSection,
  PriorityWorkerRecord,
  ProtocolTemplates,
  TeamMemberDirectoryItem,
  UserRole,
  VaccineCatalogItem,
  VaccineWorkerRecord,
  WorkerProfile,
} from '../types/sso';
import type { Dm18Row } from './dm18Matrix';
import type { BrandConfig } from './brandingConfig';

const AUDIT_LOG_STORAGE_KEY = 'pecs_audit_log_v1';
const MAX_AUDIT_ENTRIES = 500;
export const BACKUP_SCHEMA_VERSION = 2;

export function loadAuditLog(): AuditLogEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AuditLogEntry =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string')
    );
  } catch {
    return [];
  }
}

export function saveAuditLog(entries: AuditLogEntry[]): void {
  try {
    localStorage.setItem(
      AUDIT_LOG_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_AUDIT_ENTRIES))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function appendAuditEntry(payload: {
  userName?: string;
  userEmail?: string;
  userRole?: UserRole;
  module: string;
  action: AuditLogEntry['action'];
  detail: string;
}): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userName: (payload.userName || 'Usuario SSO').trim(),
    userEmail: (payload.userEmail || '').trim(),
    userRole: payload.userRole || 'sso',
    module: payload.module,
    action: payload.action,
    detail: payload.detail.trim(),
  };
  const next = [entry, ...loadAuditLog()].slice(0, MAX_AUDIT_ENTRIES);
  saveAuditLog(next);
  return next;
}

export function mergeAuditLogs(
  current: AuditLogEntry[],
  incoming: AuditLogEntry[]
): AuditLogEntry[] {
  const map = new Map<string, AuditLogEntry>();
  [...current, ...incoming].forEach((entry) => {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string') return;
    if (!map.has(entry.id)) {
      map.set(entry.id, entry);
    }
  });
  const merged = Array.from(map.values())
    .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')))
    .slice(0, MAX_AUDIT_ENTRIES);
  saveAuditLog(merged);
  return merged;
}

export function clearAuditLog(): AuditLogEntry[] {
  try {
    localStorage.removeItem(AUDIT_LOG_STORAGE_KEY);
  } catch {
    // ignore
  }
  return [];
}

export function extractAuditLogFromMorbidityDocs(
  docs: Array<{ id: string } & Record<string, unknown>>
): AuditLogEntry[] | null {
  const docItem = docs.find((d) => d.id === 'auditoria_LOG');
  if (!docItem || !Array.isArray(docItem.entries)) return null;
  return (docItem.entries as AuditLogEntry[]).filter(
    (item): item is AuditLogEntry =>
      Boolean(item && typeof item === 'object' && typeof item.id === 'string')
  );
}

export async function syncAuditLogToCloud(
  entries: AuditLogEntry[]
): Promise<{ ok: boolean; error?: string }> {
  const { COLLECTIONS, saveDocToCloud } = await import('../services/firebase');
  return saveDocToCloud(COLLECTIONS.MORBIDITY, 'auditoria_LOG', {
    entries: entries.slice(0, 120),
    updatedAt: new Date().toISOString(),
  });
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function downloadAuditLogCsv(entries: AuditLogEntry[]): string {
  const headers = ['Fecha / Hora', 'Usuario', 'Correo', 'Rol', 'Módulo', 'Acción', 'Detalle'];
  const actionLabels: Record<AuditLogEntry['action'], string> = {
    create: 'Creación',
    update: 'Edición',
    delete: 'Eliminación',
    backup: 'Respaldo',
    restore: 'Restauración',
  };
  const rows = entries.map((e) => [
    new Date(e.timestamp).toLocaleString('es-ES'),
    e.userName,
    e.userEmail,
    e.userRole,
    e.module,
    actionLabels[e.action] || e.action,
    e.detail,
  ]);
  const csv =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsvCell).join(';')).join('\r\n');
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `Bitacora_Auditoria_SSO_${datePart}.csv`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

export interface FullSystemBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  exportedBy: string;
  data: {
    workers: WorkerProfile[];
    dm18StandaloneRows?: {
      activos: Dm18Row[];
      retirados: Dm18Row[];
    };
    records: CertificateRecord[];
    morbidityRecords: Md19Record[];
    immunizationWorkers: VaccineWorkerRecord[];
    vaccineScheme: VaccineCatalogItem[];
    priorityWorkers: PriorityWorkerRecord[];
    priorityGroupsCatalog: string[];
    diagnosisCatalog: string[];
    pendSections: PendSection[];
    pendQuickNotes: PendQuickNote[];
    botiquinInspections: BotiquinInspection[];
    botiquinLocations: string[];
    botiquinResponsables: string[];
    botiquinCatalog: BotiquinCatalogItem[];
    inventoryItems: InventoryItem[];
    inventoryMovements: InventoryMovement[];
    inventoryDestinations: string[];
    companyAreas: CompanyAreasItem[];
    teamUsers?: TeamMemberDirectoryItem[];
    protocolTemplates: ProtocolTemplates;
    projectTitles?: Record<string, string>;
    branding?: BrandConfig;
    navLabels?: Record<string, string>;
    navOrder?: AppTab[];
    fieldPhraseHistory?: Record<string, string[]>;
    auditLog?: AuditLogEntry[];
  };
}

export function buildFullBackupPayload(
  exportedBy: string,
  data: FullSystemBackupPayload['data']
): FullSystemBackupPayload {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    exportedBy,
    data,
  };
}

export function downloadFullBackupJson(payload: FullSystemBackupPayload): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `Respaldo_Integral_SSO_${datePart}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}

export function parseFullBackupJson(
  rawText: string
): { ok: true; payload: FullSystemBackupPayload } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<FullSystemBackupPayload>;
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
      return {
        ok: false,
        error: 'El archivo seleccionado no corresponde a un Respaldo Integral SSO válido.',
      };
    }
    const d = parsed.data as Record<string, unknown>;
    const hasRecognized =
      Array.isArray(d.workers) ||
      Array.isArray(d.records) ||
      Array.isArray(d.morbidityRecords) ||
      Array.isArray(d.botiquinInspections) ||
      Array.isArray(d.inventoryItems) ||
      Array.isArray(d.companyAreas) ||
      (Boolean(d.dm18StandaloneRows) && typeof d.dm18StandaloneRows === 'object') ||
      (Boolean(d.projectTitles) && typeof d.projectTitles === 'object') ||
      (Boolean(d.branding) && typeof d.branding === 'object');
    if (!hasRecognized) {
      return {
        ok: false,
        error: 'El respaldo no contiene colecciones reconocibles del sistema.',
      };
    }
    return {
      ok: true,
      payload: {
        schemaVersion: Number(parsed.schemaVersion) || 1,
        exportedAt: String(parsed.exportedAt || ''),
        exportedBy: String(parsed.exportedBy || ''),
        data: parsed.data,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'El archivo JSON está dañado o tiene un formato inválido.',
    };
  }
}
