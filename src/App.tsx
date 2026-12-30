import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  BookOpen,
  BriefcaseMedical,
  Building2,
  Check,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  DatabaseBackup,
  FilePlus2,
  GripVertical,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Stethoscope,
  Sun,
  Syringe,
  Users,
  X,
} from 'lucide-react';
import {
  BASE_PROTOCOLS,
  findWorkAreaByLabel,
  isValidCedula10,
  normalizeCedulaInput,
  PRIMARY_OWNER_EMAIL,
  ROLE_LABELS,
  type AnthropometrySource,
  type AppTab,
  type AuditLogEntry,
  type BotiquinCatalogItem,
  type BotiquinInspection,
  type ComplianceCatalogItem,
  type ComplianceInspectionRecord,
  type WaterDispenserCatalogItem,
  type WaterDispenserInspection,
  type CertificateRecord,
  type CompanyAreasItem,
  type InventoryItem,
  type InventoryMovement,
  type Md19Record,
  type Md19VaccineDetail,
  type OpenWorkerTarget,
  type PendQuickNote,
  type PendSection,
  type PriorityWorkerRecord,
  type ProtocolTemplates,
  type TeamMemberDirectoryItem,
  type ToastItem,
  type UserAccount,
  type UserRole,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from './types/sso';
import {
  getWorkerVaccineDoseDetails,
  getWorkerVaccineDoses,
  setWorkerVaccineDoseDetails,
  setWorkerVaccineDoses,
} from './utils/vaccineScheme';
import {
  BOTIQUINES_CATALOG_KEY,
  BOTIQUINES_INSPECTIONS_KEY,
  BOTIQUINES_LOCATIONS_KEY,
  BOTIQUINES_PEND_SECTION_ID,
  BOTIQUINES_RESPONSABLES_KEY,
  buildAreasCloudOp,
  buildBotiquinesCloudBatchOps,
  buildComplianceCloudBatchOps,
  buildWaterDispensersCloudBatchOps,
  buildImmunizationSchemeMetaOps,
  buildInventoryCloudBatchOps,
  buildMorbidityCloudBatchOps,
  buildPendNotesCloudOp,
  buildPendSectionsCloudOp,
  buildPriorityGroupsCloudBatchOps,
  buildTeamUsersCloudOp,
  calculateBMIValue,
  CLEANUP_NON_DIR_CLOUD_DOC_ID,
  COMPANIES_STORAGE_KEY,
  deriveImmunizationWorkersFromProfiles,
  extractImmunizationDataFromRecord,
  flattenCompanyAreas,
  IMM_EMBEDDED_STORAGE_MODE,
  IMM_STORAGE_KEY,
  isSameImmunizationData,
  INVENTORY_DESTINATIONS_STORAGE_KEY,
  INVENTORY_ITEMS_STORAGE_KEY,
  INVENTORY_MOVEMENTS_STORAGE_KEY,
  loadInitialBotiquinCatalog,
  loadInitialBotiquinInspections,
  loadInitialBotiquinLocations,
  loadInitialBotiquinResponsables,
  loadInitialCompanyAreas,
  loadInitialImmunizationWorkers,
  loadInitialInventoryDestinations,
  loadInitialInventoryItems,
  loadInitialInventoryMovements,
  loadInitialMorbidityRecords,
  loadInitialPendNotes,
  loadInitialPendSections,
  loadInitialPriorityDiagnosisCatalog,
  loadInitialPriorityGroupsCatalog,
  loadInitialPriorityWorkers,
  loadInitialTeamUsers,
  loadInitialVaccineScheme,
  loadComplianceCatalogFromLocal,
  loadComplianceFromLocal,
  loadWaterDispenserCatalogFromLocal,
  loadWaterDispensersFromLocal,
  MORB_STORAGE_KEY,
  normalizeAnthropometryHistory,
  normalizeBotiquinCatalogList,
  normalizeBotiquinInspection,
  normalizeCompanyAreasList,
  normalizeCompanyName,
  normalizeHeightToCm,
  normalizeInventoryItem,
  normalizeInventoryMovement,
  normalizeMd19Record,
  normalizePendQuickNote,
  normalizePendSection,
  normalizePriorityWorker,
  normalizeTeamMembersList,
  normalizeVaccineWorker,
  normalizeWaistToCm,
  parseMetricNumber,
  parseAreasFromCloudDocs,
  parseBotiquinesFromCloudDocs,
  parseComplianceFromCloudDocs,
  parseImmunizationsFromCloudDocs,
  parseInventoryFromCloudDocs,
  parseMorbidityFromCloudDocs,
  parsePendFromCloudDocs,
  parsePriorityGroupsFromCloudDocs,
  parseTeamUsersFromCloudDocs,
  parseWaterDispensersFromCloudDocs,
  PEND_NOTES_STORAGE_KEY,
  PEND_STORAGE_KEY,
  PRIORITY_DIAGNOSIS_CATALOG_KEY,
  PRIORITY_GROUPS_CATALOG_KEY,
  PRIORITY_STORAGE_KEY,
  saveBotiquinCatalogToLocal,
  saveBotiquinInspectionsToLocal,
  saveBotiquinLocationsToLocal,
  saveBotiquinResponsablesToLocal,
  saveComplianceCatalogToLocal,
  saveComplianceToLocal,
  saveWaterDispenserCatalogToLocal,
  saveWaterDispensersToLocal,
  saveCompanyAreasToLocal,
  saveImmunizationsToLocal,
  saveInventoryDestinationsToLocal,
  saveInventoryItemsToLocal,
  saveInventoryMovementsToLocal,
  saveMorbidityToLocal,
  savePendNotesToLocal,
  savePendSectionsToLocal,
  savePriorityDiagnosisCatalogToLocal,
  savePriorityGroupsCatalogToLocal,
  savePriorityWorkersToLocal,
  saveTeamUsersToLocal,
  saveVaccineSchemeToLocal,
  syncBotiquinesIntoPendSections,
  TEAM_USERS_STORAGE_KEY,
  upsertAnthropometryHistory,
  type MorbidityCloudDoc,
} from './utils/clinicalCloudSync';
import {
  buildClinicalReminders,
  buildRetiredPersonnelLookup,
  DISMISSED_REMINDERS_EVENT,
  DISMISSED_REMINDERS_STORAGE_KEY,
} from './utils/clinicalReminders';
import {
  appendAuditEntry,
  clearAuditLog,
  extractAuditLogFromMorbidityDocs,
  loadAuditLog,
  mergeAuditLogs,
  saveAuditLog,
  syncAuditLogToCloud,
  type FullSystemBackupPayload,
} from './utils/auditLog';
import {
  extractSafetyDataFromMorbidityDocs,
  loadSafetyDataLocal,
  saveSafetyDataCloud,
  saveSafetyDataLocal,
  type SafetyIndicatorsData,
} from './utils/safetyMetrics';
import {
  clearOfflinePendingByModule,
  enqueueOfflinePending,
  getIsBrowserOnline,
  loadOfflineQueue,
  OFFLINE_QUEUE_EVENT,
  type OfflineSyncItem,
} from './utils/offlineQueue';
import type { ReplenishLineRequest } from './components/BotiquinReplenishModal';
import {
  loadStandaloneDm18Rows,
  saveStandaloneDm18Rows,
} from './utils/dm18Matrix';
import {
  loadFieldHistory,
  saveFieldHistory,
} from './utils/fieldSuggestions';
import { LoginScreen } from './components/LoginScreen';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ToastContainer } from './components/ToastContainer';
import { EditableText } from './components/EditableText';
import {
  DEFAULT_PROJECT_TITLES,
  ProjectTitlesProvider,
  useProjectTitles,
} from './context/ProjectTitlesContext';
import {
  DEFAULT_BRAND_CODES,
  DEFAULT_BRAND_CONFIG,
  buildSyncedTitleOverrides,
  getEffectiveLogoDataUrl,
  loadBrandConfig,
  normalizeBrandConfig,
  saveBrandConfigLocal,
  syncDocumentTitle,
  type BrandConfig,
} from './utils/brandingConfig';

const SsoDashboard = lazy(() =>
  import('./components/SsoDashboard').then((m) => ({ default: m.SsoDashboard }))
);
const CertificateForm = lazy(() =>
  import('./components/CertificateForm').then((m) => ({
    default: m.CertificateForm,
  }))
);
const CertificatePreviewModal = lazy(() =>
  import('./components/CertificatePreviewModal').then((m) => ({
    default: m.CertificatePreviewModal,
  }))
);
const PublicCertificateView = lazy(() =>
  import('./components/PublicCertificateView').then((m) => ({
    default: m.PublicCertificateView,
  }))
);
const PublicBotiquinView = lazy(() =>
  import('./components/PublicBotiquinView').then((m) => ({
    default: m.PublicBotiquinView,
  }))
);
const CertificateRecordsView = lazy(() =>
  import('./components/CertificateRecordsView').then((m) => ({
    default: m.CertificateRecordsView,
  }))
);
const MorbidityMatrixView = lazy(() =>
  import('./components/MorbidityMatrixView').then((m) => ({
    default: m.MorbidityMatrixView,
  }))
);
const ImmunizationsView = lazy(() =>
  import('./components/ImmunizationsView').then((m) => ({
    default: m.ImmunizationsView,
  }))
);
const PriorityGroupsView = lazy(() =>
  import('./components/PriorityGroupsView').then((m) => ({
    default: m.PriorityGroupsView,
  }))
);
const PendingTasksView = lazy(() =>
  import('./components/PendingTasksView').then((m) => ({
    default: m.PendingTasksView,
  }))
);
const InspectionsHubView = lazy(() =>
  import('./components/InspectionsHubView').then((m) => ({
    default: m.InspectionsHubView,
  }))
);
const InventoryView = lazy(() =>
  import('./components/InventoryView').then((m) => ({
    default: m.InventoryView,
  }))
);
const WorkersDirectoryView = lazy(() =>
  import('./components/WorkersDirectoryView').then((m) => ({
    default: m.WorkersDirectoryView,
  }))
);
const ClinicalHistoryView = lazy(() =>
  import('./components/ClinicalHistoryView').then((m) => ({
    default: m.ClinicalHistoryView,
  }))
);
const OperationalAreasView = lazy(() =>
  import('./components/OperationalAreasView').then((m) => ({
    default: m.OperationalAreasView,
  }))
);
const TotalStatisticsView = lazy(() =>
  import('./components/TotalStatisticsView').then((m) => ({
    default: m.TotalStatisticsView,
  }))
);
const UsersManagementView = lazy(() =>
  import('./components/UsersManagementView').then((m) => ({
    default: m.UsersManagementView,
  }))
);
const PasswordModal = lazy(() =>
  import('./components/PasswordModal').then((m) => ({
    default: m.PasswordModal,
  }))
);
const ConfirmModal = lazy(() =>
  import('./components/ConfirmModal').then((m) => ({ default: m.ConfirmModal }))
);
const InductionModal = lazy(() =>
  import('./components/InductionModal').then((m) => ({
    default: m.InductionModal,
  }))
);
const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({
    default: m.GlobalSearchModal,
  }))
);
const SystemToolsModal = lazy(() =>
  import('./components/SystemToolsModal').then((m) => ({
    default: m.SystemToolsModal,
  }))
);
const ProjectTitlesEditorModal = lazy(() =>
  import('./components/ProjectTitlesEditorModal').then((m) => ({
    default: m.ProjectTitlesEditorModal,
  }))
);
const CompanyBrandingModal = lazy(() =>
  import('./components/CompanyBrandingModal').then((m) => ({
    default: m.CompanyBrandingModal,
  }))
);

const COLLECTIONS = {
  CERTIFICATES: 'evaluaciones_alto_riesgo',
  PUBLIC_CERTS: 'certificados_publicos',
  PUBLIC_BOTIQUINES: 'botiquines_publicos',
  USERS: 'usuarios_autorizados',
  WORKERS: 'trabajadores_pecs',
  CONFIG: 'configuracion_sso',
  MORBIDITY: 'morbilidad_mensual',
} as const;

const PROTOCOLS_DOC_ID = 'protocolos_medicos_personalizados';
const NAV_LABELS_DOC_ID = 'etiquetas_menu_sso';
const TITLES_DOC_ID = 'titulos_subtitulos_sso';
const AUTH_BOOTSTRAP_DOC_ID = 'auth_bootstrap';

function ViewLoader() {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
      Cargando módulo...
    </div>
  );
}

function AdminTitlesToolbarButton() {
  const { isAdmin, inlineEditMode, setEditorModalOpen } = useProjectTitles();
  if (!isAdmin) return null;
  return (
    <button
      type="button"
      onClick={() => setEditorModalOpen(true)}
      className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
        inlineEditMode
          ? 'border-emerald-500 bg-emerald-600 text-white shadow-sm'
          : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
      }`}
      title="Editar títulos y subtítulos de todo el proyecto (Solo Administrador General)"
    >
      <Pencil
        className={`w-3.5 h-3.5 ${
          inlineEditMode ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
        }`}
      />
      <span className="hidden md:inline">Títulos</span>
    </button>
  );
}

function AdminBrandingToolbarButton() {
  const { isAdmin, setBrandingModalOpen } = useProjectTitles();
  if (!isAdmin) return null;
  return (
    <button
      type="button"
      onClick={() => setBrandingModalOpen(true)}
      className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
      title="Configurar empresa, logotipo y códigos documentales editables (Solo Administrador General)"
    >
      <Building2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
      <span className="hidden md:inline">Empresa</span>
    </button>
  );
}

function AdminTitlesModalHost({
  navOrder,
  navLabels,
  defaultNavLabels,
  onSaveNavLabels,
  onNotify,
}: {
  navOrder: AppTab[];
  navLabels: Record<AppTab, string>;
  defaultNavLabels: Record<AppTab, string>;
  onSaveNavLabels: (next: Record<AppTab, string>) => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const {
    isAdmin,
    inlineEditMode,
    setInlineEditMode,
    editorModalOpen,
    setEditorModalOpen,
    brandingModalOpen,
    setBrandingModalOpen,
  } = useProjectTitles();

  if (!isAdmin) return null;

  return (
    <>
      {editorModalOpen && (
        <Suspense fallback={null}>
          <ProjectTitlesEditorModal
            open={editorModalOpen}
            onClose={() => setEditorModalOpen(false)}
            navOrder={navOrder}
            navLabels={navLabels}
            defaultNavLabels={defaultNavLabels}
            onSaveNavLabels={onSaveNavLabels}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {brandingModalOpen && (
        <Suspense fallback={null}>
          <CompanyBrandingModal
            open={brandingModalOpen}
            onClose={() => setBrandingModalOpen(false)}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {inlineEditMode && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] px-3.5 py-2 rounded-2xl bg-navy-950/95 text-white border border-emerald-400/50 shadow-2xl flex flex-wrap items-center gap-2.5 text-xs no-print">
          <span className="font-bold text-emerald-300 inline-flex items-center gap-1.5">
            <Pencil className="w-3.5 h-3.5" />
            <span>Edición directa de títulos activa · Haz clic en cualquier título para editarlo</span>
          </span>
          <button
            type="button"
            onClick={() => setEditorModalOpen(true)}
            className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer transition"
          >
            Abrir lista completa
          </button>
          <button
            type="button"
            onClick={() => setInlineEditMode(false)}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer transition"
          >
            Finalizar
          </button>
        </div>
      )}
    </>
  );
}

const STORAGE_KEYS = {
  RECORDS: 'pecs_sso_modular_v1',
  WORKERS: 'pecs_trabajadores_dir_v1',
  PROTOCOLS: 'pecs_protocolos_medicos_v1',
  THEME: 'pecs_theme_mode_v1',
  FONT_SIZE: 'pecs_base_font_size_v1',
  NAV_LABELS: 'pecs_nav_labels_v1',
  NAV_ORDER: 'pecs_nav_order_v1',
  SIDEBAR_HIDDEN: 'pecs_sidebar_hidden_v1',
  PROJECT_TITLES: 'pecs_project_titles_v1',
};

const DEFAULT_NAV_ORDER: AppTab[] = [
  'dashboard',
  'total-stats',
  'certificate-form',
  'morbidity',
  'immunizations',
  'priority-groups',
  'pending-tasks',
  'inspections',
  'inventory',
  'workers',
  'clinical-history',
  'operational-areas',
  'users',
];

function normalizeNavOrder(raw: unknown): AppTab[] {
  const validSet = new Set<AppTab>(DEFAULT_NAV_ORDER);
  const seen = new Set<AppTab>();
  const result: AppTab[] = [];
  if (Array.isArray(raw)) {
    raw.forEach((rawItem) => {
      const mapped = rawItem === 'botiquines' ? 'inspections' : rawItem;
      if (
        typeof mapped === 'string' &&
        validSet.has(mapped as AppTab) &&
        !seen.has(mapped as AppTab)
      ) {
        seen.add(mapped as AppTab);
        result.push(mapped as AppTab);
      }
    });
  }
  DEFAULT_NAV_ORDER.forEach((tab) => {
    if (!seen.has(tab)) {
      seen.add(tab);
      result.push(tab);
    }
  });
  return result;
}

const DEFAULT_NAV_LABELS: Record<AppTab, string> = {
  dashboard: 'Dashboard SSO',
  'total-stats': 'Estadística Total',
  'certificate-form': 'Certificados Alto Riesgo',
  morbidity: 'Morbilidad MD-19',
  immunizations: 'Inmunizaciones',
  'priority-groups': 'Grupos Prioritarios',
  'pending-tasks': 'Pendientes',
  inspections: 'Inspecciones',
  botiquines: 'Botiquines',
  inventory: 'Inventario',
  workers: 'Directorio Trabajadores',
  'clinical-history': 'Historia Clínica',
  'operational-areas': 'Empresas y Áreas',
  records: 'Base de Datos y Excel',
  users: 'Gestión de Usuarios',
};

const DEFAULT_TEMPLATES: ProtocolTemplates = {
  electrico: [...BASE_PROTOCOLS.electrico.med],
  alturas: [...BASE_PROTOCOLS.alturas.med],
  confinados: [...BASE_PROTOCOLS.confinados.med],
};

function normalizeWorkerMatchName(name: string | undefined | null): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function syncImmunizationsIntoWorkerProfiles(
  nextImmWorkers: VaccineWorkerRecord[],
  baseWorkers: WorkerProfile[],
  options?: { pruneMissing?: boolean }
): {
  nextProfiles: WorkerProfile[];
  changedWorkers: WorkerProfile[];
  derivedImmWorkers: VaccineWorkerRecord[];
} {
  const pruneMissing = options?.pruneMissing ?? true;
  const nowIso = new Date().toISOString();
  const cloned: WorkerProfile[] = baseWorkers.map((w) => ({ ...w }));
  const idxById = new Map<string, number>();
  const idxByName = new Map<string, number>();

  cloned.forEach((w, idx) => {
    const cid = normalizeCedulaInput(w.workerId);
    const cname = normalizeWorkerMatchName(w.workerName);
    if (cid) idxById.set(cid, idx);
    if (cname) idxByName.set(cname, idx);
  });

  const matchedIds = new Set<string>();
  const changedById = new Map<string, WorkerProfile>();

  nextImmWorkers.forEach((rec) => {
    const cleanCed = normalizeCedulaInput(rec.cedula);
    const cleanName = (rec.nombre || '').trim();
    const normName = normalizeWorkerMatchName(cleanName);
    const immData = extractImmunizationDataFromRecord(rec);

    let matchIdx: number | undefined;
    if (cleanCed && idxById.has(cleanCed)) matchIdx = idxById.get(cleanCed);
    else if (normName && idxByName.has(normName)) matchIdx = idxByName.get(normName);

    if (matchIdx !== undefined) {
      const existing = cloned[matchIdx];
      const canonicalId = normalizeCedulaInput(existing.workerId) || cleanCed || existing.workerId;
      matchedIds.add(canonicalId);

      if (!isSameImmunizationData(existing.immunizationData, immData)) {
        const updated: WorkerProfile = {
          ...existing,
          immunizationData: immData,
          updatedAt: nowIso,
        };
        cloned[matchIdx] = updated;
        changedById.set(updated.workerId, updated);
      }
      return;
    }

    // Si es trabajador nuevo con cédula válida de 10 dígitos, crearlo en la base central con sus dosis ocultas
    if (!isValidCedula10(cleanCed) || !cleanName) return;

    const isRetired = rec.activo === false || String(rec.empresa || '').trim().toUpperCase() === 'RETIRADOS';
    const companyRaw =
      rec.empresaOrigen && String(rec.empresaOrigen).trim().toUpperCase() !== 'RETIRADOS'
        ? rec.empresaOrigen
        : rec.empresa && String(rec.empresa).trim().toUpperCase() !== 'RETIRADOS'
          ? rec.empresa
          : 'PECSAMBIENTE';
    const created: WorkerProfile = {
      workerId: cleanCed,
      workerName: cleanName,
      workerAge: '',
      workerRole: (rec.cargo || '').trim() || 'Operativo',
      workArea: (rec.area || '').trim(),
      company: normalizeCompanyName(companyRaw) || 'PECSAMBIENTE',
      estado: isRetired ? 'Retirado' : 'Activo',
      ...(isRetired && rec.fechaRetiro ? { fechaRetiro: rec.fechaRetiro } : {}),
      immunizationData: immData,
      updatedAt: nowIso,
    };
    const newIdx = cloned.length;
    cloned.push(created);
    idxById.set(cleanCed, newIdx);
    if (normName) idxByName.set(normName, newIdx);
    matchedIds.add(cleanCed);
    changedById.set(cleanCed, created);
  });

  if (pruneMissing) {
    cloned.forEach((w, idx) => {
      if (!w.immunizationData) return;
      const cid = normalizeCedulaInput(w.workerId) || w.workerId;
      if (matchedIds.has(cid)) return;
      const copy: WorkerProfile = { ...w, updatedAt: nowIso };
      delete copy.immunizationData;
      cloned[idx] = copy;
      changedById.set(copy.workerId, copy);
    });
  }

  cloned.sort((a, b) => (a.workerName || '').localeCompare(b.workerName || ''));
  return {
    nextProfiles: cloned,
    changedWorkers: Array.from(changedById.values()),
    derivedImmWorkers: deriveImmunizationWorkersFromProfiles(cloned),
  };
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export default function App() {
  // Theme (Light mode from Grupos Prioritarios as base + radial ViewTransition)
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.THEME) === 'dark';
    } catch {
      return false;
    }
  });
  const themeBtnRef = useRef<HTMLButtonElement | null>(null);
  const welcomedSessionUidRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  // Seguimiento pasivo del puntero para iluminar dinámicamente pestañas recogidas/desplegables en toda la app
  useEffect(() => {
    const handlePointerMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const tabEl = target?.closest?.('[data-collapsible-tab]') as HTMLElement | null;
      if (!tabEl) return;
      const rect = tabEl.getBoundingClientRect();
      tabEl.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      tabEl.style.setProperty('--my', `${e.clientY - rect.top}px`);
    };
    document.addEventListener('mousemove', handlePointerMove, { passive: true });
    return () => {
      document.removeEventListener('mousemove', handlePointerMove);
    };
  }, []);

  // Global font-size adjuster (ported from Botiquines, applied to entire project)
  const [fontSizePx, setFontSizePx] = useState<number>(() => {
    try {
      const saved =
        localStorage.getItem(STORAGE_KEYS.FONT_SIZE) ||
        localStorage.getItem('pecs_botiquines_fontsize_v1');
      const parsed = parseInt(saved || '16', 10);
      if (!Number.isNaN(parsed)) {
        return Math.min(22, Math.max(12, parsed));
      }
    } catch {
      // ignore
    }
    return 16;
  });
  const fontWheelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--base-font-size',
      `${fontSizePx}px`
    );
    try {
      localStorage.setItem(STORAGE_KEYS.FONT_SIZE, String(fontSizePx));
      localStorage.setItem('pecs_botiquines_fontsize_v1', String(fontSizePx));
    } catch {
      // ignore
    }
  }, [fontSizePx]);

  const stepFontSize = useCallback((delta: number) => {
    setFontSizePx((prev) => Math.min(22, Math.max(12, prev + delta)));
  }, []);

  const toggleTheme = useCallback(
    (event?: ReactMouseEvent<HTMLButtonElement>) => {
      const nextDark = !isDark;
      const root = document.documentElement;
      const docWithTransition = document as Document & {
        startViewTransition?: (cb: () => void) => {
          finished: Promise<void>;
        };
      };

      let x = window.innerWidth / 2;
      let y = 32;
      const triggerEl = event?.currentTarget || themeBtnRef.current;
      if (triggerEl) {
        const rect = triggerEl.getBoundingClientRect();
        x = rect.left + rect.width / 2;
        y = rect.top + rect.height / 2;
      }
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      root.style.setProperty('--theme-x', `${x}px`);
      root.style.setProperty('--theme-y', `${y}px`);
      root.style.setProperty('--theme-r', `${maxRadius}px`);

      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const applyNow = () => {
        if (nextDark) root.classList.add('dark');
        else root.classList.remove('dark');
        setIsDark(nextDark);
      };

      if (
        !prefersReducedMotion &&
        typeof docWithTransition.startViewTransition === 'function'
      ) {
        const dirClass = nextDark ? 'theme-dir-expand' : 'theme-dir-collapse';
        root.classList.remove('theme-dir-expand', 'theme-dir-collapse');
        root.classList.add(dirClass);

        const transition = docWithTransition.startViewTransition(() => {
          applyNow();
        });
        transition.finished.finally(() => {
          root.classList.remove('theme-dir-expand', 'theme-dir-collapse');
        });
        return;
      }

      if (!prefersReducedMotion) {
        const overlay = document.createElement('div');
        overlay.style.cssText = [
          'position:fixed',
          'inset:0',
          'z-index:99998',
          'pointer-events:none',
          `background:${nextDark ? '#060913' : '#f1f5f9'}`,
          `clip-path:circle(0px at ${x}px ${y}px)`,
          'transition:clip-path 0.8s cubic-bezier(0.22, 1, 0.36, 1)',
        ].join(';');
        document.body.appendChild(overlay);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            overlay.style.clipPath = `circle(${maxRadius}px at ${x}px ${y}px)`;
          });
        });
        window.setTimeout(() => {
          applyNow();
          overlay.style.transition = 'opacity 0.28s ease';
          overlay.style.opacity = '0';
          window.setTimeout(() => overlay.remove(), 300);
        }, 420);
        return;
      }

      applyNow();
    },
    [isDark]
  );

  // Toast notifications
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback(
    (message: string, type: ToastItem['type'] = 'success') => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Confirm Modal state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const requestConfirm = useCallback(
    (
      title: string,
      message: string,
      onConfirm: () => void,
      confirmLabel = 'Confirmar'
    ) => {
      setConfirmState({ open: true, title, message, confirmLabel, onConfirm });
    },
    []
  );

  // Auth & Users (managed securely via Firebase Authentication)
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [welcomeBanner, setWelcomeBanner] = useState<{
    name: string;
    roleLabel: string;
  } | null>(null);
  const pendingBootstrapNameRef = useRef<string>('');
  const lastActivityRef = useRef<number>(Date.now());

  // Domain Data States
  const [records, setRecords] = useState<CertificateRecord[]>(() =>
    safeReadJson<CertificateRecord[]>(STORAGE_KEYS.RECORDS, [])
  );
  const [workers, setWorkers] = useState<WorkerProfile[]>(() =>
    safeReadJson<WorkerProfile[]>(STORAGE_KEYS.WORKERS, [])
  );
  const [morbidityRecords, setMorbidityRecords] = useState<Md19Record[]>(() =>
    loadInitialMorbidityRecords()
  );
  const [immunizationWorkers, setImmunizationWorkers] = useState<VaccineWorkerRecord[]>(() =>
    loadInitialImmunizationWorkers()
  );
  const [vaccineScheme, setVaccineScheme] = useState<VaccineCatalogItem[]>(() =>
    loadInitialVaccineScheme()
  );
  const [priorityWorkers, setPriorityWorkers] = useState<PriorityWorkerRecord[]>(() =>
    loadInitialPriorityWorkers()
  );
  const [priorityGroupsCatalog, setPriorityGroupsCatalog] = useState<string[]>(() =>
    loadInitialPriorityGroupsCatalog()
  );
  const [diagnosisCatalog, setDiagnosisCatalog] = useState<string[]>(() =>
    loadInitialPriorityDiagnosisCatalog()
  );
  const [pendSections, setPendSections] = useState<PendSection[]>(() => {
    const initialSections = loadInitialPendSections();
    const existingBotSec = initialSections.find(
      (s) =>
        s.id === BOTIQUINES_PEND_SECTION_ID ||
        s.name.trim().toLowerCase() === 'botiquines'
    );
    const hasLegacyFragmented = Boolean(
      existingBotSec?.subsections.some((sb) =>
        sb.activities.some(
          (a) =>
            a.id.startsWith('act_kit_') && !a.id.endsWith('_reposicion_total')
        )
      )
    );
    if (!existingBotSec || hasLegacyFragmented) {
      return syncBotiquinesIntoPendSections(
        initialSections,
        loadInitialBotiquinInspections(),
        loadInitialBotiquinCatalog()
      ).sections;
    }
    return initialSections;
  });
  const [pendQuickNotes, setPendQuickNotes] = useState<PendQuickNote[]>(() =>
    loadInitialPendNotes()
  );
  const [teamUsers, setTeamUsers] = useState<TeamMemberDirectoryItem[]>(() =>
    loadInitialTeamUsers()
  );
  const [botiquinInspections, setBotiquinInspections] = useState<
    BotiquinInspection[]
  >(() => loadInitialBotiquinInspections());
  const [botiquinLocations, setBotiquinLocations] = useState<string[]>(() =>
    loadInitialBotiquinLocations()
  );
  const [botiquinResponsables, setBotiquinResponsables] = useState<string[]>(
    () => loadInitialBotiquinResponsables()
  );
  const [botiquinCatalog, setBotiquinCatalog] = useState<BotiquinCatalogItem[]>(
    () => loadInitialBotiquinCatalog()
  );
  const [waterDispenserInspections, setWaterDispenserInspections] = useState<
    WaterDispenserInspection[]
  >(() => loadWaterDispensersFromLocal());
  const [waterDispenserCatalog, setWaterDispenserCatalog] = useState<
    WaterDispenserCatalogItem[]
  >(() => loadWaterDispenserCatalogFromLocal());
  const [kitchenInspections, setKitchenInspections] = useState<
    ComplianceInspectionRecord[]
  >(() => loadComplianceFromLocal('PECS-RE-SSA-28'));
  const [kitchenCatalog, setKitchenCatalog] = useState<
    ComplianceCatalogItem[]
  >(() => loadComplianceCatalogFromLocal('PECS-RE-SSA-28'));
  const [campInspections, setCampInspections] = useState<
    ComplianceInspectionRecord[]
  >(() => loadComplianceFromLocal('PECS-RE-SSA-27'));
  const [campCatalog, setCampCatalog] = useState<ComplianceCatalogItem[]>(() =>
    loadComplianceCatalogFromLocal('PECS-RE-SSA-27')
  );
  const [inspectionsSubTab, setInspectionsSubTab] = useState<
    'botiquines' | 'water-dispensers' | 'kitchen' | 'camp'
  >('botiquines');
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>(() =>
    loadInitialInventoryItems()
  );
  const [inventoryMovements, setInventoryMovements] = useState<
    InventoryMovement[]
  >(() => loadInitialInventoryMovements());
  const [inventoryDestinations, setInventoryDestinations] = useState<string[]>(
    () => loadInitialInventoryDestinations()
  );
  const [companyAreas, setCompanyAreas] = useState<CompanyAreasItem[]>(() =>
    loadInitialCompanyAreas()
  );
  const operationalAreas = useMemo(
    () => flattenCompanyAreas(companyAreas),
    [companyAreas]
  );

  const recordsRef = useRef<CertificateRecord[]>(records);
  const workersRef = useRef<WorkerProfile[]>(workers);
  const morbidityRef = useRef<Md19Record[]>(morbidityRecords);
  const immunizationRef = useRef<VaccineWorkerRecord[]>(immunizationWorkers);
  const vaccineSchemeRef = useRef<VaccineCatalogItem[]>(vaccineScheme);
  const priorityWorkersRef = useRef<PriorityWorkerRecord[]>(priorityWorkers);
  const priorityGroupsCatalogRef = useRef<string[]>(priorityGroupsCatalog);
  const diagnosisCatalogRef = useRef<string[]>(diagnosisCatalog);
  const pendSectionsRef = useRef<PendSection[]>(pendSections);
  const pendNotesRef = useRef<PendQuickNote[]>(pendQuickNotes);
  const teamUsersRef = useRef<TeamMemberDirectoryItem[]>(teamUsers);
  const botiquinInspectionsRef = useRef<BotiquinInspection[]>(
    botiquinInspections
  );
  const botiquinLocationsRef = useRef<string[]>(botiquinLocations);
  const botiquinResponsablesRef = useRef<string[]>(botiquinResponsables);
  const botiquinCatalogRef = useRef<BotiquinCatalogItem[]>(botiquinCatalog);
  const inventoryItemsRef = useRef<InventoryItem[]>(inventoryItems);
  const inventoryMovementsRef =
    useRef<InventoryMovement[]>(inventoryMovements);
  const inventoryDestinationsRef = useRef<string[]>(inventoryDestinations);
  const companyAreasRef = useRef<CompanyAreasItem[]>(companyAreas);
  const operationalAreasRef = useRef<string[]>(operationalAreas);
  const immChunkCountRef = useRef<number>(0);
  const pgChunkCountRef = useRef<number>(0);
  const botiquinesChunkCountRef = useRef<number>(0);
  const waterDispensersChunkCountRef = useRef<number>(0);
  const kitchenChunkCountRef = useRef<number>(0);
  const campChunkCountRef = useRef<number>(0);
  const inventoryChunkCountRef = useRef<number>(0);
  const morbMigratedRef = useRef<boolean>(false);
  const immMigratedRef = useRef<boolean>(false);
  const immEmbeddedModeRef = useRef<boolean>(false);
  const pgMigratedRef = useRef<boolean>(false);
  const pendDataMigratedRef = useRef<boolean>(false);
  const pendNotesMigratedRef = useRef<boolean>(false);
  const teamUsersMigratedRef = useRef<boolean>(false);
  const botiquinesMigratedRef = useRef<boolean>(false);
  const waterDispensersMigratedRef = useRef<boolean>(false);
  const kitchenMigratedRef = useRef<boolean>(false);
  const campMigratedRef = useRef<boolean>(false);
  const inventoryMigratedRef = useRef<boolean>(false);
  const botiquinesPendSeededRef = useRef<boolean>(false);
  const areasMigratedRef = useRef<boolean>(false);
  const cleanupNonDirRanRef = useRef<boolean>(false);
  const workersCloudSeenRef = useRef<boolean>(false);

  recordsRef.current = records;
  workersRef.current = workers;
  morbidityRef.current = morbidityRecords;
  immunizationRef.current = immunizationWorkers;
  vaccineSchemeRef.current = vaccineScheme;
  priorityWorkersRef.current = priorityWorkers;
  priorityGroupsCatalogRef.current = priorityGroupsCatalog;
  diagnosisCatalogRef.current = diagnosisCatalog;
  pendSectionsRef.current = pendSections;
  pendNotesRef.current = pendQuickNotes;
  teamUsersRef.current = teamUsers;
  botiquinInspectionsRef.current = botiquinInspections;
  botiquinLocationsRef.current = botiquinLocations;
  botiquinResponsablesRef.current = botiquinResponsables;
  botiquinCatalogRef.current = botiquinCatalog;
  inventoryItemsRef.current = inventoryItems;
  inventoryMovementsRef.current = inventoryMovements;
  inventoryDestinationsRef.current = inventoryDestinations;
  companyAreasRef.current = companyAreas;
  operationalAreasRef.current = operationalAreas;
  const [protocolTemplates, setProtocolTemplates] = useState<ProtocolTemplates>(
    () => {
      const saved = safeReadJson<Partial<ProtocolTemplates>>(
        STORAGE_KEYS.PROTOCOLS,
        {}
      );
      return {
        electrico: Array.isArray(saved.electrico)
          ? saved.electrico
          : [...DEFAULT_TEMPLATES.electrico],
        alturas: Array.isArray(saved.alturas)
          ? saved.alturas
          : [...DEFAULT_TEMPLATES.alturas],
        confinados: Array.isArray(saved.confinados)
          ? saved.confinados
          : [...DEFAULT_TEMPLATES.confinados],
      };
    }
  );

  // Cloud connection status
  const [cloudStatus, setCloudStatus] = useState<{
    online: boolean;
    label: string;
  }>({ online: false, label: 'Conectando Firebase...' });

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.SIDEBAR_HIDDEN) === 'true';
    } catch {
      return false;
    }
  });
  const [navLabels, setNavLabels] = useState<Record<AppTab, string>>(() => {
    const saved = safeReadJson<Partial<Record<AppTab, string>>>(
      STORAGE_KEYS.NAV_LABELS,
      {}
    );
    return {
      dashboard: saved.dashboard || DEFAULT_NAV_LABELS.dashboard,
      'total-stats': saved['total-stats'] || DEFAULT_NAV_LABELS['total-stats'],
      'certificate-form':
        saved['certificate-form'] || DEFAULT_NAV_LABELS['certificate-form'],
      morbidity: saved.morbidity || DEFAULT_NAV_LABELS.morbidity,
      immunizations: saved.immunizations || DEFAULT_NAV_LABELS.immunizations,
      'priority-groups':
        saved['priority-groups'] || DEFAULT_NAV_LABELS['priority-groups'],
      'pending-tasks':
        saved['pending-tasks'] || DEFAULT_NAV_LABELS['pending-tasks'],
      inspections: saved.inspections || DEFAULT_NAV_LABELS.inspections,
      botiquines: saved.botiquines || DEFAULT_NAV_LABELS.botiquines,
      inventory: saved.inventory || DEFAULT_NAV_LABELS.inventory,
      workers: saved.workers || DEFAULT_NAV_LABELS.workers,
      'clinical-history':
        saved['clinical-history'] || DEFAULT_NAV_LABELS['clinical-history'],
      'operational-areas':
        saved['operational-areas'] || DEFAULT_NAV_LABELS['operational-areas'],
      records: saved.records || DEFAULT_NAV_LABELS.records,
      users: saved.users || DEFAULT_NAV_LABELS.users,
    };
  });
  const [projectTitles, setProjectTitles] = useState<Record<string, string>>(() => {
    const saved = safeReadJson<Record<string, string>>(
      STORAGE_KEYS.PROJECT_TITLES,
      {}
    );
    return { ...DEFAULT_PROJECT_TITLES, ...saved };
  });
  const [branding, setBranding] = useState<BrandConfig>(() => loadBrandConfig());
  const effectiveLogoUrl = useMemo(
    () => getEffectiveLogoDataUrl(branding, false),
    [branding]
  );
  useEffect(() => {
    syncDocumentTitle(branding);
  }, [branding]);
  const [isEditingNavLabels, setIsEditingNavLabels] = useState(false);
  const [inductionOpen, setInductionOpen] = useState(false);
  const [draftNavLabels, setDraftNavLabels] =
    useState<Record<AppTab, string>>(navLabels);
  const [navOrder, setNavOrder] = useState<AppTab[]>(() =>
    normalizeNavOrder(safeReadJson<unknown>(STORAGE_KEYS.NAV_ORDER, DEFAULT_NAV_ORDER))
  );
  const [isReorderingNav, setIsReorderingNav] = useState(false);
  const [draggedNavTab, setDraggedNavTab] = useState<AppTab | null>(null);
  const [dragOverNavTab, setDragOverNavTab] = useState<AppTab | null>(null);
  const [editingCert, setEditingCert] = useState<CertificateRecord | null>(null);
  const [certReturnTab, setCertReturnTab] = useState<AppTab>('dashboard');
  const [prefillWorker, setPrefillWorker] = useState<WorkerProfile | null>(null);
  const [selectedHistoryWorkerId, setSelectedHistoryWorkerId] = useState<string | null>(
    null
  );
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null);
  const [openWorkerTarget, setOpenWorkerTarget] =
    useState<OpenWorkerTarget | null>(null);
  const [totalStatsRequest, setTotalStatsRequest] = useState<{
    key: number;
    tab?: 'overview' | 'companies' | 'areas' | 'individual' | 'safety';
    workerId?: string;
  } | null>(null);
  const [botiquinQrFilter, setBotiquinQrFilter] = useState<string>('');
  const [publicCertToken, setPublicCertToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const rawHash = (window.location.hash || '').replace(/^#/, '');
    if (rawHash.startsWith('verify-cert=')) {
      return decodeURIComponent(rawHash.slice('verify-cert='.length)).trim();
    }
    return '';
  });
  const [publicBotiquinToken, setPublicBotiquinToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const rawHash = (window.location.hash || '').replace(/^#/, '');
    if (rawHash.startsWith('botiquin=')) {
      return decodeURIComponent(rawHash.slice('botiquin='.length)).trim();
    }
    return '';
  });
  const [clinicalHistoryModeRequest, setClinicalHistoryModeRequest] = useState<{
    key: number;
    mode: 'individual' | 'dm18' | 'eo2025' | 'certificado_aptitud';
  } | null>(null);
  const [editingUserModal, setEditingUserModal] = useState<UserAccount | null>(
    null
  );
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [systemToolsOpen, setSystemToolsOpen] = useState(false);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(() => loadAuditLog());
  const [safetyData, setSafetyData] = useState<SafetyIndicatorsData>(() =>
    loadSafetyDataLocal()
  );
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    getIsBrowserOnline()
  );
  const [offlineQueue, setOfflineQueue] = useState<OfflineSyncItem[]>(() =>
    loadOfflineQueue()
  );
  const auditSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const syncQueue = () => setOfflineQueue(loadOfflineQueue());
    const onOnline = () => {
      setIsBrowserOnline(true);
      syncQueue();
    };
    const onOffline = () => {
      setIsBrowserOnline(false);
      syncQueue();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, syncQueue);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, syncQueue);
    };
  }, []);

  const logAudit = useCallback(
    (module: string, action: AuditLogEntry['action'], detail: string) => {
      const next = appendAuditEntry({
        userName: currentUser?.fullName || currentUser?.email || 'Usuario SSO',
        userEmail: currentUser?.email || '',
        userRole: currentUser?.role || 'sso',
        module,
        action,
        detail,
      });
      setAuditLog(next);
      if (currentUser && currentUser.role !== 'supervisor') {
        if (auditSyncTimerRef.current) {
          window.clearTimeout(auditSyncTimerRef.current);
        }
        auditSyncTimerRef.current = window.setTimeout(() => {
          void syncAuditLogToCloud(next);
        }, 1200);
      }
    },
    [currentUser]
  );

  // Public QR route listener (#verify-cert=... and #botiquin=...) works WITHOUT login
  useEffect(() => {
    const syncPublicQrHash = () => {
      const rawHash = (window.location.hash || '').replace(/^#/, '');
      if (rawHash.startsWith('verify-cert=')) {
        const token = decodeURIComponent(rawHash.slice('verify-cert='.length)).trim();
        setPublicCertToken(token);
        setPublicBotiquinToken('');
      } else if (rawHash.startsWith('botiquin=')) {
        const token = decodeURIComponent(rawHash.slice('botiquin='.length)).trim();
        setPublicBotiquinToken(token);
        setPublicCertToken('');
      }
    };
    window.addEventListener('hashchange', syncPublicQrHash);
    return () => window.removeEventListener('hashchange', syncPublicQrHash);
  }, []);

  // Hash-route handler for scannable QR codes when logged in (#verify-cert=... and #botiquin=...)
  useEffect(() => {
    if (!currentUser) return;
    const handleHashRoute = () => {
      const rawHash = (window.location.hash || '').replace(/^#/, '');
      if (!rawHash) return;
      if (rawHash.startsWith('verify-cert=')) {
        const target = decodeURIComponent(rawHash.slice('verify-cert='.length)).trim();
        if (!target) return;
        const found = recordsRef.current.find(
          (r) =>
            r.id === target ||
            r.regNumber === target ||
            r.regNumber.replace(/[^a-zA-Z0-9_-]+/g, '_') === target
        );
        if (found) {
          setPreviewCert(found);
          setPublicCertToken('');
          notify(`Certificado ${found.regNumber} verificado por QR.`, 'success');
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      } else if (rawHash.startsWith('botiquin=')) {
        const target = decodeURIComponent(rawHash.slice('botiquin='.length)).trim();
        if (!target) return;
        setInspectionsSubTab('botiquines');
        setActiveTab('inspections');
        setBotiquinQrFilter(target);
        setPublicBotiquinToken('');
        notify(`Mostrando botiquín consultado por QR: ${target}`, 'info');
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };
    handleHashRoute();
    window.addEventListener('hashchange', handleHashRoute);
    return () => window.removeEventListener('hashchange', handleHashRoute);
  }, [currentUser, records.length, notify]);

  useEffect(() => {
    if (!currentUser) return;
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [currentUser]);

  // Scrub any legacy plaintext credential storage from earlier versions
  useEffect(() => {
    try {
      localStorage.removeItem('pecs_usuarios_autorizados_v2');
      localStorage.removeItem('pecs_sesion_activa_v2');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.RECORDS, records);
  }, [records]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.WORKERS, workers);
  }, [workers]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.PROTOCOLS, protocolTemplates);
  }, [protocolTemplates]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.NAV_LABELS, navLabels);
  }, [navLabels]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.PROJECT_TITLES, projectTitles);
  }, [projectTitles]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.NAV_ORDER, navOrder);
  }, [navOrder]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.SIDEBAR_HIDDEN,
        sidebarHidden ? 'true' : 'false'
      );
    } catch {
      // ignore
    }
  }, [sidebarHidden]);

  // Sincronización entre pestañas del mismo navegador
  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.newValue === null) return;
      try {
        if (ev.key === MORB_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setMorbidityRecords(parsed.map((item, idx) => normalizeMd19Record(item, idx)));
          }
        } else if (ev.key === IMM_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setImmunizationWorkers(parsed.map((item, idx) => normalizeVaccineWorker(item, idx)));
          }
        } else if (ev.key === PRIORITY_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setPriorityWorkers(parsed.map((item, idx) => normalizePriorityWorker(item, idx)));
          }
        } else if (ev.key === PRIORITY_GROUPS_CATALOG_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setPriorityGroupsCatalog(parsed.map((g) => String(g).trim()).filter(Boolean));
          }
        } else if (ev.key === PRIORITY_DIAGNOSIS_CATALOG_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setDiagnosisCatalog(parsed.map((d) => String(d).trim()).filter(Boolean));
          }
        } else if (ev.key === PEND_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setPendSections(parsed.map((item, idx) => normalizePendSection(item, idx)));
          }
        } else if (ev.key === PEND_NOTES_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setPendQuickNotes(parsed.map((item, idx) => normalizePendQuickNote(item, idx)));
          }
        } else if (ev.key === TEAM_USERS_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setTeamUsers(normalizeTeamMembersList(parsed));
          }
        } else if (ev.key === BOTIQUINES_INSPECTIONS_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setBotiquinInspections(
              parsed.map((item, idx) => normalizeBotiquinInspection(item, idx))
            );
          }
        } else if (ev.key === BOTIQUINES_LOCATIONS_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setBotiquinLocations(
              parsed.map((s) => String(s).trim()).filter(Boolean)
            );
          }
        } else if (ev.key === BOTIQUINES_RESPONSABLES_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setBotiquinResponsables(
              parsed.map((s) => String(s).trim()).filter(Boolean)
            );
          }
        } else if (ev.key === BOTIQUINES_CATALOG_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setBotiquinCatalog(normalizeBotiquinCatalogList(parsed));
          }
        } else if (ev.key === INVENTORY_ITEMS_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setInventoryItems(
              parsed
                .map((item, idx) => normalizeInventoryItem(item, idx))
                .filter((item) => item.name !== '')
            );
          }
        } else if (ev.key === INVENTORY_MOVEMENTS_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setInventoryMovements(
              parsed.map((item, idx) => normalizeInventoryMovement(item, idx))
            );
          }
        } else if (ev.key === INVENTORY_DESTINATIONS_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setInventoryDestinations(
              Array.from(
                new Set(parsed.map((s) => String(s).trim()).filter(Boolean))
              )
            );
          }
        } else if (ev.key === STORAGE_KEYS.FONT_SIZE) {
          const parsed = parseInt(ev.newValue, 10);
          if (!Number.isNaN(parsed)) {
            setFontSizePx(Math.min(22, Math.max(12, parsed)));
          }
        } else if (ev.key === COMPANIES_STORAGE_KEY) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) {
            setCompanyAreas(normalizeCompanyAreasList(parsed));
          }
        } else if (ev.key === STORAGE_KEYS.WORKERS) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setWorkers(parsed);
        } else if (ev.key === STORAGE_KEYS.RECORDS) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setRecords(parsed);
        } else if (ev.key === STORAGE_KEYS.NAV_ORDER) {
          const parsed = JSON.parse(ev.newValue);
          if (Array.isArray(parsed)) setNavOrder(normalizeNavOrder(parsed));
        }
      } catch {
        // ignore parse errors
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Mouse wheel listener for the font-size adjuster control in top bar
  useEffect(() => {
    const el = fontWheelRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1 : -1;
      setFontSizePx((prev) => Math.min(22, Math.max(12, prev + delta)));
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [currentUser]);

  // Firebase Authentication state observer
  useEffect(() => {
    let cancelled = false;
    let unsubAuth: (() => void) | null = null;

    const timer = window.setTimeout(async () => {
      try {
        const fb = await import('./services/firebase');
        if (cancelled) return;

        unsubAuth = fb.subscribeAuthState(async (fbUser) => {
          if (cancelled) return;

          if (!fbUser) {
            welcomedSessionUidRef.current = null;
            setCurrentUser(null);
            setUsers([]);
            setCloudStatus({ online: false, label: 'Sesión requerida' });
            setAuthReady(true);
            return;
          }

          setAuthError(null);
          const profileRes = await fb.getDocFromCloud<UserAccount>(
            COLLECTIONS.USERS,
            fbUser.uid
          );

          if (cancelled) return;

          if (profileRes.error) {
            setAuthError(
              `No se pudo verificar el perfil en Firestore (${profileRes.error}). Verifica tu conexión o las reglas de seguridad.`
            );
            await fb.logoutFirebase();
            setAuthReady(true);
            return;
          }

          if (profileRes.exists && profileRes.data) {
            const profile = profileRes.data;
            if (profile.active === false) {
              setAuthError('Tu cuenta fue desactivada por el Administrador.');
              await fb.logoutFirebase();
              setAuthReady(true);
              return;
            }
            setCurrentUser({
              ...profile,
              uid: fbUser.uid,
              email: profile.email || fbUser.email || '',
            });
            setAuthReady(true);
            return;
          }

          // First-time Admin bootstrap or verified project owner claim
          const bootstrapRes = await fb.getDocFromCloud<{ claimedByUid?: string }>(
            COLLECTIONS.CONFIG,
            AUTH_BOOTSTRAP_DOC_ID
          );
          const emailLower = (fbUser.email || '').trim().toLowerCase();
          const isVerifiedOwner =
            emailLower === PRIMARY_OWNER_EMAIL && fbUser.emailVerified;
          const canClaimFirstAdmin =
            (!bootstrapRes.exists && !bootstrapRes.error) || isVerifiedOwner;

          if (canClaimFirstAdmin) {
            const now = new Date().toISOString();
            const chosenName =
              pendingBootstrapNameRef.current.trim() ||
              fbUser.displayName ||
              'Administrador Sistema SSO';
            pendingBootstrapNameRef.current = '';

            const adminProfile: UserAccount = {
              uid: fbUser.uid,
              email: emailLower,
              username: (emailLower.split('@')[0] || 'admin.pecs').slice(0, 40),
              fullName: chosenName,
              role: 'admin',
              roleLabel: ROLE_LABELS.admin,
              isPrimaryAdmin: true,
              active: true,
              createdAt: now,
              updatedAt: now,
            };

            const savedUser = await fb.saveDocToCloud(
              COLLECTIONS.USERS,
              fbUser.uid,
              adminProfile as unknown as Record<string, unknown>
            );

            if (savedUser.ok) {
              if (!bootstrapRes.exists) {
                await fb.saveDocToCloud(
                  COLLECTIONS.CONFIG,
                  AUTH_BOOTSTRAP_DOC_ID,
                  {
                    claimedByUid: fbUser.uid,
                    claimedAt: now,
                  }
                );
              }
              setCurrentUser(adminProfile);
              setAuthReady(true);
              return;
            }
          }

          pendingBootstrapNameRef.current = '';
          setAuthError(
            `La cuenta ${fbUser.email || ''} inició sesión en Firebase, pero no está vinculada en Firestore (UID: ${fbUser.uid}). Solicita al Administrador registrarla o vincular este UID en Gestión de Usuarios.`
          );
          await fb.logoutFirebase();
          setAuthReady(true);
        });
      } catch {
        if (!cancelled) {
          setAuthError('No se pudo inicializar Firebase Authentication.');
          setAuthReady(true);
        }
      }
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (unsubAuth) unsubAuth();
    };
  }, []);

  // Saludo con transición animada en cada inicio de sesión (Bienvenido sin "(a)")
  useEffect(() => {
    if (!currentUser) return;
    if (welcomedSessionUidRef.current === currentUser.uid) return;
    welcomedSessionUidRef.current = currentUser.uid;
    setAuthInfo(null);
    setWelcomeBanner({
      name: currentUser.fullName,
      roleLabel: currentUser.roleLabel,
    });
    const timer = window.setTimeout(() => {
      setWelcomeBanner(null);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [currentUser]);

  // Cierre de sesión automático tras 15 minutos sin actividad
  useEffect(() => {
    if (!currentUser) return;
    const INACTIVITY_LIMIT_MS = 15 * 60 * 1000;
    lastActivityRef.current = Date.now();
    let loggedOut = false;

    const triggerInactivityLogout = async () => {
      if (loggedOut) return;
      loggedOut = true;
      welcomedSessionUidRef.current = null;
      setWelcomeBanner(null);
      try {
        const fb = await import('./services/firebase');
        await fb.logoutFirebase();
      } catch {
        // ignore
      }
      setCurrentUser(null);
      setUsers([]);
      setActiveTab('dashboard');
      setAuthInfo(
        'Tu sesión se cerró automáticamente por inactividad (más de 15 minutos sin actividad).'
      );
    };

    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const checkInactivity = () => {
      if (Date.now() - lastActivityRef.current >= INACTIVITY_LIMIT_MS) {
        void triggerInactivityLogout();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];
    events.forEach((evt) =>
      window.addEventListener(evt, markActivity, { passive: true })
    );
    document.addEventListener('visibilitychange', checkInactivity);
    const intervalId = window.setInterval(checkInactivity, 30000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, markActivity));
      document.removeEventListener('visibilitychange', checkInactivity);
      window.clearInterval(intervalId);
    };
  }, [currentUser]);

  // Real-time Firebase Firestore subscriptions (only when authenticated)
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    const unsubs: Array<(() => void) | null> = [];

    const startSync = async () => {
      try {
        const fb = await import('./services/firebase');
        if (cancelled) return;

        unsubs.push(
          fb.subscribeCollection<CertificateRecord>(
            COLLECTIONS.CERTIFICATES,
            (list) => {
              setCloudStatus({ online: true, label: 'Conectado: aptos-medicos' });
              const sorted = [...list].sort((a, b) =>
                (b.regNumber || '').localeCompare(a.regNumber || '')
              );
              setRecords(sorted);
            },
            (errCode) => {
              setCloudStatus({
                online: false,
                label:
                  errCode === 'permission-denied'
                    ? 'Permisos Firestore cerrados'
                    : 'Modo Local',
              });
            }
          ),
          fb.subscribeCollection<WorkerProfile>(
            COLLECTIONS.WORKERS,
            (cloudWorkers) => {
              if (cloudWorkers.length > 0) {
                workersCloudSeenRef.current = true;
                const clean = cloudWorkers
                  .filter((w) => w.workerId && w.workerName)
                  .sort((a, b) => (a.workerName || '').localeCompare(b.workerName || ''));
                setWorkers(clean);
                const embeddedImm = deriveImmunizationWorkersFromProfiles(clean);
                if (immEmbeddedModeRef.current || embeddedImm.length > 0) {
                  immEmbeddedModeRef.current = true;
                  setImmunizationWorkers(embeddedImm);
                  saveImmunizationsToLocal(embeddedImm);
                }
              } else if (workersCloudSeenRef.current) {
                setWorkers([]);
                if (immEmbeddedModeRef.current) {
                  setImmunizationWorkers([]);
                  saveImmunizationsToLocal([]);
                }
              }
            }
          ),
          fb.subscribeCollection<MorbidityCloudDoc>(
            COLLECTIONS.MORBIDITY,
            (cloudDocs) => {
              const userEmail = currentUser.email || currentUser.uid;
              const isEditor = currentUser.role !== 'supervisor';

              const areasParsed = parseAreasFromCloudDocs(cloudDocs);
              if (areasParsed.initialized) {
                areasMigratedRef.current = true;
                setCompanyAreas(areasParsed.companies);
                saveCompanyAreasToLocal(areasParsed.companies);
              } else if (isEditor && !areasMigratedRef.current) {
                areasMigratedRef.current = true;
                void fb.commitCloudBatch([
                  buildAreasCloudOp(companyAreasRef.current, userEmail),
                ]);
              }

              const cleanupDoc = cloudDocs.find(
                (d) => d.id === CLEANUP_NON_DIR_CLOUD_DOC_ID
              );
              const morbParsed = parseMorbidityFromCloudDocs(cloudDocs);
              const immParsed = parseImmunizationsFromCloudDocs(cloudDocs);
              const pgParsed = parsePriorityGroupsFromCloudDocs(cloudDocs);

              if (!cleanupDoc) {
                if (isEditor && !cleanupNonDirRanRef.current) {
                  cleanupNonDirRanRef.current = true;
                  morbMigratedRef.current = true;
                  immMigratedRef.current = true;
                  pgMigratedRef.current = true;

                  const morbResetOps = buildMorbidityCloudBatchOps(
                    morbParsed.records,
                    [],
                    userEmail,
                    true
                  );
                  const immResetOps = buildImmunizationSchemeMetaOps(
                    immParsed.vaccineScheme || vaccineSchemeRef.current,
                    immParsed.legacyChunkIds,
                    userEmail
                  );
                  immChunkCountRef.current = 0;
                  immEmbeddedModeRef.current = true;
                  const pgReset = buildPriorityGroupsCloudBatchOps(
                    [],
                    Math.max(pgParsed.chunkCount, pgChunkCountRef.current),
                    userEmail,
                    pgParsed.priorityGroups || priorityGroupsCatalogRef.current,
                    pgParsed.diagnosisCatalog || diagnosisCatalogRef.current
                  );
                  pgChunkCountRef.current = pgReset.newChunkCount;

                  const cleanupOps = [
                    ...morbResetOps,
                    ...immResetOps,
                    ...pgReset.ops,
                    {
                      type: 'set' as const,
                      colName: COLLECTIONS.MORBIDITY,
                      docId: CLEANUP_NON_DIR_CLOUD_DOC_ID,
                      data: {
                        initialized: true,
                        appliedAt: new Date().toISOString(),
                        appliedBy: userEmail,
                      },
                    },
                  ];
                  void fb.commitCloudBatch(cleanupOps);
                }
                setMorbidityRecords([]);
                saveMorbidityToLocal([]);
                setImmunizationWorkers([]);
                saveImmunizationsToLocal([]);
                if (immParsed.vaccineScheme && immParsed.vaccineScheme.length > 0) {
                  setVaccineScheme(immParsed.vaccineScheme);
                  saveVaccineSchemeToLocal(immParsed.vaccineScheme);
                }
                setPriorityWorkers([]);
                savePriorityWorkersToLocal([]);
                if (pgParsed.priorityGroups && pgParsed.priorityGroups.length > 0) {
                  setPriorityGroupsCatalog(pgParsed.priorityGroups);
                  savePriorityGroupsCatalogToLocal(pgParsed.priorityGroups);
                }
                if (pgParsed.diagnosisCatalog && pgParsed.diagnosisCatalog.length > 0) {
                  setDiagnosisCatalog(pgParsed.diagnosisCatalog);
                  savePriorityDiagnosisCatalogToLocal(pgParsed.diagnosisCatalog);
                }
              } else {
                if (morbParsed.initialized) {
                  morbMigratedRef.current = true;
                  setMorbidityRecords(morbParsed.records);
                  saveMorbidityToLocal(morbParsed.records);
                } else if (isEditor && !morbMigratedRef.current) {
                  morbMigratedRef.current = true;
                  const ops = buildMorbidityCloudBatchOps(
                    [],
                    morbidityRef.current,
                    userEmail,
                    true
                  );
                  if (ops.length > 0) {
                    void fb.commitCloudBatch(ops);
                  }
                }

                if (immParsed.vaccineScheme && immParsed.vaccineScheme.length > 0) {
                  setVaccineScheme(immParsed.vaccineScheme);
                  saveVaccineSchemeToLocal(immParsed.vaccineScheme);
                }

                if (immParsed.storageMode === IMM_EMBEDDED_STORAGE_MODE) {
                  immEmbeddedModeRef.current = true;
                  immMigratedRef.current = true;
                  immChunkCountRef.current = 0;
                  if (isEditor && immParsed.legacyChunkIds.length > 0) {
                    void fb.commitCloudBatch(
                      immParsed.legacyChunkIds.map((docId) => ({
                        type: 'delete' as const,
                        colName: COLLECTIONS.MORBIDITY,
                        docId,
                      }))
                    );
                  }
                  if (workersCloudSeenRef.current) {
                    const embeddedImm = deriveImmunizationWorkersFromProfiles(workersRef.current);
                    setImmunizationWorkers(embeddedImm);
                    saveImmunizationsToLocal(embeddedImm);
                  }
                } else if (isEditor && !immMigratedRef.current) {
                  immMigratedRef.current = true;
                  immEmbeddedModeRef.current = true;
                  const sourceImm =
                    immParsed.workers.length > 0
                      ? immParsed.workers
                      : immunizationRef.current;
                  const schemeToSave =
                    immParsed.vaccineScheme && immParsed.vaccineScheme.length > 0
                      ? immParsed.vaccineScheme
                      : vaccineSchemeRef.current;

                  const metaOps = buildImmunizationSchemeMetaOps(
                    schemeToSave,
                    immParsed.legacyChunkIds,
                    userEmail
                  );
                  immChunkCountRef.current = 0;

                  if (sourceImm.length > 0) {
                    const { nextProfiles, changedWorkers, derivedImmWorkers } =
                      syncImmunizationsIntoWorkerProfiles(sourceImm, workersRef.current, {
                        pruneMissing: false,
                      });
                    setWorkers(nextProfiles);
                    safeWriteJson(STORAGE_KEYS.WORKERS, nextProfiles);
                    setImmunizationWorkers(derivedImmWorkers);
                    saveImmunizationsToLocal(derivedImmWorkers);
                    const workerOps = changedWorkers.map((entry) => ({
                      type: 'set' as const,
                      colName: COLLECTIONS.WORKERS,
                      docId: entry.workerId,
                      data: entry as unknown as Record<string, unknown>,
                    }));
                    void fb.commitCloudBatch([...workerOps, ...metaOps]);
                  } else {
                    void fb.commitCloudBatch(metaOps);
                  }
                } else {
                  const embeddedImm = deriveImmunizationWorkersFromProfiles(workersRef.current);
                  if (embeddedImm.length > 0) {
                    immEmbeddedModeRef.current = true;
                    setImmunizationWorkers(embeddedImm);
                    saveImmunizationsToLocal(embeddedImm);
                  } else if (immParsed.initialized) {
                    setImmunizationWorkers(immParsed.workers);
                    saveImmunizationsToLocal(immParsed.workers);
                  }
                }

                if (pgParsed.initialized) {
                  pgMigratedRef.current = true;
                  pgChunkCountRef.current = pgParsed.chunkCount;
                  setPriorityWorkers(pgParsed.workers);
                  savePriorityWorkersToLocal(pgParsed.workers);
                  if (pgParsed.priorityGroups && pgParsed.priorityGroups.length > 0) {
                    setPriorityGroupsCatalog(pgParsed.priorityGroups);
                    savePriorityGroupsCatalogToLocal(pgParsed.priorityGroups);
                  }
                  if (pgParsed.diagnosisCatalog && pgParsed.diagnosisCatalog.length > 0) {
                    setDiagnosisCatalog(pgParsed.diagnosisCatalog);
                    savePriorityDiagnosisCatalogToLocal(pgParsed.diagnosisCatalog);
                  }
                } else if (isEditor && !pgMigratedRef.current) {
                  pgMigratedRef.current = true;
                  if (priorityWorkersRef.current.length > 0) {
                    const { ops, newChunkCount } = buildPriorityGroupsCloudBatchOps(
                      priorityWorkersRef.current,
                      0,
                      userEmail,
                      priorityGroupsCatalogRef.current,
                      diagnosisCatalogRef.current
                    );
                    pgChunkCountRef.current = newChunkCount;
                    if (ops.length > 0) {
                      void fb.commitCloudBatch(ops);
                    }
                  }
                }
              }

              const pendParsed = parsePendFromCloudDocs(cloudDocs);
              const botiquinesParsed = parseBotiquinesFromCloudDocs(cloudDocs);
              const waterDispensersParsed = parseWaterDispensersFromCloudDocs(cloudDocs);
              const kitchenParsed = parseComplianceFromCloudDocs(
                cloudDocs,
                'PECS-RE-SSA-28'
              );
              const campParsed = parseComplianceFromCloudDocs(
                cloudDocs,
                'PECS-RE-SSA-27'
              );
              const inventoryParsed = parseInventoryFromCloudDocs(cloudDocs);

              const effectiveBotiquinInspections = botiquinesParsed.initialized
                ? botiquinesParsed.inspections
                : botiquinInspectionsRef.current;
              const effectiveBotiquinCatalog =
                botiquinesParsed.initialized && botiquinesParsed.kitCatalog
                  ? botiquinesParsed.kitCatalog
                  : botiquinCatalogRef.current;

              if (pendParsed.sectionsInitialized) {
                pendDataMigratedRef.current = true;
                const existingBotSec = pendParsed.sections.find(
                  (s) =>
                    s.id === BOTIQUINES_PEND_SECTION_ID ||
                    s.name.trim().toLowerCase() === 'botiquines'
                );
                const hasLegacyFragmented = Boolean(
                  existingBotSec?.subsections.some((sb) =>
                    sb.activities.some(
                      (a) =>
                        a.id.startsWith('act_kit_') &&
                        !a.id.endsWith('_reposicion_total')
                    )
                  )
                );
                const needsBotiquinesSeed =
                  !existingBotSec ||
                  hasLegacyFragmented ||
                  (existingBotSec.subsections.length === 0 &&
                    (effectiveBotiquinInspections.length > 0 ||
                      effectiveBotiquinCatalog.length > 0));

                if (needsBotiquinesSeed && !botiquinesPendSeededRef.current) {
                  botiquinesPendSeededRef.current = true;
                  const { sections: seededSections, changed } =
                    syncBotiquinesIntoPendSections(
                      pendParsed.sections,
                      effectiveBotiquinInspections,
                      effectiveBotiquinCatalog
                    );
                  setPendSections(seededSections);
                  savePendSectionsToLocal(seededSections);
                  if (changed && isEditor) {
                    void fb.commitCloudBatch([
                      buildPendSectionsCloudOp(seededSections, userEmail),
                    ]);
                  }
                } else {
                  setPendSections(pendParsed.sections);
                  savePendSectionsToLocal(pendParsed.sections);
                }
              } else if (isEditor && !pendDataMigratedRef.current) {
                pendDataMigratedRef.current = true;
                const { sections: seededSections } =
                  syncBotiquinesIntoPendSections(
                    pendSectionsRef.current,
                    effectiveBotiquinInspections,
                    effectiveBotiquinCatalog
                  );
                setPendSections(seededSections);
                savePendSectionsToLocal(seededSections);
                void fb.commitCloudBatch([
                  buildPendSectionsCloudOp(seededSections, userEmail),
                ]);
              }

              if (pendParsed.notesInitialized) {
                pendNotesMigratedRef.current = true;
                setPendQuickNotes(pendParsed.notes);
                savePendNotesToLocal(pendParsed.notes);
              } else if (isEditor && !pendNotesMigratedRef.current) {
                pendNotesMigratedRef.current = true;
                void fb.commitCloudBatch([
                  buildPendNotesCloudOp(pendNotesRef.current, userEmail),
                ]);
              }

              // Directorio compartido de equipo para asignar responsables en Pendientes
              const teamParsed = parseTeamUsersFromCloudDocs(cloudDocs);
              const currentMember: TeamMemberDirectoryItem = {
                uid: currentUser.uid,
                email: (currentUser.email || '').trim().toLowerCase(),
                username: currentUser.username,
                fullName: currentUser.fullName,
                roleLabel: currentUser.roleLabel,
              };
              if (teamParsed.initialized) {
                teamUsersMigratedRef.current = true;
                const hasMe = teamParsed.members.some(
                  (m) =>
                    (m.uid && m.uid === currentMember.uid) ||
                    (m.email &&
                      currentMember.email &&
                      m.email === currentMember.email)
                );
                const mergedTeam = hasMe
                  ? teamParsed.members
                  : normalizeTeamMembersList([
                      ...teamParsed.members,
                      currentMember,
                    ]);
                setTeamUsers(mergedTeam);
                saveTeamUsersToLocal(mergedTeam);
                if (!hasMe && isEditor) {
                  void fb.commitCloudBatch([
                    buildTeamUsersCloudOp(mergedTeam, userEmail),
                  ]);
                }
              } else if (isEditor && !teamUsersMigratedRef.current) {
                teamUsersMigratedRef.current = true;
                const seedTeam = normalizeTeamMembersList([
                  ...teamUsersRef.current,
                  currentMember,
                ]);
                setTeamUsers(seedTeam);
                saveTeamUsersToLocal(seedTeam);
                void fb.commitCloudBatch([
                  buildTeamUsersCloudOp(seedTeam, userEmail),
                ]);
              }

              // Botiquines Fijos (PECS-RE-SSA-09 A)
              if (botiquinesParsed.initialized) {
                botiquinesMigratedRef.current = true;
                botiquinesChunkCountRef.current = botiquinesParsed.chunkCount;
                setBotiquinInspections(botiquinesParsed.inspections);
                saveBotiquinInspectionsToLocal(botiquinesParsed.inspections);
                if (
                  botiquinesParsed.locations &&
                  botiquinesParsed.locations.length > 0
                ) {
                  setBotiquinLocations(botiquinesParsed.locations);
                  saveBotiquinLocationsToLocal(botiquinesParsed.locations);
                }
                if (botiquinesParsed.responsables) {
                  setBotiquinResponsables(botiquinesParsed.responsables);
                  saveBotiquinResponsablesToLocal(
                    botiquinesParsed.responsables
                  );
                }
                if (botiquinesParsed.kitCatalog) {
                  setBotiquinCatalog(botiquinesParsed.kitCatalog);
                  saveBotiquinCatalogToLocal(botiquinesParsed.kitCatalog);
                }
              } else if (isEditor && !botiquinesMigratedRef.current) {
                botiquinesMigratedRef.current = true;
                const { ops, newChunkCount } = buildBotiquinesCloudBatchOps(
                  botiquinInspectionsRef.current,
                  0,
                  userEmail,
                  botiquinLocationsRef.current,
                  botiquinResponsablesRef.current,
                  botiquinCatalogRef.current
                );
                botiquinesChunkCountRef.current = newChunkCount;
                if (ops.length > 0) {
                  void fb.commitCloudBatch(ops);
                }
              }

              // Dispensadores de Agua (PECS-SSA-DM-10)
              if (waterDispensersParsed.initialized) {
                waterDispensersMigratedRef.current = true;
                waterDispensersChunkCountRef.current = waterDispensersParsed.chunkCount;
                setWaterDispenserInspections(waterDispensersParsed.inspections);
                saveWaterDispensersToLocal(waterDispensersParsed.inspections);
                if (waterDispensersParsed.catalog) {
                  setWaterDispenserCatalog(waterDispensersParsed.catalog);
                  saveWaterDispenserCatalogToLocal(waterDispensersParsed.catalog);
                }
              }

              // Cocina y Comedor (PECS-RE-SSA-28)
              if (kitchenParsed.initialized) {
                kitchenMigratedRef.current = true;
                kitchenChunkCountRef.current = kitchenParsed.chunkCount;
                setKitchenInspections(kitchenParsed.inspections);
                saveComplianceToLocal('PECS-RE-SSA-28', kitchenParsed.inspections);
                if (kitchenParsed.catalog) {
                  setKitchenCatalog(kitchenParsed.catalog);
                  saveComplianceCatalogToLocal('PECS-RE-SSA-28', kitchenParsed.catalog);
                }
              }

              // Campamento (PECS-RE-SSA-27)
              if (campParsed.initialized) {
                campMigratedRef.current = true;
                campChunkCountRef.current = campParsed.chunkCount;
                setCampInspections(campParsed.inspections);
                saveComplianceToLocal('PECS-RE-SSA-27', campParsed.inspections);
                if (campParsed.catalog) {
                  setCampCatalog(campParsed.catalog);
                  saveComplianceCatalogToLocal('PECS-RE-SSA-27', campParsed.catalog);
                }
              }

              // Inventario de Insumos (Entradas, Salidas y Destinos)
              if (inventoryParsed.initialized) {
                inventoryMigratedRef.current = true;
                inventoryChunkCountRef.current = inventoryParsed.chunkCount;
                setInventoryItems(inventoryParsed.items);
                saveInventoryItemsToLocal(inventoryParsed.items);
                setInventoryMovements(inventoryParsed.movements);
                saveInventoryMovementsToLocal(inventoryParsed.movements);
                setInventoryDestinations(inventoryParsed.destinations);
                saveInventoryDestinationsToLocal(inventoryParsed.destinations);
              } else if (isEditor && !inventoryMigratedRef.current) {
                inventoryMigratedRef.current = true;
                if (
                  inventoryItemsRef.current.length > 0 ||
                  inventoryMovementsRef.current.length > 0 ||
                  inventoryDestinationsRef.current.length > 0
                ) {
                  const { ops, newChunkCount } = buildInventoryCloudBatchOps(
                    inventoryItemsRef.current,
                    inventoryMovementsRef.current,
                    inventoryDestinationsRef.current,
                    0,
                    userEmail
                  );
                  inventoryChunkCountRef.current = newChunkCount;
                  if (ops.length > 0) {
                    void fb.commitCloudBatch(ops);
                  }
                }
              }

              // Indicadores de Accidentabilidad y Ausentismo
              const rawMorbDocs = cloudDocs as unknown as Array<{ id: string } & Record<string, unknown>>;
              const cloudSafety = extractSafetyDataFromMorbidityDocs(rawMorbDocs);
              if (cloudSafety) {
                setSafetyData(cloudSafety);
                saveSafetyDataLocal(cloudSafety);
              }

              // Historial de Auditoría en la nube (sin listener adicional)
              const cloudAudit = extractAuditLogFromMorbidityDocs(rawMorbDocs);
              if (cloudAudit && cloudAudit.length > 0) {
                setAuditLog((prev) => {
                  const merged = mergeAuditLogs(prev, cloudAudit);
                  saveAuditLog(merged);
                  return merged;
                });
              }
            }
          ),
          fb.subscribeDoc<Partial<ProtocolTemplates>>(
            COLLECTIONS.CONFIG,
            PROTOCOLS_DOC_ID,
            (cloudData) => {
              if (!cloudData) return;
              setProtocolTemplates((prev) => ({
                electrico: Array.isArray(cloudData.electrico)
                  ? cloudData.electrico
                  : prev.electrico,
                alturas: Array.isArray(cloudData.alturas)
                  ? cloudData.alturas
                  : prev.alturas,
                confinados: Array.isArray(cloudData.confinados)
                  ? cloudData.confinados
                  : prev.confinados,
              }));
            }
          ),
          fb.subscribeDoc<Partial<Record<AppTab, string>> & { branding?: unknown }>(
            COLLECTIONS.CONFIG,
            NAV_LABELS_DOC_ID,
            (cloudLabels) => {
              if (!cloudLabels) return;
              if (cloudLabels.branding && typeof cloudLabels.branding === 'object') {
                const nextBrand = saveBrandConfigLocal(
                  normalizeBrandConfig(cloudLabels.branding)
                );
                setBranding(nextBrand);
              }
              setNavLabels((prev) => ({
                dashboard: cloudLabels.dashboard || prev.dashboard,
                'total-stats': cloudLabels['total-stats'] || prev['total-stats'],
                'certificate-form':
                  cloudLabels['certificate-form'] || prev['certificate-form'],
                morbidity: cloudLabels.morbidity || prev.morbidity,
                immunizations: cloudLabels.immunizations || prev.immunizations,
                'priority-groups':
                  cloudLabels['priority-groups'] || prev['priority-groups'],
                'pending-tasks':
                  cloudLabels['pending-tasks'] || prev['pending-tasks'],
                inspections: cloudLabels.inspections || prev.inspections,
                botiquines: cloudLabels.botiquines || prev.botiquines,
                inventory: cloudLabels.inventory || prev.inventory,
                workers: cloudLabels.workers || prev.workers,
                'clinical-history':
                  cloudLabels['clinical-history'] || prev['clinical-history'],
                'operational-areas':
                  cloudLabels['operational-areas'] || prev['operational-areas'],
                records: cloudLabels.records || prev.records,
                users: cloudLabels.users || prev.users,
              }));
            }
          ),
          fb.subscribeDoc<Record<string, string>>(
            COLLECTIONS.CONFIG,
            TITLES_DOC_ID,
            (cloudTitles) => {
              if (!cloudTitles) return;
              const next: Record<string, string> = { ...DEFAULT_PROJECT_TITLES };
              Object.entries(cloudTitles).forEach(([k, v]) => {
                if (k !== 'updatedAt' && k !== 'updatedBy' && typeof v === 'string') {
                  next[k] = v;
                }
              });
              setProjectTitles(next);
            }
          )
        );

        if (currentUser.role === 'admin') {
          unsubs.push(
            fb.subscribeCollection<UserAccount>(
              COLLECTIONS.USERS,
              (cloudUsers) => {
                setUsers(cloudUsers);
                const mappedTeam = normalizeTeamMembersList(
                  cloudUsers
                    .filter((u) => u.active !== false)
                    .map((u) => ({
                      uid: u.uid,
                      email: u.email,
                      username: u.username,
                      fullName: u.fullName,
                      roleLabel: u.roleLabel,
                    }))
                );
                if (mappedTeam.length > 0) {
                  const prevJson = JSON.stringify(teamUsersRef.current);
                  const nextJson = JSON.stringify(mappedTeam);
                  if (prevJson !== nextJson) {
                    setTeamUsers(mappedTeam);
                    saveTeamUsersToLocal(mappedTeam);
                    void fb.commitCloudBatch([
                      buildTeamUsersCloudOp(
                        mappedTeam,
                        currentUser.email || currentUser.uid
                      ),
                    ]);
                  }
                }
              }
            )
          );
        }
      } catch {
        if (!cancelled) {
          setCloudStatus({ online: false, label: 'Modo Local' });
        }
      }
    };

    void startSync();

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => {
        if (fn) fn();
      });
    };
  }, [currentUser]);

  const handleVerifyCloud = async () => {
    const fb = await import('./services/firebase');
    const res = await fb.verifyCloudConnection();
    if (res.ok) {
      setCloudStatus({ online: true, label: 'Conectado: aptos-medicos' });
      notify('Conexión confirmada. Firestore guarda correctamente.', 'success');
    } else {
      setCloudStatus({ online: false, label: 'Error Reglas Firestore' });
      notify(`Error Firestore: ${res.error}`, 'error');
    }
  };

  // Auth handlers
  const handleSignInEmail = async (
    email: string,
    password: string
  ): Promise<string | null> => {
    setAuthError(null);
    setAuthInfo(null);
    const fb = await import('./services/firebase');
    const res = await fb.signInWithEmail(email, password);
    return res.error || null;
  };

  const handleRegisterFirstAdmin = async (
    fullName: string,
    email: string,
    password: string
  ): Promise<string | null> => {
    setAuthError(null);
    setAuthInfo(null);
    pendingBootstrapNameRef.current = fullName.trim();
    const fb = await import('./services/firebase');
    const res = await fb.registerAuthAccount(email, password);
    if (res.error) {
      pendingBootstrapNameRef.current = '';
      return res.error;
    }
    return null;
  };

  const handleSignInGoogle = async (): Promise<string | null> => {
    setAuthError(null);
    setAuthInfo(null);
    const fb = await import('./services/firebase');
    const res = await fb.signInWithGoogle();
    return res.error || null;
  };

  const handleResetPassword = async (email: string) => {
    const fb = await import('./services/firebase');
    return fb.sendResetPassword(email);
  };

  const handleLogout = async () => {
    welcomedSessionUidRef.current = null;
    inventoryMigratedRef.current = false;
    inventoryChunkCountRef.current = 0;
    setWelcomeBanner(null);
    setAuthInfo(null);
    const fb = await import('./services/firebase');
    await fb.logoutFirebase();
    setCurrentUser(null);
    setUsers([]);
    setActiveTab('dashboard');
  };

  const handleSaveProfileEdit = async (
    uid: string,
    fullName: string,
    nextRole: UserRole
  ) => {
    if (fullName.length < 2) {
      notify('Ingresa un nombre válido para el usuario.', 'error');
      return;
    }

    const fb = await import('./services/firebase');
    const now = new Date().toISOString();
    const isSelf = currentUser?.uid === uid;
    const isAdminUser = currentUser?.role === 'admin';
    const target =
      users.find((u) => (u.id || u.uid || u.username) === uid || u.uid === uid) ||
      (isSelf ? currentUser : null);
    if (!target) return;

    const docId = target.id || target.uid || uid;
    const finalRole =
      isAdminUser && docId !== currentUser?.uid ? nextRole : target.role;
    const updatedTarget: UserAccount = {
      ...target,
      uid: target.uid || docId,
      fullName,
      role: finalRole,
      roleLabel: ROLE_LABELS[finalRole] || target.roleLabel,
      updatedAt: now,
    };

    const res = await fb.saveDocToCloud(
      COLLECTIONS.USERS,
      docId,
      updatedTarget as unknown as Record<string, unknown>
    );
    if (!res.ok) {
      notify(`No se pudo guardar en Firestore: ${res.error}`, 'error');
      return;
    }

    setUsers((prev) =>
      prev.map((u) => ((u.id || u.uid || u.username) === docId ? updatedTarget : u))
    );
    if (isSelf) {
      setCurrentUser(updatedTarget);
    }

    setEditingUserModal(null);
    logAudit(
      'Usuarios y Accesos',
      'update',
      `Actualizó perfil de "${fullName}" (Rol: ${ROLE_LABELS[finalRole] || finalRole})`
    );
    notify(`Datos actualizados para "${fullName}".`, 'success');
  };

  const handleChangeOwnPassword = async (
    currentPassword: string,
    newPassword: string
  ) => {
    const fb = await import('./services/firebase');
    const res = await fb.updateOwnAuthPassword(currentPassword, newPassword);
    if (res.ok) {
      notify('Contraseña actualizada en Firebase Authentication.', 'success');
    }
    return res;
  };

  const handleSendUserPasswordReset = async (email: string) => {
    const fb = await import('./services/firebase');
    const res = await fb.sendResetPassword(email);
    if (res.ok) {
      notify(
        `Enlace para cambiar contraseña enviado a ${email}.`,
        'success'
      );
    } else {
      notify(res.error || 'No se pudo enviar el enlace.', 'error');
    }
  };

  const handleRegisterNewUser = async (payload: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    existingUid?: string;
  }): Promise<boolean> => {
    if (currentUser?.role !== 'admin') return false;
    const cleanEmail = payload.email.trim().toLowerCase();
    const manualUid = (payload.existingUid || '').trim();

    const fb = await import('./services/firebase');
    let targetUid = manualUid;
    let linkedExisting = Boolean(manualUid);

    if (!targetUid) {
      const authRes = await fb.createUserAccountAsAdmin(
        cleanEmail,
        payload.password
      );
      if (!authRes.uid) {
        notify(
          authRes.error || 'No se pudo crear la cuenta en Firebase Auth.',
          'error'
        );
        return false;
      }
      targetUid = authRes.uid;
      linkedExisting = Boolean(authRes.linkedExisting);
    }

    const existingSameEmail = users.find(
      (u) => (u.email || '').toLowerCase() === cleanEmail
    );
    if (existingSameEmail && (existingSameEmail.id || existingSameEmail.uid) === targetUid) {
      notify('Ese usuario ya está registrado y vinculado correctamente en Firestore.', 'error');
      return false;
    }

    const now = new Date().toISOString();
    const newUser: UserAccount = {
      uid: targetUid,
      email: cleanEmail,
      username: (cleanEmail.split('@')[0] || 'usuario').slice(0, 40),
      fullName: payload.fullName.trim(),
      role: payload.role,
      roleLabel: ROLE_LABELS[payload.role] || 'Usuario',
      isPrimaryAdmin: false,
      active: true,
      createdAt: existingSameEmail?.createdAt || now,
      updatedAt: now,
    };

    const saveRes = await fb.saveDocToCloud(
      COLLECTIONS.USERS,
      targetUid,
      newUser as unknown as Record<string, unknown>
    );
    if (!saveRes.ok) {
      notify(
        `Cuenta obtenida en Auth (UID: ${targetUid}), pero falló Firestore: ${saveRes.error}`,
        'error'
      );
      return false;
    }

    if (existingSameEmail) {
      const oldDocId = existingSameEmail.id || existingSameEmail.uid || existingSameEmail.username;
      if (oldDocId && oldDocId !== targetUid) {
        await fb.deleteDocFromCloud(COLLECTIONS.USERS, oldDocId);
      }
    }

    setUsers((prev) => {
      const filtered = prev.filter(
        (u) =>
          (u.email || '').toLowerCase() !== cleanEmail &&
          (u.id || u.uid) !== targetUid
      );
      return [...filtered, { ...newUser, id: targetUid }];
    });
    logAudit(
      'Usuarios y Accesos',
      'create',
      `${linkedExisting ? 'Vinculó' : 'Creó'} usuario "${newUser.fullName}" (${cleanEmail} · ${ROLE_LABELS[newUser.role] || newUser.role})`
    );
    notify(
      linkedExisting
        ? `Usuario "${newUser.fullName}" vinculado correctamente en Firestore (UID: ${targetUid}). Ya puede iniciar sesión.`
        : `Usuario "${newUser.fullName}" creado con contraseña cifrada en Firebase.`,
      'success'
    );
    return true;
  };

  const handleDeleteUser = async (docId: string, label: string) => {
    if (currentUser?.role !== 'admin') return;
    if (!docId) {
      notify('No se encontró el identificador del usuario.', 'error');
      return;
    }
    if (docId === currentUser.uid) {
      notify('No puedes eliminar tu propia sesión activa.', 'error');
      return;
    }
    requestConfirm(
      'Revocar acceso de usuario',
      `¿Eliminar el acceso de "${label}" al Sistema Documental?`,
      async () => {
        const fb = await import('./services/firebase');
        const res = await fb.deleteDocFromCloud(COLLECTIONS.USERS, docId);
        if (!res.ok) {
          notify(
            `No se pudo eliminar de Firestore (${res.error}). Verifica que hayas publicado las últimas reglas.`,
            'error'
          );
          return;
        }
        setUsers((prev) =>
          prev.filter((u) => (u.id || u.uid || u.username) !== docId && u.uid !== docId)
        );
        logAudit('Usuarios y Accesos', 'delete', `Revocó acceso a "${label}"`);
        notify('Usuario eliminado y acceso revocado.', 'info');
      },
      'Eliminar Usuario'
    );
  };

  // Workers directory handlers (movido debajo de handleSavePriorityData para evitar TDZ)
  const mergeWorkerEntry = (
    existing: WorkerProfile | undefined,
    incoming: WorkerProfile,
    origin: 'directory' | 'immunizations' | 'priority' | 'morbidity' | 'certificate' = 'directory',
    anthropometryMeta?: {
      source?: AnthropometrySource;
      sourceId?: string;
      fecha?: string;
      replaceHistoryOnly?: boolean;
    }
  ): WorkerProfile => {
    const cleanId = normalizeCedulaInput(incoming.workerId);
    const cleanName = incoming.workerName.trim();
    const nextEstado = incoming.estado || existing?.estado;
    const nextFechaRetiro =
      nextEstado === 'Activo'
        ? ''
        : incoming.fechaRetiro || existing?.fechaRetiro || '';
    const isDir = origin === 'directory';
    const nextCompany =
      normalizeCompanyName(incoming.company) ||
      normalizeCompanyName(existing?.company) ||
      'PECSAMBIENTE';

    const incPeso = parseMetricNumber(incoming.peso);
    const incTalla = normalizeHeightToCm(incoming.talla);
    const incCintura = normalizeWaistToCm(incoming.cintura);
    const exPeso = parseMetricNumber(existing?.peso);
    const exTalla = normalizeHeightToCm(existing?.talla);
    const exCintura = normalizeWaistToCm(existing?.cintura);

    const nextPeso = isDir && incoming.peso !== undefined
      ? incPeso
      : incPeso ?? exPeso;
    const nextTalla = isDir && incoming.talla !== undefined
      ? incTalla
      : incTalla ?? exTalla;
    const nextCintura = isDir && incoming.cintura !== undefined
      ? incCintura
      : incCintura ?? exCintura;

    const baseHistory = normalizeAnthropometryHistory(
      isDir && incoming.anthropometryHistory !== undefined
        ? incoming.anthropometryHistory
        : existing?.anthropometryHistory
    );

    const hasIncomingAnthroValues =
      incPeso !== null || incTalla !== null || incCintura !== null;
    const anthroChanged =
      nextPeso !== exPeso || nextTalla !== exTalla || nextCintura !== exCintura;
    const defaultSource: AnthropometrySource =
      origin === 'morbidity'
        ? 'atenciones'
        : origin === 'priority'
          ? 'grupos-prioritarios'
          : origin === 'certificate'
            ? 'certificados'
            : 'historia-clinica';

    let nextHistory = baseHistory;
    if (anthropometryMeta?.replaceHistoryOnly) {
      nextHistory = baseHistory;
    } else if (
      hasIncomingAnthroValues &&
      (Boolean(anthropometryMeta) || anthroChanged)
    ) {
      nextHistory = upsertAnthropometryHistory(baseHistory, {
        source: anthropometryMeta?.source || defaultSource,
        sourceId: anthropometryMeta?.sourceId,
        fecha: anthropometryMeta?.fecha,
        peso: nextPeso,
        talla: nextTalla,
        cintura: nextCintura,
      });
    } else if (anthropometryMeta?.sourceId && !hasIncomingAnthroValues) {
      // Si en esa atención/evolución puntual limpiaron los datos antropométricos, limpia solo ese sourceId
      nextHistory = upsertAnthropometryHistory(baseHistory, {
        source: anthropometryMeta.source || defaultSource,
        sourceId: anthropometryMeta.sourceId,
        fecha: anthropometryMeta.fecha,
        peso: null,
        talla: null,
        cintura: null,
      });
    }

    const nextEmoRecords =
      isDir && incoming.emoRecords !== undefined
        ? incoming.emoRecords
        : existing?.emoRecords || [];

    return {
      workerId: cleanId,
      workerName: cleanName || existing?.workerName || '',
      birthDate: isDir
        ? (incoming.birthDate ?? existing?.birthDate ?? '')
        : (incoming.birthDate || existing?.birthDate || ''),
      workerAge: incoming.workerAge || existing?.workerAge || '',
      bloodType: isDir
        ? (incoming.bloodType ?? existing?.bloodType ?? '')
        : (incoming.bloodType || existing?.bloodType || ''),
      workerRole: incoming.workerRole || existing?.workerRole || '',
      workArea: isDir
        ? (incoming.workArea ?? existing?.workArea ?? '')
        : (incoming.workArea || existing?.workArea || ''),
      company: nextCompany,
      areaIdx:
        incoming.areaIdx !== undefined && incoming.areaIdx !== null
          ? incoming.areaIdx
          : (existing?.areaIdx ?? null),
      sexo: isDir
        ? (incoming.sexo ?? existing?.sexo ?? '')
        : (incoming.sexo || existing?.sexo || ''),
      workerMedications: incoming.workerMedications || existing?.workerMedications || '',
      allergies: isDir
        ? (incoming.allergies ?? existing?.allergies ?? '')
        : (incoming.allergies || existing?.allergies || ''),
      phone: isDir
        ? (incoming.phone ?? existing?.phone ?? '')
        : (incoming.phone || existing?.phone || ''),
      ...(nextPeso !== null ? { peso: nextPeso } : {}),
      ...(nextTalla !== null ? { talla: nextTalla } : {}),
      ...(nextCintura !== null ? { cintura: nextCintura } : {}),
      ...(nextHistory.length > 0 ? { anthropometryHistory: nextHistory } : {}),
      ...(nextEmoRecords.length > 0 ? { emoRecords: nextEmoRecords } : {}),
      ...(origin === 'immunizations'
        ? incoming.immunizationData
          ? { immunizationData: incoming.immunizationData }
          : existing?.immunizationData
            ? { immunizationData: existing.immunizationData }
            : {}
        : existing?.immunizationData
          ? { immunizationData: existing.immunizationData }
          : {}),
      ...(nextEstado ? { estado: nextEstado } : {}),
      ...(nextFechaRetiro ? { fechaRetiro: nextFechaRetiro } : {}),
      ...(isDir && incoming.fechaInicio !== undefined
        ? incoming.fechaInicio
          ? { fechaInicio: incoming.fechaInicio }
          : {}
        : incoming.fechaInicio || existing?.fechaInicio
          ? { fechaInicio: incoming.fechaInicio || existing?.fechaInicio }
          : {}),
      updatedAt: new Date().toISOString(),
    };
  };

  const handleSaveMorbidityRecords = useCallback(
    async (nextRecords: Md19Record[], forceAllMonths = false) => {
      const prevRecords = morbidityRef.current;
      setMorbidityRecords(nextRecords);
      saveMorbidityToLocal(nextRecords);

      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Morbilidad MD-19',
        'update',
        `Atenciones MD-19 actualizadas (${nextRecords.length} registros)`
      );
      const fb = await import('./services/firebase');
      const ops = buildMorbidityCloudBatchOps(
        prevRecords,
        nextRecords,
        currentUser.email || currentUser.uid,
        forceAllMonths
      );
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(`Guardado localmente. Error al sincronizar Firebase: ${res.error}`, 'error');
        }
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSaveImmunizationWorkers = useCallback(
    async (
      nextWorkers: VaccineWorkerRecord[],
      nextScheme?: VaccineCatalogItem[]
    ) => {
      const schemeChanged = Boolean(nextScheme && nextScheme.length > 0);
      const schemeToSave = schemeChanged ? nextScheme! : vaccineSchemeRef.current;

      const { nextProfiles, changedWorkers } = syncImmunizationsIntoWorkerProfiles(
        nextWorkers,
        workersRef.current,
        { pruneMissing: true }
      );

      workersRef.current = nextProfiles;
      immunizationRef.current = nextWorkers;
      setWorkers(nextProfiles);
      safeWriteJson(STORAGE_KEYS.WORKERS, nextProfiles);
      setImmunizationWorkers(nextWorkers);
      saveImmunizationsToLocal(nextWorkers);
      if (schemeChanged) {
        setVaccineScheme(schemeToSave);
        saveVaccineSchemeToLocal(schemeToSave);
      }

      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Inmunizaciones',
        'update',
        changedWorkers.length > 0
          ? `Esquema actualizado en base central (${changedWorkers.length} ficha(s) modificadas, ${nextWorkers.length} en inmunizaciones)`
          : schemeChanged
            ? 'Actualizó catálogo de vacunas'
            : `Esquema verificado (${nextWorkers.length} trabajadores)`
      );

      const fb = await import('./services/firebase');
      const ops: Array<{
        type: 'set' | 'delete';
        colName: string;
        docId: string;
        data?: Record<string, unknown>;
      }> = changedWorkers.map((entry) => ({
        type: 'set' as const,
        colName: COLLECTIONS.WORKERS,
        docId: entry.workerId,
        data: entry as unknown as Record<string, unknown>,
      }));

      if (schemeChanged || !immEmbeddedModeRef.current) {
        const metaOps = buildImmunizationSchemeMetaOps(
          schemeToSave,
          immChunkCountRef.current,
          currentUser.email || currentUser.uid
        );
        ops.push(...metaOps);
        immEmbeddedModeRef.current = true;
        immChunkCountRef.current = 0;
      }

      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(`Guardado localmente. Error al sincronizar Firebase: ${res.error}`, 'error');
        }
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSaveVaccineScheme = useCallback(
    async (nextScheme: VaccineCatalogItem[]) => {
      await handleSaveImmunizationWorkers(immunizationRef.current, nextScheme);
    },
    [handleSaveImmunizationWorkers]
  );

  const handleSavePriorityData = useCallback(
    async (
      nextWorkers: PriorityWorkerRecord[],
      nextGroupsCatalog?: string[],
      nextDiagnosisCatalog?: string[]
    ) => {
      const groupsToSave =
        nextGroupsCatalog && nextGroupsCatalog.length > 0
          ? nextGroupsCatalog
          : priorityGroupsCatalogRef.current;
      const diagToSave =
        nextDiagnosisCatalog && nextDiagnosisCatalog.length > 0
          ? nextDiagnosisCatalog
          : diagnosisCatalogRef.current;

      setPriorityWorkers(nextWorkers);
      savePriorityWorkersToLocal(nextWorkers);

      if (nextGroupsCatalog) {
        setPriorityGroupsCatalog(groupsToSave);
        savePriorityGroupsCatalogToLocal(groupsToSave);
      }
      if (nextDiagnosisCatalog) {
        setDiagnosisCatalog(diagToSave);
        savePriorityDiagnosisCatalogToLocal(diagToSave);
      }

      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Grupos Prioritarios',
        'update',
        `Listado actualizado (${nextWorkers.length} pacientes)`
      );
      const fb = await import('./services/firebase');
      const { ops, newChunkCount } = buildPriorityGroupsCloudBatchOps(
        nextWorkers,
        pgChunkCountRef.current,
        currentUser.email || currentUser.uid,
        groupsToSave,
        diagToSave
      );
      pgChunkCountRef.current = newChunkCount;
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(
            `Guardado localmente. Error al sincronizar Firebase: ${res.error}`,
            'error'
          );
        }
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleUpsertWorker = useCallback(
    async (
      worker: WorkerProfile,
      silent = true,
      origin: 'directory' | 'immunizations' | 'priority' | 'morbidity' | 'certificate' = 'directory',
      previousWorkerId: string | null = null,
      anthropometryMeta?: {
        source?: AnthropometrySource;
        sourceId?: string;
        fecha?: string;
        replaceHistoryOnly?: boolean;
      }
    ) => {
      const incomingId = normalizeCedulaInput(worker.workerId);
      const prevIdClean = previousWorkerId ? normalizeCedulaInput(previousWorkerId) : '';
      const incomingName = (worker.workerName || '').trim();
      const incomingNormName = normalizeWorkerMatchName(incomingName);
      const existing = workersRef.current.find(
        (w) =>
          (prevIdClean && normalizeCedulaInput(w.workerId) === prevIdClean) ||
          (incomingId && normalizeCedulaInput(w.workerId) === incomingId) ||
          (!prevIdClean &&
            incomingNormName &&
            normalizeWorkerMatchName(w.workerName) === incomingNormName)
      );

      // Solo se permite agregar trabajadores nuevos desde Directorio o Inmunizaciones
      if (origin !== 'directory' && origin !== 'immunizations' && !existing) {
        return;
      }

      const cleanId = existing && !prevIdClean
        ? normalizeCedulaInput(existing.workerId) || incomingId
        : incomingId || existing?.workerId.trim() || '';
      const cleanName = incomingName || existing?.workerName.trim() || '';
      if (!cleanId || !cleanName) return;
      if (!existing && (origin === 'directory' || origin === 'immunizations') && !isValidCedula10(cleanId)) {
        return;
      }

      const entry = mergeWorkerEntry(
        existing,
        {
          ...worker,
          workerId: cleanId,
          workerName: cleanName,
        },
        origin,
        anthropometryMeta
      );

      const isCedulaMigrated = Boolean(prevIdClean && prevIdClean !== cleanId);
      const entryNormName = normalizeWorkerMatchName(entry.workerName);

      setWorkers((prev) => {
        const base = isCedulaMigrated
          ? prev.filter((w) => normalizeCedulaInput(w.workerId) !== prevIdClean)
          : prev;
        const idx = base.findIndex(
          (w) =>
            normalizeCedulaInput(w.workerId) === cleanId ||
            (entryNormName && normalizeWorkerMatchName(w.workerName) === entryNormName)
        );
        if (idx >= 0) {
          const next = [...base];
          next[idx] = entry;
          return next;
        }
        return [entry, ...base];
      });

      const fb = await import('./services/firebase');
      if (isCedulaMigrated) {
        await fb.deleteDocFromCloud(COLLECTIONS.WORKERS, prevIdClean);
      }
      await fb.saveDocToCloud(
        COLLECTIONS.WORKERS,
        cleanId,
        entry as unknown as Record<string, unknown>
      );

      // Si cambió la cédula al editar, migrar también en Certificados
      if (isCedulaMigrated) {
        const affectedCerts = recordsRef.current.filter(
          (r) => (r.workerId || '').trim() === prevIdClean
        );
        if (affectedCerts.length > 0) {
          const updatedCerts = affectedCerts.map((c) => ({ ...c, workerId: cleanId }));
          setRecords((prev) =>
            prev.map((c) =>
              (c.workerId || '').trim() === prevIdClean ? { ...c, workerId: cleanId } : c
            )
          );
          await fb.commitCloudBatch(
            updatedCerts.map((c) => ({
              type: 'set' as const,
              colName: COLLECTIONS.CERTIFICATES,
              docId: c.id,
              data: c as unknown as Record<string, unknown>,
            }))
          );
        }
      }

      // Propagación bidireccional de estado Activo/Retirado, empresa y perfil hacia Inmunizaciones y Grupos Prioritarios
      const todayISO = new Date().toISOString().split('T')[0];
      const nameUpper = entry.workerName.trim().toUpperCase();
      const hasExplicitStatus = Boolean(entry.estado);
      const nextEstado: 'Activo' | 'Retirado' =
        entry.estado === 'Retirado' ? 'Retirado' : 'Activo';
      const nextFechaRetiro =
        nextEstado === 'Retirado' ? entry.fechaRetiro || todayISO : '';
      const dirCompany = normalizeCompanyName(entry.company) || 'PECSAMBIENTE';

      if (origin !== 'immunizations') {
        if (entry.immunizationData) {
          const nextProfiles = workersRef.current.map((w) =>
            normalizeCedulaInput(w.workerId) === cleanId ||
            (prevIdClean && normalizeCedulaInput(w.workerId) === prevIdClean)
              ? entry
              : w
          );
          if (
            !nextProfiles.some(
              (w) => normalizeCedulaInput(w.workerId) === cleanId
            )
          ) {
            nextProfiles.unshift(entry);
          }
          const derivedImm = deriveImmunizationWorkersFromProfiles(nextProfiles);
          setImmunizationWorkers(derivedImm);
          saveImmunizationsToLocal(derivedImm);
        }
      }

      if (origin !== 'priority') {
        let pgChanged = false;
        const nextPg = priorityWorkersRef.current.map((pw) => {
          const pwCed = (pw.cedula || '').trim();
          const isMatch =
            (prevIdClean && pwCed === prevIdClean) ||
            (cleanId && pwCed === cleanId) ||
            (nameUpper && (pw.nombre || '').trim().toUpperCase() === nameUpper);
          if (!isMatch) return pw;

          const targetEstado: 'Activo' | 'Retirado' = hasExplicitStatus
            ? nextEstado
            : pw.estado || 'Activo';
          const targetRetiro =
            targetEstado === 'Retirado'
              ? entry.fechaRetiro || pw.fechaRetiro || todayISO
              : '';
          const nextNombre = nameUpper || pw.nombre;
          const nextCedula = cleanId || pw.cedula;
          const nextCargo = entry.workerRole || pw.cargo;
          const nextArea = entry.workArea || pw.area;
          const nextFechaNac = entry.birthDate || pw.fechaNac;
          const nextEdad = entry.workerAge
            ? Number(entry.workerAge) || pw.edad
            : pw.edad;
          const nextSangre = entry.bloodType || pw.sangre;
          const nextFechaInicio = entry.fechaInicio || pw.fechaInicio;

          const entryPeso = parseMetricNumber(entry.peso);
          const entryTalla = normalizeHeightToCm(entry.talla);
          const entryCintura = normalizeWaistToCm(entry.cintura);
          const pwPeso = parseMetricNumber(pw.peso);
          const pwTalla = normalizeHeightToCm(pw.talla);
          const pwCintura = normalizeWaistToCm(pw.cintura);

          const nextPeso: number | '' =
            origin === 'directory' && anthropometryMeta?.source === 'historia-clinica'
              ? (entryPeso ?? '')
              : (entryPeso ?? pwPeso ?? '');
          const nextTalla: number | '' =
            origin === 'directory' && anthropometryMeta?.source === 'historia-clinica'
              ? (entryTalla ?? '')
              : (entryTalla ?? pwTalla ?? '');
          const nextCintura: number | '' =
            origin === 'directory' && anthropometryMeta?.source === 'historia-clinica'
              ? (entryCintura ?? '')
              : (entryCintura ?? pwCintura ?? '');
          const nextImc =
            calculateBMIValue(nextPeso, nextTalla).label || pw.imc || '';

          if (
            pw.estado !== targetEstado ||
            (pw.fechaRetiro || '') !== targetRetiro ||
            pw.nombre !== nextNombre ||
            pw.cedula !== nextCedula ||
            pw.cargo !== nextCargo ||
            pw.area !== nextArea ||
            (pw.fechaNac || '') !== (nextFechaNac || '') ||
            pw.edad !== nextEdad ||
            (pw.sangre || '') !== (nextSangre || '') ||
            (pw.fechaInicio || '') !== (nextFechaInicio || '') ||
            (pwPeso ?? '') !== nextPeso ||
            (pwTalla ?? '') !== nextTalla ||
            (pwCintura ?? '') !== nextCintura ||
            (pw.imc || '') !== nextImc
          ) {
            pgChanged = true;
            return {
              ...pw,
              estado: targetEstado,
              fechaRetiro: targetRetiro,
              nombre: nextNombre,
              cedula: nextCedula,
              cargo: nextCargo,
              area: nextArea,
              fechaNac: nextFechaNac,
              edad: nextEdad,
              sangre: nextSangre,
              fechaInicio: nextFechaInicio,
              peso: nextPeso,
              talla: nextTalla,
              cintura: nextCintura,
              imc: nextImc,
            };
          }
          return pw;
        });
        if (pgChanged) {
          await handleSavePriorityData(nextPg);
        }
      }

      if (origin === 'directory' || (origin === 'immunizations' && !existing) || !silent) {
        logAudit(
          'Directorio / Historia Clínica',
          existing ? 'update' : 'create',
          origin === 'immunizations' && !existing
            ? `${entry.workerName} (${entry.workerId}) · creado desde Inmunizaciones`
            : `${entry.workerName} (${entry.workerId})`
        );
      }

      if (!silent) {
        notify(
          `Trabajador ${entry.workerName} guardado y sincronizado en el sistema.`,
          'success'
        );
      }
    },
    [handleSaveImmunizationWorkers, handleSavePriorityData, logAudit, notify]
  );

  const handleBatchUpsertWorkers = useCallback(
    async (
      entries: WorkerProfile[],
      origin: 'directory' | 'immunizations' | 'priority' = 'directory'
    ) => {
      if (!entries.length) return;
      const byId = new Map<string, WorkerProfile>();
      const byName = new Map<string, WorkerProfile>();
      workersRef.current.forEach((w) => {
        const cid = normalizeCedulaInput(w.workerId);
        const cname = normalizeWorkerMatchName(w.workerName);
        if (cid) byId.set(cid, w);
        if (cname) byName.set(cname, w);
      });

      const toSyncMap = new Map<string, WorkerProfile>();
      let createdCount = 0;
      let updatedCount = 0;

      entries.forEach((inc) => {
        const cleanId = normalizeCedulaInput(inc.workerId);
        const cleanName = (inc.workerName || '').trim();
        const normName = normalizeWorkerMatchName(cleanName);
        if (!cleanId || !cleanName || !normName) return;

        const existing = byId.get(cleanId) || byName.get(normName);

        // Solo se permite agregar trabajadores nuevos desde Directorio o Inmunizaciones
        if (origin !== 'directory' && origin !== 'immunizations' && !existing) return;
        if (!existing && !isValidCedula10(cleanId)) return;

        const canonicalId = existing
          ? normalizeCedulaInput(existing.workerId) || cleanId
          : cleanId;

        const merged = mergeWorkerEntry(
          existing,
          { ...inc, workerId: canonicalId, workerName: cleanName },
          origin
        );
        const changed =
          !existing ||
          existing.workerName !== merged.workerName ||
          existing.workerRole !== merged.workerRole ||
          (existing.workArea || '') !== (merged.workArea || '') ||
          (existing.company || '') !== (merged.company || '') ||
          (existing.workerAge || '') !== (merged.workerAge || '') ||
          (existing.birthDate || '') !== (merged.birthDate || '') ||
          (existing.sexo || '') !== (merged.sexo || '') ||
          (existing.bloodType || '') !== (merged.bloodType || '') ||
          (existing.allergies || '') !== (merged.allergies || '') ||
          (existing.phone || '') !== (merged.phone || '') ||
          (existing.estado || '') !== (merged.estado || '') ||
          (existing.fechaRetiro || '') !== (merged.fechaRetiro || '') ||
          (existing.fechaInicio || '') !== (merged.fechaInicio || '');

        byId.set(canonicalId, merged);
        byName.set(normalizeWorkerMatchName(merged.workerName), merged);
        if (changed) {
          if (!existing && !toSyncMap.has(canonicalId)) {
            createdCount += 1;
          } else if (existing && !toSyncMap.has(canonicalId)) {
            updatedCount += 1;
          }
          toSyncMap.set(canonicalId, merged);
        }
      });

      const toSync = Array.from(toSyncMap.values());
      if (toSync.length === 0) return;

      const updatedList = Array.from(byId.values()).sort((a, b) =>
        a.workerName.localeCompare(b.workerName)
      );
      setWorkers(updatedList);

      const fb = await import('./services/firebase');
      await fb.commitCloudBatch(
        toSync.map((entry) => ({
          type: 'set' as const,
          colName: COLLECTIONS.WORKERS,
          docId: entry.workerId,
          data: entry as unknown as Record<string, unknown>,
        }))
      );

      if (origin === 'immunizations') {
        logAudit(
          'Directorio / Historia Clínica',
          createdCount > 0 ? 'create' : 'update',
          `Sincronización masiva desde Inmunizaciones: ${createdCount} nuevos, ${updatedCount} actualizados (sin duplicados)`
        );
        if (createdCount > 0 || updatedCount > 0) {
          notify(
            `Directorio sincronizado desde Inmunizaciones: ${createdCount} nuevo(s) agregado(s) y ${updatedCount} actualizado(s) sin duplicados.`,
            'info'
          );
        }
      }
    },
    [logAudit, notify]
  );

  const handleSavePendSections = useCallback(
    async (nextSections: PendSection[]) => {
      setPendSections(nextSections);
      savePendSectionsToLocal(nextSections);

      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Pendientes',
        'update',
        `Actividades de pendientes actualizadas (${nextSections.length} secciones)`
      );
      const fb = await import('./services/firebase');
      const res = await fb.commitCloudBatch([
        buildPendSectionsCloudOp(nextSections, currentUser.email || currentUser.uid),
      ]);
      if (!res.ok) {
        notify(
          `Guardado localmente. Error al sincronizar Firebase: ${res.error}`,
          'error'
        );
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSavePendNotes = useCallback(
    async (nextNotes: PendQuickNote[]) => {
      setPendQuickNotes(nextNotes);
      savePendNotesToLocal(nextNotes);

      if (!currentUser || currentUser.role === 'supervisor') return;
      const fb = await import('./services/firebase');
      const res = await fb.commitCloudBatch([
        buildPendNotesCloudOp(nextNotes, currentUser.email || currentUser.uid),
      ]);
      if (!res.ok) {
        notify(
          `Guardado localmente. Error al sincronizar Firebase: ${res.error}`,
          'error'
        );
      }
    },
    [currentUser, notify]
  );

  const handleSaveBotiquines = useCallback(
    async (
      nextInspections: BotiquinInspection[],
      nextLocations: string[],
      nextResponsables: string[],
      nextCatalog?: BotiquinCatalogItem[]
    ) => {
      const resolvedCatalog = nextCatalog ?? botiquinCatalogRef.current;
      setBotiquinInspections(nextInspections);
      setBotiquinLocations(nextLocations);
      setBotiquinResponsables(nextResponsables);
      setBotiquinCatalog(resolvedCatalog);
      saveBotiquinInspectionsToLocal(nextInspections);
      saveBotiquinLocationsToLocal(nextLocations);
      saveBotiquinResponsablesToLocal(nextResponsables);
      saveBotiquinCatalogToLocal(resolvedCatalog);

      const { sections: syncedPendSections, changed: pendChanged } =
        syncBotiquinesIntoPendSections(
          pendSectionsRef.current,
          nextInspections,
          resolvedCatalog
        );
      if (pendChanged) {
        setPendSections(syncedPendSections);
        savePendSectionsToLocal(syncedPendSections);
      }

      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Botiquines',
        'update',
        `Inspecciones actualizadas (${nextInspections.length} registros)`
      );
      const [{ buildPublicBotiquinMirrors }, fb] = await Promise.all([
        import('./utils/qrCodeHelper'),
        import('./services/firebase'),
      ]);
      const { ops, newChunkCount } = buildBotiquinesCloudBatchOps(
        nextInspections,
        botiquinesChunkCountRef.current,
        currentUser.email || currentUser.uid,
        nextLocations,
        nextResponsables,
        resolvedCatalog
      );
      botiquinesChunkCountRef.current = newChunkCount;
      const allOps = pendChanged
        ? [
            ...ops,
            buildPendSectionsCloudOp(
              syncedPendSections,
              currentUser.email || currentUser.uid
            ),
          ]
        : ops;
      if (allOps.length > 0) {
        const res = await fb.commitCloudBatch(allOps);
        if (!res.ok) {
          enqueueOfflinePending('botiquines', `Botiquines (${nextInspections.length} insp.)`);
          notify(
            `Guardado localmente (pendiente de sincronizar). Error Firebase: ${res.error}`,
            'error'
          );
        } else {
          clearOfflinePendingByModule('botiquines');
        }
      }

      // Publicar espejo público de solo lectura por placa/nombre (no bloqueante si faltan reglas)
      try {
        const mirrors = buildPublicBotiquinMirrors(
          nextInspections,
          resolvedCatalog
        );
        if (mirrors.length > 0) {
          const mirrorOps = mirrors.slice(0, 150).map((mirror) => ({
            type: 'set' as const,
            colName: COLLECTIONS.PUBLIC_BOTIQUINES,
            docId: mirror.qrKey,
            data: mirror as unknown as Record<string, unknown>,
          }));
          void fb.commitCloudBatch(mirrorOps);
        }
      } catch {
        // non-blocking
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSaveWaterDispensers = useCallback(
    async (
      nextInspections: WaterDispenserInspection[],
      nextCatalog: WaterDispenserCatalogItem[]
    ) => {
      setWaterDispenserInspections(nextInspections);
      setWaterDispenserCatalog(nextCatalog);
      saveWaterDispensersToLocal(nextInspections);
      saveWaterDispenserCatalogToLocal(nextCatalog);
      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Dispensadores de Agua',
        'update',
        `Inspecciones actualizadas (${nextInspections.length} registros)`
      );
      const fb = await import('./services/firebase');
      const { ops, newChunkCount } = buildWaterDispensersCloudBatchOps(
        nextInspections,
        waterDispensersChunkCountRef.current,
        currentUser.email || currentUser.uid,
        nextCatalog
      );
      waterDispensersChunkCountRef.current = newChunkCount;
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(
            `Guardado localmente (pendiente de sincronizar). Error Firebase: ${res.error}`,
            'error'
          );
        }
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSaveKitchen = useCallback(
    async (
      nextInspections: ComplianceInspectionRecord[],
      nextCatalog: ComplianceCatalogItem[]
    ) => {
      setKitchenInspections(nextInspections);
      setKitchenCatalog(nextCatalog);
      saveComplianceToLocal('PECS-RE-SSA-28', nextInspections);
      saveComplianceCatalogToLocal('PECS-RE-SSA-28', nextCatalog);
      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Cocina y Comedor',
        'update',
        `Inspecciones actualizadas (${nextInspections.length} registros)`
      );
      const fb = await import('./services/firebase');
      const { ops, newChunkCount } = buildComplianceCloudBatchOps(
        'PECS-RE-SSA-28',
        nextInspections,
        kitchenChunkCountRef.current,
        currentUser.email || currentUser.uid,
        nextCatalog
      );
      kitchenChunkCountRef.current = newChunkCount;
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(
            `Guardado localmente (pendiente de sincronizar). Error Firebase: ${res.error}`,
            'error'
          );
        }
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSaveCamp = useCallback(
    async (
      nextInspections: ComplianceInspectionRecord[],
      nextCatalog: ComplianceCatalogItem[]
    ) => {
      setCampInspections(nextInspections);
      setCampCatalog(nextCatalog);
      saveComplianceToLocal('PECS-RE-SSA-27', nextInspections);
      saveComplianceCatalogToLocal('PECS-RE-SSA-27', nextCatalog);
      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Campamento',
        'update',
        `Inspecciones actualizadas (${nextInspections.length} registros)`
      );
      const fb = await import('./services/firebase');
      const { ops, newChunkCount } = buildComplianceCloudBatchOps(
        'PECS-RE-SSA-27',
        nextInspections,
        campChunkCountRef.current,
        currentUser.email || currentUser.uid,
        nextCatalog
      );
      campChunkCountRef.current = newChunkCount;
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          notify(
            `Guardado localmente (pendiente de sincronizar). Error Firebase: ${res.error}`,
            'error'
          );
        }
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSaveInventory = useCallback(
    async (
      nextItems: InventoryItem[],
      nextMovements: InventoryMovement[],
      nextDestinations: string[]
    ) => {
      const normalizedItems = nextItems
        .map((item, idx) => normalizeInventoryItem(item, idx))
        .filter((item) => item.name !== '');
      const normalizedMovements = nextMovements.map((mov, idx) =>
        normalizeInventoryMovement(mov, idx)
      );
      const normalizedDestinations = Array.from(
        new Set(nextDestinations.map((d) => d.trim()).filter(Boolean))
      );

      setInventoryItems(normalizedItems);
      setInventoryMovements(normalizedMovements);
      setInventoryDestinations(normalizedDestinations);
      saveInventoryItemsToLocal(normalizedItems);
      saveInventoryMovementsToLocal(normalizedMovements);
      saveInventoryDestinationsToLocal(normalizedDestinations);

      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Inventario',
        'update',
        `Inventario actualizado (${normalizedItems.length} insumos · ${normalizedMovements.length} movimientos)`
      );
      const fb = await import('./services/firebase');
      const { ops, newChunkCount } = buildInventoryCloudBatchOps(
        normalizedItems,
        normalizedMovements,
        normalizedDestinations,
        inventoryChunkCountRef.current,
        currentUser.email || currentUser.uid
      );
      inventoryChunkCountRef.current = newChunkCount;
      if (ops.length > 0) {
        const res = await fb.commitCloudBatch(ops);
        if (!res.ok) {
          enqueueOfflinePending('inventario', `Inventario (${normalizedItems.length} insumos)`);
          notify(
            `Guardado localmente (pendiente de sincronizar). Error Firebase: ${res.error}`,
            'error'
          );
        } else {
          clearOfflinePendingByModule('inventario');
        }
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSaveSafetyData = useCallback(
    async (next: SafetyIndicatorsData, auditDetail?: string) => {
      setSafetyData(next);
      saveSafetyDataLocal(next);
      if (!currentUser || currentUser.role === 'supervisor') return;
      logAudit(
        'Seguridad / Accidentabilidad',
        'update',
        auditDetail ||
          `Indicadores actualizados (${next.accidents.length} eventos · ${next.absences.length} ausentismos)`
      );
      const res = await saveSafetyDataCloud(next);
      if (!res.ok) {
        enqueueOfflinePending('seguridad', 'Indicadores de Accidentabilidad y Ausentismo');
        notify(
          `Guardado localmente (pendiente de sincronizar). Error Firebase: ${res.error || 'sin conexión'}`,
          'error'
        );
      } else {
        clearOfflinePendingByModule('seguridad');
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleReplenishBotiquinFromInventory = useCallback(
    async (
      inspection: BotiquinInspection,
      requests: ReplenishLineRequest[],
      markAsOk: boolean
    ) => {
      if (requests.length === 0) return;
      const nowIso = new Date().toISOString();
      const today = nowIso.slice(0, 10);
      const hhmm = new Date().toTimeString().slice(0, 5);
      const inspPlaca = String(inspection.registroPlaca || '').trim();
      const inspUbic = String(inspection.ubicacion || '').trim();
      const catalogMatch =
        !inspPlaca && inspUbic
          ? botiquinCatalogRef.current.find(
              (cat) =>
                String(cat.ubicacion || '').trim().toLowerCase() === inspUbic.toLowerCase() &&
                String(cat.registroPlaca || '').trim()
            )
          : undefined;
      const resolvedPlaca = inspPlaca || String(catalogMatch?.registroPlaca || '').trim();
      const kitLabel =
        [resolvedPlaca, inspUbic].filter(Boolean).join(' - ') || 'Botiquín';
      const destLabel = /^botiqu[ií]n\b/i.test(kitLabel)
        ? kitLabel
        : `Botiquín ${kitLabel}`;

      const itemsMap = new Map(inventoryItemsRef.current.map((it) => [it.id, { ...it }]));
      const newMovements: InventoryMovement[] = [];

      requests.forEach((req, idx) => {
        const inv = itemsMap.get(req.inventoryItemId);
        if (!inv) return;
        const stockBefore = Number(inv.stock) || 0;
        const qty = Math.max(1, Number(req.quantity) || 1);
        const stockAfter = Math.max(0, stockBefore - qty);
        inv.stock = stockAfter;
        inv.updatedAt = nowIso;
        itemsMap.set(inv.id, inv);
        newMovements.push({
          id: `mov_bot_${Date.now()}_${idx}`,
          itemId: inv.id,
          itemName: inv.name,
          unit: inv.unit,
          type: 'salida',
          quantity: qty,
          stockBefore,
          stockAfter,
          fecha: today,
          hora: hhmm,
          destination: destLabel,
          ...(resolvedPlaca ? { botiquinPlaca: resolvedPlaca } : {}),
          ...(inspection.clasificacion || catalogMatch?.clasificacion
            ? { botiquinClase: inspection.clasificacion || catalogMatch?.clasificacion }
            : {}),
          responsible: currentUser?.fullName || currentUser?.email || 'SSO',
          reference: `Reposición automática (${kitLabel})`,
          notes: `Reposición de "${req.botiquinItemName}" desde inspección ${inspection.fecha}`,
          createdBy: currentUser?.email || currentUser?.uid || 'sso',
          createdAt: nowIso,
        });
      });

      const nextInventoryItems = Array.from(itemsMap.values());
      const nextInventoryMovements = [
        ...newMovements,
        ...inventoryMovementsRef.current,
      ];
      const nextDestinations = Array.from(
        new Set([...inventoryDestinationsRef.current, destLabel])
      );

      await handleSaveInventory(
        nextInventoryItems,
        nextInventoryMovements,
        nextDestinations
      );

      if (markAsOk) {
        const requestByIndex = new Map(requests.map((r) => [r.itemIndex, r]));
        const nextInspections = botiquinInspectionsRef.current.map((ins) => {
          if (ins.id !== inspection.id) return ins;
          return {
            ...ins,
            updatedAt: nowIso,
            items: ins.items.map((entry, idx) => {
              const req = requestByIndex.get(idx);
              if (!req) return entry;
              return {
                ...entry,
                actualQty: Math.max(entry.minQty, (Number(entry.actualQty) || 0) + req.quantity),
                status: 'OK' as const,
                observation: entry.observation
                  ? `${entry.observation} | Repuesto desde Inventario (${today})`
                  : `Repuesto desde Inventario (${today})`,
              };
            }),
          };
        });
        await handleSaveBotiquines(
          nextInspections,
          botiquinLocationsRef.current,
          botiquinResponsablesRef.current,
          botiquinCatalogRef.current
        );
      }

      logAudit(
        'Botiquines ↔ Inventario',
        'update',
        `Reposición de ${requests.length} insumo(s) hacia ${destLabel}${markAsOk ? ' (marcados OK)' : ''}`
      );
      notify(
        `Reposición registrada: ${requests.length} salida(s) descontadas de Inventario hacia ${destLabel}.`,
        'success'
      );
    },
    [currentUser, handleSaveBotiquines, handleSaveInventory, logAudit, notify]
  );

  const handleDeductInventoryFromMorbidity = useCallback(
    async (payload: {
      recordId: string;
      workerName: string;
      area?: string;
      fecha: string;
      hora?: string;
      usages: Array<{
        itemId: string;
        itemName: string;
        unit: string;
        quantity: number;
        batchId?: string;
        lote?: string;
        expiryDate?: string;
      }>;
      previousUsages?: Array<{
        itemId: string;
        itemName: string;
        unit: string;
        quantity: number;
        batchId?: string;
        lote?: string;
        expiryDate?: string;
      }>;
    }) => {
      const nextList = Array.isArray(payload.usages) ? payload.usages : [];
      const prevList = Array.isArray(payload.previousUsages) ? payload.previousUsages : [];
      if (nextList.length === 0 && prevList.length === 0) return;

      const nowIso = new Date().toISOString();
      const fecha = payload.fecha || nowIso.slice(0, 10);
      const hora = payload.hora || new Date().toTimeString().slice(0, 5);
      const destLabel = `Atención médica — ${payload.workerName}${
        payload.area ? ` (${payload.area})` : ''
      }`;

      type UsageSummary = {
        qty: number;
        batchId?: string;
        lote?: string;
        expiryDate?: string;
        itemName: string;
        unit: string;
      };
      const prevByItem = new Map<string, UsageSummary>();
      prevList.forEach((u) => {
        const q = Math.max(0, Number(u.quantity) || 0);
        if (!u.itemId || q <= 0) return;
        const cur = prevByItem.get(u.itemId);
        prevByItem.set(u.itemId, {
          qty: (cur?.qty || 0) + q,
          batchId: u.batchId || cur?.batchId,
          lote: u.lote || cur?.lote,
          expiryDate: u.expiryDate || cur?.expiryDate,
          itemName: u.itemName || cur?.itemName || '',
          unit: u.unit || cur?.unit || 'Unidad',
        });
      });

      const nextByItem = new Map<string, UsageSummary>();
      nextList.forEach((u) => {
        const q = Math.max(0, Number(u.quantity) || 0);
        if (!u.itemId || q <= 0) return;
        const cur = nextByItem.get(u.itemId);
        nextByItem.set(u.itemId, {
          qty: (cur?.qty || 0) + q,
          batchId: u.batchId || cur?.batchId,
          lote: u.lote || cur?.lote,
          expiryDate: u.expiryDate || cur?.expiryDate,
          itemName: u.itemName || cur?.itemName || '',
          unit: u.unit || cur?.unit || 'Unidad',
        });
      });

      const allItemIds = new Set<string>([...prevByItem.keys(), ...nextByItem.keys()]);
      const itemsMap = new Map(inventoryItemsRef.current.map((it) => [it.id, { ...it }]));
      const newMovements: InventoryMovement[] = [];
      let deductedCount = 0;
      let restoredCount = 0;
      let moveSeq = 0;

      allItemIds.forEach((itemId) => {
        const inv = itemsMap.get(itemId);
        if (!inv) return;
        const prevInfo = prevByItem.get(itemId);
        const nextInfo = nextByItem.get(itemId);
        const prevQty = prevInfo?.qty || 0;
        const nextQty = nextInfo?.qty || 0;
        const delta = nextQty - prevQty;
        if (delta === 0) return;

        const stockBefore = Number(inv.stock) || 0;

        if (delta > 0) {
          const qty = delta;
          const stockAfter = Math.max(0, stockBefore - qty);
          let loggedLote = nextInfo?.lote;
          let loggedExpiry = nextInfo?.expiryDate;

          // Deduct from batches (specific batch first, then FEFO nearest expiry)
          const existingBatches = Array.isArray(inv.batches)
            ? inv.batches.map((b) => ({ ...b })).filter((b) => (Number(b.quantity) || 0) > 0)
            : inv.stock > 0 && (inv.lote || inv.expiryDate)
              ? [
                  {
                    id: `legacy_${inv.id}`,
                    quantity: inv.stock,
                    ...(inv.lote ? { lote: inv.lote } : {}),
                    ...(inv.expiryDate ? { expiryDate: inv.expiryDate } : {}),
                  },
                ]
              : [];

          if (existingBatches.length > 0) {
            let remaining = qty;
            if (nextInfo?.batchId) {
              const targetIdx = existingBatches.findIndex((b) => b.id === nextInfo.batchId);
              if (targetIdx >= 0) {
                const chosen = existingBatches[targetIdx];
                loggedLote = chosen.lote || loggedLote;
                loggedExpiry = chosen.expiryDate || loggedExpiry;
                const take = Math.min(remaining, chosen.quantity);
                existingBatches[targetIdx] = {
                  ...chosen,
                  quantity: chosen.quantity - take,
                };
                remaining -= take;
              }
            }
            existingBatches.sort((a, b) => {
              if (a.expiryDate && b.expiryDate) return a.expiryDate.localeCompare(b.expiryDate);
              if (a.expiryDate) return -1;
              if (b.expiryDate) return 1;
              return 0;
            });
            for (let i = 0; i < existingBatches.length && remaining > 0; i += 1) {
              if (existingBatches[i].quantity <= 0) continue;
              if (!loggedLote && existingBatches[i].lote) loggedLote = existingBatches[i].lote;
              if (!loggedExpiry && existingBatches[i].expiryDate) {
                loggedExpiry = existingBatches[i].expiryDate;
              }
              const take = Math.min(remaining, existingBatches[i].quantity);
              existingBatches[i] = {
                ...existingBatches[i],
                quantity: existingBatches[i].quantity - take,
              };
              remaining -= take;
            }
            const cleaned = existingBatches.filter((b) => b.quantity > 0);
            inv.batches = cleaned.length > 0 ? cleaned : undefined;
            inv.lote = cleaned[0]?.lote;
            inv.expiryDate = cleaned[0]?.expiryDate;
          }

          inv.stock = stockAfter;
          inv.updatedAt = nowIso;
          itemsMap.set(inv.id, inv);

          newMovements.push({
            id: `mov_md19_${Date.now()}_${moveSeq++}`,
            itemId: inv.id,
            itemName: inv.name,
            unit: inv.unit,
            type: 'salida',
            quantity: qty,
            stockBefore,
            stockAfter,
            fecha,
            hora,
            destination: destLabel,
            ...(loggedLote ? { lote: loggedLote } : {}),
            ...(loggedExpiry ? { expiryDate: loggedExpiry } : {}),
            responsible: currentUser?.fullName || currentUser?.email || 'SSO',
            reference: `Atención MD-19 (${payload.recordId})`,
            notes:
              prevQty > 0
                ? `Ajuste por edición de atención médica de ${payload.workerName} (${prevQty} → ${nextQty} ${inv.unit})`
                : `Medicamento/insumo entregado en atención médica de ${payload.workerName} (${fecha})`,
            createdBy: currentUser?.email || currentUser?.uid || 'sso',
            createdAt: nowIso,
          });
          deductedCount += 1;
        } else {
          // delta < 0: restore units back to inventory
          const restoreQty = Math.abs(delta);
          const stockAfter = stockBefore + restoreQty;
          const loggedLote = prevInfo?.lote;
          const loggedExpiry = prevInfo?.expiryDate;

          const hasStructuredBatches = Array.isArray(inv.batches) && inv.batches.length > 0;
          if (hasStructuredBatches || loggedLote || loggedExpiry) {
            const existingBatches = Array.isArray(inv.batches)
              ? inv.batches.map((b) => ({ ...b }))
              : stockBefore > 0 && (inv.lote || inv.expiryDate)
                ? [
                    {
                      id: `legacy_${inv.id}`,
                      quantity: stockBefore,
                      ...(inv.lote ? { lote: inv.lote } : {}),
                      ...(inv.expiryDate ? { expiryDate: inv.expiryDate } : {}),
                    },
                  ]
                : [];
            let matchIdx = -1;
            if (prevInfo?.batchId) {
              matchIdx = existingBatches.findIndex((b) => b.id === prevInfo.batchId);
            }
            if (matchIdx < 0 && (loggedExpiry || loggedLote)) {
              matchIdx = existingBatches.findIndex(
                (b) =>
                  (b.expiryDate || '') === (loggedExpiry || '') &&
                  (b.lote || '') === (loggedLote || '')
              );
            }
            if (matchIdx >= 0) {
              existingBatches[matchIdx] = {
                ...existingBatches[matchIdx],
                quantity: (Number(existingBatches[matchIdx].quantity) || 0) + restoreQty,
              };
            } else {
              existingBatches.push({
                id: `bat_ret_${Date.now()}_${moveSeq}`,
                quantity: restoreQty,
                ...(loggedLote ? { lote: loggedLote } : {}),
                ...(loggedExpiry ? { expiryDate: loggedExpiry } : {}),
              });
            }
            existingBatches.sort((a, b) => {
              if (a.expiryDate && b.expiryDate) return a.expiryDate.localeCompare(b.expiryDate);
              if (a.expiryDate) return -1;
              if (b.expiryDate) return 1;
              return 0;
            });
            inv.batches = existingBatches.filter((b) => (Number(b.quantity) || 0) > 0);
            inv.lote = inv.batches[0]?.lote;
            inv.expiryDate = inv.batches[0]?.expiryDate;
          }

          inv.stock = stockAfter;
          inv.updatedAt = nowIso;
          itemsMap.set(inv.id, inv);

          newMovements.push({
            id: `mov_md19_ret_${Date.now()}_${moveSeq++}`,
            itemId: inv.id,
            itemName: inv.name,
            unit: inv.unit,
            type: 'entrada',
            quantity: restoreQty,
            stockBefore,
            stockAfter,
            fecha,
            hora,
            originOrSupplier: destLabel,
            ...(loggedLote ? { lote: loggedLote } : {}),
            ...(loggedExpiry ? { expiryDate: loggedExpiry } : {}),
            responsible: currentUser?.fullName || currentUser?.email || 'SSO',
            reference: `Ajuste Atención MD-19 (${payload.recordId})`,
            notes: `Devolución automática por edición de atención médica de ${payload.workerName} (${prevQty} → ${nextQty} ${inv.unit})`,
            createdBy: currentUser?.email || currentUser?.uid || 'sso',
            createdAt: nowIso,
          });
          restoredCount += 1;
        }
      });

      if (deductedCount === 0 && restoredCount === 0) return;

      const nextInventoryItems = Array.from(itemsMap.values());
      const nextInventoryMovements = [
        ...newMovements,
        ...inventoryMovementsRef.current,
      ];
      await handleSaveInventory(
        nextInventoryItems,
        nextInventoryMovements,
        inventoryDestinationsRef.current
      );
      const summaryParts: string[] = [];
      if (deductedCount > 0) summaryParts.push(`${deductedCount} descontado(s)`);
      if (restoredCount > 0) summaryParts.push(`${restoredCount} devuelto(s)`);
      logAudit(
        'Atenciones ↔ Inventario',
        'update',
        `Ajuste automático (${summaryParts.join(', ')}) por atención de ${payload.workerName}`
      );
      notify(
        `Inventario actualizado (${summaryParts.join(', ')}) por la atención de ${payload.workerName}.`,
        'success'
      );
    },
    [currentUser, handleSaveInventory, logAudit, notify]
  );

  const handleSyncBotiquinesSection = useCallback(async () => {
    const { sections: syncedPendSections, changed } =
      syncBotiquinesIntoPendSections(
        pendSectionsRef.current,
        botiquinInspectionsRef.current,
        botiquinCatalogRef.current
      );
    if (!changed) {
      notify(
        'La sección Botiquines en Pendientes ya está sincronizada con todas las placas y novedades.',
        'info'
      );
      return;
    }
    await handleSavePendSections(syncedPendSections);
    logAudit(
      'Botiquines',
      'update',
      'Sincronizó sección Botiquines y subsecciones por placa en Pendientes'
    );
    notify(
      'Sección Botiquines y subsecciones por placa sincronizadas en Pendientes.',
      'success'
    );
  }, [handleSavePendSections, logAudit, notify]);

  const handleSaveCompanyAreas = useCallback(
    async (nextCompanies: CompanyAreasItem[]) => {
      const normalized = normalizeCompanyAreasList(nextCompanies);
      setCompanyAreas(normalized);
      saveCompanyAreasToLocal(normalized);

      if (!currentUser || currentUser.role === 'supervisor') return;
      const totalAreasCount = normalized.reduce((s, c) => s + (c.areas?.length || 0), 0);
      logAudit(
        'Empresas y Áreas',
        'update',
        `Actualizó catálogo (${normalized.length} empresas · ${totalAreasCount} áreas operativas)`
      );
      const fb = await import('./services/firebase');
      const res = await fb.commitCloudBatch([
        buildAreasCloudOp(normalized, currentUser.email || currentUser.uid),
      ]);
      if (!res.ok) {
        notify(
          `Guardado localmente. Error al sincronizar Firebase: ${res.error}`,
          'error'
        );
      }
    },
    [currentUser, logAudit, notify]
  );

  const handleSyncVaccineFromMorbidity = useCallback(
    async (payload: {
      workerName: string;
      fecha: string;
      cargo?: string;
      area?: string;
      hep?: boolean;
      tet?: boolean;
      tif?: boolean;
      inf?: boolean;
      vaccineDetails?: Record<string, Md19VaccineDetail>;
    }) => {
      const cleanName = payload.workerName.trim().toUpperCase();
      const fecha = (payload.fecha || '').trim();
      if (!cleanName || !fecha) return;
      if (!payload.hep && !payload.tet && !payload.tif && !payload.inf) return;

      const list = immunizationRef.current;
      const idx = list.findIndex((w) => w.nombre.trim().toUpperCase() === cleanName);
      if (idx < 0) return;

      let target: VaccineWorkerRecord = { ...list[idx] };
      let changed = false;

      const applyVaccineSync = (vacKey: 'hep' | 'tet' | 'tif' | 'inf', enabled?: boolean) => {
        if (!enabled) return;
        const schemeVac: VaccineCatalogItem = vaccineScheme.find((v) => v.key === vacKey) || {
          key: vacKey,
          name: vacKey,
          shortName: vacKey,
          isBuiltIn: true,
          includeInAlerts: vacKey !== 'inf',
          doses: [{ label: '1ra Dosis', offsetAmount: 0, offsetUnit: 'days' }],
        };
        const currentDoses = getWorkerVaccineDoses(target, schemeVac);
        const detail = payload.vaccineDetails?.[vacKey];
        const targetDosisLabel = (detail?.dosisLabel || '').trim();
        let slotIdx = currentDoses.findIndex((v) => v.trim() === fecha);

        if (slotIdx < 0 && targetDosisLabel) {
          const byLabel = schemeVac.doses.findIndex(
            (d) => d.label.trim().toUpperCase() === targetDosisLabel.toUpperCase()
          );
          if (byLabel >= 0) {
            slotIdx = byLabel;
          }
        }
        if (slotIdx < 0) {
          const emptyIdx = currentDoses.findIndex((v) => !v || !v.trim());
          if (emptyIdx >= 0) {
            slotIdx = emptyIdx;
          } else if (vacKey === 'inf') {
            slotIdx = 0;
          }
        }

        if (slotIdx >= 0) {
          if ((currentDoses[slotIdx] || '').trim() !== fecha) {
            const nextDoses = [...currentDoses];
            while (nextDoses.length <= slotIdx) nextDoses.push('');
            nextDoses[slotIdx] = fecha;
            target = setWorkerVaccineDoses(target, vacKey, nextDoses);
            changed = true;
          }

          if (detail && (detail.lote || detail.aplicadoPor || detail.institucion)) {
            const existingDetails = getWorkerVaccineDoseDetails(target, schemeVac);
            const nextDetails = [...existingDetails];
            while (nextDetails.length <= slotIdx) {
              nextDetails.push({ lote: '', aplicadoPor: '', institucion: '' });
            }
            const curDet = nextDetails[slotIdx] || {};
            const mergedDet = {
              lote: (detail.lote || curDet.lote || '').trim(),
              aplicadoPor: (detail.aplicadoPor || curDet.aplicadoPor || '').trim(),
              institucion: (detail.institucion || curDet.institucion || '').trim(),
            };
            if (
              mergedDet.lote !== (curDet.lote || '') ||
              mergedDet.aplicadoPor !== (curDet.aplicadoPor || '') ||
              mergedDet.institucion !== (curDet.institucion || '')
            ) {
              nextDetails[slotIdx] = mergedDet;
              target = setWorkerVaccineDoseDetails(target, vacKey, nextDetails);
              changed = true;
            }
          }
        }
      };

      applyVaccineSync('hep', payload.hep);
      applyVaccineSync('tet', payload.tet);
      applyVaccineSync('tif', payload.tif);
      applyVaccineSync('inf', payload.inf);

      if (!changed) return;

      const nextList = list.map((w, i) => (i === idx ? target : w));
      await handleSaveImmunizationWorkers(nextList);
      logAudit(
        'Inmunizaciones',
        'update',
        `Sincronizó vacuna(s) de ${cleanName} desde Morbilidad MD-19 (${fecha})`
      );
      notify(`Vacuna y detalles de ${cleanName} sincronizados en Inmunizaciones.`, 'info');
    },
    [handleSaveImmunizationWorkers, logAudit, notify, vaccineScheme]
  );

  const handleDeleteWorker = async (workerId: string) => {
    const target = workersRef.current.find((w) => w.workerId === workerId);
    const cleanId = workerId.trim();
    const cleanName = (target?.workerName || '').trim().toUpperCase();

    const historyModules: string[] = [];
    if (
      recordsRef.current.some(
        (r) =>
          (r.workerId || '').trim() === cleanId ||
          (cleanName && (r.workerName || '').trim().toUpperCase() === cleanName)
      )
    ) {
      historyModules.push('Certificados de Alto Riesgo');
    }
    if (
      cleanName &&
      morbidityRef.current.some((r) => (r.nombre || '').trim().toUpperCase() === cleanName)
    ) {
      historyModules.push('Atenciones MD-19');
    }
    if (
      Boolean(target?.immunizationData) ||
      immunizationRef.current.some(
        (w) =>
          (w.cedula || '').trim() === cleanId ||
          (cleanName && (w.nombre || '').trim().toUpperCase() === cleanName)
      )
    ) {
      historyModules.push('Inmunizaciones');
    }
    if (
      priorityWorkersRef.current.some(
        (pw) =>
          (pw.cedula || '').trim() === cleanId ||
          (cleanName && (pw.nombre || '').trim().toUpperCase() === cleanName)
      )
    ) {
      historyModules.push('Grupos Prioritarios');
    }

    if (historyModules.length > 0) {
      notify(
        `No se puede eliminar a ${target?.workerName || workerId} porque posee historial clínico en: ${historyModules.join(', ')}. Márcalo como "Retirado" para conservar su expediente médico.`,
        'error'
      );
      return;
    }

    requestConfirm(
      'Eliminar trabajador',
      `¿Eliminar a ${target?.workerName || workerId} del directorio? (No tiene registros clínicos asociados).`,
      async () => {
        setWorkers((prev) => prev.filter((w) => w.workerId !== workerId));
        logAudit(
          'Directorio Trabajadores',
          'delete',
          `${target?.workerName || workerId} (${workerId})`
        );
        const fb = await import('./services/firebase');
        await fb.deleteDocFromCloud(COLLECTIONS.WORKERS, workerId);
        notify('Trabajador eliminado del directorio.', 'info');
      },
      'Eliminar'
    );
  };

  // Protocols handlers
  const handleSaveTemplates = async (templates: ProtocolTemplates) => {
    setProtocolTemplates(templates);
    safeWriteJson(STORAGE_KEYS.PROTOCOLS, templates);
    logAudit(
      'Protocolos Médicos',
      'update',
      'Actualizó plantillas médicas de Alto Riesgo (Eléctrico, Alturas, Confinados)'
    );
    try {
      const fb = await import('./services/firebase');
      const res = await fb.saveDocToCloud(COLLECTIONS.CONFIG, PROTOCOLS_DOC_ID, {
        ...templates,
        updatedAt: new Date().toISOString(),
      });
      if (!res.ok) {
        notify(
          `Guardado en este dispositivo, pero no se pudo sincronizar en la nube (${res.error}).`,
          'info'
        );
      }
    } catch {
      // localStorage already saved
    }
  };

  const handleRestoreDefaultTemplates = async () => {
    requestConfirm(
      'Restaurar lista base',
      '¿Restaurar la lista original de evaluaciones médicas por defecto?',
      async () => {
        await handleSaveTemplates(DEFAULT_TEMPLATES);
        notify('Lista base de evaluaciones médicas restaurada.', 'info');
      },
      'Restaurar'
    );
  };

  // Certificate CRUD
  const nextRegNumber = useMemo(() => {
    const y = new Date().getFullYear();
    let max = 0;
    records.forEach((r) => {
      const m = String(r.regNumber || '').match(/(\d+)$/);
      if (m && parseInt(m[1], 10) > max) max = parseInt(m[1], 10);
    });
    const prefix = branding.codes.certPrefix || DEFAULT_BRAND_CODES.certPrefix;
    return `${prefix}${y}-${String(max + 1).padStart(3, '0')}`;
  }, [records, branding.codes.certPrefix]);

  const publishPublicCertMirror = useCallback(async (cert: CertificateRecord) => {
    try {
      const [{ buildPublicCertKey }, fb] = await Promise.all([
        import('./utils/qrCodeHelper'),
        import('./services/firebase'),
      ]);
      const publicKey = buildPublicCertKey(cert);
      if (!publicKey) return;
      await fb.saveDocToCloud(
        COLLECTIONS.PUBLIC_CERTS,
        publicKey,
        fb.sanitizeForFirestore(cert as unknown as Record<string, unknown>)
      );
    } catch {
      // Non-blocking mirror sync
    }
  }, []);

  const downloadPdfAsync = useCallback(
    async (cert: CertificateRecord) => {
      if (currentUser && currentUser.role !== 'supervisor') {
        void publishPublicCertMirror(cert);
      }
      const { generateCertificatePdf } = await import('./utils/pdfGenerators');
      await generateCertificatePdf(cert);
      notify(`PDF ${cert.regNumber} descargado.`, 'success');
    },
    [notify, currentUser, publishPublicCertMirror]
  );

  useEffect(() => {
    if (!previewCert || !currentUser || currentUser.role === 'supervisor') return;
    void publishPublicCertMirror(previewCert);
  }, [previewCert, currentUser, publishPublicCertMirror]);

  useEffect(() => {
    if (!currentUser || currentUser.role === 'supervisor' || records.length === 0) return;
    const syncFlagKey = 'sdso_public_certs_synced_v1';
    try {
      if (window.localStorage.getItem(syncFlagKey) === 'done') return;
    } catch {
      return;
    }
    let cancelled = false;
    const runOneTimeSync = async () => {
      try {
        const [{ buildPublicCertKey }, fb] = await Promise.all([
          import('./utils/qrCodeHelper'),
          import('./services/firebase'),
        ]);
        if (cancelled) return;
        const ops = records
          .slice(0, 100)
          .map((cert) => {
            const key = buildPublicCertKey(cert);
            if (!key) return null;
            return {
              type: 'set' as const,
              colName: COLLECTIONS.PUBLIC_CERTS,
              docId: key,
              data: cert as unknown as Record<string, unknown>,
            };
          })
          .filter((op): op is NonNullable<typeof op> => Boolean(op));
        if (ops.length === 0) return;
        const res = await fb.commitCloudBatch(ops);
        if (res.ok && !cancelled) {
          try {
            window.localStorage.setItem(syncFlagKey, 'done');
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // non-blocking
      }
    };
    void runOneTimeSync();
    return () => {
      cancelled = true;
    };
  }, [currentUser, records]);

  // One-time backfill of public botiquines QR mirrors so already-registered kits work without login
  useEffect(() => {
    if (
      !currentUser ||
      currentUser.role === 'supervisor' ||
      (botiquinInspections.length === 0 && botiquinCatalog.length === 0)
    ) {
      return;
    }
    const syncFlagKey = 'sdso_public_botiquines_synced_v1';
    try {
      if (window.localStorage.getItem(syncFlagKey) === 'done') return;
    } catch {
      return;
    }
    let cancelled = false;
    const runBotiquinesSync = async () => {
      try {
        const [{ buildPublicBotiquinMirrors }, fb] = await Promise.all([
          import('./utils/qrCodeHelper'),
          import('./services/firebase'),
        ]);
        if (cancelled) return;
        const mirrors = buildPublicBotiquinMirrors(
          botiquinInspections,
          botiquinCatalog
        );
        if (mirrors.length === 0) return;
        const ops = mirrors.slice(0, 150).map((mirror) => ({
          type: 'set' as const,
          colName: COLLECTIONS.PUBLIC_BOTIQUINES,
          docId: mirror.qrKey,
          data: mirror as unknown as Record<string, unknown>,
        }));
        const res = await fb.commitCloudBatch(ops);
        if (res.ok && !cancelled) {
          try {
            window.localStorage.setItem(syncFlagKey, 'done');
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // non-blocking
      }
    };
    void runBotiquinesSync();
    return () => {
      cancelled = true;
    };
  }, [currentUser, botiquinInspections, botiquinCatalog]);

  const handleSaveCertificate = async (
    cert: CertificateRecord,
    downloadPdf: boolean
  ) => {
    setRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === cert.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = cert;
        return next;
      }
      return [cert, ...prev];
    });

    const certPeso = parseMetricNumber(cert.vitals?.weight);
    const certTalla = normalizeHeightToCm(cert.vitals?.height);
    const certCintura = normalizeWaistToCm(cert.vitals?.waist);
    await handleUpsertWorker(
      {
        workerName: cert.workerName,
        workerId: cert.workerId,
        workerAge: cert.workerAge,
        workerRole: cert.workerRole,
        workerMedications: cert.workerMedications,
        ...(certPeso !== null ? { peso: certPeso } : {}),
        ...(certTalla !== null ? { talla: certTalla } : {}),
        ...(certCintura !== null ? { cintura: certCintura } : {}),
        updatedAt: new Date().toISOString(),
      },
      true,
      'certificate',
      null,
      certPeso !== null || certTalla !== null || certCintura !== null
        ? {
            source: 'certificados',
            sourceId: cert.id,
            fecha: cert.issueDate,
          }
        : undefined
    );

    const fb = await import('./services/firebase');
    const cloudRes = await fb.saveDocToCloud(
      COLLECTIONS.CERTIFICATES,
      cert.id,
      cert as unknown as Record<string, unknown>
    );
    if (cloudRes.ok) {
      setCloudStatus({ online: true, label: 'Conectado: aptos-medicos' });
      void publishPublicCertMirror(cert);
    }

    const isExistingCert = recordsRef.current.some((r) => r.id === cert.id);
    logAudit(
      'Certificados Alto Riesgo',
      isExistingCert ? 'update' : 'create',
      `${cert.regNumber} · ${cert.workerName} (${cert.aptitude})`
    );
    notify(`Certificado ${cert.regNumber} guardado.`, 'success');
    if (downloadPdf) {
      const { generateCertificatePdf } = await import('./utils/pdfGenerators');
      await generateCertificatePdf(cert);
    }

    setEditingCert(null);
    setPrefillWorker(null);
    const targetTab = certReturnTab;
    setCertReturnTab('dashboard');
    setActiveTab(targetTab);
  };

  const handleEditCertificateFrom = (
    cert: CertificateRecord,
    returnTo: AppTab = 'dashboard'
  ) => {
    if (currentUser?.role === 'supervisor') {
      notify('Tu usuario tiene permisos de Solo Consulta.', 'info');
      return;
    }
    setCertReturnTab(returnTo);
    setEditingCert(cert);
    setPrefillWorker(null);
    setActiveTab('certificate-form');
  };

  const handleDeleteCertificate = (id: string) => {
    if (currentUser?.role === 'supervisor') return;
    const targetCert = recordsRef.current.find((r) => r.id === id);
    requestConfirm(
      'Eliminar certificado',
      '¿Eliminar este certificado permanentemente de la base de datos?',
      async () => {
        setRecords((prev) => prev.filter((r) => r.id !== id));
        setEditingCert((prev) => (prev?.id === id ? null : prev));
        setPreviewCert((prev) => (prev?.id === id ? null : prev));
        logAudit(
          'Certificados Alto Riesgo',
          'delete',
          targetCert
            ? `${targetCert.regNumber} · ${targetCert.workerName}`
            : `Certificado ${id}`
        );
        const fb = await import('./services/firebase');
        await fb.deleteDocFromCloud(COLLECTIONS.CERTIFICATES, id);
        if (targetCert) {
          const { buildPublicCertKey } = await import('./utils/qrCodeHelper');
          const publicKey = buildPublicCertKey(targetCert);
          if (publicKey) {
            await fb.deleteDocFromCloud(COLLECTIONS.PUBLIC_CERTS, publicKey);
          }
        }
        notify('Certificado eliminado.', 'info');
      },
      'Eliminar'
    );
  };

  const handleClearAllCertificates = () => {
    if (currentUser?.role !== 'admin') {
      notify('Solo el Administrador puede vaciar la base de datos.', 'error');
      return;
    }
    requestConfirm(
      'Vaciar registros',
      '¿Vaciar TODOS los certificados de la base de datos local y Firebase?',
      async () => {
        const ids = records.map((r) => r.id);
        setRecords([]);
        logAudit(
          'Certificados Alto Riesgo',
          'delete',
          `Vació todos los certificados (${ids.length} registros eliminados)`
        );
        const fb = await import('./services/firebase');
        const { buildPublicCertKey } = await import('./utils/qrCodeHelper');
        for (const r of records) {
          await fb.deleteDocFromCloud(COLLECTIONS.CERTIFICATES, r.id);
          const publicKey = buildPublicCertKey(r);
          if (publicKey) {
            await fb.deleteDocFromCloud(COLLECTIONS.PUBLIC_CERTS, publicKey);
          }
        }
        notify('Base de datos vaciada.', 'success');
      },
      'Vaciar Todo'
    );
  };

  const handleClearWorkersDirectory = () => {
    if (currentUser?.role !== 'admin') {
      notify('Solo el Administrador puede vaciar el Directorio de Trabajadores.', 'error');
      return;
    }
    const currentWorkers = workersRef.current;
    const workerCount = currentWorkers.length;
    const linkedEmoCount = currentWorkers.reduce(
      (sum, w) => sum + (Array.isArray(w.emoRecords) ? w.emoRecords.length : 0),
      0
    );

    requestConfirm(
      'Vaciar Directorio de Trabajadores',
      `¿Eliminar TODOS los registros del Directorio de Trabajadores (${workerCount} trabajadores y ${linkedEmoCount} EMO DM-18 vinculados en sus fichas) tanto en este navegador como en Firebase? Se recomienda descargar un Respaldo Integral JSON antes de continuar. Los demás módulos permanecerán intactos.`,
      async () => {
        const docIds = new Set<string>();
        currentWorkers.forEach((w) => {
          const docId = (w as WorkerProfile & { id?: string }).id;
          if (docId && docId.trim()) docIds.add(docId.trim());
          if (w.workerId && w.workerId.trim()) docIds.add(w.workerId.trim());
        });

        const fb = await import('./services/firebase');
        const deleteOps = Array.from(docIds).map((docId) => ({
          type: 'delete' as const,
          colName: COLLECTIONS.WORKERS,
          docId,
        }));

        if (deleteOps.length > 0) {
          const res = await fb.commitCloudBatch(deleteOps);
          if (!res.ok) {
            notify(
              `No se pudo vaciar el Directorio en Firebase: ${res.error}`,
              'error'
            );
            return;
          }
        }

        workersCloudSeenRef.current = true;
        setWorkers([]);
        setSelectedHistoryWorkerId(null);
        safeWriteJson(STORAGE_KEYS.WORKERS, []);
        logAudit(
          'Directorio de Trabajadores',
          'delete',
          `Vació el Directorio de Trabajadores (${workerCount} trabajadores, ${linkedEmoCount} EMO DM-18 vinculados)`
        );
        notify(
          `Directorio de Trabajadores vaciado (${workerCount} registros eliminados).`,
          'success'
        );
      },
      'Sí, vaciar Directorio'
    );
  };

  const handleClearWorkersAndImmunizations = () => {
    if (currentUser?.role !== 'admin') {
      notify('Solo el Administrador puede vaciar estos módulos.', 'error');
      return;
    }
    const currentWorkers = workersRef.current;
    const workerCount = currentWorkers.length;
    const linkedEmoCount = currentWorkers.reduce(
      (sum, w) => sum + (Array.isArray(w.emoRecords) ? w.emoRecords.length : 0),
      0
    );
    const immCount = immunizationRef.current.length;

    requestConfirm(
      'Vaciar Directorio e Inmunizaciones',
      `¿Eliminar TODOS los registros de Directorio de Trabajadores (${workerCount} trab. y ${linkedEmoCount} EMO DM-18 vinculados) e Inmunizaciones (${immCount} trab.) tanto en este navegador como en Firebase? Se conservará el catálogo de vacunas y todos los demás módulos. Te recomendamos descargar primero un Respaldo Integral JSON.`,
      async () => {
        const docIds = new Set<string>();
        currentWorkers.forEach((w) => {
          const docId = (w as WorkerProfile & { id?: string }).id;
          if (docId && docId.trim()) docIds.add(docId.trim());
          if (w.workerId && w.workerId.trim()) docIds.add(w.workerId.trim());
        });

        const fb = await import('./services/firebase');
        const workerDeleteOps = Array.from(docIds).map((docId) => ({
          type: 'delete' as const,
          colName: COLLECTIONS.WORKERS,
          docId,
        }));

        const immOps = buildImmunizationSchemeMetaOps(
          vaccineSchemeRef.current,
          immChunkCountRef.current,
          currentUser.email || currentUser.uid
        );

        const allOps = [...workerDeleteOps, ...immOps];
        if (allOps.length > 0) {
          const res = await fb.commitCloudBatch(allOps);
          if (!res.ok) {
            notify(
              `No se pudo vaciar la base de datos en Firebase: ${res.error}`,
              'error'
            );
            return;
          }
        }

        workersCloudSeenRef.current = true;
        immMigratedRef.current = true;
        immEmbeddedModeRef.current = true;
        immChunkCountRef.current = 0;

        setWorkers([]);
        setSelectedHistoryWorkerId(null);
        safeWriteJson(STORAGE_KEYS.WORKERS, []);

        setImmunizationWorkers([]);
        saveImmunizationsToLocal([]);
        try {
          localStorage.removeItem('pecs_ssa_dm16_template_b64_v2');
          localStorage.removeItem('pecs_ssa_dm16_template_meta_v2');
        } catch {
          // ignore
        }

        logAudit(
          'Directorio e Inmunizaciones',
          'delete',
          `Vació Directorio (${workerCount} trab., ${linkedEmoCount} EMO DM-18 vinculados) e Inmunizaciones (${immCount} trab.)`
        );
        notify(
          `Directorio de Trabajadores (${workerCount}) e Inmunizaciones (${immCount}) vaciados en local y Firebase.`,
          'success'
        );
      },
      'Sí, vaciar ambos'
    );
  };

  const canEdit = currentUser?.role !== 'supervisor';
  const isAdmin = currentUser?.role === 'admin';

  const openNewCertificate = (
    worker: WorkerProfile | null = null,
    returnTo: AppTab = 'dashboard'
  ) => {
    if (!canEdit) {
      notify('Tu usuario tiene permisos de Solo Consulta.', 'info');
      return;
    }
    setCertReturnTab(returnTo);
    setEditingCert(null);
    setPrefillWorker(worker);
    setActiveTab('certificate-form');
    setMobileMenuOpen(false);
  };

  const handleStartEditNavLabels = () => {
    if (!isAdmin) return;
    setDraftNavLabels({ ...navLabels });
    setIsEditingNavLabels(true);
  };

  const handleSaveNavLabels = async (overrideLabels?: Record<AppTab, string>) => {
    if (!isAdmin) return;
    const src = overrideLabels || draftNavLabels;
    const cleaned: Record<AppTab, string> = {
      dashboard: src.dashboard.trim() || DEFAULT_NAV_LABELS.dashboard,
      'total-stats':
        src['total-stats'].trim() ||
        DEFAULT_NAV_LABELS['total-stats'],
      'certificate-form':
        src['certificate-form'].trim() ||
        DEFAULT_NAV_LABELS['certificate-form'],
      morbidity: src.morbidity.trim() || DEFAULT_NAV_LABELS.morbidity,
      immunizations:
        src.immunizations.trim() || DEFAULT_NAV_LABELS.immunizations,
      'priority-groups':
        src['priority-groups'].trim() ||
        DEFAULT_NAV_LABELS['priority-groups'],
      'pending-tasks':
        src['pending-tasks'].trim() ||
        DEFAULT_NAV_LABELS['pending-tasks'],
      inspections:
        src.inspections?.trim() || DEFAULT_NAV_LABELS.inspections,
      botiquines:
        src.botiquines.trim() || DEFAULT_NAV_LABELS.botiquines,
      inventory:
        src.inventory.trim() || DEFAULT_NAV_LABELS.inventory,
      workers: src.workers.trim() || DEFAULT_NAV_LABELS.workers,
      'clinical-history':
        src['clinical-history'].trim() ||
        DEFAULT_NAV_LABELS['clinical-history'],
      'operational-areas':
        src['operational-areas'].trim() ||
        DEFAULT_NAV_LABELS['operational-areas'],
      records: src.records.trim() || DEFAULT_NAV_LABELS.records,
      users: src.users.trim() || DEFAULT_NAV_LABELS.users,
    };
    setNavLabels(cleaned);
    setDraftNavLabels(cleaned);
    setIsEditingNavLabels(false);

    const fb = await import('./services/firebase');
    await fb.patchDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
      ...cleaned,
      updatedAt: new Date().toISOString(),
    });
    logAudit(
      'Menú y Navegación',
      'update',
      'Actualizó etiquetas personalizadas del menú lateral'
    );
    if (!overrideLabels) {
      notify('Etiquetas del menú izquierdo actualizadas.', 'success');
    }
  };

  const handleResetNavLabels = async () => {
    if (!isAdmin) return;
    const restored = { ...DEFAULT_NAV_LABELS };
    setNavLabels(restored);
    setDraftNavLabels(restored);
    setIsEditingNavLabels(false);

    const fb = await import('./services/firebase');
    await fb.patchDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
      ...restored,
      updatedAt: new Date().toISOString(),
    });
    logAudit(
      'Menú y Navegación',
      'update',
      'Restauró etiquetas originales del menú lateral'
    );
    notify('Etiquetas originales del menú restauradas.', 'info');
  };

  const handleSaveProjectTitles = useCallback(
    async (nextTitles: Record<string, string>) => {
      if (!isAdmin) return;
      const merged: Record<string, string> = { ...DEFAULT_PROJECT_TITLES };
      Object.entries(nextTitles).forEach(([k, v]) => {
        if (typeof v === 'string') merged[k] = v;
      });
      const changedCount = Object.keys(merged).filter(
        (k) => merged[k] !== projectTitles[k]
      ).length;
      setProjectTitles(merged);
      safeWriteJson(STORAGE_KEYS.PROJECT_TITLES, merged);
      const fb = await import('./services/firebase');
      await fb.saveDocToCloud(COLLECTIONS.CONFIG, TITLES_DOC_ID, {
        ...merged,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.email || currentUser?.uid || 'admin',
      });
      logAudit(
        'Títulos y Subtítulos',
        'update',
        `Actualizó ${changedCount || Object.keys(merged).length} título(s)/subtítulo(s) del proyecto`
      );
      notify('Títulos y subtítulos actualizados.', 'success');
    },
    [isAdmin, currentUser, logAudit, notify, projectTitles]
  );

  const handleResetProjectTitles = useCallback(async () => {
    if (!isAdmin) return;
    const restored = { ...DEFAULT_PROJECT_TITLES };
    setProjectTitles(restored);
    safeWriteJson(STORAGE_KEYS.PROJECT_TITLES, restored);
    const fb = await import('./services/firebase');
    await fb.saveDocToCloud(COLLECTIONS.CONFIG, TITLES_DOC_ID, {
      ...restored,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.email || currentUser?.uid || 'admin',
    });
    logAudit(
      'Títulos y Subtítulos',
      'update',
      'Restauró todos los títulos y subtítulos a sus valores originales'
    );
    notify('Títulos y subtítulos originales restaurados.', 'info');
  }, [isAdmin, currentUser, logAudit, notify]);

  const handleSaveBranding = useCallback(
    async (nextBrand: BrandConfig, syncTitles = true) => {
      if (!isAdmin) return;
      const stamped = saveBrandConfigLocal({
        ...normalizeBrandConfig(nextBrand),
        updatedAt: new Date().toISOString(),
      });
      setBranding(stamped);
      const fb = await import('./services/firebase');
      const res = await fb.patchDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
        branding: fb.sanitizeForFirestore(stamped),
        updatedAt: stamped.updatedAt,
      });
      if (!res.ok) {
        notify(
          `Configuración guardada localmente, pero no se pudo sincronizar en la nube: ${res.error || 'error'}.`,
          'error'
        );
      }
      if (syncTitles) {
        const syncedTitles = buildSyncedTitleOverrides(stamped, projectTitles);
        await handleSaveProjectTitles(syncedTitles);
      }
      logAudit(
        'Empresa y Códigos',
        'update',
        `Actualizó marca (${stamped.companyName}), logo (${stamped.logoMode}) y códigos documentales (prefijo ${stamped.documentPrefix})`
      );
      notify(
        'Configuración de empresa, logotipo y códigos guardada y sincronizada.',
        'success'
      );
    },
    [isAdmin, projectTitles, handleSaveProjectTitles, logAudit, notify]
  );

  const handleResetBranding = useCallback(
    async (syncTitles = true) => {
      if (!isAdmin) return;
      const restored = saveBrandConfigLocal({
        ...DEFAULT_BRAND_CONFIG,
        codes: { ...DEFAULT_BRAND_CODES },
        updatedAt: new Date().toISOString(),
      });
      setBranding(restored);
      const fb = await import('./services/firebase');
      await fb.patchDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
        branding: fb.sanitizeForFirestore(restored),
        updatedAt: restored.updatedAt,
      });
      if (syncTitles) {
        const syncedTitles = buildSyncedTitleOverrides(restored, projectTitles);
        await handleSaveProjectTitles(syncedTitles);
      }
      logAudit(
        'Empresa y Códigos',
        'update',
        'Restauró configuración original de empresa, logotipo y códigos documentales'
      );
      notify(
        'Empresa, logotipo y códigos restaurados a sus valores originales.',
        'info'
      );
    },
    [isAdmin, projectTitles, handleSaveProjectTitles, logAudit, notify]
  );

  const handleRestoreFullBackup = useCallback(
    async (payload: FullSystemBackupPayload) => {
      if (!currentUser || currentUser.role === 'supervisor') {
        notify('No tienes permisos para restaurar respaldos.', 'error');
        return;
      }
      const d = payload.data;
      const userEmail = currentUser.email || currentUser.uid;
      const fb = await import('./services/firebase');

      if (Array.isArray(d.workers) || Array.isArray(d.immunizationWorkers)) {
        const baseWorkers = Array.isArray(d.workers) ? d.workers : workersRef.current;
        const normImm = Array.isArray(d.immunizationWorkers)
          ? d.immunizationWorkers.map((w, i) => normalizeVaccineWorker(w, i))
          : null;
        const scheme =
          Array.isArray(d.vaccineScheme) && d.vaccineScheme.length > 0
            ? d.vaccineScheme
            : vaccineSchemeRef.current;

        if (normImm) {
          const { nextProfiles, derivedImmWorkers } = syncImmunizationsIntoWorkerProfiles(
            normImm,
            baseWorkers,
            { pruneMissing: Array.isArray(d.workers) }
          );
          setWorkers(nextProfiles);
          safeWriteJson(STORAGE_KEYS.WORKERS, nextProfiles);
          setImmunizationWorkers(derivedImmWorkers);
          saveImmunizationsToLocal(derivedImmWorkers);
          setVaccineScheme(scheme);
          saveVaccineSchemeToLocal(scheme);
          immEmbeddedModeRef.current = true;
          const workerOps = nextProfiles.map((w) => ({
            type: 'set' as const,
            colName: COLLECTIONS.WORKERS,
            docId: w.workerId,
            data: w as unknown as Record<string, unknown>,
          }));
          const metaOps = buildImmunizationSchemeMetaOps(
            scheme,
            immChunkCountRef.current,
            userEmail
          );
          immChunkCountRef.current = 0;
          await fb.commitCloudBatch([...workerOps, ...metaOps]);
        } else {
          setWorkers(baseWorkers);
          safeWriteJson(STORAGE_KEYS.WORKERS, baseWorkers);
          const derivedImm = deriveImmunizationWorkersFromProfiles(baseWorkers);
          if (derivedImm.length > 0 || immEmbeddedModeRef.current) {
            setImmunizationWorkers(derivedImm);
            saveImmunizationsToLocal(derivedImm);
          }
          await fb.commitCloudBatch(
            baseWorkers.map((w) => ({
              type: 'set' as const,
              colName: COLLECTIONS.WORKERS,
              docId: w.workerId,
              data: w as unknown as Record<string, unknown>,
            }))
          );
        }
      }

      if (Array.isArray(d.records)) {
        setRecords(d.records);
        safeWriteJson(STORAGE_KEYS.RECORDS, d.records);
        await fb.commitCloudBatch(
          d.records.map((cert) => ({
            type: 'set' as const,
            colName: COLLECTIONS.CERTIFICATES,
            docId: cert.id,
            data: cert as unknown as Record<string, unknown>,
          }))
        );
      }

      if (Array.isArray(d.morbidityRecords)) {
        const normMorb = d.morbidityRecords.map((r, i) => normalizeMd19Record(r, i));
        await handleSaveMorbidityRecords(normMorb, true);
      }

      if (Array.isArray(d.priorityWorkers)) {
        const normPg = d.priorityWorkers.map((w, i) =>
          normalizePriorityWorker(w, i)
        );
        await handleSavePriorityData(
          normPg,
          Array.isArray(d.priorityGroupsCatalog)
            ? d.priorityGroupsCatalog
            : undefined,
          Array.isArray(d.diagnosisCatalog) ? d.diagnosisCatalog : undefined
        );
      }

      if (Array.isArray(d.pendSections)) {
        const normSecs = d.pendSections.map((s, i) => normalizePendSection(s, i));
        await handleSavePendSections(normSecs);
      }

      if (Array.isArray(d.pendQuickNotes)) {
        const normNotes = d.pendQuickNotes.map((n, i) =>
          normalizePendQuickNote(n, i)
        );
        await handleSavePendNotes(normNotes);
      }

      if (Array.isArray(d.botiquinInspections)) {
        const normBot = d.botiquinInspections.map((b, i) =>
          normalizeBotiquinInspection(b, i)
        );
        await handleSaveBotiquines(
          normBot,
          Array.isArray(d.botiquinLocations)
            ? d.botiquinLocations
            : botiquinLocationsRef.current,
          Array.isArray(d.botiquinResponsables)
            ? d.botiquinResponsables
            : botiquinResponsablesRef.current,
          Array.isArray(d.botiquinCatalog)
            ? normalizeBotiquinCatalogList(d.botiquinCatalog)
            : botiquinCatalogRef.current
        );
      }

      if (Array.isArray(d.inventoryItems)) {
        await handleSaveInventory(
          d.inventoryItems,
          Array.isArray(d.inventoryMovements) ? d.inventoryMovements : [],
          Array.isArray(d.inventoryDestinations)
            ? d.inventoryDestinations
            : inventoryDestinationsRef.current
        );
      }

      if (Array.isArray(d.companyAreas)) {
        await handleSaveCompanyAreas(d.companyAreas);
      }

      if (d.dm18StandaloneRows && typeof d.dm18StandaloneRows === 'object') {
        const nextActivos = Array.isArray(d.dm18StandaloneRows.activos)
          ? d.dm18StandaloneRows.activos
          : [];
        const nextRetirados = Array.isArray(d.dm18StandaloneRows.retirados)
          ? d.dm18StandaloneRows.retirados
          : [];
        saveStandaloneDm18Rows(nextActivos, nextRetirados);
        window.dispatchEvent(new Event('pecs:dm18-standalone-restored'));
      }

      if (Array.isArray(d.teamUsers)) {
        const normTeam = normalizeTeamMembersList(d.teamUsers);
        setTeamUsers(normTeam);
        saveTeamUsersToLocal(normTeam);
        await fb.commitCloudBatch([buildTeamUsersCloudOp(normTeam, userEmail)]);
      }

      if (d.protocolTemplates) {
        setProtocolTemplates(d.protocolTemplates);
        safeWriteJson(STORAGE_KEYS.PROTOCOLS, d.protocolTemplates);
        await fb.saveDocToCloud(COLLECTIONS.CONFIG, PROTOCOLS_DOC_ID, {
          ...d.protocolTemplates,
          updatedAt: new Date().toISOString(),
          updatedBy: userEmail,
        });
      }

      if (d.projectTitles && typeof d.projectTitles === 'object' && isAdmin) {
        const mergedTitles: Record<string, string> = { ...DEFAULT_PROJECT_TITLES };
        Object.entries(d.projectTitles).forEach(([k, v]) => {
          if (typeof v === 'string') mergedTitles[k] = v;
        });
        setProjectTitles(mergedTitles);
        safeWriteJson(STORAGE_KEYS.PROJECT_TITLES, mergedTitles);
        await fb.saveDocToCloud(COLLECTIONS.CONFIG, TITLES_DOC_ID, {
          ...mergedTitles,
          updatedAt: new Date().toISOString(),
          updatedBy: userEmail,
        });
      }

      if (d.navLabels && typeof d.navLabels === 'object' && isAdmin) {
        const src = d.navLabels as Partial<Record<AppTab, string>>;
        const mergedLabels: Record<AppTab, string> = {
          dashboard: src.dashboard?.trim() || DEFAULT_NAV_LABELS.dashboard,
          'total-stats': src['total-stats']?.trim() || DEFAULT_NAV_LABELS['total-stats'],
          'certificate-form':
            src['certificate-form']?.trim() || DEFAULT_NAV_LABELS['certificate-form'],
          morbidity: src.morbidity?.trim() || DEFAULT_NAV_LABELS.morbidity,
          immunizations: src.immunizations?.trim() || DEFAULT_NAV_LABELS.immunizations,
          'priority-groups':
            src['priority-groups']?.trim() || DEFAULT_NAV_LABELS['priority-groups'],
          'pending-tasks':
            src['pending-tasks']?.trim() || DEFAULT_NAV_LABELS['pending-tasks'],
          inspections: src.inspections?.trim() || DEFAULT_NAV_LABELS.inspections,
          botiquines: src.botiquines?.trim() || DEFAULT_NAV_LABELS.botiquines,
          inventory: src.inventory?.trim() || DEFAULT_NAV_LABELS.inventory,
          workers: src.workers?.trim() || DEFAULT_NAV_LABELS.workers,
          'clinical-history':
            src['clinical-history']?.trim() || DEFAULT_NAV_LABELS['clinical-history'],
          'operational-areas':
            src['operational-areas']?.trim() || DEFAULT_NAV_LABELS['operational-areas'],
          records: src.records?.trim() || DEFAULT_NAV_LABELS.records,
          users: src.users?.trim() || DEFAULT_NAV_LABELS.users,
        };
        setNavLabels(mergedLabels);
        setDraftNavLabels(mergedLabels);
        safeWriteJson(STORAGE_KEYS.NAV_LABELS, mergedLabels);
        await fb.patchDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
          ...mergedLabels,
          updatedAt: new Date().toISOString(),
        });
      }

      if (d.branding && typeof d.branding === 'object' && isAdmin) {
        const restoredBrand = saveBrandConfigLocal({
          ...normalizeBrandConfig(d.branding),
          updatedAt: new Date().toISOString(),
        });
        setBranding(restoredBrand);
        await fb.patchDocToCloud(COLLECTIONS.CONFIG, NAV_LABELS_DOC_ID, {
          branding: fb.sanitizeForFirestore(restoredBrand),
          updatedAt: restoredBrand.updatedAt,
        });
      }

      if (Array.isArray(d.navOrder)) {
        const normalizedOrder = normalizeNavOrder(d.navOrder);
        setNavOrder(normalizedOrder);
        safeWriteJson(STORAGE_KEYS.NAV_ORDER, normalizedOrder);
      }

      if (d.fieldPhraseHistory && typeof d.fieldPhraseHistory === 'object') {
        saveFieldHistory(d.fieldPhraseHistory);
      }

      if (Array.isArray(d.auditLog) && d.auditLog.length > 0) {
        const mergedAudit = mergeAuditLogs(loadAuditLog(), d.auditLog);
        setAuditLog(mergedAudit);
      }

      const dm18ExtraCount =
        (d.dm18StandaloneRows?.activos?.length || 0) +
        (d.dm18StandaloneRows?.retirados?.length || 0);
      const restoredModules = [
        Array.isArray(d.workers) ? `${d.workers.length} trab.` : null,
        dm18ExtraCount > 0 ? `${dm18ExtraCount} DM-18 indep.` : null,
        Array.isArray(d.records) ? `${d.records.length} cert.` : null,
        Array.isArray(d.morbidityRecords) ? `${d.morbidityRecords.length} MD-19` : null,
        Array.isArray(d.botiquinInspections) ? `${d.botiquinInspections.length} insp. bot.` : null,
        Array.isArray(d.inventoryItems) ? `${d.inventoryItems.length} insumos` : null,
        Array.isArray(d.companyAreas) ? `${d.companyAreas.length} empresas` : null,
        d.projectTitles && isAdmin ? 'títulos' : null,
        d.branding && isAdmin ? 'empresa/logo/códigos' : null,
        d.navLabels && isAdmin ? 'menú' : null,
        d.fieldPhraseHistory ? 'frases auto.' : null,
      ].filter(Boolean);

      logAudit(
        'Respaldo Integral',
        'restore',
        `Copia v${payload.schemaVersion} restaurada (exportada por ${payload.exportedBy || 'Usuario'}): ${restoredModules.join(', ')}`
      );
      setSystemToolsOpen(false);
      notify('Respaldo integral restaurado y sincronizado correctamente.', 'success');
    },
    [
      currentUser,
      isAdmin,
      handleSaveBotiquines,
      handleSaveCompanyAreas,
      handleSaveImmunizationWorkers,
      handleSaveInventory,
      handleSaveMorbidityRecords,
      handleSavePendNotes,
      handleSavePendSections,
      handleSavePriorityData,
      logAudit,
      notify,
    ]
  );

  const [dismissedRemindersVersion, setDismissedRemindersVersion] = useState(0);

  useEffect(() => {
    const refresh = () => setDismissedRemindersVersion((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === DISMISSED_REMINDERS_STORAGE_KEY) refresh();
    };
    window.addEventListener(DISMISSED_REMINDERS_EVENT, refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DISMISSED_REMINDERS_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const pendingAlertsBadgeCount = useMemo(() => {
    const retiredLookup = buildRetiredPersonnelLookup(
      workers,
      priorityWorkers,
      immunizationWorkers
    );
    const clinical = buildClinicalReminders(
      priorityWorkers,
      immunizationWorkers,
      30,
      workers,
      botiquinInspections,
      inventoryItems,
      vaccineScheme
    );
    const now = new Date();
    let manualUrgent = 0;
    pendSections.forEach((sec) => {
      sec.subsections.forEach((sub) => {
        sub.activities.forEach((act) => {
          if (act.progress >= 100 || !act.dueDate) return;
          if (retiredLookup.isActivityForRetiredPersonnel(act)) return;
          const due = new Date(act.dueDate);
          if (!Number.isNaN(due.getTime()) && (due.getTime() - now.getTime()) / 3600000 <= 24) {
            manualUrgent += 1;
          }
        });
      });
    });
    return clinical.overdueCount + clinical.upcomingCount + manualUrgent;
  }, [
    priorityWorkers,
    immunizationWorkers,
    pendSections,
    workers,
    botiquinInspections,
    inventoryItems,
    vaccineScheme,
    dismissedRemindersVersion,
  ]);

  const baseNavItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
    badge?: number;
  }> = [
    {
      id: 'dashboard',
      label: navLabels.dashboard,
      icon: LayoutDashboard,
      visible: true,
    },
    {
      id: 'total-stats',
      label: navLabels['total-stats'],
      icon: BarChart3,
      visible: true,
    },
    {
      id: 'certificate-form',
      label: navLabels['certificate-form'],
      icon: FilePlus2,
      visible: canEdit,
    },
    {
      id: 'morbidity',
      label: navLabels.morbidity,
      icon: Activity,
      visible: true,
    },
    {
      id: 'immunizations',
      label: navLabels.immunizations,
      icon: Syringe,
      visible: true,
    },
    {
      id: 'priority-groups',
      label: navLabels['priority-groups'],
      icon: HeartPulse,
      visible: true,
    },
    {
      id: 'pending-tasks',
      label: navLabels['pending-tasks'],
      icon: ListTodo,
      visible: true,
      badge: pendingAlertsBadgeCount,
    },
    {
      id: 'inspections',
      label: navLabels.inspections,
      icon: ClipboardCheck,
      visible: true,
    },
    {
      id: 'inventory',
      label: navLabels.inventory,
      icon: Package,
      visible: true,
    },
    {
      id: 'workers',
      label: navLabels.workers,
      icon: Users,
      visible: true,
    },
    {
      id: 'clinical-history',
      label: navLabels['clinical-history'],
      icon: ClipboardList,
      visible: true,
    },
    {
      id: 'operational-areas',
      label: navLabels['operational-areas'],
      icon: Building2,
      visible: true,
    },
    {
      id: 'users',
      label: navLabels.users,
      icon: KeyRound,
      visible: isAdmin,
    },
  ];

  const navItemById = new Map(baseNavItems.map((item) => [item.id, item]));
  const navItems = navOrder
    .map((tabId) => navItemById.get(tabId))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const visibleNavItems = navItems.filter((item) => item.visible);

  const moveNavItem = (tabId: AppTab, direction: -1 | 1) => {
    setNavOrder((prev) => {
      const normalized = normalizeNavOrder(prev);
      const visibleIds = normalized.filter((id) => navItemById.get(id)?.visible);
      const visIdx = visibleIds.indexOf(tabId);
      const targetVisIdx = visIdx + direction;
      if (visIdx < 0 || targetVisIdx < 0 || targetVisIdx >= visibleIds.length) {
        return normalized;
      }
      const targetTabId = visibleIds[targetVisIdx];
      const fromIdx = normalized.indexOf(tabId);
      const toIdx = normalized.indexOf(targetTabId);
      if (fromIdx < 0 || toIdx < 0) return normalized;
      const next = [...normalized];
      next[fromIdx] = targetTabId;
      next[toIdx] = tabId;
      return next;
    });
  };

  const reorderNavItems = (sourceId: AppTab, targetId: AppTab) => {
    if (sourceId === targetId) return;
    setNavOrder((prev) => {
      const normalized = normalizeNavOrder(prev);
      const fromIdx = normalized.indexOf(sourceId);
      const toIdx = normalized.indexOf(targetId);
      if (fromIdx < 0 || toIdx < 0) return normalized;
      const next = [...normalized];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleResetNavOrder = () => {
    setNavOrder([...DEFAULT_NAV_ORDER]);
    logAudit('Menú y Navegación', 'update', 'Restauró orden original del menú lateral');
    notify('Orden original del menú restaurado.', 'info');
  };

  const activeTabLabel =
    navItems.find((item) => item.id === activeTab)?.label || navLabels.dashboard;

  return (
    <ProjectTitlesProvider
      isAdmin={isAdmin}
      titles={projectTitles}
      branding={branding}
      onSaveTitles={handleSaveProjectTitles}
      onResetTitles={handleResetProjectTitles}
      onSaveBranding={handleSaveBranding}
      onResetBranding={handleResetBranding}
    >
      {!currentUser && publicCertToken ? (
        <Suspense fallback={<ViewLoader />}>
          <PublicCertificateView
            token={publicCertToken}
            localRecords={records}
            onBackToLogin={() => {
              setPublicCertToken('');
              window.history.replaceState(
                null,
                '',
                window.location.pathname + window.location.search
              );
            }}
          />
        </Suspense>
      ) : !currentUser && publicBotiquinToken ? (
        <Suspense fallback={<ViewLoader />}>
          <PublicBotiquinView
            token={publicBotiquinToken}
            localInspections={botiquinInspections}
            localCatalog={botiquinCatalog}
            onBackToLogin={() => {
              setPublicBotiquinToken('');
              window.history.replaceState(
                null,
                '',
                window.location.pathname + window.location.search
              );
            }}
          />
        </Suspense>
      ) : !currentUser ? (
        <>
          <LoginScreen
            isLoadingSession={!authReady}
            externalError={authError}
            externalInfo={authInfo}
            onSignInEmail={handleSignInEmail}
            onRegisterFirstAdmin={handleRegisterFirstAdmin}
            onSignInGoogle={handleSignInGoogle}
            onResetPassword={handleResetPassword}
          />
          <OfflineIndicator />
          <ToastContainer
            toasts={toasts}
            onDismiss={(id) =>
              setToasts((prev) => prev.filter((t) => t.id !== id))
            }
          />
        </>
      ) : (
        <div className="min-h-screen flex bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-100 transition-colors duration-200">
          {/* Desktop Sidebar */}
          <aside
            className={
              sidebarHidden
                ? 'hidden'
                : 'hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-navy-950 text-white border-r border-white/10 z-30'
            }
          >
            <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {effectiveLogoUrl ? (
                  <div className="h-9 max-w-[78px] px-1.5 rounded-xl bg-white flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
                    <img
                      src={effectiveLogoUrl}
                      alt={branding.companyName}
                      className="max-h-7 w-auto object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                    <Stethoscope className="w-5 h-5 text-emerald-400" />
                  </div>
                )}
                <div className="min-w-0">
                  <EditableText
                    id="app.shortName"
                    defaultText="SDSO"
                    as="span"
                    darkSurface
                    className="block text-sm font-extrabold tracking-tight text-white truncate"
                  />
                  <EditableText
                    id="app.companyName"
                    defaultText="PECKSAMBIENTE S.A."
                    as="span"
                    darkSurface
                    className="block text-[11px] text-slate-400 truncate"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarHidden(true)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
                title="Ocultar panel lateral"
                aria-label="Ocultar panel lateral"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>

            <nav
              aria-label="Módulos del SDSO"
              className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto sidebar-scroll"
            >
              <div className="flex items-center justify-between gap-1 px-2 pb-1">
                <EditableText
                  id="sidebar.modulesTitle"
                  defaultText="Módulos"
                  as="span"
                  darkSurface
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
                />
            <div className="flex items-center gap-2 shrink-0">
              {!isEditingNavLabels && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsReorderingNav((prev) => !prev)}
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold transition cursor-pointer ${
                      isReorderingNav
                        ? 'text-emerald-300 hover:text-emerald-200'
                        : 'text-sky-300 hover:text-sky-200'
                    }`}
                    title={
                      isReorderingNav
                        ? 'Finalizar reordenamiento'
                        : 'Cambiar el orden de los apartados del menú'
                    }
                  >
                    {isReorderingNav ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Listo</span>
                      </>
                    ) : (
                      <>
                        <ArrowUpDown className="w-3 h-3" />
                        <span>Ordenar</span>
                      </>
                    )}
                  </button>
                  {isReorderingNav && (
                    <button
                      type="button"
                      onClick={handleResetNavOrder}
                      className="p-1 rounded bg-white/10 hover:bg-white/20 text-slate-200 transition cursor-pointer"
                      title="Restaurar orden original"
                      aria-label="Restaurar orden original del menú"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </>
              )}
              {isAdmin && !isReorderingNav && (
                <button
                  type="button"
                  onClick={() => {
                    if (isEditingNavLabels) setIsEditingNavLabels(false);
                    else {
                      setIsReorderingNav(false);
                      handleStartEditNavLabels();
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 transition cursor-pointer"
                  title={
                    isEditingNavLabels
                      ? 'Cancelar edición de etiquetas'
                      : 'Editar etiquetas del menú'
                  }
                >
                  {isEditingNavLabels ? (
                    <>
                      <X className="w-3 h-3" />
                      <span>Cancelar</span>
                    </>
                  ) : (
                    <>
                      <Pencil className="w-3 h-3" />
                      <span>Etiquetas</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {isReorderingNav && !isEditingNavLabels && (
            <p className="px-2 pb-1 text-[10px] text-slate-400">
              Arrastra o usa ↑ ↓ para cambiar el orden
            </p>
          )}

          {isEditingNavLabels && isAdmin ? (
            <div className="space-y-2 pt-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15"
                  >
                    <Icon className="w-4 h-4 text-emerald-300 shrink-0" />
                    <input
                      type="text"
                      value={draftNavLabels[item.id]}
                      onChange={(e) =>
                        setDraftNavLabels((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      maxLength={32}
                      aria-label={`Etiqueta para ${DEFAULT_NAV_LABELS[item.id]}`}
                      className="w-full bg-transparent text-xs font-semibold text-white placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                );
              })}
              <div className="flex items-center gap-1.5 pt-2">
                <button
                  type="button"
                  onClick={() => void handleSaveNavLabels()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Guardar</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetNavLabels()}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition cursor-pointer"
                  title="Restaurar etiquetas originales"
                  aria-label="Restaurar etiquetas originales"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            visibleNavItems.map((item, idx) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const isDragging = draggedNavTab === item.id;
              const isDragOver =
                dragOverNavTab === item.id && draggedNavTab !== item.id;

              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedNavTab(item.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', item.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverNavTab !== item.id) {
                      setDragOverNavTab(item.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverNavTab === item.id) {
                      setDragOverNavTab(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId =
                      draggedNavTab ||
                      (e.dataTransfer.getData('text/plain') as AppTab);
                    if (sourceId) {
                      reorderNavItems(sourceId, item.id);
                    }
                    setDraggedNavTab(null);
                    setDragOverNavTab(null);
                  }}
                  onDragEnd={() => {
                    setDraggedNavTab(null);
                    setDragOverNavTab(null);
                  }}
                  className={`group flex items-center gap-1 rounded-xl transition ${
                    isDragging ? 'opacity-45 scale-[0.98]' : ''
                  } ${
                    isDragOver
                      ? 'ring-2 ring-emerald-400 bg-white/15'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (item.id === 'certificate-form') {
                        openNewCertificate(null);
                      } else {
                        setActiveTab(item.id);
                      }
                    }}
                    title="Clic para abrir · Arrastra para cambiar de orden"
                    className={`flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-navy-950 font-bold'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <GripVertical
                      className={`w-3.5 h-3.5 shrink-0 cursor-grab transition ${
                        isReorderingNav
                          ? active
                            ? 'text-slate-500 opacity-100'
                            : 'text-slate-400 opacity-100'
                          : active
                            ? 'text-slate-400 opacity-40 group-hover:opacity-100'
                            : 'text-slate-500 opacity-0 group-hover:opacity-100'
                      }`}
                    />
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {!isReorderingNav &&
                      item.badge !== undefined &&
                      item.badge > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold tabular-nums">
                          {item.badge}
                        </span>
                      )}
                  </button>

                  {isReorderingNav && (
                    <div className="flex items-center gap-0.5 pr-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveNavItem(item.id, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition"
                        title="Subir apartado"
                        aria-label={`Subir ${item.label}`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveNavItem(item.id, 1)}
                        disabled={idx === visibleNavItems.length - 1}
                        className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition"
                        title="Bajar apartado"
                        aria-label={`Bajar ${item.label}`}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {/* Cloud & User Footer */}
        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400 truncate flex items-center gap-1.5">
              <Cloud
                className={`w-3.5 h-3.5 shrink-0 ${
                  cloudStatus.online ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span className="truncate">{cloudStatus.label}</span>
            </span>
            <button
              type="button"
              onClick={() => void handleVerifyCloud()}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
              title="Verificar conexión con Firestore"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-white truncate">
                {currentUser.fullName}
              </p>
              <p className="text-[11px] text-emerald-300 truncate">
                {currentUser.roleLabel}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setEditingUserModal(currentUser)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 transition cursor-pointer"
                title="Cambiar mi nombre o contraseña"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/40 text-rose-200 transition cursor-pointer"
                title="Cerrar sesión"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          sidebarHidden ? 'lg:pl-0' : 'lg:pl-64'
        }`}
      >
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              aria-label="Abrir menú"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
            {sidebarHidden && (
              <button
                type="button"
                onClick={() => setSidebarHidden(false)}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                title="Mostrar panel lateral"
                aria-label="Mostrar panel lateral"
              >
                <PanelLeftOpen className="w-4 h-4" />
                <span>Menú</span>
              </button>
            )}
            <div className="flex items-center gap-2 text-sm min-w-0">
              <EditableText
                id="app.shortName"
                defaultText="SDSO"
                as="span"
                className="font-bold text-slate-900 dark:text-white whitespace-nowrap"
              />
              <span className="text-slate-400" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                {activeTabLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden xl:inline text-xs font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[160px]">
              Hola, {currentUser.fullName}
            </span>
            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="Buscador Global Rápido (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span className="hidden sm:inline">Buscar</span>
              <kbd className="hidden md:inline px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-500">
                Ctrl+K
              </kbd>
            </button>
            <AdminBrandingToolbarButton />
            <AdminTitlesToolbarButton />
            <button
              type="button"
              onClick={() => setSystemToolsOpen(true)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="Respaldo Integral JSON y Bitácora de Auditoría"
            >
              <DatabaseBackup className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden md:inline">Respaldo</span>
            </button>
            <PWAInstallButton />
            {/* Control Global de Tamaño de Letra (Rueda del ratón + botones) */}
            <div
              ref={fontWheelRef}
              title="Gira la rueda del ratón o usa - / + para cambiar el tamaño de letra de todo el proyecto"
              className="select-none cursor-ns-resize inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:border-emerald-500 transition"
            >
              <button
                type="button"
                onClick={() => stepFontSize(-1)}
                disabled={fontSizePx <= 12}
                className="w-5 h-5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold disabled:opacity-40 cursor-pointer"
                title="Reducir letra"
                aria-label="Reducir tamaño de letra"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => setFontSizePx(16)}
                className="inline-flex items-center gap-1 px-1 cursor-ns-resize"
                title="Clic para restablecer a 16px"
              >
                <span className="text-emerald-600 dark:text-emerald-400 font-extrabold text-sm leading-none">
                  A
                </span>
                <span className="text-slate-600 dark:text-slate-300 font-mono text-[11px] tabular-nums">
                  {fontSizePx}px
                </span>
              </button>
              <button
                type="button"
                onClick={() => stepFontSize(1)}
                disabled={fontSizePx >= 22}
                className="w-5 h-5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold disabled:opacity-40 cursor-pointer"
                title="Aumentar letra"
                aria-label="Aumentar tamaño de letra"
              >
                +
              </button>
            </div>
            <button
              type="button"
              onClick={() => setInductionOpen(true)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
              title="Abrir guía de inducción de la plataforma"
              aria-label="Abrir guía de inducción de la plataforma"
            >
              <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </button>
            <button
              ref={themeBtnRef}
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
              title="Alternar Modo Oscuro / Claro"
              aria-label="Alternar tema"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>
          </div>
        </header>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-navy-950 text-white px-4 py-3 border-b border-white/10 space-y-1 max-h-[75vh] overflow-y-auto sidebar-scroll">
            <div className="flex items-center justify-between px-1 pb-2">
              <EditableText
                id="sidebar.modulesTitle"
                defaultText="Módulos"
                as="span"
                darkSurface
                className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsReorderingNav((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer"
                >
                  {isReorderingNav ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Listo</span>
                    </>
                  ) : (
                    <>
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>Ordenar</span>
                    </>
                  )}
                </button>
                {isReorderingNav && (
                  <button
                    type="button"
                    onClick={handleResetNavOrder}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar</span>
                  </button>
                )}
              </div>
            </div>

            {visibleNavItems.map((item, idx) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <div key={item.id} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (item.id === 'certificate-form') {
                        openNewCertificate(null);
                      } else {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }
                    }}
                    className={`flex-1 flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-white text-navy-950 font-bold'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate text-left flex-1">{item.label}</span>
                  </button>
                  {isReorderingNav && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveNavItem(item.id, -1)}
                        disabled={idx === 0}
                        className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 disabled:opacity-30 cursor-pointer"
                        aria-label={`Subir ${item.label}`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveNavItem(item.id, 1)}
                        disabled={idx === visibleNavItems.length - 1}
                        className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 disabled:opacity-30 cursor-pointer"
                        aria-label={`Bajar ${item.label}`}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            <div className="pt-2 mt-2 border-t border-white/10 flex items-center justify-between text-xs">
              <span>{currentUser.fullName}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="text-rose-300 font-semibold cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Suspense fallback={<ViewLoader />}>
            {activeTab === 'dashboard' && (
              <SsoDashboard
                currentUser={currentUser}
                records={records}
                workers={workers}
                morbidityRecords={morbidityRecords}
                immunizationWorkers={immunizationWorkers}
                priorityWorkers={priorityWorkers}
                botiquinInspections={botiquinInspections}
                inventoryItems={inventoryItems}
                vaccineScheme={vaccineScheme}
                pendSections={pendSections}
                pendQuickNotes={pendQuickNotes}
                navLabels={navLabels}
                canCreate={canEdit}
                onNewEvaluation={() => openNewCertificate(null)}
                onViewAllRecords={() => setActiveTab('records')}
                onOpenMorbidity={() => setActiveTab('morbidity')}
                onOpenImmunizations={() => setActiveTab('immunizations')}
                onOpenPriorityGroups={() => setActiveTab('priority-groups')}
                onOpenPendingTasks={() => setActiveTab('pending-tasks')}
                onOpenWorkers={() => setActiveTab('workers')}
                onOpenDm18={() => {
                  setClinicalHistoryModeRequest({ key: Date.now(), mode: 'dm18' });
                  setActiveTab('clinical-history');
                }}
                onOpenBotiquines={() => {
                  setInspectionsSubTab('botiquines');
                  setActiveTab('inspections');
                }}
              />
            )}

            {activeTab === 'certificate-form' && (
              <CertificateForm
                key={editingCert?.id || prefillWorker?.workerId || 'new-cert'}
                initialCert={editingCert}
                prefillWorker={prefillWorker}
                records={records}
                operationalAreas={operationalAreas}
                isDark={isDark}
                nextRegNumber={nextRegNumber}
                workers={workers}
                protocolTemplates={protocolTemplates}
                currentUser={currentUser}
                onSaveTemplates={handleSaveTemplates}
                onRestoreDefaultTemplates={handleRestoreDefaultTemplates}
                onSaveCertificate={handleSaveCertificate}
                onOpenPreview={(cert) => setPreviewCert(cert)}
                onDownloadPdf={(cert) => {
                  void downloadPdfAsync(cert);
                }}
                onViewAllRecords={() => setActiveTab('records')}
                canEdit={canEdit}
                onEditCertificate={(cert) =>
                  handleEditCertificateFrom(cert, 'certificate-form')
                }
                onDeleteCertificate={handleDeleteCertificate}
                onCancel={() => {
                  setEditingCert(null);
                  setPrefillWorker(null);
                  const targetTab = certReturnTab;
                  setCertReturnTab('dashboard');
                  setActiveTab(targetTab);
                }}
                onNotify={notify}
              />
            )}

            {activeTab === 'morbidity' && (
              <MorbidityMatrixView
                records={morbidityRecords}
                sharedWorkers={workers}
                operationalAreas={operationalAreas}
                immunizationWorkers={immunizationWorkers}
                vaccineScheme={vaccineScheme}
                canEdit={canEdit}
                isDark={isDark}
                onSaveRecords={handleSaveMorbidityRecords}
                onSyncWorkerProfile={(w, meta) =>
                  handleUpsertWorker(
                    w,
                    true,
                    'morbidity',
                    null,
                    meta
                      ? {
                          source: 'atenciones',
                          sourceId: meta.sourceId,
                          fecha: meta.fecha,
                        }
                      : undefined
                  )
                }
                onSyncVaccineFromMorbidity={handleSyncVaccineFromMorbidity}
                inventoryItems={inventoryItems}
                onDeductInventoryFromMorbidity={handleDeductInventoryFromMorbidity}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'immunizations' && (
              <ImmunizationsView
                workers={immunizationWorkers}
                sharedWorkers={workers}
                operationalAreas={operationalAreas}
                registeredCompanies={companyAreas.map((c) => c.name)}
                vaccineScheme={vaccineScheme}
                openWorkerTarget={openWorkerTarget}
                onClearWorkerTarget={() => setOpenWorkerTarget(null)}
                canEdit={canEdit}
                isDark={isDark}
                onSaveWorkers={handleSaveImmunizationWorkers}
                onSaveVaccineScheme={handleSaveVaccineScheme}
                onSyncWorkerProfile={(w) => {
                  const areaMatch = findWorkAreaByLabel(
                    w.workArea,
                    operationalAreasRef.current
                  );
                  return handleUpsertWorker(
                    {
                      ...w,
                      workArea: areaMatch.label || w.workArea,
                      areaIdx: areaMatch.idx ?? w.areaIdx ?? null,
                    },
                    true,
                    'immunizations'
                  );
                }}
                onBatchSyncWorkers={(entries) =>
                  handleBatchUpsertWorkers(entries, 'immunizations')
                }
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'priority-groups' && (
              <PriorityGroupsView
                workers={priorityWorkers}
                sharedWorkers={workers}
                operationalAreas={operationalAreas}
                priorityGroupsCatalog={priorityGroupsCatalog}
                diagnosisCatalog={diagnosisCatalog}
                openWorkerTarget={openWorkerTarget}
                onClearWorkerTarget={() => setOpenWorkerTarget(null)}
                canEdit={canEdit}
                isDark={isDark}
                onSaveData={handleSavePriorityData}
                onSyncWorkerProfile={(w, meta) => {
                  const areaMatch = findWorkAreaByLabel(
                    w.workArea,
                    operationalAreasRef.current
                  );
                  return handleUpsertWorker(
                    {
                      ...w,
                      workArea: areaMatch.label || w.workArea,
                      areaIdx: areaMatch.idx ?? w.areaIdx ?? null,
                    },
                    true,
                    'priority',
                    null,
                    meta
                      ? {
                          source: 'grupos-prioritarios',
                          sourceId: meta.sourceId,
                          fecha: meta.fecha,
                        }
                      : undefined
                  );
                }}
                onBatchSyncWorkers={(entries) =>
                  handleBatchUpsertWorkers(entries, 'priority')
                }
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'pending-tasks' && (
              <PendingTasksView
                sections={pendSections}
                quickNotes={pendQuickNotes}
                priorityWorkers={priorityWorkers}
                immunizationWorkers={immunizationWorkers}
                sharedWorkers={workers}
                botiquinInspections={botiquinInspections}
                inventoryItems={inventoryItems}
                vaccineScheme={vaccineScheme}
                currentUser={currentUser}
                teamUsers={teamUsers}
                canEdit={canEdit}
                isDark={isDark}
                onSaveSections={handleSavePendSections}
                onSaveQuickNotes={handleSavePendNotes}
                onSyncBotiquinesSection={handleSyncBotiquinesSection}
                onNavigateTab={(tab, workerTarget) => {
                  if (
                    workerTarget &&
                    (tab === 'immunizations' || tab === 'priority-groups')
                  ) {
                    setOpenWorkerTarget({
                      key: Date.now(),
                      tab,
                      workerId: workerTarget.workerId,
                      cedula: workerTarget.cedula,
                      workerName: workerTarget.workerName,
                    });
                  } else if (tab === 'clinical-history' && workerTarget) {
                    const matched = workersRef.current.find(
                      (w) =>
                        (workerTarget.workerId && w.workerId === workerTarget.workerId) ||
                        (workerTarget.cedula && w.workerId === workerTarget.cedula) ||
                        (workerTarget.workerName &&
                          w.workerName.trim().toUpperCase() ===
                            workerTarget.workerName.trim().toUpperCase())
                    );
                    if (matched) {
                      setSelectedHistoryWorkerId(matched.workerId);
                    } else if (workerTarget.workerId) {
                      setSelectedHistoryWorkerId(workerTarget.workerId);
                    }
                  }
                  setActiveTab(tab);
                }}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {(activeTab === 'inspections' || activeTab === 'botiquines') && (
              <InspectionsHubView
                activeSubTab={inspectionsSubTab}
                onChangeSubTab={setInspectionsSubTab}
                botiquinInspections={botiquinInspections}
                botiquinLocations={botiquinLocations}
                botiquinResponsables={botiquinResponsables}
                botiquinCatalog={botiquinCatalog}
                currentUser={currentUser}
                canEdit={canEdit}
                isDark={isDark}
                onSaveBotiquines={handleSaveBotiquines}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
                inventoryItems={inventoryItems}
                onReplenishFromInventory={handleReplenishBotiquinFromInventory}
                initialBotiquinFilter={botiquinQrFilter}
                waterDispenserInspections={waterDispenserInspections}
                waterDispenserCatalog={waterDispenserCatalog}
                operationalAreas={operationalAreas}
                onSaveWaterDispensers={handleSaveWaterDispensers}
                kitchenInspections={kitchenInspections}
                kitchenCatalog={kitchenCatalog}
                onSaveKitchen={handleSaveKitchen}
                campInspections={campInspections}
                campCatalog={campCatalog}
                onSaveCamp={handleSaveCamp}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryView
                items={inventoryItems}
                movements={inventoryMovements}
                customDestinations={inventoryDestinations}
                operationalAreas={operationalAreas}
                botiquinLocations={botiquinLocations}
                botiquinCatalog={botiquinCatalog}
                botiquinInspections={botiquinInspections}
                currentUser={currentUser}
                canEdit={canEdit}
                onSaveInventory={handleSaveInventory}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'workers' && (
              <WorkersDirectoryView
                workers={workers}
                companyAreas={companyAreas}
                operationalAreas={operationalAreas}
                canEdit={canEdit}
                isAdmin={isAdmin}
                onUpsertWorker={(w, silent, previousWorkerId) =>
                  handleUpsertWorker(w, silent, 'directory', previousWorkerId)
                }
                onBatchUpsertWorkers={(entries) =>
                  handleBatchUpsertWorkers(entries, 'directory')
                }
                onDeleteWorker={handleDeleteWorker}
                onClearAllWorkers={handleClearWorkersDirectory}
                onEvaluateWorker={(w) => openNewCertificate(w)}
                onViewClinicalHistory={(w) => {
                  setSelectedHistoryWorkerId(w.workerId);
                  setActiveTab('clinical-history');
                }}
                onDownloadWorkerPdf={(w) => {
                  const cleanId = w.workerId.trim();
                  const cleanName = w.workerName.trim().toUpperCase();
                  const matchedCerts = records.filter(
                    (c) =>
                      (c.workerId || '').trim() === cleanId ||
                      (c.workerName || '').trim().toUpperCase() === cleanName
                  );
                  const matchedMorb = morbidityRecords.filter(
                    (r) => (r.nombre || '').trim().toUpperCase() === cleanName
                  );
                  const matchedImm =
                    immunizationWorkers.find(
                      (iw) =>
                        (cleanId && (iw.cedula || '').trim() === cleanId) ||
                        (iw.nombre || '').trim().toUpperCase() === cleanName
                    ) || null;
                  const matchedPriority =
                    priorityWorkers.find(
                      (pw) =>
                        (cleanId && (pw.cedula || '').trim() === cleanId) ||
                        (pw.nombre || '').trim().toUpperCase() === cleanName
                    ) || null;
                  void import('./utils/pdfGenerators').then(
                    ({ generateWorkerClinicalHistoryPdf }) =>
                      generateWorkerClinicalHistoryPdf(w, {
                        certificates: matchedCerts,
                        morbidityRecords: matchedMorb,
                        immunizationRecord: matchedImm,
                        priorityRecord: matchedPriority,
                        operationalAreas,
                        vaccineScheme,
                      })
                  );
                }}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'clinical-history' && (
              <ClinicalHistoryView
                workers={workers}
                certificates={records}
                morbidityRecords={morbidityRecords}
                immunizationWorkers={immunizationWorkers}
                priorityWorkers={priorityWorkers}
                operationalAreas={operationalAreas}
                companyAreas={companyAreas}
                vaccineScheme={vaccineScheme}
                diagnosisCatalog={diagnosisCatalog}
                selectedWorkerId={selectedHistoryWorkerId}
                workspaceModeRequest={clinicalHistoryModeRequest}
                canEdit={canEdit}
                onSelectWorkerId={(id) => setSelectedHistoryWorkerId(id)}
                onUpdateWorker={(updated, meta) =>
                  handleUpsertWorker(
                    updated,
                    false,
                    'directory',
                    updated.workerId,
                    meta || { source: 'historia-clinica' }
                  )
                }
                onEvaluateWorker={(w) => openNewCertificate(w, 'clinical-history')}
                onDownloadPdf={(w, data) => {
                  void import('./utils/pdfGenerators').then(
                    ({ generateWorkerClinicalHistoryPdf }) =>
                      generateWorkerClinicalHistoryPdf(w, {
                        ...data,
                        operationalAreas,
                        vaccineScheme,
                      })
                  );
                }}
                onOpenModuleForWorker={(tab, w) => {
                  setOpenWorkerTarget({
                    key: Date.now(),
                    tab,
                    workerId: w.workerId,
                    cedula: w.workerId,
                    workerName: w.workerName,
                  });
                  setActiveTab(tab);
                }}
                onOpenAnnualStats={(w) => {
                  setTotalStatsRequest({
                    key: Date.now(),
                    tab: 'individual',
                    workerId: w.workerId,
                  });
                  setActiveTab('total-stats');
                }}
                onOpenCertificatePreview={(cert) => setPreviewCert(cert)}
                onDownloadCertificatePdf={(cert) => {
                  void downloadPdfAsync(cert);
                }}
                onEditCertificate={(cert) =>
                  handleEditCertificateFrom(cert, 'clinical-history')
                }
                onDeleteCertificate={handleDeleteCertificate}
                onSaveMorbidityRecords={(next) =>
                  handleSaveMorbidityRecords(next)
                }
                onRequestConfirm={requestConfirm}
                onAuditLog={logAudit}
                onNotify={notify}
              />
            )}

            {activeTab === 'operational-areas' && (
              <OperationalAreasView
                companyAreas={companyAreas}
                workers={workers}
                morbidityRecords={morbidityRecords}
                immunizationWorkers={immunizationWorkers}
                priorityWorkers={priorityWorkers}
                canEdit={canEdit}
                onSaveCompanyAreas={handleSaveCompanyAreas}
                onRequestConfirm={requestConfirm}
                onNotify={notify}
              />
            )}

            {activeTab === 'total-stats' && (
              <TotalStatisticsView
                workers={workers}
                certificates={records}
                morbidityRecords={morbidityRecords}
                immunizationWorkers={immunizationWorkers}
                priorityWorkers={priorityWorkers}
                botiquinInspections={botiquinInspections}
                inventoryItems={inventoryItems}
                inventoryMovements={inventoryMovements}
                pendSections={pendSections}
                operationalAreas={operationalAreas}
                companyAreas={companyAreas}
                vaccineScheme={vaccineScheme}
                isDark={isDark}
                initialViewRequest={totalStatsRequest}
                onNotify={notify}
                safetyData={safetyData}
                canEditSafety={canEdit}
                onSaveSafetyData={handleSaveSafetyData}
                currentUserLabel={currentUser.fullName || currentUser.email || 'Usuario SSO'}
              />
            )}

            {activeTab === 'records' && (
              <CertificateRecordsView
                records={records}
                workers={workers}
                currentUserName={currentUser.fullName}
                canEdit={canEdit}
                isAdmin={isAdmin}
                onOpenPreview={(cert) => setPreviewCert(cert)}
                onDownloadPdf={(cert) => {
                  void downloadPdfAsync(cert);
                }}
                onEdit={(cert) => handleEditCertificateFrom(cert, 'records')}
                onDelete={handleDeleteCertificate}
                onClearAll={handleClearAllCertificates}
                onNotify={notify}
                onEnsurePublished={
                  canEdit
                    ? (cert) => {
                        void publishPublicCertMirror(cert);
                      }
                    : undefined
                }
              />
            )}

            {activeTab === 'users' && isAdmin && (
              <UsersManagementView
                users={users}
                currentUserUid={currentUser.uid}
                onRegisterUser={handleRegisterNewUser}
                onOpenEditUser={(u) => setEditingUserModal(u)}
                onSendPasswordReset={handleSendUserPasswordReset}
                onDeleteUser={handleDeleteUser}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Modals & Toasts */}
      <Suspense fallback={null}>
        {previewCert && (
          <CertificatePreviewModal
            cert={previewCert}
            canEdit={canEdit}
            onClose={() => setPreviewCert(null)}
            onDownloadPdf={(cert) => {
              void downloadPdfAsync(cert);
            }}
            onEdit={(cert) => handleEditCertificateFrom(cert, activeTab)}
            onDelete={handleDeleteCertificate}
            onNotify={notify}
            onEnsurePublished={
              canEdit
                ? (cert) => {
                    void publishPublicCertMirror(cert);
                  }
                : undefined
            }
          />
        )}

        {editingUserModal && (
          <PasswordModal
            user={editingUserModal}
            isSelf={editingUserModal.uid === currentUser.uid}
            canManageRoles={isAdmin}
            onClose={() => setEditingUserModal(null)}
            onSaveProfile={handleSaveProfileEdit}
            onChangeOwnPassword={handleChangeOwnPassword}
            onSendPasswordReset={handleSendUserPasswordReset}
          />
        )}

        {confirmState.open && (
          <ConfirmModal
            open={confirmState.open}
            title={confirmState.title}
            message={confirmState.message}
            confirmLabel={confirmState.confirmLabel}
            onCancel={() =>
              setConfirmState((prev) => ({ ...prev, open: false }))
            }
            onConfirm={() => {
              const fn = confirmState.onConfirm;
              setConfirmState((prev) => ({ ...prev, open: false }));
              fn();
            }}
          />
        )}

        {inductionOpen && (
          <InductionModal
            open={inductionOpen}
            onClose={() => setInductionOpen(false)}
            currentUser={currentUser}
            onNavigateTab={(tab) => {
              if (tab === 'certificate-form') {
                openNewCertificate(null);
              } else {
                setActiveTab(tab);
              }
            }}
            onDownloadPdf={async () => {
              const { generateAppInductionPdf } = await import(
                './utils/pdfGenerators'
              );
              await generateAppInductionPdf(
                currentUser.fullName || currentUser.email
              );
              notify('Guía de Inducción en PDF descargada.', 'success');
            }}
          />
        )}

        {globalSearchOpen && (
          <GlobalSearchModal
            open={globalSearchOpen}
            onClose={() => setGlobalSearchOpen(false)}
            workers={workers}
            certificates={records}
            morbidityRecords={morbidityRecords}
            immunizationWorkers={immunizationWorkers}
            priorityWorkers={priorityWorkers}
            pendSections={pendSections}
            botiquinInspections={botiquinInspections}
            inventoryItems={inventoryItems}
            onPreviewCertificate={(cert) => setPreviewCert(cert)}
            onNavigateTab={(tab, target) => {
              if (tab === 'clinical-history' && target?.historyWorkerId) {
                setSelectedHistoryWorkerId(target.historyWorkerId);
              } else if (
                target &&
                (tab === 'immunizations' || tab === 'priority-groups')
              ) {
                setOpenWorkerTarget({
                  key: Date.now(),
                  tab,
                  workerId: target.workerId,
                  cedula: target.cedula,
                  workerName: target.workerName,
                });
              }
              setActiveTab(tab);
            }}
          />
        )}

        {systemToolsOpen && (
          <SystemToolsModal
            open={systemToolsOpen}
            onClose={() => setSystemToolsOpen(false)}
            auditEntries={auditLog}
            isAdmin={isAdmin}
            canEdit={canEdit}
            currentUserLabel={currentUser.fullName || currentUser.email || 'Usuario SSO'}
            backupSource={{
              workers,
              dm18StandaloneRows: loadStandaloneDm18Rows(),
              records,
              morbidityRecords,
              immunizationWorkers,
              vaccineScheme,
              priorityWorkers,
              priorityGroupsCatalog,
              diagnosisCatalog,
              pendSections,
              pendQuickNotes,
              botiquinInspections,
              botiquinLocations,
              botiquinResponsables,
              botiquinCatalog,
              inventoryItems,
              inventoryMovements,
              inventoryDestinations,
              companyAreas,
              teamUsers,
              protocolTemplates,
              projectTitles,
              branding,
              navLabels,
              navOrder,
              fieldPhraseHistory: loadFieldHistory(),
              auditLog,
            }}
            onClearAuditLog={() => {
              setAuditLog(clearAuditLog());
              notify('Bitácora de auditoría local limpiada.', 'info');
            }}
            onLogBackupExport={(summaryDetail) =>
              logAudit(
                'Respaldo Integral',
                'backup',
                summaryDetail || 'Descarga completa de respaldo JSON del sistema'
              )
            }
            onRestoreBackup={handleRestoreFullBackup}
            onClearDirectoryAndImmunizations={handleClearWorkersAndImmunizations}
            onRequestConfirm={requestConfirm}
            onNotify={notify}
          />
        )}
      </Suspense>

      <AdminTitlesModalHost
        navOrder={navOrder}
        navLabels={navLabels}
        defaultNavLabels={DEFAULT_NAV_LABELS}
        onSaveNavLabels={handleSaveNavLabels}
        onNotify={notify}
      />

      <OfflineIndicator />

      {(!isBrowserOnline || offlineQueue.length > 0) && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-40 max-w-sm rounded-xl border border-amber-400/50 bg-amber-950/95 text-amber-100 px-3.5 py-2.5 shadow-xl text-xs flex items-center gap-2.5 no-print"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <div className="leading-snug">
            <div className="font-bold">
              {!isBrowserOnline
                ? 'Modo sin conexión activo'
                : `${offlineQueue.length} cambio(s) pendiente(s) de sincronizar`}
            </div>
            <div className="text-[11px] text-amber-200/85">
              {!isBrowserOnline
                ? 'Tus registros se guardan localmente y se sincronizarán al volver la red.'
                : 'Se subirán automáticamente cuando se restablezca la conexión con Firebase.'}
            </div>
          </div>
        </div>
      )}

      {welcomeBanner && (
        <div
          onClick={() => setWelcomeBanner(null)}
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/70 backdrop-blur-sm px-4 welcome-transition-overlay cursor-pointer"
        >
          <div className="welcome-transition-card bg-white dark:bg-slate-900 border border-emerald-400/50 dark:border-emerald-500/40 rounded-3xl shadow-2xl px-8 py-7 max-w-md w-full text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-sky-500 text-white flex items-center justify-center mx-auto shadow-lg">
              <Stethoscope className="w-7 h-7" />
            </div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              {welcomeBanner.roleLabel}
            </p>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              ¡Bienvenido, {welcomeBanner.name}!
            </h2>
            <EditableText
              id="loading.title"
              defaultText="Cargando Sistema Documental en Salud Ocupacional..."
              as="p"
              className="text-xs text-slate-500 dark:text-slate-400"
            />
          </div>
        </div>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
        </div>
      )}
    </ProjectTitlesProvider>
  );
}
