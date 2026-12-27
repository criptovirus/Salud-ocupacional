import { COLLECTIONS, type CloudBatchOp } from '../services/firebase';
import {
  BOTIQUIN_CLASSES,
  MD19_AREAS,
  MD19_MONTHS,
  type AnthropometryEntry,
  type AnthropometrySource,
  type BotiquinCatalogItem,
  type BotiquinClass,
  type BotiquinInspection,
  type BotiquinItemEntry,
  type BotiquinItemStatus,
  type CompanyAreasItem,
  type InventoryItem,
  type InventoryMovement,
  WATER_DISPENSER_ASPECTS,
  type ComplianceCatalogItem,
  type ComplianceChecklistItem,
  type ComplianceChoice,
  type ComplianceInspectionRecord,
  type WaterDispenserCatalogItem,
  type WaterDispenserInspection,
  type WaterDispenserItemEntry,
  type WaterDispenserScoreChoice,
  type Md19Record,
  type Md19VaccineDetail,
  type PendActivity,
  type PendColor,
  type PendPriority,
  type PendQuickNote,
  type PendResponsible,
  type PendSection,
  type PendSubsection,
  type PriorityEvolution,
  type PriorityLevel,
  type PriorityWorkerRecord,
  type TeamMemberDirectoryItem,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerImmunizationData,
  type WorkerProfile,
} from '../types/sso';
import {
  cloneDefaultVaccineScheme,
  normalizeVaccineScheme,
} from './vaccineScheme';

export const MORB_STORAGE_KEY = 'pecs_ssa_md19_morbilidad_2026_v1';
export const IMM_STORAGE_KEY = 'pecs_ssa_dm16_vacunas_v2';
export const IMM_SCHEME_STORAGE_KEY = 'pecs_ssa_dm16_scheme_v1';
export const PRIORITY_STORAGE_KEY = 'pecs_ssa_dm07_grupos_prioritarios_v1';
export const PRIORITY_GROUPS_CATALOG_KEY = 'pecs_ssa_dm07_priority_groups_v1';
export const PRIORITY_DIAGNOSIS_CATALOG_KEY = 'pecs_ssa_dm07_diagnosis_catalog_v1';
export const PEND_STORAGE_KEY = 'pecs_progresohub_pendientes_v1';
export const PEND_NOTES_STORAGE_KEY = 'pecs_progresohub_quick_notes_v1';
export const TEAM_USERS_STORAGE_KEY = 'pecs_team_users_dir_v1';
export const BOTIQUINES_INSPECTIONS_KEY = 'pecs_botiquines_inspections_v1';
export const BOTIQUINES_LOCATIONS_KEY = 'pecs_botiquines_locations_v1';
export const BOTIQUINES_RESPONSABLES_KEY = 'pecs_botiquines_responsables_v1';
export const BOTIQUINES_CATALOG_KEY = 'pecs_botiquines_catalog_v1';
export const BOTIQUINES_TEMPLATE_KEY = 'pecs_botiquines_template_b64_v1';
export const AREAS_STORAGE_KEY = 'pecs_ssa_operational_areas_v1';
export const COMPANIES_STORAGE_KEY = 'pecs_ssa_companies_areas_v1';
export const INVENTORY_ITEMS_STORAGE_KEY = 'pecs_inventario_insumos_v1';
export const INVENTORY_MOVEMENTS_STORAGE_KEY = 'pecs_inventario_movimientos_v1';
export const INVENTORY_DESTINATIONS_STORAGE_KEY = 'pecs_inventario_destinos_v1';
export const CLEANUP_NON_DIR_LOCAL_KEY = 'pecs_ssa_cleanup_non_dir_v1';

export const MD19_META_DOC_ID = 'md19_META';
export const DM16_META_DOC_ID = 'dm16_META';
export const PG07_META_DOC_ID = 'pg07_META';
export const PEND_DATA_DOC_ID = 'pend_DATA';
export const PEND_NOTES_DOC_ID = 'pend_NOTES';
export const TEAM_USERS_DOC_ID = 'pend_TEAM_USERS';
export const BOTIQUINES_META_DOC_ID = 'botiquines_META';
export const WATER_DISPENSERS_META_DOC_ID = 'dispensadores_META';
export const KITCHEN_META_DOC_ID = 'cocina_META';
export const CAMP_META_DOC_ID = 'campamento_META';
export const INVENTORY_META_DOC_ID = 'inventario_META';
export const AREAS_DATA_DOC_ID = 'areas_DATA';
export const SAFETY_DATA_DOC_ID = 'seguridad_INDICADORES';
export const AUDIT_CLOUD_DOC_ID = 'auditoria_LOG';
export const CLEANUP_NON_DIR_CLOUD_DOC_ID = 'cleanup_non_dir_v1';
const DM16_CHUNK_SIZE = 250;
const PG07_CHUNK_SIZE = 250;
const BOTIQUINES_CHUNK_SIZE = 100;
const WATER_DISPENSERS_CHUNK_SIZE = 100;
const COMPLIANCE_CHUNK_SIZE = 80;
const INVENTORY_CHUNK_SIZE = 150;

export const DEFAULT_PRIORITY_GROUPS: string[] = [
  'Adulto mayor (≥60 años)',
  'Embarazo / Lactancia',
  'Discapacidad',
  'Enfermedad crónica / Riesgo metabólico',
  'Enfermedad catastrófica / Alta complejidad',
  'Condición inmunológica / Antecedente relevante',
];

export const DEFAULT_PRIORITY_DIAGNOSES: string[] = [
  'I10 Hipertensión esencial (primaria)',
  'E11.9 Diabetes mellitus tipo 2 sin complicaciones',
  'E66.0 Obesidad debida a exceso de calorías',
  'E78.5 Hiperlipidemia, no especificada',
  'M54.5 Lumbago no especificado',
  'J00 Rinofaringitis aguda (resfriado común)',
  'J02.9 Faringitis aguda, no especificada',
  'K29.7 Gastritis, no especificada',
  'R51 Cefalea tensional',
  'Z34.8 Supervisión de otros embarazos normales',
  'Z73.6 Limitación de actividades debido a discapacidad',
  'H52.1 Miopía / Defecto de refracción',
  'G47.3 Trastornos del sueño / Fatiga laboral',
  'L23.9 Dermatitis alérgica de contacto',
  'Control médico preventivo / Sin patología aguda',
];

export function ensureLocalNonDirectoryCleanup(): boolean {
  try {
    if (localStorage.getItem(CLEANUP_NON_DIR_LOCAL_KEY) === '1') {
      return false;
    }
    localStorage.setItem(MORB_STORAGE_KEY, JSON.stringify([]));
    localStorage.setItem(IMM_STORAGE_KEY, JSON.stringify([]));
    localStorage.setItem(PRIORITY_STORAGE_KEY, JSON.stringify([]));
    localStorage.setItem(CLEANUP_NON_DIR_LOCAL_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export function normalizeMd19Record(raw: unknown, fallbackIdx: number): Md19Record {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Md19Record>;
  const edadVal =
    r.edad !== '' && r.edad !== undefined && r.edad !== null && !Number.isNaN(Number(r.edad))
      ? Number(r.edad)
      : '';
  const gIdx =
    typeof r.grupoEdadIdx === 'number' && r.grupoEdadIdx >= 0 && r.grupoEdadIdx <= 2
      ? r.grupoEdadIdx
      : typeof edadVal === 'number'
        ? edadVal <= 40
          ? 0
          : edadVal <= 65
            ? 1
            : 2
        : 0;
  const vaccineDetails: Record<string, Md19VaccineDetail> = {};
  if (r.vaccineDetails && typeof r.vaccineDetails === 'object') {
    Object.entries(r.vaccineDetails).forEach(([k, val]) => {
      if (!val || typeof val !== 'object') return;
      const d = val as Md19VaccineDetail;
      const lote = String(d.lote || '').trim();
      const aplicadoPor = String(d.aplicadoPor || '').trim();
      const institucion = String(d.institucion || '').trim();
      const dosisLabel = String(d.dosisLabel || '').trim();
      if (lote || aplicadoPor || institucion || dosisLabel) {
        vaccineDetails[k] = {
          ...(lote ? { lote } : {}),
          ...(aplicadoPor ? { aplicadoPor } : {}),
          ...(institucion ? { institucion } : {}),
          ...(dosisLabel ? { dosisLabel } : {}),
        };
      }
    });
  }
  const mdPeso = parseMetricNumber(r.peso);
  const mdTalla = normalizeHeightToCm(r.talla);
  const mdCintura = normalizeWaistToCm(r.cintura);

  return {
    id: String(r.id || `R-${Date.now()}-${fallbackIdx}`),
    mes: String(r.mes || 'DICIEMBRE').toUpperCase(),
    fecha: String(r.fecha || ''),
    hora: String(r.hora || ''),
    areaIdx: typeof r.areaIdx === 'number' ? r.areaIdx : 0,
    ...(r.area ? { area: String(r.area).trim().toUpperCase() } : {}),
    nombre: String(r.nombre || '').trim().toUpperCase(),
    cargo: String(r.cargo || '').trim().toUpperCase(),
    edad: edadVal,
    sexo: r.sexo === 'F' ? 'F' : 'M',
    grupoEdadIdx: gIdx,
    inmun: Array.isArray(r.inmun)
      ? [0, 1, 2, 3].map((i) => Number(r.inmun?.[i]) || 0)
      : [0, 0, 0, 0],
    motivo: Array.isArray(r.motivo)
      ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => Number(r.motivo?.[i]) || 0)
      : [0, 0, 0, 0, 0, 0, 0, 0],
    dx: String(r.dx || ''),
    enf: Array.isArray(r.enf)
      ? [0, 1, 2].map((i) => Number(r.enf?.[i]) || 0)
      : [0, 0, 0],
    acc: Array.isArray(r.acc)
      ? [0, 1, 2].map((i) => Number(r.acc?.[i]) || 0)
      : [0, 0, 0],
    med: String(r.med || ''),
    pat: Array.isArray(r.pat)
      ? Array.from({ length: 17 }, (_, i) => Number(r.pat?.[i]) || 0)
      : new Array(17).fill(0),
    ...(mdPeso !== null ? { peso: mdPeso } : {}),
    ...(mdTalla !== null ? { talla: mdTalla } : {}),
    ...(mdCintura !== null ? { cintura: mdCintura } : {}),
    ...(Object.keys(vaccineDetails).length > 0 ? { vaccineDetails } : {}),
    ...(Array.isArray(r.inventoryUsed) && r.inventoryUsed.length > 0
      ? {
          inventoryUsed: r.inventoryUsed
            .map((u) => {
              const obj = (u && typeof u === 'object' ? u : {}) as Record<string, unknown>;
              const qty = Number(obj.quantity);
              return {
                itemId: String(obj.itemId || '').trim(),
                itemName: String(obj.itemName || '').trim(),
                unit: String(obj.unit || 'Unidad').trim() || 'Unidad',
                quantity: Number.isFinite(qty) && qty > 0 ? qty : 0,
                ...(obj.batchId ? { batchId: String(obj.batchId).trim() } : {}),
                ...(obj.lote ? { lote: String(obj.lote).trim() } : {}),
                ...(obj.expiryDate ? { expiryDate: String(obj.expiryDate).slice(0, 10) } : {}),
                ...(obj.deducted !== undefined ? { deducted: Boolean(obj.deducted) } : {}),
              };
            })
            .filter((u) => u.itemId && u.quantity > 0),
        }
      : {}),
  };
}

export function loadInitialMorbidityRecords(): Md19Record[] {
  ensureLocalNonDirectoryCleanup();
  try {
    const saved = localStorage.getItem(MORB_STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item, idx) => normalizeMd19Record(item, idx));
      }
    }
  } catch {
    // fallback to empty
  }
  saveMorbidityToLocal([]);
  return [];
}

export function saveMorbidityToLocal(records: Md19Record[]): void {
  try {
    localStorage.setItem(MORB_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export function normalizeVaccineWorker(raw: unknown, idx: number): VaccineWorkerRecord {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<VaccineWorkerRecord>;
  const empresa = String(r.empresa || 'PECSAMBIENTE').toUpperCase();
  const activo = r.activo !== undefined ? Boolean(r.activo) : empresa !== 'RETIRADOS';
  const normArr = (src: unknown, minLen: number) => {
    const arr = Array.isArray(src) ? src : [];
    const len = Math.max(minLen, arr.length);
    return Array.from({ length: len }, (_, i) => String(arr[i] || ''));
  };
  const customVaccines: Record<string, string[]> = {};
  if (r.customVaccines && typeof r.customVaccines === 'object') {
    Object.entries(r.customVaccines).forEach(([k, v]) => {
      if (Array.isArray(v)) {
        customVaccines[k] = v.map((item) => String(item || ''));
      }
    });
  }
  const doseDetails: Record<
    string,
    Array<{ lote?: string; aplicadoPor?: string; institucion?: string }>
  > = {};
  if (r.doseDetails && typeof r.doseDetails === 'object') {
    Object.entries(r.doseDetails).forEach(([k, arr]) => {
      if (Array.isArray(arr)) {
        doseDetails[k] = arr.map((item) => {
          const d = (item && typeof item === 'object' ? item : {}) as {
            lote?: unknown;
            aplicadoPor?: unknown;
            institucion?: unknown;
          };
          return {
            lote: String(d.lote || '').trim(),
            aplicadoPor: String(d.aplicadoPor || '').trim(),
            institucion: String(d.institucion || '').trim(),
          };
        });
      }
    });
  }
  return {
    id: String(r.id || `W-${Date.now()}-${idx}`),
    empresa,
    empresaOrigen: String(
      r.empresaOrigen || (empresa !== 'RETIRADOS' ? empresa : 'PECSAMBIENTE')
    ).toUpperCase(),
    activo,
    fechaRetiro: String(r.fechaRetiro || ''),
    nombre: String(r.nombre || '').trim().toUpperCase(),
    cedula: String(r.cedula || '').trim(),
    cargo: String(r.cargo || '').trim().toUpperCase(),
    area: String(r.area || '').trim().toUpperCase(),
    estadoDoc: String(r.estadoDoc || ''),
    fa: normArr(r.fa, 2),
    tif: normArr(r.tif, 2),
    hep: normArr(r.hep, 6),
    tet: normArr(r.tet, 7),
    cov: normArr(r.cov, 4),
    inf: String(r.inf || ''),
    sar: String(r.sar || ''),
    customVaccines,
    doseDetails,
    extraCols: r.extraCols || {},
  };
}

export function loadInitialImmunizationWorkers(): VaccineWorkerRecord[] {
  ensureLocalNonDirectoryCleanup();
  try {
    const saved = localStorage.getItem(IMM_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item, i) => normalizeVaccineWorker(item, i));
      }
    }
  } catch {
    // ignore
  }
  saveImmunizationsToLocal([]);
  return [];
}

export function saveImmunizationsToLocal(workers: VaccineWorkerRecord[]): void {
  try {
    localStorage.setItem(IMM_STORAGE_KEY, JSON.stringify(workers));
  } catch {
    // ignore quota errors
  }
}

export function loadInitialVaccineScheme(): VaccineCatalogItem[] {
  try {
    const saved = localStorage.getItem(IMM_SCHEME_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeVaccineScheme(parsed);
      }
    }
  } catch {
    // ignore
  }
  return cloneDefaultVaccineScheme();
}

export function saveVaccineSchemeToLocal(scheme: VaccineCatalogItem[]): void {
  try {
    localStorage.setItem(IMM_SCHEME_STORAGE_KEY, JSON.stringify(scheme));
  } catch {
    // ignore quota errors
  }
}

export interface MorbidityCloudDoc {
  id: string;
  mes?: string;
  records?: unknown[];
  vaccineScheme?: unknown[];
  priorityGroups?: string[];
  diagnosisCatalog?: string[];
  sections?: unknown[];
  quickNotes?: unknown[];
  catalog?: unknown[];
  members?: unknown[];
  locations?: unknown[];
  responsables?: unknown[];
  kitCatalog?: unknown[];
  areas?: unknown[];
  companies?: unknown[];
  initialized?: boolean;
  appliedAt?: string;
  appliedBy?: string;
  total?: number;
  chunkIndex?: number;
  chunkCount?: number;
  storageMode?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export function parseMorbidityFromCloudDocs(
  docs: MorbidityCloudDoc[]
): { initialized: boolean; records: Md19Record[] } {
  const md19Docs = docs.filter((d) => d.id.startsWith('md19_'));
  if (md19Docs.length === 0) {
    return { initialized: false, records: [] };
  }

  const byMonth = new Map<string, Md19Record[]>();
  md19Docs.forEach((docItem) => {
    if (docItem.id === MD19_META_DOC_ID) return;
    const monthKey = docItem.mes || docItem.id.replace(/^md19_/, '');
    const list = Array.isArray(docItem.records)
      ? docItem.records.map((r, idx) => normalizeMd19Record(r, idx))
      : [];
    byMonth.set(monthKey, list);
  });

  const merged: Md19Record[] = [];
  MD19_MONTHS.forEach((m) => {
    const list = byMonth.get(m);
    if (list && list.length > 0) merged.push(...list);
  });
  // Append any non-standard month docs if present
  byMonth.forEach((list, k) => {
    if (!(MD19_MONTHS as readonly string[]).includes(k) && list.length > 0) {
      merged.push(...list);
    }
  });

  return { initialized: true, records: merged };
}

export function buildMorbidityCloudBatchOps(
  prevRecords: Md19Record[],
  nextRecords: Md19Record[],
  updatedBy: string,
  forceAllMonths = false
): CloudBatchOp[] {
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();

  const groupByMonth = (list: Md19Record[]) => {
    const map = new Map<string, Md19Record[]>();
    MD19_MONTHS.forEach((m) => map.set(m, []));
    list.forEach((r) => {
      const m = r.mes || 'DICIEMBRE';
      const arr = map.get(m) || [];
      arr.push(r);
      map.set(m, arr);
    });
    return map;
  };

  const prevMap = groupByMonth(prevRecords);
  const nextMap = groupByMonth(nextRecords);

  const allMonths = new Set<string>([...prevMap.keys(), ...nextMap.keys()]);
  allMonths.forEach((mes) => {
    const prevList = prevMap.get(mes) || [];
    const nextList = nextMap.get(mes) || [];
    if (forceAllMonths || JSON.stringify(prevList) !== JSON.stringify(nextList)) {
      ops.push({
        type: 'set',
        colName: COLLECTIONS.MORBIDITY,
        docId: `md19_${mes}`,
        data: {
          mes,
          records: nextList,
          count: nextList.length,
          updatedAt: now,
          updatedBy,
        },
      });
    }
  });

  if (ops.length > 0 || forceAllMonths) {
    ops.push({
      type: 'set',
      colName: COLLECTIONS.MORBIDITY,
      docId: MD19_META_DOC_ID,
      data: {
        initialized: true,
        total: nextRecords.length,
        updatedAt: now,
        updatedBy,
      },
    });
  }

  return ops;
}

export const IMM_EMBEDDED_STORAGE_MODE = 'embedded_in_workers';

function normalizeCleanStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map((v) => String(v ?? '').trim()) : [];
}

function stableJsonForImm(data?: WorkerImmunizationData | null): string {
  if (!data) return '';
  return JSON.stringify({
    estadoDoc: (data.estadoDoc || '').trim(),
    fa: normalizeCleanStringArray(data.fa),
    tif: normalizeCleanStringArray(data.tif),
    hep: normalizeCleanStringArray(data.hep),
    tet: normalizeCleanStringArray(data.tet),
    cov: normalizeCleanStringArray(data.cov),
    inf: String(data.inf || '').trim(),
    sar: String(data.sar || '').trim(),
    customVaccines: data.customVaccines || {},
    doseDetails: data.doseDetails || {},
    extraCols: data.extraCols || {},
  });
}

export function isSameImmunizationData(
  a?: WorkerImmunizationData | null,
  b?: WorkerImmunizationData | null
): boolean {
  return stableJsonForImm(a) === stableJsonForImm(b);
}

export function extractImmunizationDataFromRecord(
  rec: VaccineWorkerRecord
): WorkerImmunizationData {
  const out: WorkerImmunizationData = {
    ...(rec.id ? { recordId: rec.id } : {}),
    ...(rec.estadoDoc ? { estadoDoc: rec.estadoDoc } : {}),
    fa: normalizeCleanStringArray(rec.fa),
    tif: normalizeCleanStringArray(rec.tif),
    hep: normalizeCleanStringArray(rec.hep),
    tet: normalizeCleanStringArray(rec.tet),
    cov: normalizeCleanStringArray(rec.cov),
    inf: String(rec.inf || '').trim(),
    sar: String(rec.sar || '').trim(),
    updatedAt: new Date().toISOString(),
  };
  if (rec.customVaccines && Object.keys(rec.customVaccines).length > 0) {
    out.customVaccines = rec.customVaccines;
  }
  if (rec.doseDetails && Object.keys(rec.doseDetails).length > 0) {
    out.doseDetails = rec.doseDetails;
  }
  if (rec.extraCols && Object.keys(rec.extraCols).length > 0) {
    out.extraCols = rec.extraCols;
  }
  return out;
}

export function buildVaccineWorkerRecordFromProfile(
  worker: WorkerProfile,
  idx = 0
): VaccineWorkerRecord | null {
  const imm = worker.immunizationData;
  if (!imm) return null;
  const isRetired = worker.estado === 'Retirado';
  const companyNorm = normalizeCompanyName(worker.company) || 'PECSAMBIENTE';
  const fechaRetiro = isRetired ? worker.fechaRetiro || '' : '';
  const estadoDoc = isRetired
    ? `RETIRADO${fechaRetiro ? ` (${fechaRetiro})` : ''}`
    : imm.estadoDoc && !imm.estadoDoc.toUpperCase().includes('RETIRAD')
      ? imm.estadoDoc
      : 'EN ESQUEMA';

  return normalizeVaccineWorker(
    {
      id: imm.recordId || `vac_w_${worker.workerId || idx}`,
      empresa: isRetired ? 'RETIRADOS' : companyNorm,
      empresaOrigen: companyNorm,
      activo: !isRetired,
      fechaRetiro,
      nombre: (worker.workerName || '').trim().toUpperCase(),
      cedula: (worker.workerId || '').trim(),
      cargo: (worker.workerRole || '').trim().toUpperCase(),
      area: (worker.workArea || '').trim().toUpperCase(),
      estadoDoc,
      fa: normalizeCleanStringArray(imm.fa),
      tif: normalizeCleanStringArray(imm.tif),
      hep: normalizeCleanStringArray(imm.hep),
      tet: normalizeCleanStringArray(imm.tet),
      cov: normalizeCleanStringArray(imm.cov),
      inf: String(imm.inf || '').trim(),
      sar: String(imm.sar || '').trim(),
      ...(imm.customVaccines ? { customVaccines: imm.customVaccines } : {}),
      ...(imm.doseDetails ? { doseDetails: imm.doseDetails } : {}),
      ...(imm.extraCols ? { extraCols: imm.extraCols } : {}),
    },
    idx
  );
}

export function deriveImmunizationWorkersFromProfiles(
  workers: WorkerProfile[]
): VaccineWorkerRecord[] {
  const out: VaccineWorkerRecord[] = [];
  workers.forEach((w, idx) => {
    const rec = buildVaccineWorkerRecordFromProfile(w, idx);
    if (rec) out.push(rec);
  });
  out.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
  return out;
}

export function buildImmunizationSchemeMetaOps(
  vaccineScheme: VaccineCatalogItem[],
  legacyChunkIdsOrCount: string[] | number,
  updatedBy: string
): CloudBatchOp[] {
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();
  const deleteIds = new Set<string>();
  if (Array.isArray(legacyChunkIdsOrCount)) {
    legacyChunkIdsOrCount.forEach((id) => {
      if (id && id.startsWith('dm16_CHUNK_')) deleteIds.add(id);
    });
  } else {
    for (let j = 0; j < legacyChunkIdsOrCount; j++) {
      deleteIds.add(`dm16_CHUNK_${j}`);
    }
  }
  deleteIds.forEach((docId) => {
    ops.push({
      type: 'delete',
      colName: COLLECTIONS.MORBIDITY,
      docId,
    });
  });

  ops.push({
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: DM16_META_DOC_ID,
    data: {
      initialized: true,
      storageMode: IMM_EMBEDDED_STORAGE_MODE,
      chunkCount: 0,
      total: 0,
      ...(vaccineScheme && vaccineScheme.length > 0 ? { vaccineScheme } : {}),
      updatedAt: now,
      updatedBy,
    },
  });

  return ops;
}

export function parseImmunizationsFromCloudDocs(
  docs: MorbidityCloudDoc[]
): {
  initialized: boolean;
  workers: VaccineWorkerRecord[];
  vaccineScheme?: VaccineCatalogItem[];
  chunkCount: number;
  storageMode?: string;
  legacyChunkIds: string[];
} {
  const dm16Docs = docs.filter((d) => d.id.startsWith('dm16_'));
  if (dm16Docs.length === 0) {
    return { initialized: false, workers: [], chunkCount: 0, legacyChunkIds: [] };
  }

  const metaDoc = dm16Docs.find((d) => d.id === DM16_META_DOC_ID);
  const chunkDocs = dm16Docs
    .filter((d) => d.id.startsWith('dm16_CHUNK_'))
    .sort((a, b) => {
      const ai = Number(a.chunkIndex ?? a.id.replace('dm16_CHUNK_', '')) || 0;
      const bi = Number(b.chunkIndex ?? b.id.replace('dm16_CHUNK_', '')) || 0;
      return ai - bi;
    });

  const activeChunkCount =
    typeof metaDoc?.chunkCount === 'number' ? metaDoc.chunkCount : chunkDocs.length;

  const workers: VaccineWorkerRecord[] = [];
  chunkDocs.forEach((cd, idx) => {
    const cIdx = Number(cd.chunkIndex ?? cd.id.replace('dm16_CHUNK_', '')) ?? idx;
    if (cIdx >= activeChunkCount) return;
    if (Array.isArray(cd.records)) {
      cd.records.forEach((raw, rIdx) => {
        workers.push(normalizeVaccineWorker(raw, workers.length + rIdx));
      });
    }
  });

  return {
    initialized: true,
    workers,
    vaccineScheme: Array.isArray(metaDoc?.vaccineScheme)
      ? normalizeVaccineScheme(metaDoc.vaccineScheme)
      : undefined,
    chunkCount: Math.max(activeChunkCount, chunkDocs.length),
    storageMode: metaDoc?.storageMode,
    legacyChunkIds: chunkDocs.map((cd) => cd.id),
  };
}

export function buildImmunizationsCloudBatchOps(
  nextWorkers: VaccineWorkerRecord[],
  prevChunkCount: number,
  updatedBy: string,
  vaccineScheme?: VaccineCatalogItem[]
): { ops: CloudBatchOp[]; newChunkCount: number } {
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();
  const newChunkCount =
    nextWorkers.length === 0 ? 0 : Math.ceil(nextWorkers.length / DM16_CHUNK_SIZE);

  for (let i = 0; i < newChunkCount; i++) {
    const slice = nextWorkers.slice(i * DM16_CHUNK_SIZE, (i + 1) * DM16_CHUNK_SIZE);
    ops.push({
      type: 'set',
      colName: COLLECTIONS.MORBIDITY,
      docId: `dm16_CHUNK_${i}`,
      data: {
        chunkIndex: i,
        records: slice,
        count: slice.length,
        updatedAt: now,
        updatedBy,
      },
    });
  }

  for (let j = newChunkCount; j < prevChunkCount; j++) {
    ops.push({
      type: 'delete',
      colName: COLLECTIONS.MORBIDITY,
      docId: `dm16_CHUNK_${j}`,
    });
  }

  ops.push({
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: DM16_META_DOC_ID,
    data: {
      initialized: true,
      chunkCount: newChunkCount,
      total: nextWorkers.length,
      ...(vaccineScheme && vaccineScheme.length > 0 ? { vaccineScheme } : {}),
      updatedAt: now,
      updatedBy,
    },
  });

  return { ops, newChunkCount };
}

// =========================================================================
// GRUPOS PRIORITARIOS (PECS-SSA-DM-07)
// =========================================================================
export function calculateBMIValue(
  pesoRaw: string | number | undefined | null,
  tallaRaw: string | number | undefined | null
): { num: number | null; label: string } {
  const p = Number(String(pesoRaw ?? '').replace(',', '.'));
  let t = Number(String(tallaRaw ?? '').replace(',', '.'));
  if (!p || !t || Number.isNaN(p) || Number.isNaN(t) || p <= 0 || t <= 0) {
    return { num: null, label: '' };
  }
  if (t > 3) t = t / 100;
  const imc = p / (t * t);
  let cat = 'Normal';
  if (imc < 18.5) cat = 'Bajo peso';
  else if (imc < 25) cat = 'Normal';
  else if (imc < 30) cat = 'Sobrepeso';
  else if (imc < 35) cat = 'Obesidad I';
  else if (imc < 40) cat = 'Obesidad II';
  else cat = 'Obesidad III';
  return { num: imc, label: `${imc.toFixed(2)} (${cat})` };
}

export function parseMetricNumber(
  raw: string | number | undefined | null
): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function normalizeHeightToCm(
  tallaRaw: string | number | undefined | null
): number | null {
  const t = parseMetricNumber(tallaRaw);
  if (t === null) return null;
  return t <= 3 ? Number((t * 100).toFixed(1)) : Number(t.toFixed(1));
}

export function normalizeWaistToCm(
  cinturaRaw: string | number | undefined | null
): number | null {
  const c = parseMetricNumber(cinturaRaw);
  if (c === null) return null;
  return c <= 3 ? Number((c * 100).toFixed(1)) : Number(c.toFixed(1));
}

export interface CardiometabolicRiskResult {
  tallaCm: number | null;
  cinturaCm: number | null;
  ratio: number | null;
  ratioLabel: string;
  riskLevel: 'low' | 'elevated' | null;
  title: string;
  description: string;
}

export function calculateWaistToHeightRisk(
  cinturaRaw: string | number | undefined | null,
  tallaRaw: string | number | undefined | null
): CardiometabolicRiskResult {
  const cinturaCm = normalizeWaistToCm(cinturaRaw);
  const tallaCm = normalizeHeightToCm(tallaRaw);
  if (cinturaCm === null || tallaCm === null || tallaCm <= 0) {
    return {
      tallaCm,
      cinturaCm,
      ratio: null,
      ratioLabel: '—',
      riskLevel: null,
      title: 'Pendiente de cálculo',
      description: '',
    };
  }
  const ratio = cinturaCm / tallaCm;
  const roundedRatio = Number(ratio.toFixed(2));
  const ratioLabel = ratio.toFixed(2).replace('.', ',');
  if (roundedRatio < 0.5) {
    return {
      tallaCm,
      cinturaCm,
      ratio,
      ratioLabel,
      riskLevel: 'low',
      title: 'Menor riesgo cardiometabólico',
      description: '',
    };
  }
  return {
    tallaCm,
    cinturaCm,
    ratio,
    ratioLabel,
    riskLevel: 'elevated',
    title: 'Mayor riesgo cardiometabólico',
    description: '',
  };
}

export function normalizeAnthropometryHistory(raw: unknown): AnthropometryEntry[] {
  if (!Array.isArray(raw)) return [];
  const list: AnthropometryEntry[] = [];
  const seenIds = new Set<string>();
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const e = item as Partial<AnthropometryEntry>;
    const peso = parseMetricNumber(e.peso);
    const talla = normalizeHeightToCm(e.talla);
    const cintura = normalizeWaistToCm(e.cintura);
    if (peso === null && talla === null && cintura === null) return;
    const id = String(e.id || `ANT-${idx}-${Date.now()}`);
    if (seenIds.has(id)) return;
    seenIds.add(id);
    const bmi = calculateBMIValue(peso, talla);
    const risk = calculateWaistToHeightRisk(cintura, talla);
    list.push({
      id,
      ...(e.sourceId ? { sourceId: String(e.sourceId) } : {}),
      fecha: String(e.fecha || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
      source:
        e.source === 'atenciones' ||
        e.source === 'grupos-prioritarios' ||
        e.source === 'certificados' ||
        e.source === 'historia-clinica'
          ? e.source
          : 'historia-clinica',
      peso: peso ?? '',
      talla: talla ?? '',
      cintura: cintura ?? '',
      imc: String(e.imc || bmi.label || ''),
      ratio: risk.ratio !== null ? risk.ratioLabel : String(e.ratio || ''),
      riskTitle: risk.ratio !== null ? risk.title : String(e.riskTitle || ''),
      updatedAt: String(e.updatedAt || new Date().toISOString()),
    });
  });
  return list.sort((a, b) =>
    `${b.fecha}|${b.updatedAt}`.localeCompare(`${a.fecha}|${a.updatedAt}`)
  );
}

export function upsertAnthropometryHistory(
  existingRaw: AnthropometryEntry[] | undefined,
  input: {
    sourceId?: string;
    fecha?: string;
    source: AnthropometrySource;
    peso?: string | number | null;
    talla?: string | number | null;
    cintura?: string | number | null;
  }
): AnthropometryEntry[] {
  const list = normalizeAnthropometryHistory(existingRaw);
  const peso = parseMetricNumber(input.peso);
  const talla = normalizeHeightToCm(input.talla);
  const cintura = normalizeWaistToCm(input.cintura);

  const cleanSourceId = (input.sourceId || '').trim();
  const cleanFecha =
    (input.fecha || '').trim().slice(0, 10) || new Date().toISOString().slice(0, 10);

  // Si se borran las 3 medidas en un sourceId concreto, eliminamos ese registro puntual sin dejar basura
  if (peso === null && talla === null && cintura === null) {
    return cleanSourceId ? list.filter((e) => e.sourceId !== cleanSourceId) : list;
  }

  const bmi = calculateBMIValue(peso, talla);
  const risk = calculateWaistToHeightRisk(cintura, talla);
  const nowIso = new Date().toISOString();

  // Evitar doble información:
  // 1) Coincidencia exacta por sourceId (misma atención / misma evolución / mismo certificado)
  // 2) En historia-clinica o base prioritaria sin cambio de fecha, actualizar registro del mismo día y origen
  // 3) Si en la misma fecha ya existe un registro idéntico en peso+talla+cintura, actualizarlo en sitio
  const matchIdx = list.findIndex((item) => {
    if (cleanSourceId && item.sourceId && item.sourceId === cleanSourceId) return true;
    if (
      item.fecha === cleanFecha &&
      item.source === input.source &&
      (input.source === 'historia-clinica' || !cleanSourceId)
    ) {
      return true;
    }
    if (
      item.fecha === cleanFecha &&
      parseMetricNumber(item.peso) === peso &&
      normalizeHeightToCm(item.talla) === talla &&
      normalizeWaistToCm(item.cintura) === cintura
    ) {
      return true;
    }
    return false;
  });

  const nextEntry: AnthropometryEntry = {
    id:
      matchIdx >= 0
        ? list[matchIdx].id
        : `ANT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...(cleanSourceId
      ? { sourceId: cleanSourceId }
      : matchIdx >= 0 && list[matchIdx].sourceId
        ? { sourceId: list[matchIdx].sourceId }
        : {}),
    fecha: cleanFecha,
    source: input.source,
    peso: peso ?? '',
    talla: talla ?? '',
    cintura: cintura ?? '',
    imc: bmi.label || '',
    ratio: risk.ratio !== null ? risk.ratioLabel : '',
    riskTitle: risk.ratio !== null ? risk.title : '',
    updatedAt: nowIso,
  };

  const nextList =
    matchIdx >= 0
      ? list.map((item, idx) => (idx === matchIdx ? nextEntry : item))
      : [nextEntry, ...list];

  return nextList.sort((a, b) =>
    `${b.fecha}|${b.updatedAt}`.localeCompare(`${a.fecha}|${a.updatedAt}`)
  );
}

export function parseEvolutionDiagnoses(ev: {
  diagnostico?: string;
  diagnosticos?: string[];
}): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const addItem = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  if (Array.isArray(ev.diagnosticos) && ev.diagnosticos.length > 0) {
    ev.diagnosticos.forEach((d) => addItem(String(d || '')));
  }
  if (ev.diagnostico) {
    String(ev.diagnostico)
      .split(/\s*\|\s*|\s*;\s*|\n+/)
      .forEach((part) => addItem(part));
  }
  return result;
}

export function normalizePriorityEvolution(
  raw: unknown,
  idx: number
): PriorityEvolution {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Partial<PriorityEvolution>;
  const fcVal =
    e.fc !== '' && e.fc !== undefined && e.fc !== null && !Number.isNaN(Number(e.fc))
      ? Number(e.fc)
      : '';
  const frVal =
    e.fr !== '' && e.fr !== undefined && e.fr !== null && !Number.isNaN(Number(e.fr))
      ? Number(e.fr)
      : '';
  const satVal =
    e.sato2 !== '' && e.sato2 !== undefined && e.sato2 !== null && !Number.isNaN(Number(e.sato2))
      ? Number(e.sato2)
      : '';
  const pesoVal = parseMetricNumber(e.peso) ?? '';
  const tallaVal = normalizeHeightToCm(e.talla) ?? '';
  const cinturaVal = normalizeWaistToCm(e.cintura) ?? '';

  const diagList = parseEvolutionDiagnoses({
    diagnostico: String(e.diagnostico || ''),
    diagnosticos: Array.isArray(e.diagnosticos)
      ? e.diagnosticos.map((d) => String(d || ''))
      : undefined,
  });

  return {
    id: String(e.id || `EV-${Date.now()}-${idx}`),
    fecha: String(e.fecha || ''),
    motivo: String(e.motivo || ''),
    evolucion: String(e.evolucion || ''),
    ta: String(e.ta || ''),
    fc: fcVal,
    fr: frVal,
    sato2: satVal,
    peso: pesoVal,
    ...(tallaVal !== '' ? { talla: tallaVal } : {}),
    ...(cinturaVal !== '' ? { cintura: cinturaVal } : {}),
    diagnostico: diagList.join(' | ') || String(e.diagnostico || ''),
    diagnosticos: diagList,
    tratamiento: String(e.tratamiento || ''),
    diasIncapacidad: Number(e.diasIncapacidad) || 0,
    proximaCita: String(e.proximaCita || ''),
  };
}

export function normalizePriorityWorker(
  raw: unknown,
  idx: number
): PriorityWorkerRecord {
  const w = (raw && typeof raw === 'object' ? raw : {}) as Partial<PriorityWorkerRecord>;
  const isRetirado = String(w.estado || '').toLowerCase() === 'retirado';
  const edadVal =
    w.edad !== '' && w.edad !== undefined && w.edad !== null && !Number.isNaN(Number(w.edad))
      ? Number(w.edad)
      : '';
  const pesoVal = parseMetricNumber(w.peso) ?? '';
  const tallaVal = normalizeHeightToCm(w.talla) ?? '';
  const cinturaVal = normalizeWaistToCm(w.cintura) ?? '';

  const prioRaw = String(w.prioridad || 'Moderado');
  const prioridad: PriorityLevel =
    prioRaw === 'Alto' || prioRaw === 'Moderado' || prioRaw === 'Control periódico'
      ? prioRaw
      : 'Moderado';

  const evs = Array.isArray(w.evoluciones)
    ? w.evoluciones.map((ev, eIdx) => normalizePriorityEvolution(ev, eIdx))
    : [];

  let proximaCita = String(w.proximaCita || '').trim();
  if (!proximaCita && evs.length > 0) {
    const latestWithCita = [...evs]
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
      .find((ev) => (ev.proximaCita || '').trim() !== '');
    if (latestWithCita?.proximaCita) proximaCita = latestWithCita.proximaCita.trim();
  }

  return {
    id: String(w.id || `PG-${Date.now()}-${idx}`),
    nombre: String(w.nombre || '').trim().toUpperCase(),
    cedula: String(w.cedula || '').trim(),
    fechaNac: String(w.fechaNac || ''),
    edad: edadVal,
    cargo: String(w.cargo || '').trim(),
    area: String(w.area || '').trim(),
    fechaInicio: String(w.fechaInicio || ''),
    peso: pesoVal,
    talla: tallaVal,
    ...(cinturaVal !== '' ? { cintura: cinturaVal } : {}),
    imc: String(w.imc || calculateBMIValue(pesoVal, tallaVal).label || ''),
    pa: String(w.pa || ''),
    sangre: String(w.sangre || ''),
    estado: isRetirado ? 'Retirado' : 'Activo',
    fechaRetiro: isRetirado ? String(w.fechaRetiro || '') : '',
    grupos: Array.isArray(w.grupos) ? w.grupos.map((g) => String(g).trim()).filter(Boolean) : [],
    prioridad,
    antPersonales: String(w.antPersonales || ''),
    antFamiliares: String(w.antFamiliares || ''),
    medicacion: String(w.medicacion || ''),
    proximaCita,
    proximaCitaNota: String(w.proximaCitaNota || ''),
    evoluciones: evs,
  };
}

export function loadInitialPriorityWorkers(): PriorityWorkerRecord[] {
  ensureLocalNonDirectoryCleanup();
  try {
    const saved = localStorage.getItem(PRIORITY_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item, i) => normalizePriorityWorker(item, i));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function savePriorityWorkersToLocal(workers: PriorityWorkerRecord[]): void {
  try {
    localStorage.setItem(PRIORITY_STORAGE_KEY, JSON.stringify(workers));
  } catch {
    // ignore quota errors
  }
}

export function loadInitialPriorityGroupsCatalog(): string[] {
  try {
    const raw = localStorage.getItem(PRIORITY_GROUPS_CATALOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((g) => String(g).trim()).filter(Boolean);
      }
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_PRIORITY_GROUPS];
}

export function savePriorityGroupsCatalogToLocal(groups: string[]): void {
  try {
    localStorage.setItem(PRIORITY_GROUPS_CATALOG_KEY, JSON.stringify(groups));
  } catch {
    // ignore
  }
}

export function loadInitialPriorityDiagnosisCatalog(): string[] {
  try {
    const raw = localStorage.getItem(PRIORITY_DIAGNOSIS_CATALOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((d) => String(d).trim()).filter(Boolean);
      }
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_PRIORITY_DIAGNOSES];
}

export function savePriorityDiagnosisCatalogToLocal(diagnoses: string[]): void {
  try {
    localStorage.setItem(PRIORITY_DIAGNOSIS_CATALOG_KEY, JSON.stringify(diagnoses));
  } catch {
    // ignore
  }
}

export function parsePriorityGroupsFromCloudDocs(docs: MorbidityCloudDoc[]): {
  initialized: boolean;
  workers: PriorityWorkerRecord[];
  priorityGroups?: string[];
  diagnosisCatalog?: string[];
  chunkCount: number;
} {
  const pgDocs = docs.filter((d) => d.id.startsWith('pg07_'));
  if (pgDocs.length === 0) {
    return { initialized: false, workers: [], chunkCount: 0 };
  }

  const metaDoc = pgDocs.find((d) => d.id === PG07_META_DOC_ID);
  const chunkDocs = pgDocs
    .filter((d) => d.id.startsWith('pg07_CHUNK_'))
    .sort((a, b) => {
      const ai = Number(a.chunkIndex ?? a.id.replace('pg07_CHUNK_', '')) || 0;
      const bi = Number(b.chunkIndex ?? b.id.replace('pg07_CHUNK_', '')) || 0;
      return ai - bi;
    });

  const activeChunkCount =
    typeof metaDoc?.chunkCount === 'number' ? metaDoc.chunkCount : chunkDocs.length;

  const workers: PriorityWorkerRecord[] = [];
  chunkDocs.forEach((cd, idx) => {
    const cIdx = Number(cd.chunkIndex ?? cd.id.replace('pg07_CHUNK_', '')) ?? idx;
    if (cIdx >= activeChunkCount) return;
    if (Array.isArray(cd.records)) {
      cd.records.forEach((raw, rIdx) => {
        workers.push(normalizePriorityWorker(raw, workers.length + rIdx));
      });
    }
  });

  return {
    initialized: true,
    workers,
    priorityGroups: Array.isArray(metaDoc?.priorityGroups)
      ? metaDoc.priorityGroups.map((g) => String(g).trim()).filter(Boolean)
      : undefined,
    diagnosisCatalog: Array.isArray(metaDoc?.diagnosisCatalog)
      ? metaDoc.diagnosisCatalog.map((d) => String(d).trim()).filter(Boolean)
      : undefined,
    chunkCount: Math.max(activeChunkCount, chunkDocs.length),
  };
}

export function buildPriorityGroupsCloudBatchOps(
  nextWorkers: PriorityWorkerRecord[],
  prevChunkCount: number,
  updatedBy: string,
  priorityGroups: string[],
  diagnosisCatalog: string[]
): { ops: CloudBatchOp[]; newChunkCount: number } {
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();
  const newChunkCount =
    nextWorkers.length === 0 ? 0 : Math.ceil(nextWorkers.length / PG07_CHUNK_SIZE);

  for (let i = 0; i < newChunkCount; i++) {
    const slice = nextWorkers.slice(i * PG07_CHUNK_SIZE, (i + 1) * PG07_CHUNK_SIZE);
    ops.push({
      type: 'set',
      colName: COLLECTIONS.MORBIDITY,
      docId: `pg07_CHUNK_${i}`,
      data: {
        chunkIndex: i,
        records: slice,
        count: slice.length,
        updatedAt: now,
        updatedBy,
      },
    });
  }

  for (let j = newChunkCount; j < prevChunkCount; j++) {
    ops.push({
      type: 'delete',
      colName: COLLECTIONS.MORBIDITY,
      docId: `pg07_CHUNK_${j}`,
    });
  }

  ops.push({
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: PG07_META_DOC_ID,
    data: {
      initialized: true,
      chunkCount: newChunkCount,
      total: nextWorkers.length,
      priorityGroups,
      diagnosisCatalog,
      updatedAt: now,
      updatedBy,
    },
  });

  return { ops, newChunkCount };
}

// =========================================================================
// PENDIENTES (ProgresoHub)
// =========================================================================
const VALID_PEND_COLORS: readonly PendColor[] = [
  'blue',
  'emerald',
  'indigo',
  'amber',
  'rose',
  'purple',
  'cyan',
];
const VALID_PEND_PRIOS: readonly PendPriority[] = ['Baja', 'Media', 'Alta', 'Crítica'];

export function normalizePendResponsibles(raw: unknown): PendResponsible[] {
  if (!Array.isArray(raw)) return [];
  const result: PendResponsible[] = [];
  const seen = new Set<string>();
  raw.forEach((item) => {
    if (typeof item === 'string') {
      const name = item.trim();
      if (!name) return;
      const key = `name:${name.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      result.push({ name });
      return;
    }
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<PendResponsible>;
    const name = String(obj.name || '').trim();
    const uid = String(obj.uid || '').trim();
    const email = String(obj.email || '').trim().toLowerCase();
    if (!name && !email) return;
    const key = uid
      ? `uid:${uid}`
      : email
        ? `email:${email}`
        : `name:${name.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({
      ...(uid ? { uid } : {}),
      ...(email ? { email } : {}),
      name: name || email,
    });
  });
  return result;
}

export function normalizePendActivity(raw: unknown, idx: number): PendActivity {
  const a = (raw && typeof raw === 'object' ? raw : {}) as Partial<PendActivity>;
  const prio = VALID_PEND_PRIOS.includes(a.priority as PendPriority)
    ? (a.priority as PendPriority)
    : 'Media';
  const responsibles = normalizePendResponsibles(a.responsibles);
  return {
    id: String(a.id || `act_${Date.now()}_${idx}`),
    title: String(a.title || 'Actividad'),
    desc: String(a.desc || ''),
    progress: Math.max(0, Math.min(100, Number(a.progress) || 0)),
    dueDate: String(a.dueDate || ''),
    priority: prio,
    ...(responsibles.length > 0 ? { responsibles } : {}),
    ...(a.closedBy ? { closedBy: String(a.closedBy).trim() } : {}),
    ...(a.closedAt ? { closedAt: String(a.closedAt).trim() } : {}),
  };
}

export function normalizePendSubsection(raw: unknown, idx: number): PendSubsection {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<PendSubsection>;
  return {
    id: String(s.id || `sub_${Date.now()}_${idx}`),
    name: String(s.name || 'Subsección'),
    collapsed: Boolean(s.collapsed),
    activities: Array.isArray(s.activities)
      ? s.activities.map((a, i) => normalizePendActivity(a, i))
      : [],
  };
}

export function normalizePendSection(raw: unknown, idx: number): PendSection {
  const sec = (raw && typeof raw === 'object' ? raw : {}) as Partial<PendSection>;
  const color = VALID_PEND_COLORS.includes(sec.color as PendColor)
    ? (sec.color as PendColor)
    : 'blue';
  return {
    id: String(sec.id || `sec_${Date.now()}_${idx}`),
    name: String(sec.name || 'Sección'),
    color,
    icon: String(sec.icon || 'folder-kanban'),
    collapsed: Boolean(sec.collapsed),
    subsections: Array.isArray(sec.subsections)
      ? sec.subsections.map((sb, i) => normalizePendSubsection(sb, i))
      : [],
  };
}

export function normalizePendQuickNote(raw: unknown, idx: number): PendQuickNote {
  const n = (raw && typeof raw === 'object' ? raw : {}) as Partial<PendQuickNote>;
  return {
    id: String(n.id || `note_${Date.now()}_${idx}`),
    text: String(n.text || ''),
    alarmDate: String(n.alarmDate || ''),
    urgent: Boolean(n.urgent),
    done: Boolean(n.done),
    createdAt: String(n.createdAt || new Date().toISOString()),
  };
}

export function buildDefaultPendSections(): PendSection[] {
  const now = new Date();
  const formatOffset = (hours: number) => {
    const d = new Date(now.getTime() + hours * 3600000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };

  return [
    {
      id: 'sec_sso_ops',
      name: 'Operaciones y Seguridad SSO',
      color: 'blue',
      icon: 'shield-check',
      collapsed: true,
      subsections: [
        {
          id: 'sub_sso_insp',
          name: 'Inspecciones y Cumplimiento Normativo',
          collapsed: true,
          activities: [
            {
              id: 'act_sso_1',
              title: 'Auditoría interna de protocolos operativos',
              desc: 'Revisar listas de verificación y firmas de conformidad.',
              progress: 100,
              dueDate: formatOffset(-48),
              priority: 'Alta',
            },
            {
              id: 'act_sso_2',
              title: 'Actualización de matriz de riesgos por puesto',
              desc: 'Incorporar controles preventivos en áreas críticas.',
              progress: 65,
              dueDate: formatOffset(14),
              priority: 'Crítica',
            },
          ],
        },
        {
          id: 'sub_sso_cap',
          name: 'Capacitación y Brigadas',
          collapsed: true,
          activities: [
            {
              id: 'act_sso_3',
              title: 'Taller de respuesta ante emergencias',
              desc: 'Simulacro práctico con brigadas.',
              progress: 30,
              dueDate: formatOffset(72),
              priority: 'Media',
            },
          ],
        },
      ],
    },
    {
      id: 'sec_salud_ocup',
      name: 'Vigilancia de la Salud Ocupacional',
      color: 'emerald',
      icon: 'heart-pulse',
      collapsed: true,
      subsections: [
        {
          id: 'sub_salud_seg',
          name: 'Seguimiento Médico e Inmunizaciones',
          collapsed: true,
          activities: [
            {
              id: 'act_salud_1',
              title: 'Consolidar atenciones mensuales MD-19 y stock vacunas',
              desc: 'Cruce con registro diario y próximos pedidos.',
              progress: 50,
              dueDate: formatOffset(36),
              priority: 'Alta',
            },
          ],
        },
      ],
    },
    {
      id: 'sec_botiquines',
      name: 'Botiquines',
      color: 'cyan',
      icon: 'briefcase-medical',
      collapsed: true,
      subsections: [],
    },
  ];
}

export function loadInitialPendSections(): PendSection[] {
  try {
    const saved = localStorage.getItem(PEND_STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item, i) => normalizePendSection(item, i));
      }
    }
  } catch {
    // fallback
  }
  return buildDefaultPendSections();
}

export function savePendSectionsToLocal(sections: PendSection[]): void {
  try {
    localStorage.setItem(PEND_STORAGE_KEY, JSON.stringify(sections));
  } catch {
    // ignore quota errors
  }
}

export function loadInitialPendNotes(): PendQuickNote[] {
  try {
    const saved = localStorage.getItem(PEND_NOTES_STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item, i) => normalizePendQuickNote(item, i));
      }
    }
  } catch {
    // fallback
  }
  return [
    {
      id: 'note_init_1',
      text: 'Confirmar cierre de reportes semanales SSO antes de las 16:00',
      alarmDate: '',
      urgent: true,
      done: false,
      createdAt: new Date().toISOString(),
    },
  ];
}

export function savePendNotesToLocal(notes: PendQuickNote[]): void {
  try {
    localStorage.setItem(PEND_NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // ignore quota errors
  }
}

export function parsePendFromCloudDocs(docs: MorbidityCloudDoc[]): {
  sectionsInitialized: boolean;
  sections: PendSection[];
  notesInitialized: boolean;
  notes: PendQuickNote[];
} {
  const dataDoc = docs.find((d) => d.id === PEND_DATA_DOC_ID);
  const notesDoc = docs.find((d) => d.id === PEND_NOTES_DOC_ID);

  return {
    sectionsInitialized: Boolean(dataDoc && dataDoc.initialized),
    sections: Array.isArray(dataDoc?.sections)
      ? dataDoc.sections.map((s, i) => normalizePendSection(s, i))
      : [],
    notesInitialized: Boolean(notesDoc && notesDoc.initialized),
    notes: Array.isArray(notesDoc?.quickNotes)
      ? notesDoc.quickNotes.map((n, i) => normalizePendQuickNote(n, i))
      : [],
  };
}

export function buildPendSectionsCloudOp(
  sections: PendSection[],
  updatedBy: string
): CloudBatchOp {
  return {
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: PEND_DATA_DOC_ID,
    data: {
      initialized: true,
      sections,
      updatedAt: new Date().toISOString(),
      updatedBy,
    },
  };
}

export function buildPendNotesCloudOp(
  quickNotes: PendQuickNote[],
  updatedBy: string
): CloudBatchOp {
  return {
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: PEND_NOTES_DOC_ID,
    data: {
      initialized: true,
      quickNotes,
      updatedAt: new Date().toISOString(),
      updatedBy,
    },
  };
}

// =========================================================================
// EMPRESAS Y ÁREAS OPERATIVAS COMPARTIDAS (Independientes por empresa)
// =========================================================================
export const DEFAULT_COMPANIES: CompanyAreasItem[] = [
  { id: 'PECSAMBIENTE', name: 'PECSAMBIENTE', areas: [...MD19_AREAS] },
  { id: 'PECSAGRO', name: 'PECSAGRO', areas: [...MD19_AREAS] },
];

export function normalizeCompanyName(raw: unknown): string {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  if (!clean) return '';
  if (clean === 'PECKSAMBIENTE' || clean === 'PECKSAMBIENTE S.A.' || clean === 'PECSAMBIENTE S.A.') {
    return 'PECSAMBIENTE';
  }
  return clean;
}

export function normalizeOperationalAreaName(raw: unknown): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function normalizeOperationalAreasList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...MD19_AREAS];
  const result: string[] = [];
  const seen = new Set<string>();
  raw.forEach((item) => {
    const clean = normalizeOperationalAreaName(item);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  });
  return result.length > 0 ? result : [...MD19_AREAS];
}

export function normalizeCompanyAreasList(
  rawCompanies: unknown,
  legacyAreas?: string[]
): CompanyAreasItem[] {
  const seedAreas =
    legacyAreas && legacyAreas.length > 0 ? normalizeOperationalAreasList(legacyAreas) : [...MD19_AREAS];

  if (!Array.isArray(rawCompanies) || rawCompanies.length === 0) {
    return [
      { id: 'PECSAMBIENTE', name: 'PECSAMBIENTE', areas: [...seedAreas] },
      { id: 'PECSAGRO', name: 'PECSAGRO', areas: [...MD19_AREAS] },
    ];
  }

  const result: CompanyAreasItem[] = [];
  const seen = new Set<string>();
  rawCompanies.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as { id?: unknown; name?: unknown; areas?: unknown };
    const cleanName = normalizeCompanyName(rec.name || rec.id);
    if (!cleanName || cleanName === 'RETIRADOS' || seen.has(cleanName)) return;
    seen.add(cleanName);
    result.push({
      id: cleanName,
      name: cleanName,
      areas: normalizeOperationalAreasList(rec.areas),
    });
  });

  if (!seen.has('PECSAMBIENTE')) {
    result.unshift({ id: 'PECSAMBIENTE', name: 'PECSAMBIENTE', areas: [...seedAreas] });
  }
  if (!seen.has('PECSAGRO')) {
    result.push({ id: 'PECSAGRO', name: 'PECSAGRO', areas: [...MD19_AREAS] });
  }
  return result;
}

export function flattenCompanyAreas(companies: CompanyAreasItem[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  companies.forEach((c) => {
    c.areas.forEach((area) => {
      const clean = normalizeOperationalAreaName(area);
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      result.push(clean);
    });
  });
  return result.length > 0 ? result : [...MD19_AREAS];
}

export function loadInitialOperationalAreas(): string[] {
  try {
    const saved = localStorage.getItem(AREAS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeOperationalAreasList(parsed);
      }
    }
  } catch {
    // fallback
  }
  return [...MD19_AREAS];
}

export function saveOperationalAreasToLocal(areas: string[]): void {
  try {
    localStorage.setItem(AREAS_STORAGE_KEY, JSON.stringify(areas));
  } catch {
    // ignore quota errors
  }
}

export function loadInitialCompanyAreas(): CompanyAreasItem[] {
  try {
    const saved = localStorage.getItem(COMPANIES_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeCompanyAreasList(parsed);
      }
    }
  } catch {
    // fallback
  }
  const legacyAreas = loadInitialOperationalAreas();
  return normalizeCompanyAreasList(null, legacyAreas);
}

export function saveCompanyAreasToLocal(companies: CompanyAreasItem[]): void {
  try {
    localStorage.setItem(COMPANIES_STORAGE_KEY, JSON.stringify(companies));
    saveOperationalAreasToLocal(flattenCompanyAreas(companies));
  } catch {
    // ignore quota errors
  }
}

export function parseAreasFromCloudDocs(docs: MorbidityCloudDoc[]): {
  initialized: boolean;
  areas: string[];
  companies: CompanyAreasItem[];
} {
  const areaDoc = docs.find((d) => d.id === AREAS_DATA_DOC_ID);
  if (!areaDoc || !areaDoc.initialized) {
    return { initialized: false, areas: [], companies: [] };
  }
  const legacyAreas = Array.isArray(areaDoc.areas)
    ? normalizeOperationalAreasList(areaDoc.areas)
    : [...MD19_AREAS];
  const companies = Array.isArray(areaDoc.companies)
    ? normalizeCompanyAreasList(areaDoc.companies, legacyAreas)
    : normalizeCompanyAreasList(null, legacyAreas);

  return {
    initialized: true,
    areas: flattenCompanyAreas(companies),
    companies,
  };
}

export function buildAreasCloudOp(
  companiesOrAreas: CompanyAreasItem[] | string[],
  updatedBy: string
): CloudBatchOp {
  const isCompanies =
    Array.isArray(companiesOrAreas) &&
    companiesOrAreas.length > 0 &&
    typeof companiesOrAreas[0] === 'object';
  const normalizedCompanies = isCompanies
    ? normalizeCompanyAreasList(companiesOrAreas)
    : normalizeCompanyAreasList(null, companiesOrAreas as string[]);
  const flatAreas = flattenCompanyAreas(normalizedCompanies);

  return {
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: AREAS_DATA_DOC_ID,
    data: {
      initialized: true,
      areas: flatAreas,
      companies: normalizedCompanies,
      updatedAt: new Date().toISOString(),
      updatedBy,
    },
  };
}

// =========================================================================
// DIRECTORIO DE USUARIOS DEL EQUIPO (Para asignación de responsables)
// =========================================================================
export function normalizeTeamMembersList(raw: unknown): TeamMemberDirectoryItem[] {
  if (!Array.isArray(raw)) return [];
  const map = new Map<string, TeamMemberDirectoryItem>();
  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<TeamMemberDirectoryItem>;
    const uid = String(obj.uid || '').trim();
    const email = String(obj.email || '').trim().toLowerCase();
    const fullName = String(obj.fullName || '').trim();
    if (!uid && !email && !fullName) return;
    const key = uid || email || fullName.toLowerCase();
    map.set(key, {
      uid,
      email,
      ...(obj.username ? { username: String(obj.username).trim() } : {}),
      fullName: fullName || email || uid,
      ...(obj.roleLabel ? { roleLabel: String(obj.roleLabel).trim() } : {}),
    });
  });
  return Array.from(map.values()).sort((a, b) =>
    a.fullName.localeCompare(b.fullName)
  );
}

export function loadInitialTeamUsers(): TeamMemberDirectoryItem[] {
  try {
    const raw = localStorage.getItem(TEAM_USERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return normalizeTeamMembersList(parsed);
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveTeamUsersToLocal(members: TeamMemberDirectoryItem[]): void {
  try {
    localStorage.setItem(TEAM_USERS_STORAGE_KEY, JSON.stringify(members));
  } catch {
    // ignore
  }
}

export function parseTeamUsersFromCloudDocs(docs: MorbidityCloudDoc[]): {
  initialized: boolean;
  members: TeamMemberDirectoryItem[];
} {
  const docItem = docs.find((d) => d.id === TEAM_USERS_DOC_ID);
  if (!docItem || !docItem.initialized) {
    return { initialized: false, members: [] };
  }
  return {
    initialized: true,
    members: normalizeTeamMembersList(docItem.members),
  };
}

export function buildTeamUsersCloudOp(
  members: TeamMemberDirectoryItem[],
  updatedBy: string
): CloudBatchOp {
  return {
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: TEAM_USERS_DOC_ID,
    data: {
      initialized: true,
      members: normalizeTeamMembersList(members),
      updatedAt: new Date().toISOString(),
      updatedBy,
    },
  };
}

// =========================================================================
// BOTIQUINES FIJOS (PECS-RE-SSA-09 A)
// =========================================================================
export const BOTIQUINES_DEFAULT_LOCATIONS: string[] = [
  'Base El Coca - Enfermería',
  'Bloque 61 - Dayuma (Campamento)',
  'Oficinas Administrativas',
  'Taller Mecánico / Mantenimiento',
  'Bodega General',
];

export function normalizeBotiquinItem(raw: unknown, idx: number): BotiquinItemEntry {
  const it = (raw && typeof raw === 'object' ? raw : {}) as Partial<BotiquinItemEntry>;
  const rawStatus = String(it.status || 'OK').toUpperCase();
  const status: BotiquinItemStatus =
    rawStatus === 'NO OK' || rawStatus === 'N/A' ? rawStatus : 'OK';
  return {
    row: typeof it.row === 'number' ? it.row : 10 + idx,
    minQty: Math.max(0, Number(it.minQty) || 0),
    name: String(it.name || ''),
    actualQty: Math.max(0, Number(it.actualQty) || 0),
    status,
    expiryDate: String(it.expiryDate || ''),
    observation: String(it.observation || ''),
    isExtra: Boolean(it.isExtra),
  };
}

export function normalizeBotiquinClass(raw: unknown): BotiquinClass | undefined {
  const clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
  if (!clean) return undefined;
  const exact = BOTIQUIN_CLASSES.find((c) => c === clean);
  if (exact) return exact;
  if (clean.includes('BOTIUIN') || clean.includes('BOTIQUIN') || clean === 'FIJO' || clean === 'FIJOS') {
    return 'BOTIQUINES FIJOS';
  }
  if (clean.includes('SHELTER')) return 'SHELTER';
  if (clean.includes('PROYECTO')) return 'PROYECTOS';
  if (clean.includes('CABEZAL')) return 'CABEZALES';
  if (clean.includes('CAMIONETA')) return 'CAMIONETAS';
  if (clean.includes('CAMION')) return 'CAMIONES';
  if (clean.includes('PESAD') || clean === 'M PESADA') return 'M. PESADA';
  if (clean.includes('ENAP') || clean.includes('VEHICULAR')) return 'VEHICULARES ENAP';
  return undefined;
}

export function normalizeBotiquinCatalogItem(
  raw: unknown,
  idx: number
): BotiquinCatalogItem | null {
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean) return null;
    return {
      id: `kit_${idx}_${clean.toLowerCase().replace(/\s+/g, '_')}`,
      clasificacion: 'BOTIQUINES FIJOS',
      registroPlaca: clean,
    };
  }
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<BotiquinCatalogItem>;
  const registroPlaca = String(obj.registroPlaca || '').trim();
  if (!registroPlaca) return null;
  const clasificacion = normalizeBotiquinClass(obj.clasificacion) || 'BOTIQUINES FIJOS';
  const ubicacion = String(obj.ubicacion || '').trim();
  const responsable = String(obj.responsable || '').trim();
  return {
    id: String(obj.id || `kit_${Date.now()}_${idx}`),
    clasificacion,
    registroPlaca,
    ...(ubicacion ? { ubicacion } : {}),
    ...(responsable ? { responsable } : {}),
  };
}

export function normalizeBotiquinCatalogList(raw: unknown): BotiquinCatalogItem[] {
  if (!Array.isArray(raw)) return [];
  const result: BotiquinCatalogItem[] = [];
  const seen = new Set<string>();
  raw.forEach((item, idx) => {
    const norm = normalizeBotiquinCatalogItem(item, idx);
    if (!norm) return;
    const key = `${(norm.clasificacion || 'BOTIQUINES FIJOS').toUpperCase()}__${norm.registroPlaca.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(norm);
  });
  return result;
}

export function normalizeBotiquinInspection(
  raw: unknown,
  idx: number
): BotiquinInspection {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<BotiquinInspection>;
  const registroPlaca = String(r.registroPlaca || '').trim();
  const clasificacion = normalizeBotiquinClass(r.clasificacion);
  return {
    id: String(r.id || `insp_${Date.now()}_${idx}`),
    ...(clasificacion ? { clasificacion } : {}),
    ...(registroPlaca ? { registroPlaca } : {}),
    responsable: String(r.responsable || '').trim(),
    ubicacion: String(r.ubicacion || '').trim(),
    fecha: String(r.fecha || ''),
    revisadoPor: String(r.revisadoPor || '').trim(),
    mantenimiento: r.mantenimiento === 'SÍ' ? 'SÍ' : 'NO',
    obsGenerales: String(r.obsGenerales || ''),
    firmaDataUrl: String(r.firmaDataUrl || ''),
    items: Array.isArray(r.items)
      ? r.items.map((item, i) => normalizeBotiquinItem(item, i))
      : [],
    ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
  };
}

export function loadInitialBotiquinInspections(): BotiquinInspection[] {
  try {
    const raw = localStorage.getItem(BOTIQUINES_INSPECTIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item, i) => normalizeBotiquinInspection(item, i));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveBotiquinInspectionsToLocal(list: BotiquinInspection[]): void {
  try {
    localStorage.setItem(BOTIQUINES_INSPECTIONS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadInitialBotiquinLocations(): string[] {
  try {
    const raw = localStorage.getItem(BOTIQUINES_LOCATIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((s) => String(s).trim()).filter(Boolean);
      }
    }
  } catch {
    // ignore
  }
  return [...BOTIQUINES_DEFAULT_LOCATIONS];
}

export function saveBotiquinLocationsToLocal(list: string[]): void {
  try {
    localStorage.setItem(BOTIQUINES_LOCATIONS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadInitialBotiquinResponsables(): string[] {
  try {
    const raw = localStorage.getItem(BOTIQUINES_RESPONSABLES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((s) => String(s).trim()).filter(Boolean);
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveBotiquinResponsablesToLocal(list: string[]): void {
  try {
    localStorage.setItem(BOTIQUINES_RESPONSABLES_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function loadInitialBotiquinCatalog(): BotiquinCatalogItem[] {
  try {
    const raw = localStorage.getItem(BOTIQUINES_CATALOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return normalizeBotiquinCatalogList(parsed);
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveBotiquinCatalogToLocal(list: BotiquinCatalogItem[]): void {
  try {
    localStorage.setItem(BOTIQUINES_CATALOG_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function parseBotiquinesFromCloudDocs(docs: MorbidityCloudDoc[]): {
  initialized: boolean;
  inspections: BotiquinInspection[];
  locations?: string[];
  responsables?: string[];
  kitCatalog?: BotiquinCatalogItem[];
  chunkCount: number;
} {
  const bDocs = docs.filter((d) => d.id.startsWith('botiquines_'));
  if (bDocs.length === 0) {
    return { initialized: false, inspections: [], chunkCount: 0 };
  }

  const metaDoc = bDocs.find((d) => d.id === BOTIQUINES_META_DOC_ID);
  const chunkDocs = bDocs
    .filter((d) => d.id.startsWith('botiquines_CHUNK_'))
    .sort((a, b) => {
      const ai = Number(a.chunkIndex ?? a.id.replace('botiquines_CHUNK_', '')) || 0;
      const bi = Number(b.chunkIndex ?? b.id.replace('botiquines_CHUNK_', '')) || 0;
      return ai - bi;
    });

  const activeChunkCount =
    typeof metaDoc?.chunkCount === 'number' ? metaDoc.chunkCount : chunkDocs.length;

  const inspections: BotiquinInspection[] = [];
  chunkDocs.forEach((cd, idx) => {
    const cIdx = Number(cd.chunkIndex ?? cd.id.replace('botiquines_CHUNK_', '')) ?? idx;
    if (cIdx >= activeChunkCount) return;
    if (Array.isArray(cd.records)) {
      cd.records.forEach((raw, rIdx) => {
        inspections.push(normalizeBotiquinInspection(raw, inspections.length + rIdx));
      });
    }
  });

  return {
    initialized: true,
    inspections,
    locations: Array.isArray(metaDoc?.locations)
      ? metaDoc.locations.map((s) => String(s).trim()).filter(Boolean)
      : undefined,
    responsables: Array.isArray(metaDoc?.responsables)
      ? metaDoc.responsables.map((s) => String(s).trim()).filter(Boolean)
      : undefined,
    kitCatalog: Array.isArray(metaDoc?.kitCatalog)
      ? normalizeBotiquinCatalogList(metaDoc.kitCatalog)
      : undefined,
    chunkCount: Math.max(activeChunkCount, chunkDocs.length),
  };
}

export function buildBotiquinesCloudBatchOps(
  nextInspections: BotiquinInspection[],
  prevChunkCount: number,
  updatedBy: string,
  locations: string[],
  responsables: string[],
  kitCatalog: BotiquinCatalogItem[] = []
): { ops: CloudBatchOp[]; newChunkCount: number } {
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();
  const newChunkCount =
    nextInspections.length === 0
      ? 0
      : Math.ceil(nextInspections.length / BOTIQUINES_CHUNK_SIZE);

  for (let i = 0; i < newChunkCount; i++) {
    const slice = nextInspections.slice(
      i * BOTIQUINES_CHUNK_SIZE,
      (i + 1) * BOTIQUINES_CHUNK_SIZE
    );
    ops.push({
      type: 'set',
      colName: COLLECTIONS.MORBIDITY,
      docId: `botiquines_CHUNK_${i}`,
      data: {
        chunkIndex: i,
        records: slice,
        count: slice.length,
        updatedAt: now,
        updatedBy,
      },
    });
  }

  for (let j = newChunkCount; j < prevChunkCount; j++) {
    ops.push({
      type: 'delete',
      colName: COLLECTIONS.MORBIDITY,
      docId: `botiquines_CHUNK_${j}`,
    });
  }

  ops.push({
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: BOTIQUINES_META_DOC_ID,
    data: {
      initialized: true,
      chunkCount: newChunkCount,
      total: nextInspections.length,
      locations,
      responsables,
      kitCatalog,
      updatedAt: now,
      updatedBy,
    },
  });

  return { ops, newChunkCount };
}

export const BOTIQUINES_PEND_SECTION_ID = 'sec_botiquines';

function slugifyBotiquinKey(val: string): string {
  return (
    val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'botiquin'
  );
}

function evalBotiquinExpiryForSync(
  expiryDate?: string,
  refDateStr?: string
): 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' {
  if (!expiryDate) return 'VALID';
  const ref = refDateStr ? new Date(`${refDateStr}T00:00:00`) : new Date();
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(ref.getTime())) return 'VALID';
  const diffDays = Math.ceil((exp.getTime() - ref.getTime()) / 86400000);
  if (diffDays < 0) return 'EXPIRED';
  if (diffDays <= 30) return 'EXPIRING_SOON';
  return 'VALID';
}

function addDaysToIsoDatetime(dateStr: string, offsetDays: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T09:00:00`)
    : new Date();
  if (Number.isNaN(base.getTime())) return '';
  base.setDate(base.getDate() + offsetDays);
  const offsetMs = base.getTimezoneOffset() * 60000;
  return new Date(base.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function syncBotiquinesIntoPendSections(
  sections: PendSection[],
  inspections: BotiquinInspection[],
  kitCatalog: BotiquinCatalogItem[]
): { sections: PendSection[]; changed: boolean } {
  const secIdx = sections.findIndex(
    (s) =>
      s.id === BOTIQUINES_PEND_SECTION_ID ||
      s.name.trim().toLowerCase() === 'botiquines'
  );
  const existingSection = secIdx >= 0 ? sections[secIdx] : null;
  let changed = secIdx < 0;

  // Map latest inspection per normalized plate (or fallback location)
  const latestByKitKey = new Map<string, BotiquinInspection>();
  const orderedInspections = [...inspections].sort((a, b) =>
    (b.fecha || '').localeCompare(a.fecha || '')
  );
  orderedInspections.forEach((ins) => {
    const placa = (ins.registroPlaca || '').trim();
    const label = placa || (ins.ubicacion ? `Sin placa (${ins.ubicacion})` : '');
    if (!label) return;
    const key = label.toLowerCase();
    if (!latestByKitKey.has(key)) {
      latestByKitKey.set(key, ins);
    }
  });

  // Collect ordered list of botiquín plate subsections
  const plateEntries: Array<{
    name: string;
    clasificacion: string;
    ubicacion: string;
    latestIns?: BotiquinInspection;
  }> = [];
  const seenKeys = new Set<string>();

  kitCatalog.forEach((kit) => {
    const name = kit.registroPlaca.trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    const latestIns = latestByKitKey.get(key);
    plateEntries.push({
      name,
      clasificacion: latestIns?.clasificacion || kit.clasificacion || '',
      ubicacion: latestIns?.ubicacion || kit.ubicacion || '',
      latestIns,
    });
  });

  latestByKitKey.forEach((ins, key) => {
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    const name =
      (ins.registroPlaca || '').trim() ||
      `Sin placa (${ins.ubicacion || 'Botiquín'})`;
    plateEntries.push({
      name,
      clasificacion: ins.clasificacion || '',
      ubicacion: ins.ubicacion || '',
      latestIns: ins,
    });
  });

  const nextSubsections: PendSubsection[] = existingSection
    ? existingSection.subsections.map((sb) => ({
        ...sb,
        activities: [...sb.activities],
      }))
    : [];

  plateEntries.forEach((entry) => {
    const plateSlug = slugifyBotiquinKey(entry.name);
    const targetSubId = `sub_botiquin_${plateSlug}`;
    let subIdx = nextSubsections.findIndex(
      (sb) =>
        sb.id === targetSubId ||
        sb.name.trim().toLowerCase() === entry.name.toLowerCase()
    );

    if (subIdx < 0) {
      nextSubsections.push({
        id: targetSubId,
        name: entry.name,
        collapsed: false,
        activities: [],
      });
      subIdx = nextSubsections.length - 1;
      changed = true;
    }

    const sub = nextSubsections[subIdx];
    const ins = entry.latestIns;
    if (!ins) return;

    const detailLines: string[] = [];
    let hasCritical = ins.mantenimiento === 'SÍ';
    let totalMissingUnits = 0;

    if (ins.mantenimiento === 'SÍ') {
      detailLines.push(
        `• [MANTENIMIENTO FÍSICO] Requiere limpieza/reparación${ins.obsGenerales ? `: ${ins.obsGenerales}` : '.'}`
      );
    }

    ins.items.forEach((item) => {
      const expState = evalBotiquinExpiryForSync(item.expiryDate, ins.fecha);
      const obsSuffix = item.observation ? ` (Obs: ${item.observation})` : '';

      if (expState === 'EXPIRED') {
        hasCritical = true;
        detailLines.push(
          `• [CADUCADO] ${item.name}: venció el ${item.expiryDate} (Mín: ${item.minQty}, Físico: ${item.actualQty})${obsSuffix}`
        );
      } else if (expState === 'EXPIRING_SOON') {
        detailLines.push(
          `• [PRÓX. VENCER] ${item.name}: caduca el ${item.expiryDate}${obsSuffix}`
        );
      }

      if (item.actualQty < item.minQty || (item.status === 'NO OK' && expState !== 'EXPIRED')) {
        const diff = Math.max(0, item.minQty - item.actualQty);
        totalMissingUnits += diff;
        detailLines.push(
          diff > 0
            ? `• [REPOSICIÓN] ${item.name}: faltan ${diff} unid. (Stock: ${item.actualQty}/${item.minQty})${obsSuffix}`
            : `• [NO OK] ${item.name}: marcado NO OK (Stock: ${item.actualQty}/${item.minQty})${obsSuffix}`
        );
      }
    });

    const consolidatedId = `act_kit_${plateSlug}_reposicion_total`;
    const legacyPrefix = `act_kit_${plateSlug}_`;

    // Clean up legacy per-item unstarted auto-tasks (without assigned responsibles or progress)
    const filteredActs = sub.activities.filter((a) => {
      if (!a.id.startsWith(legacyPrefix) || a.id === consolidatedId) return true;
      const hasUserWork =
        (a.responsibles && a.responsibles.length > 0) ||
        a.progress > 0 ||
        Boolean(a.closedBy);
      return hasUserWork;
    });
    if (filteredActs.length !== sub.activities.length) {
      sub.activities = filteredActs;
      changed = true;
    }

    if (detailLines.length > 0) {
      const headerLine = [
        entry.clasificacion ? `Clase: ${entry.clasificacion}` : '',
        entry.ubicacion ? `Ubicación: ${entry.ubicacion}` : '',
        ins.responsable ? `Resp. insp.: ${ins.responsable}` : '',
        ins.fecha ? `Fecha: ${ins.fecha}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      const fullDesc = [
        headerLine,
        ...detailLines,
        ins.obsGenerales && ins.mantenimiento !== 'SÍ'
          ? `Obs. generales: ${ins.obsGenerales}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const summarySuffix =
        totalMissingUnits > 0
          ? `${detailLines.length} novedades · Faltan ${totalMissingUnits} unid.`
          : `${detailLines.length} ${detailLines.length === 1 ? 'novedad' : 'novedades'}`;

      const consolidatedTask: PendActivity = {
        id: consolidatedId,
        title: `Reposición y novedades: ${entry.name} (${summarySuffix})`,
        desc: fullDesc,
        progress: 0,
        dueDate: addDaysToIsoDatetime(ins.fecha, hasCritical ? 1 : 3),
        priority: hasCritical ? 'Crítica' : 'Alta',
      };

      const existingIdx = sub.activities.findIndex((a) => a.id === consolidatedId);
      if (existingIdx < 0) {
        sub.activities.push(consolidatedTask);
        changed = true;
      } else {
        const cur = sub.activities[existingIdx];
        if (
          cur.desc !== consolidatedTask.desc ||
          cur.title !== consolidatedTask.title ||
          cur.priority !== consolidatedTask.priority
        ) {
          sub.activities[existingIdx] = {
            ...cur,
            title: consolidatedTask.title,
            desc: consolidatedTask.desc,
            priority: consolidatedTask.priority,
          };
          changed = true;
        }
      }
    }
  });

  const nextSection: PendSection = existingSection
    ? {
        ...existingSection,
        name: existingSection.name || 'Botiquines',
        subsections: nextSubsections,
      }
    : {
        id: BOTIQUINES_PEND_SECTION_ID,
        name: 'Botiquines',
        color: 'cyan',
        icon: 'briefcase-medical',
        collapsed: false,
        subsections: nextSubsections,
      };

  const nextSections =
    secIdx >= 0
      ? sections.map((s, idx) => (idx === secIdx ? nextSection : s))
      : [...sections, nextSection];

  return { sections: nextSections, changed };
}

export function normalizeInventoryItem(raw: unknown, idx: number): InventoryItem {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<InventoryItem>;
  const stockNum = Number(r.stock);
  const minNum = Number(r.minStock);
  const rawBatches = Array.isArray(r.batches) ? r.batches : [];
  const batches = rawBatches
    .map((b, bIdx) => {
      const obj = (b && typeof b === 'object' ? b : {}) as {
        id?: unknown;
        quantity?: unknown;
        lote?: unknown;
        expiryDate?: unknown;
      };
      const q = Number(obj.quantity);
      const lote = obj.lote ? String(obj.lote).trim() : '';
      const expiryDate = obj.expiryDate ? String(obj.expiryDate).slice(0, 10) : '';
      return {
        id: String(obj.id || `LOT-${Date.now()}-${idx}-${bIdx}`),
        quantity: Number.isFinite(q) && q >= 0 ? q : 0,
        ...(lote ? { lote } : {}),
        ...(expiryDate ? { expiryDate } : {}),
      };
    })
    .filter((b) => b.quantity > 0 || b.lote || b.expiryDate)
    .sort((a, b) => {
      if (a.expiryDate && b.expiryDate) return a.expiryDate.localeCompare(b.expiryDate);
      if (a.expiryDate) return -1;
      if (b.expiryDate) return 1;
      return 0;
    });

  const nearestBatch = batches.find((b) => b.quantity > 0) || batches[0];
  const resolvedLote = nearestBatch?.lote || (r.lote ? String(r.lote).trim() : '');
  const resolvedExpiry =
    nearestBatch?.expiryDate || (r.expiryDate ? String(r.expiryDate).slice(0, 10) : '');

  return {
    id: String(r.id || `INV-ITEM-${Date.now()}-${idx}`),
    ...(r.code ? { code: String(r.code).trim() } : {}),
    name: String(r.name || '').trim(),
    category: String(r.category || 'Insumos Médicos').trim() || 'Insumos Médicos',
    unit: String(r.unit || 'Unidad').trim() || 'Unidad',
    stock: Number.isFinite(stockNum) && stockNum >= 0 ? stockNum : 0,
    minStock: Number.isFinite(minNum) && minNum >= 0 ? minNum : 0,
    ...(resolvedLote ? { lote: resolvedLote } : {}),
    ...(resolvedExpiry ? { expiryDate: resolvedExpiry } : {}),
    ...(batches.length > 0 ? { batches } : {}),
    ...(r.location ? { location: String(r.location).trim() } : {}),
    ...(r.notes ? { notes: String(r.notes).trim() } : {}),
    updatedAt: String(r.updatedAt || new Date().toISOString()),
  };
}

export function normalizeInventoryMovement(
  raw: unknown,
  idx: number
): InventoryMovement {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<InventoryMovement>;
  const qty = Number(r.quantity);
  const before = Number(r.stockBefore);
  const after = Number(r.stockAfter);
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: String(r.id || `INV-MOV-${Date.now()}-${idx}`),
    itemId: String(r.itemId || ''),
    itemName: String(r.itemName || '').trim(),
    unit: String(r.unit || 'Unidad').trim() || 'Unidad',
    type: r.type === 'salida' ? 'salida' : 'entrada',
    quantity: Number.isFinite(qty) && qty > 0 ? qty : 0,
    stockBefore: Number.isFinite(before) && before >= 0 ? before : 0,
    stockAfter: Number.isFinite(after) && after >= 0 ? after : 0,
    fecha: String(r.fecha || today).slice(0, 10) || today,
    ...(r.hora ? { hora: String(r.hora).slice(0, 5) } : {}),
    ...(r.destination ? { destination: String(r.destination).trim() } : {}),
    ...(r.botiquinPlaca ? { botiquinPlaca: String(r.botiquinPlaca).trim() } : {}),
    ...(r.botiquinClase ? { botiquinClase: String(r.botiquinClase).trim() } : {}),
    ...(r.originOrSupplier
      ? { originOrSupplier: String(r.originOrSupplier).trim() }
      : {}),
    ...(r.lote ? { lote: String(r.lote).trim() } : {}),
    ...(r.expiryDate ? { expiryDate: String(r.expiryDate).slice(0, 10) } : {}),
    ...(r.responsible ? { responsible: String(r.responsible).trim() } : {}),
    ...(r.reference ? { reference: String(r.reference).trim() } : {}),
    ...(r.notes ? { notes: String(r.notes).trim() } : {}),
    ...(r.createdBy ? { createdBy: String(r.createdBy).trim() } : {}),
    createdAt: String(r.createdAt || new Date().toISOString()),
  };
}

export function loadInitialInventoryItems(): InventoryItem[] {
  try {
    const raw = localStorage.getItem(INVENTORY_ITEMS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item, idx) => normalizeInventoryItem(item, idx))
          .filter((item) => item.name !== '');
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveInventoryItemsToLocal(items: InventoryItem[]): void {
  try {
    localStorage.setItem(INVENTORY_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadInitialInventoryMovements(): InventoryMovement[] {
  try {
    const raw = localStorage.getItem(INVENTORY_MOVEMENTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((mov, idx) => normalizeInventoryMovement(mov, idx));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveInventoryMovementsToLocal(
  movements: InventoryMovement[]
): void {
  try {
    localStorage.setItem(
      INVENTORY_MOVEMENTS_STORAGE_KEY,
      JSON.stringify(movements)
    );
  } catch {
    // ignore
  }
}

export function loadInitialInventoryDestinations(): string[] {
  try {
    const raw = localStorage.getItem(INVENTORY_DESTINATIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(
          new Set(parsed.map((d) => String(d).trim()).filter(Boolean))
        );
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveInventoryDestinationsToLocal(destinations: string[]): void {
  try {
    localStorage.setItem(
      INVENTORY_DESTINATIONS_STORAGE_KEY,
      JSON.stringify(destinations)
    );
  } catch {
    // ignore
  }
}

export function parseInventoryFromCloudDocs(docs: MorbidityCloudDoc[]): {
  initialized: boolean;
  items: InventoryItem[];
  movements: InventoryMovement[];
  destinations: string[];
  chunkCount: number;
} {
  const invDocs = docs.filter((d) => d.id.startsWith('inventario_'));
  if (invDocs.length === 0) {
    return {
      initialized: false,
      items: [],
      movements: [],
      destinations: [],
      chunkCount: 0,
    };
  }

  const metaDoc = invDocs.find((d) => d.id === INVENTORY_META_DOC_ID) as
    | (MorbidityCloudDoc & {
        items?: unknown[];
        destinations?: unknown[];
      })
    | undefined;

  const chunkDocs = invDocs
    .filter((d) => d.id.startsWith('inventario_CHUNK_'))
    .sort((a, b) => {
      const ai = Number(a.chunkIndex ?? a.id.replace('inventario_CHUNK_', '')) || 0;
      const bi = Number(b.chunkIndex ?? b.id.replace('inventario_CHUNK_', '')) || 0;
      return ai - bi;
    });

  const activeChunkCount =
    typeof metaDoc?.chunkCount === 'number' ? metaDoc.chunkCount : chunkDocs.length;

  const items: InventoryItem[] = Array.isArray(metaDoc?.items)
    ? metaDoc.items
        .map((it, idx) => normalizeInventoryItem(it, idx))
        .filter((it) => it.name !== '')
    : [];

  const movements: InventoryMovement[] = [];
  chunkDocs.forEach((cd, idx) => {
    const cIdx = Number(cd.chunkIndex ?? cd.id.replace('inventario_CHUNK_', '')) ?? idx;
    if (cIdx >= activeChunkCount) return;
    if (Array.isArray(cd.records)) {
      cd.records.forEach((raw, rIdx) => {
        movements.push(normalizeInventoryMovement(raw, movements.length + rIdx));
      });
    }
  });

  const destinations = Array.isArray(metaDoc?.destinations)
    ? Array.from(
        new Set(metaDoc.destinations.map((d) => String(d).trim()).filter(Boolean))
      )
    : [];

  return {
    initialized: true,
    items,
    movements,
    destinations,
    chunkCount: Math.max(activeChunkCount, chunkDocs.length),
  };
}

export function buildInventoryCloudBatchOps(
  items: InventoryItem[],
  movements: InventoryMovement[],
  destinations: string[],
  prevChunkCount: number,
  updatedBy: string
): { ops: CloudBatchOp[]; newChunkCount: number } {
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();
  const newChunkCount =
    movements.length === 0
      ? 0
      : Math.ceil(movements.length / INVENTORY_CHUNK_SIZE);

  for (let i = 0; i < newChunkCount; i++) {
    const slice = movements.slice(
      i * INVENTORY_CHUNK_SIZE,
      (i + 1) * INVENTORY_CHUNK_SIZE
    );
    ops.push({
      type: 'set',
      colName: COLLECTIONS.MORBIDITY,
      docId: `inventario_CHUNK_${i}`,
      data: {
        chunkIndex: i,
        records: slice,
        count: slice.length,
        updatedAt: now,
        updatedBy,
      },
    });
  }

  for (let j = newChunkCount; j < prevChunkCount; j++) {
    ops.push({
      type: 'delete',
      colName: COLLECTIONS.MORBIDITY,
      docId: `inventario_CHUNK_${j}`,
    });
  }

  ops.push({
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: INVENTORY_META_DOC_ID,
    data: {
      initialized: true,
      items,
      destinations,
      itemCount: items.length,
      movementCount: movements.length,
      chunkCount: newChunkCount,
      updatedAt: now,
      updatedBy,
    },
  });

  return { ops, newChunkCount };
}

// =============================================================================
// DISPENSADORES DE AGUA (PECS-SSA-DM-10) — Local + Cloud Sync (morbilidad_mensual)
// =============================================================================
const WATER_DISPENSERS_LOCAL_KEY = 'pecs_water_dispensers_v1';
const WATER_DISPENSERS_CATALOG_KEY = 'pecs_water_dispensers_catalog_v1';

function normalizeWaterDispenserScore(raw: unknown): WaterDispenserScoreChoice {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'SI' || s === 'SÍ') return 'SI';
  if (s === 'NO') return 'NO';
  return '';
}

export function normalizeWaterDispenserInspection(
  raw: unknown,
  fallbackIdx = 0
): WaterDispenserInspection {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: WaterDispenserItemEntry[] = WATER_DISPENSER_ASPECTS.map((aspect, idx) => {
    const it = (rawItems[idx] && typeof rawItems[idx] === 'object'
      ? rawItems[idx]
      : {}) as Record<string, unknown>;
    return {
      item: Number(it.item) || idx + 1,
      aspect: String(it.aspect || aspect),
      score: normalizeWaterDispenserScore(it.score),
      observation: String(it.observation || ''),
    };
  });
  const computedScore = items.reduce((acc, r) => acc + (r.score === 'SI' ? 1 : 0), 0);
  return {
    id: String(obj.id || `disp-${Date.now()}-${fallbackIdx}`),
    dispenserId: obj.dispenserId ? String(obj.dispenserId) : undefined,
    codigo: obj.codigo ? String(obj.codigo) : undefined,
    responsable: String(obj.responsable || '').trim(),
    ubicacion: String(obj.ubicacion || '').trim(),
    fecha: String(obj.fecha || '').trim(),
    hora: String(obj.hora || '').trim(),
    items,
    score: computedScore,
    obsGenerales: String(obj.obsGenerales || ''),
    firmaMedicoDataUrl: obj.firmaMedicoDataUrl ? String(obj.firmaMedicoDataUrl) : undefined,
    firmaAreaDataUrl: obj.firmaAreaDataUrl ? String(obj.firmaAreaDataUrl) : undefined,
    updatedAt: obj.updatedAt ? String(obj.updatedAt) : undefined,
  };
}

export function normalizeWaterDispenserCatalog(raw: unknown): WaterDispenserCatalogItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const ubicacion = String(obj.ubicacion || '').trim();
      if (!ubicacion) return null;
      return {
        id: String(obj.id || `dcat-${idx}-${ubicacion.slice(0, 8)}`),
        codigo: obj.codigo ? String(obj.codigo).trim() : undefined,
        ubicacion,
        responsable: String(obj.responsable || '').trim(),
        area: obj.area ? String(obj.area).trim() : undefined,
      } as WaterDispenserCatalogItem;
    })
    .filter((x): x is WaterDispenserCatalogItem => Boolean(x));
}

export function loadWaterDispensersFromLocal(): WaterDispenserInspection[] {
  try {
    const raw = localStorage.getItem(WATER_DISPENSERS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((r, i) => normalizeWaterDispenserInspection(r, i))
      : [];
  } catch {
    return [];
  }
}

export function saveWaterDispensersToLocal(list: WaterDispenserInspection[]): void {
  try {
    localStorage.setItem(WATER_DISPENSERS_LOCAL_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export function loadWaterDispenserCatalogFromLocal(): WaterDispenserCatalogItem[] {
  try {
    const raw = localStorage.getItem(WATER_DISPENSERS_CATALOG_KEY);
    if (!raw) return [];
    return normalizeWaterDispenserCatalog(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveWaterDispenserCatalogToLocal(list: WaterDispenserCatalogItem[]): void {
  try {
    localStorage.setItem(WATER_DISPENSERS_CATALOG_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function parseWaterDispensersFromCloudDocs(docs: MorbidityCloudDoc[]): {
  initialized: boolean;
  inspections: WaterDispenserInspection[];
  catalog?: WaterDispenserCatalogItem[];
  chunkCount: number;
} {
  const dDocs = docs.filter((d) => d.id.startsWith('dispensadores_'));
  if (dDocs.length === 0) {
    return { initialized: false, inspections: [], chunkCount: 0 };
  }
  const metaDoc = dDocs.find((d) => d.id === WATER_DISPENSERS_META_DOC_ID);
  const chunkDocs = dDocs
    .filter((d) => d.id.startsWith('dispensadores_CHUNK_'))
    .sort((a, b) => {
      const ai = Number(a.chunkIndex ?? a.id.replace('dispensadores_CHUNK_', '')) || 0;
      const bi = Number(b.chunkIndex ?? b.id.replace('dispensadores_CHUNK_', '')) || 0;
      return ai - bi;
    });
  const activeChunkCount =
    typeof metaDoc?.chunkCount === 'number' ? metaDoc.chunkCount : chunkDocs.length;
  const inspections: WaterDispenserInspection[] = [];
  chunkDocs.forEach((cd, idx) => {
    const cIdx = Number(cd.chunkIndex ?? cd.id.replace('dispensadores_CHUNK_', '')) ?? idx;
    if (cIdx >= activeChunkCount) return;
    if (Array.isArray(cd.records)) {
      cd.records.forEach((raw, rIdx) => {
        inspections.push(normalizeWaterDispenserInspection(raw, inspections.length + rIdx));
      });
    }
  });
  return {
    initialized: true,
    inspections,
    catalog: Array.isArray(metaDoc?.catalog)
      ? normalizeWaterDispenserCatalog(metaDoc.catalog)
      : undefined,
    chunkCount: Math.max(activeChunkCount, chunkDocs.length),
  };
}

export function buildWaterDispensersCloudBatchOps(
  nextInspections: WaterDispenserInspection[],
  prevChunkCount: number,
  updatedBy: string,
  catalog: WaterDispenserCatalogItem[] = []
): { ops: CloudBatchOp[]; newChunkCount: number } {
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();
  const newChunkCount =
    nextInspections.length === 0
      ? 0
      : Math.ceil(nextInspections.length / WATER_DISPENSERS_CHUNK_SIZE);

  for (let i = 0; i < newChunkCount; i++) {
    const slice = nextInspections.slice(
      i * WATER_DISPENSERS_CHUNK_SIZE,
      (i + 1) * WATER_DISPENSERS_CHUNK_SIZE
    );
    ops.push({
      type: 'set',
      colName: COLLECTIONS.MORBIDITY,
      docId: `dispensadores_CHUNK_${i}`,
      data: {
        chunkIndex: i,
        records: slice,
        count: slice.length,
        updatedAt: now,
        updatedBy,
      },
    });
  }

  for (let j = newChunkCount; j < prevChunkCount; j++) {
    ops.push({
      type: 'delete',
      colName: COLLECTIONS.MORBIDITY,
      docId: `dispensadores_CHUNK_${j}`,
    });
  }

  ops.push({
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: WATER_DISPENSERS_META_DOC_ID,
    data: {
      initialized: true,
      chunkCount: newChunkCount,
      total: nextInspections.length,
      catalog,
      updatedAt: now,
      updatedBy,
    },
  });

  return { ops, newChunkCount };
}

// =============================================================================
// INSPECCIONES DE CUMPLIMIENTO C / NC / NA:
//   - PECS-RE-SSA-28 (Cocina y Comedor) -> prefix 'cocina_'
//   - PECS-RE-SSA-27 (Campamento)       -> prefix 'campamento_'
// Reutiliza morbilidad_mensual (sin cambios en reglas de Firestore).
// =============================================================================
type ComplianceFormCode = 'PECS-RE-SSA-28' | 'PECS-RE-SSA-27';

const COMPLIANCE_SYNC_CFG: Record<
  ComplianceFormCode,
  {
    prefix: string;
    metaDocId: string;
    localKey: string;
    catalogKey: string;
  }
> = {
  'PECS-RE-SSA-28': {
    prefix: 'cocina_',
    metaDocId: KITCHEN_META_DOC_ID,
    localKey: 'pecs_kitchen_inspections_v1',
    catalogKey: 'pecs_kitchen_catalog_v1',
  },
  'PECS-RE-SSA-27': {
    prefix: 'campamento_',
    metaDocId: CAMP_META_DOC_ID,
    localKey: 'pecs_camp_inspections_v1',
    catalogKey: 'pecs_camp_catalog_v1',
  },
};

function normalizeComplianceChoice(raw: unknown): ComplianceChoice {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'C') return 'C';
  if (s === 'NC') return 'NC';
  if (s === 'NA' || s === 'N/A') return 'NA';
  return '';
}

export function normalizeComplianceInspection(
  raw: unknown,
  formCode: ComplianceFormCode,
  fallbackIdx = 0
): ComplianceInspectionRecord {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: ComplianceChecklistItem[] = rawItems
    .map((entry, idx) => {
      const it = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      return {
        item: Number(it.item) || idx + 1,
        aspect: String(it.aspect || ''),
        section: String(it.section || ''),
        ...(it.subsection ? { subsection: String(it.subsection) } : {}),
        status: normalizeComplianceChoice(it.status),
        observation: String(it.observation || ''),
      };
    })
    .filter((it) => it.aspect !== '' || it.section !== '');

  return {
    id: String(obj.id || `${COMPLIANCE_SYNC_CFG[formCode].prefix}${Date.now()}-${fallbackIdx}`),
    formCode,
    ...(obj.catalogId ? { catalogId: String(obj.catalogId) } : {}),
    ...(obj.codigo ? { codigo: String(obj.codigo) } : {}),
    responsable: String(obj.responsable || '').trim(),
    lugar: String(obj.lugar || '').trim(),
    fecha: String(obj.fecha || '').trim(),
    hora: String(obj.hora || '').trim(),
    items,
    obsGenerales: String(obj.obsGenerales || ''),
    ...(obj.firmaMedicoDataUrl ? { firmaMedicoDataUrl: String(obj.firmaMedicoDataUrl) } : {}),
    ...(obj.firmaSsaDataUrl ? { firmaSsaDataUrl: String(obj.firmaSsaDataUrl) } : {}),
    ...(obj.firmaAreaDataUrl ? { firmaAreaDataUrl: String(obj.firmaAreaDataUrl) } : {}),
    ...(obj.updatedAt ? { updatedAt: String(obj.updatedAt) } : {}),
  };
}

export function normalizeComplianceCatalog(raw: unknown): ComplianceCatalogItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const lugar = String(obj.lugar || '').trim();
      if (!lugar) return null;
      return {
        id: String(obj.id || `ccat-${idx}-${lugar.slice(0, 8)}`),
        ...(obj.codigo ? { codigo: String(obj.codigo).trim() } : {}),
        lugar,
        responsable: String(obj.responsable || '').trim(),
        ...(obj.area ? { area: String(obj.area).trim() } : {}),
      } as ComplianceCatalogItem;
    })
    .filter((x): x is ComplianceCatalogItem => Boolean(x));
}

export function loadComplianceFromLocal(
  formCode: ComplianceFormCode
): ComplianceInspectionRecord[] {
  try {
    const raw = localStorage.getItem(COMPLIANCE_SYNC_CFG[formCode].localKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((r, i) => normalizeComplianceInspection(r, formCode, i))
      : [];
  } catch {
    return [];
  }
}

export function saveComplianceToLocal(
  formCode: ComplianceFormCode,
  list: ComplianceInspectionRecord[]
): void {
  try {
    localStorage.setItem(COMPLIANCE_SYNC_CFG[formCode].localKey, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

export function loadComplianceCatalogFromLocal(
  formCode: ComplianceFormCode
): ComplianceCatalogItem[] {
  try {
    const raw = localStorage.getItem(COMPLIANCE_SYNC_CFG[formCode].catalogKey);
    if (!raw) return [];
    return normalizeComplianceCatalog(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveComplianceCatalogToLocal(
  formCode: ComplianceFormCode,
  list: ComplianceCatalogItem[]
): void {
  try {
    localStorage.setItem(COMPLIANCE_SYNC_CFG[formCode].catalogKey, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function parseComplianceFromCloudDocs(
  docs: MorbidityCloudDoc[],
  formCode: ComplianceFormCode
): {
  initialized: boolean;
  inspections: ComplianceInspectionRecord[];
  catalog?: ComplianceCatalogItem[];
  chunkCount: number;
} {
  const cfg = COMPLIANCE_SYNC_CFG[formCode];
  const matchedDocs = docs.filter((d) => d.id.startsWith(cfg.prefix));
  if (matchedDocs.length === 0) {
    return { initialized: false, inspections: [], chunkCount: 0 };
  }
  const metaDoc = matchedDocs.find((d) => d.id === cfg.metaDocId);
  const chunkPrefix = `${cfg.prefix}CHUNK_`;
  const chunkDocs = matchedDocs
    .filter((d) => d.id.startsWith(chunkPrefix))
    .sort((a, b) => {
      const ai = Number(a.chunkIndex ?? a.id.replace(chunkPrefix, '')) || 0;
      const bi = Number(b.chunkIndex ?? b.id.replace(chunkPrefix, '')) || 0;
      return ai - bi;
    });
  const activeChunkCount =
    typeof metaDoc?.chunkCount === 'number' ? metaDoc.chunkCount : chunkDocs.length;
  const inspections: ComplianceInspectionRecord[] = [];
  chunkDocs.forEach((cd, idx) => {
    const cIdx = Number(cd.chunkIndex ?? cd.id.replace(chunkPrefix, '')) ?? idx;
    if (cIdx >= activeChunkCount) return;
    if (Array.isArray(cd.records)) {
      cd.records.forEach((raw, rIdx) => {
        inspections.push(
          normalizeComplianceInspection(raw, formCode, inspections.length + rIdx)
        );
      });
    }
  });
  return {
    initialized: true,
    inspections,
    catalog: Array.isArray(metaDoc?.catalog)
      ? normalizeComplianceCatalog(metaDoc.catalog)
      : undefined,
    chunkCount: Math.max(activeChunkCount, chunkDocs.length),
  };
}

export function buildComplianceCloudBatchOps(
  formCode: ComplianceFormCode,
  nextInspections: ComplianceInspectionRecord[],
  prevChunkCount: number,
  updatedBy: string,
  catalog: ComplianceCatalogItem[] = []
): { ops: CloudBatchOp[]; newChunkCount: number } {
  const cfg = COMPLIANCE_SYNC_CFG[formCode];
  const chunkPrefix = `${cfg.prefix}CHUNK_`;
  const ops: CloudBatchOp[] = [];
  const now = new Date().toISOString();
  const newChunkCount =
    nextInspections.length === 0
      ? 0
      : Math.ceil(nextInspections.length / COMPLIANCE_CHUNK_SIZE);

  for (let i = 0; i < newChunkCount; i++) {
    const slice = nextInspections.slice(
      i * COMPLIANCE_CHUNK_SIZE,
      (i + 1) * COMPLIANCE_CHUNK_SIZE
    );
    ops.push({
      type: 'set',
      colName: COLLECTIONS.MORBIDITY,
      docId: `${chunkPrefix}${i}`,
      data: {
        chunkIndex: i,
        records: slice,
        count: slice.length,
        updatedAt: now,
        updatedBy,
      },
    });
  }

  for (let j = newChunkCount; j < prevChunkCount; j++) {
    ops.push({
      type: 'delete',
      colName: COLLECTIONS.MORBIDITY,
      docId: `${chunkPrefix}${j}`,
    });
  }

  ops.push({
    type: 'set',
    colName: COLLECTIONS.MORBIDITY,
    docId: cfg.metaDocId,
    data: {
      initialized: true,
      chunkCount: newChunkCount,
      total: nextInspections.length,
      catalog,
      updatedAt: now,
      updatedBy,
    },
  });

  return { ops, newChunkCount };
}





