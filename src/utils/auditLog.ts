import type {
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
  UserRole,
  VaccineCatalogItem,
  VaccineWorkerRecord,
  WorkerProfile,
} from '../types/sso';

const AUDIT_LOG_STORAGE_KEY = 'pecs_audit_log_v1';
const MAX_AUDIT_ENTRIES = 300;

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

export function clearAuditLog(): AuditLogEntry[] {
  try {
    localStorage.removeItem(AUDIT_LOG_STORAGE_KEY);
  } catch {
    // ignore
  }
  return [];
}

export interface FullSystemBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  exportedBy: string;
  data: {
    workers: WorkerProfile[];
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
    protocolTemplates: ProtocolTemplates;
    auditLog?: AuditLogEntry[];
  };
}

export function buildFullBackupPayload(
  exportedBy: string,
  data: FullSystemBackupPayload['data']
): FullSystemBackupPayload {
  return {
    schemaVersion: 1,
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
    if (!Array.isArray(d.workers) && !Array.isArray(d.records) && !Array.isArray(d.morbidityRecords)) {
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
