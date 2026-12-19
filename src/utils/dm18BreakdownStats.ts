import {
  getWorkAreaLabel,
  normalizeBirthDateToISO,
  normalizeCedulaInput,
  type CompanyAreasItem,
  type WorkerProfile,
} from '../types/sso';
import {
  calculateWaistToHeightRisk,
  normalizeCompanyName,
  normalizeHeightToCm,
  normalizeOperationalAreaName,
  normalizeWaistToCm,
} from './clinicalCloudSync';
import { getBrandConfig } from './brandingConfig';
import {
  getDm18VigenciaInfo,
  normalizeDm18NameKey,
  parseDm18Num,
  workerAndEmoToDm18Row,
  type Dm18Row,
} from './dm18Matrix';
import { computeDm18CompleteStats, type Dm18CompleteStats } from './dm18Stats';
import { renderChartToDataUrl } from './pdfChartRenderer';
import { type ScopedWorkerMiniItem } from '../components/ScopedWorkersMiniList';

const CHEM_ANALYTES = [
  { key: 'GLUCOSA', statusCol: 'ESTD GLUCOSA', label: 'Glucosa', unit: 'mg/dL' },
  { key: 'ÚREA', statusCol: 'ESTD UREA', label: 'Úrea', unit: 'mg/dL' },
  { key: 'CREATININA', statusCol: 'ESTD CREATINA', label: 'Creatinina', unit: 'mg/dL' },
  { key: 'AC. ÚRICO', statusCol: 'ESTD URICO', label: 'Ác. Úrico', unit: 'mg/dL' },
  { key: 'COLESTEROL', statusCol: 'ESTD COLESTEROL', label: 'Colesterol', unit: 'mg/dL' },
  { key: 'TRIGLICÉRIDOS', statusCol: 'ESTD TRIGLICERIO', label: 'Triglicéridos', unit: 'mg/dL' },
  { key: 'HDL', statusCol: 'ESTD HDL', label: 'HDL', unit: 'mg/dL' },
  { key: 'LDL', statusCol: 'ESTD LDL', label: 'LDL', unit: 'mg/dL' },
  { key: 'TGO/AST', statusCol: 'ESTD TGO', label: 'TGO/AST', unit: 'U/L' },
  { key: 'TGP/ALT', statusCol: 'ESTD TGP', label: 'TGP/ALT', unit: 'U/L' },
] as const;

const SPECIAL_COLS = [
  'AGUDEZA VISUAL',
  'AUDIOMETRÍA',
  'ESPIROMETRÍA',
  'EKG',
  'RX COLUMNA CERVICAL',
  'RX DE TORAX',
  'RX DE COLUMNA LUMBAR',
  'TEST EPWORHT',
  'TEST BENDER',
] as const;

const LAB_COLS = ['COPROANÁLISIS', 'UROANÁLISIS', 'TEST DE DROGAS'] as const;

function isAlteredStatus(st: string): boolean {
  return /ALTO|BAJO|ELEVAD|ALTER/.test(String(st || '').toUpperCase());
}

function isNotApplicable(val: string): boolean {
  const up = String(val || '').trim().toUpperCase();
  return (
    !up ||
    up === '-' ||
    up === '--' ||
    up === 'N/A' ||
    up === 'NA' ||
    up === 'SIN DATO' ||
    up === 'SIN REGISTRO' ||
    up.includes('NO APLICA') ||
    up.includes('NO REALIZAD') ||
    up.includes('PENDIENTE')
  );
}

function isNormalSpecialOrLab(val: string, colKey: string): boolean {
  const up = String(val || '').trim().toUpperCase();
  if (isNotApplicable(up)) return true;
  if (colKey === 'TEST DE DROGAS') {
    return /NEGATIV|NORMAL|SIN HALLAZ|NO REACT|LIMPI/.test(up) && !/POSITIV/.test(up);
  }
  if (colKey === 'AGUDEZA VISUAL') {
    return (
      (/20\/20|NORMAL|SIN ALTER|EMETROP|CONSERVAD|APROB/.test(up) &&
        !/ALTER|DISMIN|CORREG|MIOP|ASTIG|HIPERMET/.test(up)) ||
      /^20\s*\/\s*20$/.test(up)
    );
  }
  return (
    /NORMAL|SIN ALTER|SIN PATOLOG|SIN HALLAZ|DENTRO DE|CONSERVAD|NEGATIV|NO REACT|ESTABLE|SIN SOMNOL|BAJO RIESGO|APROB/.test(
      up
    ) && !/ALTER|ANORMAL|POSITIV|DISMIN|HIPOACUS|OBSTRUC|RESTRIC|LEVE|MODERAD|SEVER|RECOM/.test(up)
  );
}

export function resolveDm18RowCompany(
  row: Dm18Row,
  workers: WorkerProfile[]
): string {
  const ced = normalizeCedulaInput(row._workerId || '');
  if (ced) {
    const byId = workers.find((w) => normalizeCedulaInput(w.workerId) === ced);
    if (byId) return normalizeCompanyName(byId.company) || 'PECSAMBIENTE';
  }
  const key = normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']);
  if (key) {
    const byName = workers.find((w) => normalizeDm18NameKey(w.workerName) === key);
    if (byName) return normalizeCompanyName(byName.company) || 'PECSAMBIENTE';
  }
  return 'PECSAMBIENTE';
}

export interface Dm18CompanyAreaRowStat {
  area: string;
  isConfiguredInCompany: boolean;
  total: number;
  activos: number;
  retirados: number;
  vigentes: number;
  proximos: number;
  vencidos: number;
  sinFecha: number;
  compliancePct: number;
  avgImc: number | null;
  overweightOrObese: number;
  cardioElevated: number;
  hgbAltered: number;
  glucosaAltered: number;
  lipidsAltered: number;
  chemAlteredRows: number;
  specAlteredRows: number;
  labAlteredRows: number;
  tobaccoYes: number;
  withDiagnosis: number;
}

export interface Dm18CompanyStat {
  company: string;
  isConfiguredInEmpresas: boolean;
  configuredAreasCount: number;
  completeStats: Dm18CompleteStats;
  areas: Dm18CompanyAreaRowStat[];
}

export function computeDm18CompanyAndAreaStats(
  rows: Dm18Row[],
  workers: WorkerProfile[],
  companyAreas: CompanyAreasItem[]
): Dm18CompanyStat[] {
  const workerById = new Map<string, WorkerProfile>();
  const workerByName = new Map<string, WorkerProfile>();
  workers.forEach((w) => {
    const ced = normalizeCedulaInput(w.workerId);
    if (ced) workerById.set(ced, w);
    const nk = normalizeDm18NameKey(w.workerName);
    if (nk) workerByName.set(nk, w);
  });

  const rowsByCompany = new Map<string, Dm18Row[]>();
  const configuredAreasByCompany = new Map<string, string[]>();
  const configuredCompanySet = new Set<string>();

  companyAreas.forEach((c) => {
    const compName = normalizeCompanyName(c.name);
    if (!compName) return;
    configuredCompanySet.add(compName);
    configuredAreasByCompany.set(compName, c.areas || []);
    if (!rowsByCompany.has(compName)) rowsByCompany.set(compName, []);
  });

  rows.forEach((r) => {
    const ced = normalizeCedulaInput(r._workerId || '');
    const matchedW =
      (ced ? workerById.get(ced) : undefined) ||
      workerByName.get(normalizeDm18NameKey(r['NOMBRES Y APELLIDOS']));
    const comp = matchedW
      ? normalizeCompanyName(matchedW.company) || 'PECSAMBIENTE'
      : 'PECSAMBIENTE';
    const list = rowsByCompany.get(comp) || [];
    list.push(r);
    rowsByCompany.set(comp, list);
  });

  const result: Dm18CompanyStat[] = Array.from(rowsByCompany.entries()).map(
    ([company, compRows]) => {
      const completeStats = computeDm18CompleteStats(compRows);
      const areaCatalog = configuredAreasByCompany.get(company) || [];

      const areaMap = new Map<
        string,
        {
          area: string;
          isConfiguredInCompany: boolean;
          rows: Dm18Row[];
        }
      >();

      areaCatalog.forEach((a) => {
        const clean = normalizeOperationalAreaName(a);
        if (!clean) return;
        areaMap.set(clean, {
          area: clean,
          isConfiguredInCompany: true,
          rows: [],
        });
      });

      compRows.forEach((r) => {
        const clean =
          normalizeOperationalAreaName(r['AREA DE TRABAJO']) || 'SIN ÁREA ASIGNADA';
        const existing = areaMap.get(clean);
        if (existing) {
          existing.rows.push(r);
        } else {
          areaMap.set(clean, {
            area: clean,
            isConfiguredInCompany: false,
            rows: [r],
          });
        }
      });

      const areas: Dm18CompanyAreaRowStat[] = Array.from(areaMap.values())
        .map((entry) => {
          let activos = 0;
          let retirados = 0;
          let vigentes = 0;
          let proximos = 0;
          let vencidos = 0;
          let sinFecha = 0;
          const imcVals: number[] = [];
          let overweightOrObese = 0;
          let cardioElevated = 0;
          let hgbAltered = 0;
          let glucosaAltered = 0;
          let lipidsAltered = 0;
          let chemAlteredRows = 0;
          let specAlteredRows = 0;
          let labAlteredRows = 0;
          let tobaccoYes = 0;
          let withDiagnosis = 0;

          entry.rows.forEach((r) => {
            if (r._fechaRetiro) retirados += 1;
            else activos += 1;

            const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
            if (vig.status === 'VIGENTE') vigentes += 1;
            else if (vig.status === 'PROXIMO') proximos += 1;
            else if (vig.status === 'VENCIDO') vencidos += 1;
            else sinFecha += 1;

            const imc = parseDm18Num(r['IMC']);
            if (!Number.isNaN(imc) && imc > 0) imcVals.push(imc);
            const nut = String(r['VALORACIÓN NUTRICIONAL'] || '').toUpperCase();
            if (nut.includes('SOBREPESO') || nut.includes('OBESIDAD')) {
              overweightOrObese += 1;
            }

            const cardio = calculateWaistToHeightRisk(
              normalizeWaistToCm(r['CIRC. ABDOMINAL']),
              normalizeHeightToCm(r['TALLA'])
            );
            if (cardio.ratio !== null && cardio.ratio >= 0.5) {
              cardioElevated += 1;
            }

            if (isAlteredStatus(r['ESTADO HGB'])) hgbAltered += 1;
            if (isAlteredStatus(r['ESTD GLUCOSA'])) glucosaAltered += 1;
            if (
              isAlteredStatus(r['ESTD COLESTEROL']) ||
              isAlteredStatus(r['ESTD TRIGLICERIO'])
            ) {
              lipidsAltered += 1;
            }
            if (CHEM_ANALYTES.some((c) => isAlteredStatus(r[c.statusCol]))) {
              chemAlteredRows += 1;
            }
            if (SPECIAL_COLS.some((c) => !isNormalSpecialOrLab(r[c], c))) {
              specAlteredRows += 1;
            }
            if (LAB_COLS.some((c) => !isNormalSpecialOrLab(r[c], c))) {
              labAlteredRows += 1;
            }
            const tab = String(r['TABACO'] || '').trim().toUpperCase();
            if (tab && !/^(NO|NEGATIVO|NUNCA|NO REFIERE|NO FUMA|-|N\/A|SIN DATO)/.test(tab)) {
              tobaccoYes += 1;
            }
            const dx = String(r['DIAGNÓSTICO'] || '').trim();
            if (dx && !isNotApplicable(dx)) withDiagnosis += 1;
          });

          const evalTotal = vigentes + proximos + vencidos;
          return {
            area: entry.area,
            isConfiguredInCompany: entry.isConfiguredInCompany,
            total: entry.rows.length,
            activos,
            retirados,
            vigentes,
            proximos,
            vencidos,
            sinFecha,
            compliancePct: evalTotal > 0 ? Math.round((vigentes / evalTotal) * 100) : 0,
            avgImc:
              imcVals.length > 0
                ? Number(
                    (imcVals.reduce((a, b) => a + b, 0) / imcVals.length).toFixed(2)
                  )
                : null,
            overweightOrObese,
            cardioElevated,
            hgbAltered,
            glucosaAltered,
            lipidsAltered,
            chemAlteredRows,
            specAlteredRows,
            labAlteredRows,
            tobaccoYes,
            withDiagnosis,
          };
        })
        .sort((a, b) => b.total - a.total || a.area.localeCompare(b.area));

      return {
        company,
        isConfiguredInEmpresas: configuredCompanySet.has(company),
        configuredAreasCount: areaCatalog.length,
        completeStats,
        areas,
      };
    }
  );

  return result.sort((a, b) => {
    if (a.isConfiguredInEmpresas !== b.isConfiguredInEmpresas) {
      return a.isConfiguredInEmpresas ? -1 : 1;
    }
    return b.completeStats.total - a.completeStats.total || a.company.localeCompare(b.company);
  });
}

export function buildScopedDm18WorkersMiniList(
  rows: Dm18Row[],
  workers: WorkerProfile[],
  companyFilter: string,
  areaFilter: string
): ScopedWorkerMiniItem[] {
  const normComp = companyFilter ? normalizeCompanyName(companyFilter) : '';
  const normArea = areaFilter
    ? normalizeOperationalAreaName(areaFilter) || areaFilter.trim().toUpperCase()
    : '';

  const map = new Map<
    string,
    ScopedWorkerMiniItem & { _isoDate: string }
  >();

  const workerById = new Map<string, WorkerProfile>();
  const workerByName = new Map<string, WorkerProfile>();
  workers.forEach((w) => {
    const ced = normalizeCedulaInput(w.workerId);
    if (ced) workerById.set(ced, w);
    const nk = normalizeDm18NameKey(w.workerName);
    if (nk) workerByName.set(nk, w);
  });

  // Primero agregar trabajadores de los registros DM-18 filtrados
  rows.forEach((r) => {
    const ced = normalizeCedulaInput(r._workerId || '');
    const nk = normalizeDm18NameKey(r['NOMBRES Y APELLIDOS']);
    const matchedW =
      (ced ? workerById.get(ced) : undefined) || (nk ? workerByName.get(nk) : undefined);

    const rowComp = matchedW
      ? normalizeCompanyName(matchedW.company) || 'PECSAMBIENTE'
      : 'PECSAMBIENTE';
    if (normComp && rowComp !== normComp) return;

    const rowArea =
      normalizeOperationalAreaName(r['AREA DE TRABAJO']) ||
      (matchedW ? normalizeOperationalAreaName(getWorkAreaLabel(matchedW)) : '') ||
      'SIN ÁREA ASIGNADA';
    if (normArea && rowArea !== normArea) return;

    const key = ced || nk;
    if (!key) return;

    const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
    const isoDate =
      normalizeBirthDateToISO(r['FECHA REALIZADA']) || r['FECHA REALIZADA'] || '';
    const existing = map.get(key);
    const emoStatus: ScopedWorkerMiniItem['emoStatus'] =
      vig.status === 'VIGENTE' ||
      vig.status === 'PROXIMO' ||
      vig.status === 'VENCIDO'
        ? vig.status
        : 'SIN_FECHA';

    if (!existing || isoDate >= existing._isoDate) {
      map.set(key, {
        key,
        workerId: matchedW?.workerId || ced || '—',
        name: matchedW?.workerName || r['NOMBRES Y APELLIDOS'] || 'SIN NOMBRE',
        company: rowComp,
        area: rowArea,
        cargo: r['OCUPACIÓN'] || matchedW?.workerRole || '',
        estado:
          r._fechaRetiro || matchedW?.estado === 'Retirado' ? 'Retirado' : 'Activo',
        emoStatus,
        _isoDate: isoDate,
      });
    }
  });

  // Complementar con trabajadores del catálogo cuya empresa/área coincida
  workers.forEach((w) => {
    const wComp = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
    if (normComp && wComp !== normComp) return;
    const wArea =
      normalizeOperationalAreaName(getWorkAreaLabel(w)) || 'SIN ÁREA ASIGNADA';
    if (normArea && wArea !== normArea) return;

    const ced = normalizeCedulaInput(w.workerId);
    const nk = normalizeDm18NameKey(w.workerName);
    const key = ced || nk;
    if (!key || map.has(key)) return;

    const sortedEmos = [...(w.emoRecords || [])].sort((a, b) =>
      (normalizeBirthDateToISO(b.examDate) || b.examDate).localeCompare(
        normalizeBirthDateToISO(a.examDate) || a.examDate
      )
    );
    const latest = sortedEmos[0];
    const vig = latest ? getDm18VigenciaInfo(latest.examDate) : null;
    const emoStatus: ScopedWorkerMiniItem['emoStatus'] =
      vig &&
      (vig.status === 'VIGENTE' ||
        vig.status === 'PROXIMO' ||
        vig.status === 'VENCIDO')
        ? vig.status
        : 'SIN_FECHA';

    map.set(key, {
      key,
      workerId: w.workerId,
      name: w.workerName,
      company: wComp,
      area: wArea,
      cargo: w.workerRole || '',
      estado: w.estado === 'Retirado' ? 'Retirado' : 'Activo',
      emoStatus,
      _isoDate: latest?.examDate || '',
    });
  });

  return Array.from(map.values())
    .map(({ _isoDate: _unused, ...item }) => item)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// ESTADÍSTICA INDIVIDUAL COMPLETA DESDE EXÁMENES OCUPACIONALES (PECS-SSA-DM-18)
// ---------------------------------------------------------------------------

export interface Dm18IndividualExamEntry {
  uid: string;
  isoDate: string;
  displayDate: string;
  year: string;
  examType: string;
  aptitude: string;
  vigenciaLabel: string;
  vigenciaStatus: string;
  row: Dm18Row;
  peso: number | null;
  tallaM: number | null;
  cinturaCm: number | null;
  imc: number | null;
  hgb: number | null;
  hto: number | null;
  plaquetas: number | null;
  alteredChemList: Array<{ label: string; value: string; status: string }>;
  alteredLabList: Array<{ label: string; value: string }>;
  alteredSpecList: Array<{ label: string; value: string }>;
  deltaPeso: number | null;
  deltaImc: number | null;
  deltaGlucosa: number | null;
  deltaColesterol: number | null;
  deltaTrigliceridos: number | null;
}

export interface Dm18IndividualPatientOption {
  key: string;
  workerId: string;
  name: string;
  company: string;
  area: string;
  cargo: string;
  estado: 'Activo' | 'Retirado';
  examCount: number;
}

export interface Dm18IndividualReport {
  patient: Dm18IndividualPatientOption;
  exams: Dm18IndividualExamEntry[];
  yearsCount: number;
  latestExam: Dm18IndividualExamEntry | null;
  totalAlteredIndicators: number;
}

export function buildDm18IndividualPatientOptions(
  workers: WorkerProfile[],
  standaloneRows: { activos: Dm18Row[]; retirados: Dm18Row[] }
): Dm18IndividualPatientOption[] {
  const map = new Map<string, Dm18IndividualPatientOption>();

  workers.forEach((w) => {
    const ced = normalizeCedulaInput(w.workerId);
    const nk = normalizeDm18NameKey(w.workerName);
    const key = ced || nk;
    if (!key) return;
    map.set(key, {
      key,
      workerId: w.workerId,
      name: w.workerName,
      company: normalizeCompanyName(w.company) || 'PECSAMBIENTE',
      area: (w.workArea || '').trim() || 'SIN ÁREA',
      cargo: w.workerRole || '',
      estado: w.estado === 'Retirado' ? 'Retirado' : 'Activo',
      examCount: (w.emoRecords || []).length,
    });
  });

  const addStandalone = (row: Dm18Row, isRetirado: boolean) => {
    const ced = normalizeCedulaInput(row._workerId || '');
    const nk = normalizeDm18NameKey(row['NOMBRES Y APELLIDOS']);
    const existingById = ced ? map.get(ced) : undefined;
    const existingByName = Array.from(map.values()).find(
      (opt) => normalizeDm18NameKey(opt.name) === nk
    );
    const target = existingById || existingByName;
    if (target) {
      if (row['FECHA REALIZADA'] || row['DIAGNÓSTICO']) {
        target.examCount += 1;
      }
      return;
    }
    if (!nk) return;
    map.set(ced || nk, {
      key: ced || nk,
      workerId: ced || '—',
      name: row['NOMBRES Y APELLIDOS'],
      company: 'PECSAMBIENTE',
      area: row['AREA DE TRABAJO'] || 'SIN ÁREA',
      cargo: row['OCUPACIÓN'] || '',
      estado: isRetirado ? 'Retirado' : 'Activo',
      examCount: row['FECHA REALIZADA'] || row['DIAGNÓSTICO'] ? 1 : 0,
    });
  };

  standaloneRows.activos.forEach((r) => addStandalone(r, false));
  standaloneRows.retirados.forEach((r) => addStandalone(r, true));

  return Array.from(map.values()).sort(
    (a, b) => b.examCount - a.examCount || a.name.localeCompare(b.name)
  );
}

export function computeDm18IndividualStats(
  patient: Dm18IndividualPatientOption,
  workers: WorkerProfile[],
  standaloneRows: { activos: Dm18Row[]; retirados: Dm18Row[] }
): Dm18IndividualReport {
  const ced = normalizeCedulaInput(patient.workerId);
  const nk = normalizeDm18NameKey(patient.name);

  const matchedWorker = workers.find(
    (w) =>
      (ced && normalizeCedulaInput(w.workerId) === ced) ||
      normalizeDm18NameKey(w.workerName) === nk
  );

  const rawRows: Dm18Row[] = [];
  if (matchedWorker && Array.isArray(matchedWorker.emoRecords)) {
    matchedWorker.emoRecords.forEach((emo, idx) => {
      rawRows.push(workerAndEmoToDm18Row(matchedWorker, emo, idx + 1));
    });
  }

  const seenDatesAndType = new Set(
    rawRows.map(
      (r) =>
        `${normalizeBirthDateToISO(r['FECHA REALIZADA']) || r['FECHA REALIZADA']}|${r['TIPO DE EXÁMEN']}`
    )
  );

  [...standaloneRows.activos, ...standaloneRows.retirados].forEach((r) => {
    const rCed = normalizeCedulaInput(r._workerId || '');
    const rNk = normalizeDm18NameKey(r['NOMBRES Y APELLIDOS']);
    const matches = (ced && rCed === ced) || (nk && rNk === nk);
    if (!matches) return;
    if (!r['FECHA REALIZADA'] && !r['DIAGNÓSTICO'] && !r['IMC'] && !r['GLUCOSA']) {
      return;
    }
    const sig = `${normalizeBirthDateToISO(r['FECHA REALIZADA']) || r['FECHA REALIZADA']}|${r['TIPO DE EXÁMEN']}`;
    if (!seenDatesAndType.has(sig)) {
      rawRows.push(r);
      seenDatesAndType.add(sig);
    }
  });

  // Ordenar cronológicamente ascendente (de años anteriores a más reciente)
  const sorted = rawRows
    .map((row) => {
      const isoDate =
        normalizeBirthDateToISO(row['FECHA REALIZADA']) || row['FECHA REALIZADA'] || '';
      const yearMatch = (isoDate || row['FECHA REALIZADA'] || '').match(/(19\d{2}|20\d{2})/);
      const year = yearMatch ? yearMatch[1] : 'SIN AÑO';
      return { row, isoDate, year };
    })
    .sort((a, b) => a.isoDate.localeCompare(b.isoDate));

  let prevPeso: number | null = null;
  let prevImc: number | null = null;
  let prevGlu: number | null = null;
  let prevCol: number | null = null;
  let prevTri: number | null = null;

  const exams: Dm18IndividualExamEntry[] = sorted.map((item, idx) => {
    const { row, isoDate, year } = item;
    const vig = getDm18VigenciaInfo(row['FECHA REALIZADA']);

    const p = parseDm18Num(row['PESO']);
    const peso = !Number.isNaN(p) && p > 0 ? Number(p.toFixed(1)) : null;

    let t = parseDm18Num(row['TALLA']);
    if (!Number.isNaN(t) && t > 3) t = t / 100;
    const tallaM = !Number.isNaN(t) && t > 0 ? Number(t.toFixed(2)) : null;

    const cin = normalizeWaistToCm(row['CIRC. ABDOMINAL']);
    const cinturaCm = cin !== null && cin > 0 ? Number(cin.toFixed(1)) : null;

    const imcN = parseDm18Num(row['IMC']);
    const imc = !Number.isNaN(imcN) && imcN > 0 ? Number(imcN.toFixed(2)) : null;

    const hgbN = parseDm18Num(row['HGB']);
    const hgb = !Number.isNaN(hgbN) && hgbN > 0 ? Number(hgbN.toFixed(1)) : null;

    const htoN = parseDm18Num(row['HTO']);
    const hto = !Number.isNaN(htoN) && htoN > 0 ? Number(htoN.toFixed(1)) : null;

    const platN = parseDm18Num(row['PLAQUETAS']);
    const plaquetas = !Number.isNaN(platN) && platN > 0 ? Math.round(platN) : null;

    const alteredChemList = CHEM_ANALYTES.filter((c) => isAlteredStatus(row[c.statusCol])).map(
      (c) => ({
        label: c.label,
        value: row[c.key] || '—',
        status: row[c.statusCol],
      })
    );

    const alteredLabList = LAB_COLS.filter((k) => !isNormalSpecialOrLab(row[k], k)).map(
      (k) => ({
        label: k,
        value: row[k],
      })
    );

    const alteredSpecList = SPECIAL_COLS.filter((k) => !isNormalSpecialOrLab(row[k], k)).map(
      (k) => ({
        label: k,
        value: row[k],
      })
    );

    const gluN = parseDm18Num(row['GLUCOSA']);
    const glu = !Number.isNaN(gluN) && gluN > 0 ? gluN : null;
    const colN = parseDm18Num(row['COLESTEROL']);
    const col = !Number.isNaN(colN) && colN > 0 ? colN : null;
    const triN = parseDm18Num(row['TRIGLICÉRIDOS']);
    const tri = !Number.isNaN(triN) && triN > 0 ? triN : null;

    const deltaPeso =
      peso !== null && prevPeso !== null ? Number((peso - prevPeso).toFixed(1)) : null;
    const deltaImc =
      imc !== null && prevImc !== null ? Number((imc - prevImc).toFixed(2)) : null;
    const deltaGlucosa =
      glu !== null && prevGlu !== null ? Number((glu - prevGlu).toFixed(1)) : null;
    const deltaColesterol =
      col !== null && prevCol !== null ? Number((col - prevCol).toFixed(1)) : null;
    const deltaTrigliceridos =
      tri !== null && prevTri !== null ? Number((tri - prevTri).toFixed(1)) : null;

    if (peso !== null) prevPeso = peso;
    if (imc !== null) prevImc = imc;
    if (glu !== null) prevGlu = glu;
    if (col !== null) prevCol = col;
    if (tri !== null) prevTri = tri;

    const displayDate = isoDate
      ? `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}/${isoDate.slice(0, 4)}`
      : row['FECHA REALIZADA'] || 'Sin fecha';

    return {
      uid: row._rowUid || `exam-${idx}`,
      isoDate,
      displayDate,
      year,
      examType: row['TIPO DE EXÁMEN'] || 'PERIÓDICO',
      aptitude: row._aptitude || 'Apto',
      vigenciaLabel: vig.label,
      vigenciaStatus: vig.status,
      row,
      peso,
      tallaM,
      cinturaCm,
      imc,
      hgb,
      hto,
      plaquetas,
      alteredChemList,
      alteredLabList,
      alteredSpecList,
      deltaPeso,
      deltaImc,
      deltaGlucosa,
      deltaColesterol,
      deltaTrigliceridos,
    };
  });

  const yearsSet = new Set(exams.map((e) => e.year).filter((y) => y !== 'SIN AÑO'));
  const totalAlteredIndicators = exams.reduce(
    (sum, e) =>
      sum + e.alteredChemList.length + e.alteredLabList.length + e.alteredSpecList.length,
    0
  );

  return {
    patient,
    exams,
    yearsCount: yearsSet.size,
    latestExam: exams.length > 0 ? exams[exams.length - 1] : null,
    totalAlteredIndicators,
  };
}

// ---------------------------------------------------------------------------
// EXPORTADORES PDF & EXCEL DM-18 (EMPRESA/ÁREAS + INDIVIDUAL)
// ---------------------------------------------------------------------------

export async function exportDm18CompanyAreasPdf(
  companyStats: Dm18CompanyStat[]
): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const m = 12;

  doc.setFillColor(4, 120, 87);
  doc.roundedRect(m, 10, pageW - m * 2, 20, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(`ESTADÍSTICA ${getBrandConfig().codes.dm18} POR EMPRESA Y SUS ÁREAS`, m + 5, 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Empresas: ${companyStats.length} · Generado: ${new Date().toLocaleDateString()}`,
    m + 5,
    25
  );

  autoTable(doc, {
    startY: 34,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.6 },
    headStyles: { fillColor: [11, 37, 69], textColor: 255 },
    head: [
      [
        'Empresa',
        'Áreas',
        'Total EMOs',
        'Vigentes',
        'Próx.',
        'Venc.',
        '% Cump.',
        'IMC Prom.',
        'Alt. HGB',
        'Con Dx',
      ],
    ],
    body: companyStats.map((c) => [
      c.company,
      String(c.areas.length),
      String(c.completeStats.total),
      String(c.completeStats.vigentes),
      String(c.completeStats.proximos),
      String(c.completeStats.vencidos),
      `${c.completeStats.compliancePct}%`,
      c.completeStats.avgImc !== null ? String(c.completeStats.avgImc) : '—',
      String(c.completeStats.hgb.high + c.completeStats.hgb.low),
      String(c.completeStats.withDiagnosisCount),
    ]),
  });

  companyStats.forEach((comp) => {
    const prevY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 90;
    let y = prevY + 8;
    if (y > 175) {
      doc.addPage();
      y = 16;
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Áreas de ${comp.company} (${comp.areas.length})`, m, y);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: m, right: m },
      theme: 'grid',
      styles: { fontSize: 7.2 },
      headStyles: { fillColor: [15, 118, 110], textColor: 255 },
      head: [
        [
          'Área de Trabajo',
          'Total',
          'Vigentes',
          '% Cump.',
          'IMC Prom.',
          'Sobrep./Ob.',
          'Alt. Quím.',
          'Alt. Esp.',
          'Alt. Lab.',
          'Con Dx',
        ],
      ],
      body: comp.areas.map((a) => [
        a.area,
        String(a.total),
        String(a.vigentes),
        `${a.compliancePct}%`,
        a.avgImc !== null ? String(a.avgImc) : '—',
        String(a.overweightOrObese),
        String(a.chemAlteredRows),
        String(a.specAlteredRows),
        String(a.labAlteredRows),
        String(a.withDiagnosis),
      ]),
    });
  });

  if (companyStats.length > 0) {
    const compChartImg = renderChartToDataUrl(
      {
        type: 'bar',
        data: {
          labels: companyStats.map((c) => c.company),
          datasets: [
            {
              label: 'Vigentes',
              data: companyStats.map((c) => c.completeStats.vigentes),
              backgroundColor: '#10b981',
              borderRadius: 4,
            },
            {
              label: 'Próximos <=30d',
              data: companyStats.map((c) => c.completeStats.proximos),
              backgroundColor: '#f59e0b',
              borderRadius: 4,
            },
            {
              label: 'Vencidos',
              data: companyStats.map((c) => c.completeStats.vencidos),
              backgroundColor: '#ef4444',
              borderRadius: 4,
            },
            {
              label: 'Sin Fecha',
              data: companyStats.map((c) => c.completeStats.sinFecha),
              backgroundColor: '#94a3b8',
              borderRadius: 4,
            },
          ],
        },
        options: {
          plugins: {
            legend: { position: 'bottom', labels: { color: '#1e293b', font: { size: 12 } } },
          },
          scales: {
            x: { stacked: true, ticks: { color: '#1e293b', font: { size: 12 } }, grid: { display: false } },
            y: { stacked: true, ticks: { color: '#1e293b', precision: 0, font: { size: 12 } }, grid: { color: 'rgba(148,163,184,0.25)' } },
          },
        },
      },
      900,
      430
    );

    const primaryComp = companyStats[0];
    const topAreas = (primaryComp?.areas || []).slice(0, 12);
    const areaChartImg =
      topAreas.length > 0
        ? renderChartToDataUrl(
            {
              type: 'bar',
              data: {
                labels: topAreas.map((a) => a.area),
                datasets: [
                  {
                    label: 'Vigentes',
                    data: topAreas.map((a) => a.vigentes),
                    backgroundColor: '#10b981',
                    borderRadius: 3,
                  },
                  {
                    label: 'Alt. Química',
                    data: topAreas.map((a) => a.chemAlteredRows),
                    backgroundColor: '#e11d48',
                    borderRadius: 3,
                  },
                  {
                    label: 'Sobrepeso / Obes.',
                    data: topAreas.map((a) => a.overweightOrObese),
                    backgroundColor: '#f59e0b',
                    borderRadius: 3,
                  },
                ],
              },
              options: {
                indexAxis: 'y',
                plugins: {
                  legend: { position: 'bottom', labels: { color: '#1e293b', font: { size: 12 } } },
                },
                scales: {
                  x: { ticks: { color: '#1e293b', precision: 0, font: { size: 12 } }, grid: { color: 'rgba(148,163,184,0.25)' } },
                  y: { ticks: { color: '#1e293b', font: { size: 11 } }, grid: { display: false } },
                },
              },
            },
            900,
            430
          )
        : null;

    if (compChartImg || areaChartImg) {
      const prevY =
        (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 90;
      let cy = prevY + 8;
      if (cy + 74 > doc.internal.pageSize.getHeight() - 10) {
        doc.addPage();
        cy = 16;
      }
      const gap = 6;
      const cardW = areaChartImg ? (pageW - m * 2 - gap) / 2 : pageW - m * 2;
      const cardH = 68;
      if (compChartImg) {
        doc.setDrawColor(203, 213, 225);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(m, cy, cardW, cardH, 2, 2, 'FD');
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text('Gráfico: Vigencia de Exámenes Ocupacionales por Empresa', m + 3, cy + 6);
        doc.addImage(compChartImg, 'PNG', m + 2.5, cy + 8.5, cardW - 5, cardH - 11);
      }
      if (areaChartImg) {
        const x2 = m + (compChartImg ? cardW + gap : 0);
        doc.setDrawColor(203, 213, 225);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(x2, cy, cardW, cardH, 2, 2, 'FD');
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text(`Gráfico: Áreas de ${primaryComp.company} (Vigentes vs Hallazgos)`, x2 + 3, cy + 6);
        doc.addImage(areaChartImg, 'PNG', x2 + 2.5, cy + 8.5, cardW - 5, cardH - 11);
      }
    }
  }

  doc.save(
    `Estadistica_DM18_Empresas_y_Areas_${new Date().toISOString().split('T')[0]}.pdf`
  );
}

export async function exportDm18IndividualPdf(
  report: Dm18IndividualReport
): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const m = 12;

  doc.setFillColor(11, 37, 69);
  doc.roundedRect(m, 10, pageW - m * 2, 22, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(`ESTADÍSTICA INDIVIDUAL ${getBrandConfig().codes.dm18} (HISTORIAL OCUPACIONAL COMPLETO)`, m + 5, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Paciente: ${report.patient.name} | H.C./C.I.: ${report.patient.workerId} | Empresa: ${report.patient.company} | Área: ${report.patient.area}`,
    m + 5,
    26
  );

  autoTable(doc, {
    startY: 36,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.2 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    head: [
      [
        'Fecha',
        'Año',
        'Tipo',
        'Aptitud',
        'Peso',
        'IMC',
        'Nutrición',
        'HGB',
        'Glucosa',
        'Colest.',
        'Trigl.',
        'Úrea / Creat.',
        'Alt. Quím.',
        'Alt. Esp./Lab.',
        'Diagnóstico',
      ],
    ],
    body: report.exams.map((ex) => [
      ex.displayDate,
      ex.year,
      ex.examType,
      ex.aptitude,
      ex.peso !== null ? `${ex.peso}kg` : '—',
      ex.imc !== null ? String(ex.imc) : '—',
      ex.row['VALORACIÓN NUTRICIONAL'] || '—',
      ex.hgb !== null ? `${ex.hgb}` : '—',
      ex.row['GLUCOSA'] || '—',
      ex.row['COLESTEROL'] || '—',
      ex.row['TRIGLICÉRIDOS'] || '—',
      `${ex.row['ÚREA'] || '—'} / ${ex.row['CREATININA'] || '—'}`,
      String(ex.alteredChemList.length),
      String(ex.alteredSpecList.length + ex.alteredLabList.length),
      (ex.row['DIAGNÓSTICO'] || '—').slice(0, 60),
    ]),
  });

  if (report.exams.length > 0) {
    const labels = report.exams.map((e) => `${e.year} (${e.displayDate.slice(0, 5)})`);
    const numOrNull = (v: string | undefined) => {
      const n = Number(String(v || '').replace(',', '.'));
      return !Number.isNaN(n) && n > 0 ? n : null;
    };

    const antImg = renderChartToDataUrl(
      {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Peso (kg)',
              data: report.exams.map((e) => e.peso),
              borderColor: '#2563eb',
              tension: 0.3,
              spanGaps: true,
              pointRadius: 4,
            },
            {
              label: 'IMC',
              data: report.exams.map((e) => e.imc),
              borderColor: '#10b981',
              tension: 0.3,
              spanGaps: true,
              pointRadius: 4,
            },
          ],
        },
        options: {
          plugins: { legend: { position: 'bottom', labels: { color: '#1e293b', font: { size: 12 } } } },
          scales: {
            x: { ticks: { color: '#1e293b', font: { size: 11 } }, grid: { display: false } },
            y: { ticks: { color: '#1e293b', font: { size: 11 } }, grid: { color: 'rgba(148,163,184,0.25)' } },
          },
        },
      },
      780,
      420
    );

    const chemImg = renderChartToDataUrl(
      {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Glucosa',
              data: report.exams.map((e) => numOrNull(e.row['GLUCOSA'])),
              borderColor: '#ef4444',
              tension: 0.25,
              spanGaps: true,
              pointRadius: 4,
            },
            {
              label: 'Colesterol',
              data: report.exams.map((e) => numOrNull(e.row['COLESTEROL'])),
              borderColor: '#f59e0b',
              tension: 0.25,
              spanGaps: true,
              pointRadius: 4,
            },
            {
              label: 'Triglicéridos',
              data: report.exams.map((e) => numOrNull(e.row['TRIGLICÉRIDOS'])),
              borderColor: '#8b5cf6',
              tension: 0.25,
              spanGaps: true,
              pointRadius: 4,
            },
          ],
        },
        options: {
          plugins: { legend: { position: 'bottom', labels: { color: '#1e293b', font: { size: 12 } } } },
          scales: {
            x: { ticks: { color: '#1e293b', font: { size: 11 } }, grid: { display: false } },
            y: { ticks: { color: '#1e293b', font: { size: 11 } }, grid: { color: 'rgba(148,163,184,0.25)' } },
          },
        },
      },
      780,
      420
    );

    const bioImg = renderChartToDataUrl(
      {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Hemoglobina (g/dL)',
              data: report.exams.map((e) => e.hgb),
              backgroundColor: '#0284c7',
              borderRadius: 4,
            },
            {
              label: 'Hematocrito (%)',
              data: report.exams.map((e) => e.hto),
              backgroundColor: '#14b8a6',
              borderRadius: 4,
            },
          ],
        },
        options: {
          plugins: { legend: { position: 'bottom', labels: { color: '#1e293b', font: { size: 12 } } } },
          scales: {
            x: { ticks: { color: '#1e293b', font: { size: 11 } }, grid: { display: false } },
            y: { ticks: { color: '#1e293b', font: { size: 11 } }, grid: { color: 'rgba(148,163,184,0.25)' } },
          },
        },
      },
      780,
      420
    );

    const indCharts = [
      { title: 'Antropometría (Peso e IMC)', img: antImg },
      { title: 'Química Sanguínea (Glucosa, Colest., Trigl.)', img: chemImg },
      { title: 'Biometría Hemática (HGB y HTO)', img: bioImg },
    ].filter((c) => Boolean(c.img));

    if (indCharts.length > 0) {
      const prevY =
        (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 80;
      let cy = prevY + 8;
      if (cy + 68 > doc.internal.pageSize.getHeight() - 10) {
        doc.addPage();
        cy = 16;
      }
      const gap = 5;
      const cardW = (pageW - m * 2 - gap * (indCharts.length - 1)) / indCharts.length;
      const cardH = 62;
      indCharts.forEach((c, idx) => {
        if (!c.img) return;
        const x = m + idx * (cardW + gap);
        doc.setDrawColor(203, 213, 225);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(x, cy, cardW, cardH, 2, 2, 'FD');
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.text(c.title, x + 3, cy + 5.5);
        doc.addImage(c.img, 'PNG', x + 2, cy + 8, cardW - 4, cardH - 10);
      });
    }
  }

  doc.save(
    `Estadistica_Individual_DM18_${report.patient.workerId}_${new Date().toISOString().split('T')[0]}.pdf`
  );
}
