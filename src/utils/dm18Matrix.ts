import * as XLSX from 'xlsx';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  normalizeBirthDateToISO,
  type OccupationalExamAptitude,
  type OccupationalExamRecord,
  type OccupationalExamType,
  type WorkerProfile,
} from '../types/sso';
import { normalizeCompanyName, parseMetricNumber } from './clinicalCloudSync';
import { getBrandConfig, sanitizeFilenameToken } from './brandingConfig';

export interface Dm18ColumnGroup {
  id: 'gen' | 'bio' | 'qui' | 'lab' | 'esp' | 'ant' | 'dia';
  title: string;
  start: number;
  end: number;
  headerBgClass: string;
}

export const DM18_COLUMN_GROUPS: Dm18ColumnGroup[] = [
  {
    id: 'gen',
    title: 'INFORMACIÓN GENERAL',
    start: 0,
    end: 11,
    headerBgClass: 'bg-emerald-700 text-white',
  },
  {
    id: 'bio',
    title: 'BIOMETRÍA HEMÁTICA',
    start: 12,
    end: 16,
    headerBgClass: 'bg-sky-700 text-white',
  },
  {
    id: 'qui',
    title: 'QUÍMICA SANGUÍNEA',
    start: 17,
    end: 36,
    headerBgClass: 'bg-indigo-700 text-white',
  },
  {
    id: 'lab',
    title: 'LABORATORIO',
    start: 37,
    end: 39,
    headerBgClass: 'bg-purple-700 text-white',
  },
  {
    id: 'esp',
    title: 'EXÁMENES ESPECIALES',
    start: 40,
    end: 48,
    headerBgClass: 'bg-teal-700 text-white',
  },
  {
    id: 'ant',
    title: 'ANTROPOMETRÍA',
    start: 49,
    end: 53,
    headerBgClass: 'bg-amber-700 text-white',
  },
  {
    id: 'dia',
    title: 'DIAGNÓSTICO Y RECOMENDACIONES',
    start: 54,
    end: 55,
    headerBgClass: 'bg-slate-700 text-white',
  },
];

export const DM18_COLUMNS: readonly string[] = [
  'N°',
  'NOMBRES Y APELLIDOS',
  'SEXO',
  'EDAD',
  'GRUPO DE EDAD',
  'FECHA REALIZADA',
  'OCUPACIÓN',
  'TIPO DE EXÁMEN',
  'AREA DE TRABAJO',
  'ALERGIAS',
  'TABACO',
  'ALCOHOL',
  'HGB',
  'ESTADO HGB',
  'HTO',
  'PLAQUETAS',
  'G SANGUÍNEO',
  'GLUCOSA',
  'ESTD GLUCOSA',
  'ÚREA',
  'ESTD UREA',
  'CREATININA',
  'ESTD CREATINA',
  'AC. ÚRICO',
  'ESTD URICO',
  'COLESTEROL',
  'ESTD COLESTEROL',
  'TRIGLICÉRIDOS',
  'ESTD TRIGLICERIO',
  'HDL',
  'ESTD HDL',
  'LDL',
  'ESTD LDL',
  'TGO/AST',
  'ESTD TGO',
  'TGP/ALT',
  'ESTD TGP',
  'COPROANÁLISIS',
  'UROANÁLISIS',
  'TEST DE DROGAS',
  'AGUDEZA VISUAL',
  'AUDIOMETRÍA',
  'ESPIROMETRÍA',
  'EKG',
  'RX COLUMNA CERVICAL',
  'RX DE TORAX',
  'RX DE COLUMNA LUMBAR',
  'TEST EPWORHT',
  'TEST BENDER',
  'PESO',
  'TALLA',
  'CIRC. ABDOMINAL',
  'IMC',
  'VALORACIÓN NUTRICIONAL',
  'DIAGNÓSTICO',
  'RECOMENDACIONES',
];

export type Dm18Row = Record<string, string> & {
  _rowUid: string;
  _workerId?: string;
  _emoId?: string;
  _fechaRetiro?: string;
  _aptitude?: OccupationalExamAptitude;
  _entity?: string;
  _physician?: string;
};

export interface Dm18VigenciaInfo {
  status: 'VIGENTE' | 'PROXIMO' | 'VENCIDO' | 'SIN_FECHA';
  label: string;
  vence: string;
  daysLeft: number | null;
  badgeClass: string;
}

export const DM18_STANDALONE_STORAGE_KEY = 'pecs_ssa_dm18_extra_rows_v1';
export const DM18_TEMPLATE_META_KEY = 'pecs_ssa_dm18_template_meta_v1';

const DM18_IDB_NAME = 'pecs_ssa_dm18_storage';
const DM18_IDB_STORE = 'templates';
const DM18_IDB_KEY = 'official_template';

export function normalizeDm18NameKey(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function parseDm18Num(v: unknown): number {
  if (v === null || v === undefined || v === '') return NaN;
  const n = parseFloat(String(v).replace(',', '.').replace(/[^\d.-]/g, ''));
  return Number.isNaN(n) ? NaN : n;
}

export function calcDm18GrupoEdad(edadVal: unknown): string {
  const e = parseDm18Num(edadVal);
  if (Number.isNaN(e)) return '';
  if (e <= 19) return '18-19 AÑOS';
  if (e <= 29) return '20-29 AÑOS';
  if (e <= 39) return '30-39 AÑOS';
  if (e <= 49) return '40-49 AÑOS';
  if (e <= 59) return '50-59 AÑOS';
  return '60 MAS AÑOS';
}

export function autoCalcDm18Record(input: Dm18Row): Dm18Row {
  const rec: Dm18Row = { ...input };
  const edadClean = String(rec['EDAD'] || '').trim();
  if (edadClean) {
    rec['GRUPO DE EDAD'] = calcDm18GrupoEdad(edadClean);
  } else {
    rec['GRUPO DE EDAD'] = '';
  }

  const sexo = String(rec['SEXO'] || '').toUpperCase();
  const isFem = sexo.startsWith('F');

  const hgb = parseDm18Num(rec['HGB']);
  if (!Number.isNaN(hgb)) {
    const min = isFem ? 12.0 : 13.0;
    const max = isFem ? 16.0 : 17.5;
    rec['ESTADO HGB'] = hgb < min ? 'BAJO' : hgb > max ? 'ALTO' : 'NORMAL';
  } else {
    rec['ESTADO HGB'] = '';
  }

  const glu = parseDm18Num(rec['GLUCOSA']);
  if (!Number.isNaN(glu)) {
    rec['ESTD GLUCOSA'] =
      glu < 70 ? 'BAJO' : glu <= 100 ? 'NORMAL' : glu <= 125 ? 'ELEVADO' : 'ALTO';
  } else {
    rec['ESTD GLUCOSA'] = '';
  }

  const urea = parseDm18Num(rec['ÚREA']);
  if (!Number.isNaN(urea)) {
    rec['ESTD UREA'] = urea < 10 ? 'BAJO' : urea <= 50 ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD UREA'] = '';
  }

  const crea = parseDm18Num(rec['CREATININA']);
  if (!Number.isNaN(crea)) {
    const maxC = isFem ? 1.1 : 1.3;
    rec['ESTD CREATINA'] = crea < 0.6 ? 'BAJO' : crea <= maxC ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD CREATINA'] = '';
  }

  const uri = parseDm18Num(rec['AC. ÚRICO']);
  if (!Number.isNaN(uri)) {
    const maxU = isFem ? 6.0 : 7.0;
    rec['ESTD URICO'] = uri < 2.5 ? 'BAJO' : uri <= maxU ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD URICO'] = '';
  }

  const col = parseDm18Num(rec['COLESTEROL']);
  if (!Number.isNaN(col)) {
    rec['ESTD COLESTEROL'] = col <= 200 ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD COLESTEROL'] = '';
  }

  const trig = parseDm18Num(rec['TRIGLICÉRIDOS']);
  if (!Number.isNaN(trig)) {
    rec['ESTD TRIGLICERIO'] = trig <= 150 ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD TRIGLICERIO'] = '';
  }

  const hdl = parseDm18Num(rec['HDL']);
  if (!Number.isNaN(hdl)) {
    rec['ESTD HDL'] = hdl < 40 ? 'BAJO' : 'NORMAL';
  } else {
    rec['ESTD HDL'] = '';
  }

  const ldl = parseDm18Num(rec['LDL']);
  if (!Number.isNaN(ldl)) {
    rec['ESTD LDL'] = ldl <= 130 ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD LDL'] = '';
  }

  const tgo = parseDm18Num(rec['TGO/AST']);
  if (!Number.isNaN(tgo)) {
    rec['ESTD TGO'] = tgo <= 40 ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD TGO'] = '';
  }

  const tgp = parseDm18Num(rec['TGP/ALT']);
  if (!Number.isNaN(tgp)) {
    rec['ESTD TGP'] = tgp <= 41 ? 'NORMAL' : 'ALTO';
  } else {
    rec['ESTD TGP'] = '';
  }

  const peso = parseDm18Num(rec['PESO']);
  let talla = parseDm18Num(rec['TALLA']);
  if (!Number.isNaN(peso) && !Number.isNaN(talla) && talla > 0) {
    if (talla > 3) talla = talla / 100;
    const imc = peso / (talla * talla);
    rec['IMC'] = imc.toFixed(2);
    if (imc < 18.5) rec['VALORACIÓN NUTRICIONAL'] = 'BAJO PESO';
    else if (imc < 25) rec['VALORACIÓN NUTRICIONAL'] = 'NORMAL';
    else if (imc < 30) rec['VALORACIÓN NUTRICIONAL'] = 'SOBREPESO';
    else if (imc < 35) rec['VALORACIÓN NUTRICIONAL'] = 'OBESIDAD GI';
    else if (imc < 40) rec['VALORACIÓN NUTRICIONAL'] = 'OBESIDAD GII';
    else rec['VALORACIÓN NUTRICIONAL'] = 'OBESIDAD GIII';
  } else {
    rec['IMC'] = '';
    rec['VALORACIÓN NUTRICIONAL'] = '';
  }

  return rec;
}

export function createEmptyDm18Row(overrides?: Partial<Dm18Row>): Dm18Row {
  const row: Record<string, string> = {};
  DM18_COLUMNS.forEach((col) => {
    row[col] = '';
  });
  const base: Dm18Row = Object.assign(row, {
    _rowUid: `DM18_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  }) as Dm18Row;
  if (overrides) {
    Object.entries(overrides).forEach(([k, v]) => {
      if (v !== undefined) {
        (base as Record<string, string>)[k] = v;
      }
    });
  }
  return autoCalcDm18Record(base);
}

export function getDm18VigenciaInfo(fechaStr: string): Dm18VigenciaInfo {
  const clean = String(fechaStr || '').trim();
  if (!clean) {
    return {
      status: 'SIN_FECHA',
      label: 'Sin fecha',
      vence: '',
      daysLeft: null,
      badgeClass:
        'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
    };
  }
  const iso = normalizeBirthDateToISO(clean) || clean;
  const parsed = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(parsed.getTime())) {
    return {
      status: 'SIN_FECHA',
      label: clean,
      vence: '',
      daysLeft: null,
      badgeClass:
        'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700',
    };
  }
  const vence = new Date(parsed);
  vence.setFullYear(vence.getFullYear() + 1);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysLeft = Math.round((vence.getTime() - today.getTime()) / 86400000);
  const venceStr = vence.toISOString().split('T')[0];

  if (daysLeft < 0) {
    return {
      status: 'VENCIDO',
      label: `Vencido (${Math.abs(daysLeft)}d)`,
      vence: venceStr,
      daysLeft,
      badgeClass:
        'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-700',
    };
  }
  if (daysLeft <= 30) {
    return {
      status: 'PROXIMO',
      label: `Vence en ${daysLeft}d`,
      vence: venceStr,
      daysLeft,
      badgeClass:
        'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-700',
    };
  }
  return {
    status: 'VIGENTE',
    label: `Vigente (${daysLeft}d)`,
    vence: venceStr,
    daysLeft,
    badgeClass:
      'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700',
  };
}

export function mapDm18TypeToOccupationalExamType(rawType: string): OccupationalExamType {
  const t = String(rawType || '').trim().toUpperCase();
  if (t.includes('PREOCUP') || t.includes('INGRESO')) return 'Pre-ocupacional';
  if (t.includes('RETIRO') || t.includes('EGRESO')) return 'Retiro';
  if (t.includes('REINTEG')) return 'Reintegro';
  if (t.includes('ESPECIAL')) return 'Especial';
  return 'Periódico';
}

export function mapOccupationalExamTypeToDm18(examType?: OccupationalExamType): string {
  switch (examType) {
    case 'Pre-ocupacional':
      return 'PREOCUPACIONAL';
    case 'Retiro':
      return 'RETIRO';
    case 'Reintegro':
      return 'REINTEGRO';
    case 'Especial':
      return 'ESPECIAL';
    default:
      return 'PERIÓDICO';
  }
}

export function inferAptitudeFromDiagnostico(diagnostico: string): OccupationalExamAptitude {
  const d = String(diagnostico || '').toUpperCase();
  if (d.includes('NO APTO')) return 'No apto';
  if (d.includes('RESTRICC') || d.includes('LIMITAC')) return 'Apto con restricciones';
  if (d.includes('OBSERVAC')) return 'Apto con observaciones';
  if (d.includes('PENDIENTE')) return 'Pendiente';
  return 'Apto';
}

export function workerAndEmoToDm18Row(
  worker: WorkerProfile,
  emo: OccupationalExamRecord | undefined,
  rowIndex: number
): Dm18Row {
  const baseData = emo?.dm18Data || {};
  const sexoLabel =
    worker.sexo === 'F'
      ? 'FEMENINO'
      : worker.sexo === 'M'
        ? 'MASCULINO'
        : baseData['SEXO'] || '';
  const computedAge =
    calculateAgeFromBirthDate(worker.birthDate || '') ||
    (worker.workerAge ? String(worker.workerAge).replace(/[^\d]/g, '') : '') ||
    baseData['EDAD'] ||
    '';
  const tallaMeters = (() => {
    const rawTalla =
      baseData['TALLA'] ||
      (worker.talla !== undefined && worker.talla !== '' ? String(worker.talla) : '');
    const n = parseDm18Num(rawTalla);
    if (Number.isNaN(n) || n <= 0) return '';
    return n > 3 ? (n / 100).toFixed(2) : n.toFixed(2);
  })();
  const pesoVal =
    baseData['PESO'] ||
    (worker.peso !== undefined && worker.peso !== '' ? String(worker.peso) : '');
  const waistVal =
    baseData['CIRC. ABDOMINAL'] ||
    (worker.cintura !== undefined && worker.cintura !== '' ? String(worker.cintura) : '');

  const row = createEmptyDm18Row({
    ...baseData,
    _rowUid: emo ? `W_${worker.workerId}_${emo.id}` : `W_${worker.workerId}_BASE`,
    _workerId: worker.workerId,
    _emoId: emo?.id,
    _fechaRetiro: worker.fechaRetiro,
    _aptitude: emo?.aptitude,
    _entity: emo?.entity,
    _physician: emo?.physician,
    'N°': String(rowIndex + 1),
    'NOMBRES Y APELLIDOS': baseData['NOMBRES Y APELLIDOS'] || worker.workerName || '',
    SEXO: sexoLabel,
    EDAD: computedAge,
    'FECHA REALIZADA':
      normalizeBirthDateToISO(emo?.examDate || baseData['FECHA REALIZADA'] || '') ||
      emo?.examDate ||
      baseData['FECHA REALIZADA'] ||
      '',
    OCUPACIÓN: baseData['OCUPACIÓN'] || worker.workerRole || '',
    'TIPO DE EXÁMEN':
      baseData['TIPO DE EXÁMEN'] ||
      (emo ? mapOccupationalExamTypeToDm18(emo.examType) : ''),
    'AREA DE TRABAJO':
      baseData['AREA DE TRABAJO'] ||
      getWorkAreaLabel(worker) ||
      normalizeCompanyName(worker.company) ||
      '',
    ALERGIAS: baseData['ALERGIAS'] || worker.allergies || 'NO REFIERE',
    'G SANGUÍNEO': baseData['G SANGUÍNEO'] || worker.bloodType || '',
    PESO: pesoVal,
    TALLA: tallaMeters,
    'CIRC. ABDOMINAL': waistVal,
    DIAGNÓSTICO:
      baseData['DIAGNÓSTICO'] ||
      emo?.findings ||
      (emo?.aptitude ? emo.aptitude.toUpperCase() : ''),
    RECOMENDACIONES: baseData['RECOMENDACIONES'] || emo?.restrictions || '',
  });

  return autoCalcDm18Record(row);
}

export function buildDm18ListsFromWorkers(
  workers: WorkerProfile[],
  extraStandalone?: { activos: Dm18Row[]; retirados: Dm18Row[] }
): { activos: Dm18Row[]; retirados: Dm18Row[] } {
  const activos: Dm18Row[] = [];
  const retirados: Dm18Row[] = [];
  const workerNameKeys = new Set<string>();

  workers.forEach((worker) => {
    workerNameKeys.add(normalizeDm18NameKey(worker.workerName));
    const emos = Array.isArray(worker.emoRecords)
      ? [...worker.emoRecords].sort((a, b) =>
          (b.examDate || '').localeCompare(a.examDate || '')
        )
      : [];
    const latestEmo = emos[0];
    const row = workerAndEmoToDm18Row(
      worker,
      latestEmo,
      worker.estado === 'Retirado' ? retirados.length : activos.length
    );
    if (worker.estado === 'Retirado') {
      retirados.push(row);
    } else {
      activos.push(row);
    }
  });

  if (extraStandalone) {
    extraStandalone.activos.forEach((row) => {
      const k = normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']);
      if (!k || workerNameKeys.has(k)) return;
      activos.push(autoCalcDm18Record({ ...row, 'N°': String(activos.length + 1) }));
    });
    extraStandalone.retirados.forEach((row) => {
      const k = normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']);
      if (!k || workerNameKeys.has(k)) return;
      retirados.push(autoCalcDm18Record({ ...row, 'N°': String(retirados.length + 1) }));
    });
  }

  return {
    activos: renumberDm18Rows(activos),
    retirados: renumberDm18Rows(retirados),
  };
}

export function renumberDm18Rows(rows: Dm18Row[]): Dm18Row[] {
  return rows.map((r, i) => ({
    ...r,
    'N°': String(i + 1),
  }));
}

export function buildWorkerUpdateFromDm18Row(
  row: Dm18Row,
  worker: WorkerProfile,
  targetEstado?: 'Activo' | 'Retirado',
  fechaRetiro?: string
): WorkerProfile {
  const cleanRow = autoCalcDm18Record(row);
  const dm18Data: Record<string, string> = {};
  DM18_COLUMNS.forEach((col) => {
    const val = String(cleanRow[col] || '').trim();
    if (val) dm18Data[col] = val;
  });

  const examDate =
    normalizeBirthDateToISO(cleanRow['FECHA REALIZADA'] || '') ||
    cleanRow['FECHA REALIZADA'] ||
    new Date().toISOString().slice(0, 10);
  let nextExamDate = '';
  if (examDate && /^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
    const d = new Date(`${examDate}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      d.setFullYear(d.getFullYear() + 1);
      nextExamDate = d.toISOString().slice(0, 10);
    }
  }

  const nowIso = new Date().toISOString();
  const examId =
    cleanRow._emoId ||
    `EMO_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const emoEntry: OccupationalExamRecord = {
    id: examId,
    examType: mapDm18TypeToOccupationalExamType(cleanRow['TIPO DE EXÁMEN']),
    examDate,
    ...(nextExamDate ? { nextExamDate } : {}),
    aptitude:
      cleanRow._aptitude ||
      inferAptitudeFromDiagnostico(cleanRow['DIAGNÓSTICO'] || ''),
    ...(cleanRow._entity ? { entity: cleanRow._entity } : {}),
    ...(cleanRow._physician ? { physician: cleanRow._physician } : {}),
    ...(cleanRow._entity || cleanRow._physician
      ? {
          doctorOrEntity: [cleanRow._entity, cleanRow._physician]
            .filter(Boolean)
            .join(' · '),
        }
      : {}),
    ...(cleanRow['DIAGNÓSTICO'] ? { findings: cleanRow['DIAGNÓSTICO'] } : {}),
    ...(cleanRow['RECOMENDACIONES'] ? { restrictions: cleanRow['RECOMENDACIONES'] } : {}),
    dm18Data,
    updatedAt: nowIso,
  };

  const prevEmos = Array.isArray(worker.emoRecords) ? worker.emoRecords : [];
  const exists = prevEmos.some((e) => e.id === examId);
  const nextEmos = exists
    ? prevEmos.map((e) => (e.id === examId ? emoEntry : e))
    : [emoEntry, ...prevEmos];

  const rawPeso = parseMetricNumber(cleanRow['PESO']);
  const rawTallaNum = parseDm18Num(cleanRow['TALLA']);
  const tallaCm =
    !Number.isNaN(rawTallaNum) && rawTallaNum > 0
      ? rawTallaNum <= 3
        ? Math.round(rawTallaNum * 100)
        : Math.round(rawTallaNum)
      : null;
  const rawCintura = parseMetricNumber(cleanRow['CIRC. ABDOMINAL']);

  return {
    ...worker,
    ...(cleanRow['ALERGIAS'] ? { allergies: cleanRow['ALERGIAS'] } : {}),
    ...(cleanRow['G SANGUÍNEO'] ? { bloodType: cleanRow['G SANGUÍNEO'] } : {}),
    ...(cleanRow['SEXO']
      ? {
          sexo: cleanRow['SEXO'].toUpperCase().startsWith('F')
            ? 'F'
            : cleanRow['SEXO'].toUpperCase().startsWith('M')
              ? 'M'
              : worker.sexo,
        }
      : {}),
    ...(rawPeso !== null ? { peso: rawPeso } : {}),
    ...(tallaCm !== null ? { talla: tallaCm } : {}),
    ...(rawCintura !== null ? { cintura: rawCintura } : {}),
    ...(targetEstado ? { estado: targetEstado } : {}),
    ...(targetEstado === 'Retirado' && fechaRetiro
      ? { fechaRetiro }
      : targetEstado === 'Activo'
        ? { fechaRetiro: '' }
        : {}),
    emoRecords: nextEmos,
    updatedAt: nowIso,
  };
}

export function loadStandaloneDm18Rows(): { activos: Dm18Row[]; retirados: Dm18Row[] } {
  try {
    const raw = localStorage.getItem(DM18_STANDALONE_STORAGE_KEY);
    if (!raw) return { activos: [], retirados: [] };
    const parsed = JSON.parse(raw) as { activos?: Dm18Row[]; retirados?: Dm18Row[] };
    return {
      activos: Array.isArray(parsed.activos) ? parsed.activos : [],
      retirados: Array.isArray(parsed.retirados) ? parsed.retirados : [],
    };
  } catch {
    return { activos: [], retirados: [] };
  }
}

export function saveStandaloneDm18Rows(activos: Dm18Row[], retirados: Dm18Row[]): void {
  try {
    localStorage.setItem(
      DM18_STANDALONE_STORAGE_KEY,
      JSON.stringify({ activos, retirados })
    );
  } catch {
    // Ignore quota errors on standalone overflow rows
  }
}

function openDm18Idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DM18_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DM18_IDB_STORE)) {
        db.createObjectStore(DM18_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDm18TemplateBinary(
  name: string,
  base64: string,
  sheetNames: string[]
): Promise<void> {
  try {
    localStorage.setItem(
      DM18_TEMPLATE_META_KEY,
      JSON.stringify({ name, sheetNames, savedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore
  }
  try {
    const db = await openDm18Idb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DM18_IDB_STORE, 'readwrite');
      tx.objectStore(DM18_IDB_STORE).put({ name, base64, sheetNames }, DM18_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // IndexedDB unavailable in restricted environments
  }
}

export async function loadDm18TemplateBinary(): Promise<{
  name: string;
  base64: string;
  sheetNames: string[];
} | null> {
  try {
    const db = await openDm18Idb();
    const result = await new Promise<{
      name: string;
      base64: string;
      sheetNames: string[];
    } | null>((resolve, reject) => {
      const tx = db.transaction(DM18_IDB_STORE, 'readonly');
      const req = tx.objectStore(DM18_IDB_STORE).get(DM18_IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = window.atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

function excelDateToISO(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'number') {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().split('T')[0];
  }
  const str = String(val).trim();
  return normalizeBirthDateToISO(str) || str;
}

export async function parseDm18ExcelFile(file: File): Promise<{
  fileName: string;
  base64: string;
  sheetNames: string[];
  activos: Dm18Row[];
  retirados: Dm18Row[];
  otherSheets: Record<string, string[][]>;
}> {
  const buf = await file.arrayBuffer();
  const base64 = arrayBufferToBase64(buf);
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetNames = wb.SheetNames;

  const mainName =
    sheetNames.find((n) => n.toUpperCase().includes('INGRESO')) || sheetNames[0];
  const wsMain = wb.Sheets[mainName];
  const rowsMain = XLSX.utils.sheet_to_json<unknown[]>(wsMain, {
    header: 1,
    defval: '',
  });

  const parseSheetRows = (rows: unknown[][]): Dm18Row[] => {
    const parsed: Dm18Row[] = [];
    for (let i = 8; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row || !row[1]) continue;
      const obj: Record<string, string> = {};
      DM18_COLUMNS.forEach((col, cIdx) => {
        const rawCell = row[cIdx];
        if (col === 'FECHA REALIZADA') {
          obj[col] = excelDateToISO(rawCell);
        } else {
          obj[col] =
            rawCell !== undefined && rawCell !== null ? String(rawCell).trim() : '';
        }
      });
      parsed.push(createEmptyDm18Row(obj));
    }
    return renumberDm18Rows(parsed);
  };

  const activos = parseSheetRows(rowsMain);
  const retName = sheetNames.find((n) => n.toUpperCase().includes('RETIRADO'));
  const retirados = retName
    ? parseSheetRows(
        XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[retName], {
          header: 1,
          defval: '',
        })
      )
    : [];

  const otherSheets: Record<string, string[][]> = {};
  sheetNames.forEach((sn) => {
    if (sn !== mainName && sn !== retName) {
      const sheetRows = XLSX.utils
        .sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, defval: '' })
        .slice(0, 60)
        .map((r) =>
          (Array.isArray(r) ? r : []).map((cell) =>
            cell !== undefined && cell !== null ? String(cell) : ''
          )
        );
      otherSheets[sn] = sheetRows;
    }
  });

  return {
    fileName: file.name,
    base64,
    sheetNames,
    activos,
    retirados,
    otherSheets,
  };
}

export async function exportDm18ToExcel(
  activos: Dm18Row[],
  retirados: Dm18Row[],
  templateBase64: string | null
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ??
    ExcelJSModule
  ) as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();

  let wsMain: import('exceljs').Worksheet | undefined;
  let wsRet: import('exceljs').Worksheet | undefined;

  if (templateBase64) {
    await wb.xlsx.load(base64ToArrayBuffer(templateBase64));
    wsMain =
      wb.worksheets.find((w) => w.name.toUpperCase().includes('INGRESO')) ||
      wb.worksheets[0];
    wsRet = wb.worksheets.find((w) => w.name.toUpperCase().includes('RETIRADO'));
  } else {
    wsMain = wb.addWorksheet('INGRESO Y PERIÓDICOS 2025-2026');
    wsRet = wb.addWorksheet('RETIRADOS 2026');
    const buildHeaders = (ws: import('exceljs').Worksheet) => {
      const b = getBrandConfig();
      ws.getRow(2).getCell(1).value =
        `${b.codes.dm18}. MATRIZ DE RESULTADOS DE EXÁMENES OCUPACIONALES 2026 - ${b.companyName}`;
      ws.getRow(2).getCell(1).font = { bold: true, size: 13 };
      DM18_COLUMN_GROUPS.forEach((g) => {
        ws.mergeCells(7, g.start + 1, 7, g.end + 1);
        const cell = ws.getCell(7, g.start + 1);
        cell.value = g.title;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF047857' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      });
      DM18_COLUMNS.forEach((col, i) => {
        const cell = ws.getCell(8, i + 1);
        cell.value = col;
        cell.font = { bold: true, size: 10 };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFE2E8F0' },
        };
        cell.border = {
          top: { style: 'thin' },
          bottom: { style: 'thin' },
          left: { style: 'thin' },
          right: { style: 'thin' },
        };
        ws.getColumn(i + 1).width = i === 1 ? 32 : 16;
      });
    };
    buildHeaders(wsMain);
    buildHeaders(wsRet);
  }

  const writeRows = (ws: import('exceljs').Worksheet | undefined, list: Dm18Row[]) => {
    if (!ws) return;
    list.forEach((rec, idx) => {
      const rowNum = 9 + idx;
      const row = ws.getRow(rowNum);
      const vig = getDm18VigenciaInfo(rec['FECHA REALIZADA']);
      DM18_COLUMNS.forEach((col, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = rec[col] ?? '';
        cell.border = {
          top: { style: 'thin' },
          bottom: { style: 'thin' },
          left: { style: 'thin' },
          right: { style: 'thin' },
        };
        if (col === 'FECHA REALIZADA') {
          const argb =
            vig.status === 'VENCIDO'
              ? 'FFFECACA'
              : vig.status === 'PROXIMO'
                ? 'FFFDE68A'
                : vig.status === 'VIGENTE'
                  ? 'FFA7F3D0'
                  : 'FFFFFFFF';
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
        }
      });
      row.commit();
    });
  };

  writeRows(wsMain, activos);
  writeRows(wsRet, retirados);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilenameToken(getBrandConfig().codes.dm18)}_Actualizado_${new Date().toISOString().split('T')[0]}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function buildDm18TsvText(rows: Dm18Row[]): string {
  return rows
    .map((r) =>
      DM18_COLUMNS.map((col) =>
        String(r[col] ?? '').replace(/[\t\r\n]+/g, ' ')
      ).join('\t')
    )
    .join('\n');
}

export async function exportDm18ToPdf(
  activos: Dm18Row[],
  retirados: Dm18Row[]
): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'landscape' });
  doc.setFontSize(14);
  const pdfBrand = getBrandConfig();
  doc.text(`${pdfBrand.codes.dm18} | Reporte Ejecutivo de Exámenes Ocupacionales`, 14, 15);
  doc.setFontSize(10);
  doc.text(
    `${pdfBrand.companyName}  |  Activos: ${activos.length}  |  Retirados: ${retirados.length}  |  Fecha: ${new Date().toLocaleDateString()}`,
    14,
    22
  );
  const body = activos.map((r) => {
    const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
    return [
      r['N°'],
      r['NOMBRES Y APELLIDOS'],
      r['OCUPACIÓN'],
      r['AREA DE TRABAJO'],
      r['TIPO DE EXÁMEN'],
      r['FECHA REALIZADA'],
      vig.vence,
      vig.label,
      r['IMC'],
      r['VALORACIÓN NUTRICIONAL'],
    ];
  });
  autoTable(doc, {
    startY: 28,
    head: [
      [
        'N°',
        'Trabajador',
        'Ocupación',
        'Área',
        'Tipo',
        'Realizado',
        'Vence',
        'Vigencia',
        'IMC',
        'Nutrición',
      ],
    ],
    body,
    styles: { fontSize: 8 },
    headStyles: { fillColor: [4, 120, 87] },
  });
  doc.save(`Reporte_PECS_SSA_DM_18_${new Date().toISOString().split('T')[0]}.pdf`);
}
