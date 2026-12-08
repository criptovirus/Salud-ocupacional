import { EXCEL_COLUMNS, MONTHS, type MorbidityRecord } from '../types/sso';

export function sanitizeCellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\r\n\t]+/g, ' ').trim();
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNowHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatDateToDDMMYYYY(isoStr: string): string {
  const clean = sanitizeCellText(isoStr);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return clean;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatDateToISO(ddmmyyyy: string, fallback = getTodayISO()): string {
  const clean = sanitizeCellText(ddmmyyyy);
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean);
  if (!match) return fallback;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function getMonthName(code: string): string {
  const padded = String(code).padStart(2, '0');
  return MONTHS.find((m) => m.code === padded)?.name || padded;
}

export function inferMonthKeyFromRecord(
  rec: Partial<MorbidityRecord>,
  fallbackKey: string
): string {
  if (rec?.monthKey && /^\d{4}-\d{2}$/.test(rec.monthKey)) {
    return rec.monthKey;
  }
  if (rec?.fechaISO && /^\d{4}-\d{2}-\d{2}$/.test(rec.fechaISO)) {
    return rec.fechaISO.slice(0, 7);
  }
  if (rec?.fecha && /^\d{2}\/\d{2}\/\d{4}$/.test(rec.fecha)) {
    const [, mm, yyyy] = rec.fecha.split('/');
    return `${yyyy}-${mm}`;
  }
  return fallbackKey;
}

function markOne(isChecked: boolean): 1 | '' {
  return isChecked ? 1 : '';
}

export function buildRowCells(rec: MorbidityRecord): Array<string | number> {
  const flags = new Set(rec.checkedIndices || []);
  const row: Array<string | number> = new Array(59).fill('');

  row[0] = sanitizeCellText(rec.fecha || formatDateToDDMMYYYY(rec.fechaISO));
  row[1] = sanitizeCellText(rec.hora);

  for (let idx = 2; idx <= 13; idx++) {
    row[idx] = markOne(flags.has(idx));
  }

  row[14] = sanitizeCellText(rec.nombres).toUpperCase();
  row[15] = sanitizeCellText(rec.cargo);
  row[16] =
    rec.edad === '' || rec.edad === null || rec.edad === undefined
      ? ''
      : Number(rec.edad);

  const sexoVal = sanitizeCellText(rec.sexo).toUpperCase();
  row[17] = markOne(sexoVal === 'M' || flags.has(17));
  row[18] = markOne(sexoVal === 'F' || flags.has(18));

  const edadNum = Number(rec.edad);
  const hasValidAge =
    rec.edad !== '' &&
    rec.edad !== null &&
    rec.edad !== undefined &&
    !Number.isNaN(edadNum) &&
    edadNum > 0;
  const autoT = hasValidAge && edadNum >= 18 && edadNum <= 40;
  const autoU = hasValidAge && edadNum >= 41 && edadNum <= 65;
  const autoV = hasValidAge && edadNum > 65;

  row[19] = markOne(hasValidAge ? autoT : flags.has(19));
  row[20] = markOne(hasValidAge ? autoU : flags.has(20));
  row[21] = markOne(hasValidAge ? autoV : flags.has(21));

  for (let idx = 22; idx <= 25; idx++) {
    row[idx] = markOne(flags.has(idx));
  }

  for (let idx = 26; idx <= 33; idx++) {
    row[idx] = markOne(flags.has(idx));
  }

  row[34] = sanitizeCellText(rec.cie10);

  row[35] = markOne(flags.has(35));
  row[36] = markOne(flags.has(36));
  row[37] =
    rec.reposoEnf === '' || rec.reposoEnf === null || rec.reposoEnf === undefined
      ? ''
      : Math.max(0, Number(rec.reposoEnf) || 0);

  row[38] = markOne(flags.has(38));
  row[39] = markOne(flags.has(39));
  row[40] =
    rec.reposoAcc === '' || rec.reposoAcc === null || rec.reposoAcc === undefined
      ? ''
      : Math.max(0, Number(rec.reposoAcc) || 0);

  row[41] = sanitizeCellText(rec.medicacion);

  for (let idx = 42; idx <= 58; idx++) {
    row[idx] = markOne(flags.has(idx));
  }

  return row;
}

export function recordsToTSV(records: MorbidityRecord[]): string {
  return (records || [])
    .map((rec) =>
      buildRowCells(rec)
        .map((cell) => sanitizeCellText(cell))
        .join('\t')
    )
    .join('\n');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  const str = String(text ?? '');
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(str);
      return true;
    }
  } catch {
    // fallback below
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function getActiveLabelsInRange(
  rec: MorbidityRecord,
  minIdx: number,
  maxIdx: number
): string[] {
  const flags = new Set(rec.checkedIndices || []);
  return EXCEL_COLUMNS.filter(
    (c) => c.idx >= minIdx && c.idx <= maxIdx && flags.has(c.idx)
  ).map((c) => c.label);
}

export interface StatEntry {
  col: string;
  label: string;
  count: number;
  pct: string;
}

export interface StatisticalSummary {
  total: number;
  sexo: StatEntry[];
  grupoEdad: StatEntry[];
  areas: StatEntry[];
  inmunizaciones: StatEntry[];
  motivos: StatEntry[];
  patologias: StatEntry[];
  eventos: {
    enfComun: number;
    enfOcup: number;
    diasReposoEnf: number;
    accTrabajo: number;
    incPrimeros: number;
    diasReposoAcc: number;
    diasReposoTotal: number;
  };
  topCie10: Array<{ diag: string; count: number; pct: string }>;
}

export function computeStatisticalSummary(
  records: MorbidityRecord[]
): StatisticalSummary {
  const total = records.length;

  const countFlagsRange = (minIdx: number, maxIdx: number): StatEntry[] =>
    EXCEL_COLUMNS.filter((c) => c.idx >= minIdx && c.idx <= maxIdx).map((col) => {
      let count = 0;
      records.forEach((rec) => {
        const row = buildRowCells(rec);
        if (row[col.idx] === 1) count += 1;
      });
      const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0.0';
      return { col: col.col, label: col.label, count, pct };
    });

  let sexoM = 0;
  let sexoF = 0;
  let enfComun = 0;
  let enfOcup = 0;
  let diasReposoEnf = 0;
  let accTrabajo = 0;
  let incPrimeros = 0;
  let diasReposoAcc = 0;
  const cie10Counter: Record<string, number> = {};

  records.forEach((rec) => {
    const row = buildRowCells(rec);
    if (row[17] === 1) sexoM += 1;
    if (row[18] === 1) sexoF += 1;
    if (row[35] === 1) enfComun += 1;
    if (row[36] === 1) enfOcup += 1;
    diasReposoEnf += Number(row[37]) || 0;
    if (row[38] === 1) accTrabajo += 1;
    if (row[39] === 1) incPrimeros += 1;
    diasReposoAcc += Number(row[40]) || 0;

    const cie = sanitizeCellText(row[34]).toUpperCase();
    if (cie) {
      cie10Counter[cie] = (cie10Counter[cie] || 0) + 1;
    }
  });

  const topCie10 = Object.entries(cie10Counter)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([diag, count]) => ({
      diag,
      count,
      pct: total > 0 ? ((count / total) * 100).toFixed(1) : '0.0',
    }));

  return {
    total,
    sexo: [
      {
        col: 'R',
        label: 'Masculino (M)',
        count: sexoM,
        pct: total > 0 ? ((sexoM / total) * 100).toFixed(1) : '0.0',
      },
      {
        col: 'S',
        label: 'Femenino (F)',
        count: sexoF,
        pct: total > 0 ? ((sexoF / total) * 100).toFixed(1) : '0.0',
      },
    ],
    grupoEdad: countFlagsRange(19, 21),
    areas: countFlagsRange(2, 13),
    inmunizaciones: countFlagsRange(22, 25),
    motivos: countFlagsRange(26, 33),
    patologias: countFlagsRange(42, 58),
    eventos: {
      enfComun,
      enfOcup,
      diasReposoEnf,
      accTrabajo,
      incPrimeros,
      diasReposoAcc,
      diasReposoTotal: diasReposoEnf + diasReposoAcc,
    },
    topCie10,
  };
}
