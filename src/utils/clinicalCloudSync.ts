import { SEED_DATA } from '../data/morbiditySeed2026';
import { COLLECTIONS, type CloudBatchOp } from '../services/firebase';
import {
  MD19_MONTHS,
  type Md19Record,
  type VaccineWorkerRecord,
} from '../types/sso';

export const MORB_STORAGE_KEY = 'pecs_ssa_md19_morbilidad_2026_v1';
export const IMM_STORAGE_KEY = 'pecs_ssa_dm16_vacunas_v2';

export const MD19_META_DOC_ID = 'md19_META';
export const DM16_META_DOC_ID = 'dm16_META';
const DM16_CHUNK_SIZE = 250;

export function unpackMorbiditySeed(): Md19Record[] {
  return SEED_DATA.map((r, idx) => ({
    id: `R-${idx + 1}`,
    mes: r.m,
    fecha: r.f,
    hora: r.h,
    areaIdx: r.a,
    nombre: r.n,
    cargo: r.c,
    edad: r.e,
    sexo: r.s === 'F' ? 'F' : 'M',
    grupoEdadIdx: r.g,
    inmun: r.i ? [...r.i] : [0, 0, 0, 0],
    motivo: r.mo ? [...r.mo] : [0, 0, 0, 0, 0, 0, 0, 0],
    dx: r.dx || '',
    enf: r.en ? [...r.en] : [0, 0, 0],
    acc: r.ac ? [...r.ac] : [0, 0, 0],
    med: r.me || '',
    pat: r.pa ? [...r.pa] : new Array(17).fill(0),
  }));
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
  return {
    id: String(r.id || `R-${Date.now()}-${fallbackIdx}`),
    mes: String(r.mes || 'DICIEMBRE').toUpperCase(),
    fecha: String(r.fecha || ''),
    hora: String(r.hora || ''),
    areaIdx: typeof r.areaIdx === 'number' ? r.areaIdx : 0,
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
  };
}

export function loadInitialMorbidityRecords(): Md19Record[] {
  try {
    const saved = localStorage.getItem(MORB_STORAGE_KEY);
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.map((item, idx) => normalizeMd19Record(item, idx));
      }
    }
  } catch {
    // fallback to seed below
  }
  const seeded = unpackMorbiditySeed();
  saveMorbidityToLocal(seeded);
  return seeded;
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
    fa: [0, 1].map((i) => String(r.fa?.[i] || '')),
    tif: [0, 1].map((i) => String(r.tif?.[i] || '')),
    hep: [0, 1, 2, 3, 4, 5].map((i) => String(r.hep?.[i] || '')),
    tet: [0, 1, 2, 3, 4, 5, 6].map((i) => String(r.tet?.[i] || '')),
    cov: [0, 1, 2, 3].map((i) => String(r.cov?.[i] || '')),
    inf: String(r.inf || ''),
    sar: String(r.sar || ''),
    extraCols: r.extraCols || {},
  };
}

export function loadInitialImmunizationWorkers(): VaccineWorkerRecord[] {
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

export interface MorbidityCloudDoc {
  id: string;
  mes?: string;
  records?: unknown[];
  initialized?: boolean;
  total?: number;
  chunkIndex?: number;
  chunkCount?: number;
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

export function parseImmunizationsFromCloudDocs(
  docs: MorbidityCloudDoc[]
): { initialized: boolean; workers: VaccineWorkerRecord[]; chunkCount: number } {
  const dm16Docs = docs.filter((d) => d.id.startsWith('dm16_'));
  if (dm16Docs.length === 0) {
    return { initialized: false, workers: [], chunkCount: 0 };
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
    chunkCount: Math.max(activeChunkCount, chunkDocs.length),
  };
}

export function buildImmunizationsCloudBatchOps(
  nextWorkers: VaccineWorkerRecord[],
  prevChunkCount: number,
  updatedBy: string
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
      updatedAt: now,
      updatedBy,
    },
  });

  return { ops, newChunkCount };
}
