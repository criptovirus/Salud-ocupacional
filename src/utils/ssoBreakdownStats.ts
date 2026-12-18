import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  MD19_AREAS,
  normalizeBirthDateToISO,
  type CertificateRecord,
  type CompanyAreasItem,
  type Md19Record,
  type PriorityWorkerRecord,
  type VaccineCatalogItem,
  type VaccineWorkerRecord,
  type WorkerProfile,
} from '../types/sso';
import {
  calculateBMIValue,
  calculateWaistToHeightRisk,
  normalizeCompanyName,
  normalizeHeightToCm,
  normalizeOperationalAreaName,
  normalizeWaistToCm,
  parseMetricNumber,
} from './clinicalCloudSync';
import {
  getDm18VigenciaInfo,
  parseDm18Num,
  workerAndEmoToDm18Row,
  type Dm18Row,
} from './dm18Matrix';
import { buildVaccineBreakdown } from './vaccineScheme';

export function normalizeLookupKey(val: string | undefined | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function extractYearFromAnyDate(raw?: string | number | null): string | null {
  if (raw === undefined || raw === null) return null;
  const iso = normalizeBirthDateToISO(raw);
  if (iso && /^(19|20)\d{2}/.test(iso)) {
    return iso.slice(0, 4);
  }
  const str = String(raw).trim();
  const match = str.match(/(19\d{2}|20\d{2})/);
  return match ? match[1] : null;
}

function isPositiveOrAlteredStatus(status: string): boolean {
  const up = String(status || '').trim().toUpperCase();
  return /ALTO|BAJO|ELEVAD|ALTER/.test(up);
}

function isNormalSpecialExam(val: string, key: string): boolean {
  const up = String(val || '').trim().toUpperCase();
  if (!up || up === '-' || up === '--' || /NO APLICA|NO REALIZ|PENDIENTE|SIN DATO/.test(up)) {
    return true;
  }
  if (key === 'TEST DE DROGAS') {
    return /NEGATIV|NORMAL|SIN HALLAZ|NO REACT|LIMPI/.test(up) && !/POSITIV/.test(up);
  }
  if (key === 'AGUDEZA VISUAL') {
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

const DM18_CHEM_CHECKS: Array<{ col: string; statusCol: string; label: string; unit: string }> = [
  { col: 'GLUCOSA', statusCol: 'ESTD GLUCOSA', label: 'Glucosa', unit: 'mg/dL' },
  { col: 'ÚREA', statusCol: 'ESTD UREA', label: 'Úrea', unit: 'mg/dL' },
  { col: 'CREATININA', statusCol: 'ESTD CREATINA', label: 'Creatinina', unit: 'mg/dL' },
  { col: 'AC. ÚRICO', statusCol: 'ESTD URICO', label: 'Ác. Úrico', unit: 'mg/dL' },
  { col: 'COLESTEROL', statusCol: 'ESTD COLESTEROL', label: 'Colesterol', unit: 'mg/dL' },
  { col: 'TRIGLICÉRIDOS', statusCol: 'ESTD TRIGLICERIO', label: 'Triglicéridos', unit: 'mg/dL' },
  { col: 'HDL', statusCol: 'ESTD HDL', label: 'HDL', unit: 'mg/dL' },
  { col: 'LDL', statusCol: 'ESTD LDL', label: 'LDL', unit: 'mg/dL' },
  { col: 'TGO/AST', statusCol: 'ESTD TGO', label: 'TGO/AST', unit: 'U/L' },
  { col: 'TGP/ALT', statusCol: 'ESTD TGP', label: 'TGP/ALT', unit: 'U/L' },
];

const DM18_SPECIAL_CHECKS = [
  'AGUDEZA VISUAL',
  'AUDIOMETRÍA',
  'ESPIROMETRÍA',
  'EKG',
  'RX COLUMNA CERVICAL',
  'RX DE TORAX',
  'RX DE COLUMNA LUMBAR',
  'TEST EPWORHT',
  'TEST BENDER',
  'COPROANÁLISIS',
  'UROANÁLISIS',
  'TEST DE DROGAS',
];

function rowHasChemAlteration(row: Dm18Row): boolean {
  return DM18_CHEM_CHECKS.some((c) => isPositiveOrAlteredStatus(row[c.statusCol]));
}

function rowHasSpecAlteration(row: Dm18Row): boolean {
  return DM18_SPECIAL_CHECKS.some((key) => {
    const val = row[key];
    return Boolean(val && !isNormalSpecialExam(val, key));
  });
}

// ---------------------------------------------------------------------------
// 1. ESTADÍSTICA INDIVIDUAL ANUAL POR PACIENTE
// ---------------------------------------------------------------------------

export interface PatientChemMetric {
  key: string;
  label: string;
  unit: string;
  value: number | null;
  rawValue: string;
  status: string;
}

export interface PatientYearBreakdown {
  year: string;
  emoCount: number;
  latestEmoDate: string;
  examType: string;
  aptitude: string;
  peso: number | null;
  tallaM: number | null;
  cinturaCm: number | null;
  imc: number | null;
  nutricion: string;
  cardioRiskLabel: string;
  hgb: number | null;
  hgbStatus: string;
  hto: number | null;
  plaquetas: number | null;
  chemistry: PatientChemMetric[];
  chemAlteredCount: number;
  chemAlteredLabels: string[];
  specAlteredLabels: string[];
  diagnosesEmo: string[];
  recommendationsEmo: string[];
  tabaco: string;
  alcohol: string;
  morbConsultas: number;
  morbEnfComun: number;
  morbEnfOcup: number;
  morbAccidentes: number;
  morbReposoDias: number;
  morbDiagnoses: string[];
  prioEvoluciones: number;
  prioDiasIncapacidad: number;
  prioDiagnoses: string[];
  certCount: number;
  certAptos: number;
  certRisks: string[];
  vaccineDosesApplied: number;
  vaccineLabels: string[];
  // Comparación vs año anterior
  deltaPeso: number | null;
  deltaImc: number | null;
  deltaGlucosa: number | null;
  deltaColesterol: number | null;
  deltaTrigliceridos: number | null;
  deltaHgb: number | null;
}

export interface IndividualPatientAnnualReport {
  worker: WorkerProfile;
  company: string;
  area: string;
  age: string;
  years: PatientYearBreakdown[];
  totals: {
    yearsEvaluated: number;
    totalEmos: number;
    totalMorbidity: number;
    totalReposoDias: number;
    totalPrioEvols: number;
    totalCerts: number;
    totalVaccineDoses: number;
  };
  latestEmoVigencia: ReturnType<typeof getDm18VigenciaInfo>;
}

export function computeIndividualPatientAnnualStats(
  worker: WorkerProfile,
  datasets: {
    morbidityRecords: Md19Record[];
    immunizationWorkers: VaccineWorkerRecord[];
    priorityWorkers: PriorityWorkerRecord[];
    certificates: CertificateRecord[];
    vaccineScheme: VaccineCatalogItem[];
  }
): IndividualPatientAnnualReport {
  const cleanId = worker.workerId.trim();
  const cleanNameKey = normalizeLookupKey(worker.workerName);

  const matchedMorb = datasets.morbidityRecords.filter(
    (r) => normalizeLookupKey(r.nombre) === cleanNameKey
  );
  const matchedImm =
    datasets.immunizationWorkers.find(
      (iw) =>
        (cleanId && iw.cedula && iw.cedula.trim() === cleanId) ||
        normalizeLookupKey(iw.nombre) === cleanNameKey
    ) || null;
  const matchedPrio =
    datasets.priorityWorkers.find(
      (pw) =>
        (cleanId && pw.cedula && pw.cedula.trim() === cleanId) ||
        normalizeLookupKey(pw.nombre) === cleanNameKey
    ) || null;
  const matchedCerts = datasets.certificates.filter(
    (c) =>
      (cleanId && c.workerId && c.workerId.trim() === cleanId) ||
      normalizeLookupKey(c.workerName) === cleanNameKey
  );

  // Recopilar años presentes en todas las fuentes del paciente
  const yearSet = new Set<string>();

  const emoRowsWithYear = (worker.emoRecords || []).map((emo, idx) => {
    const row = workerAndEmoToDm18Row(worker, emo, idx + 1);
    const rawDate = emo.examDate || row['FECHA REALIZADA'] || '';
    const yr = extractYearFromAnyDate(rawDate) || 'SIN AÑO';
    yearSet.add(yr);
    return { emo, row, yr, isoDate: normalizeBirthDateToISO(rawDate) || rawDate };
  });

  const anthroWithYear = (worker.anthropometryHistory || []).map((ah) => {
    const yr = extractYearFromAnyDate(ah.fecha) || 'SIN AÑO';
    yearSet.add(yr);
    return { ah, yr, isoDate: normalizeBirthDateToISO(ah.fecha) || ah.fecha };
  });

  const morbWithYear = matchedMorb.map((r) => {
    const yr = extractYearFromAnyDate(r.fecha) || 'SIN AÑO';
    yearSet.add(yr);
    return { r, yr };
  });

  const prioEvWithYear = (matchedPrio?.evoluciones || []).map((ev) => {
    const yr = extractYearFromAnyDate(ev.fecha) || 'SIN AÑO';
    yearSet.add(yr);
    return { ev, yr };
  });

  const certWithYear = matchedCerts.map((c) => {
    const yr = extractYearFromAnyDate(c.issueDate) || 'SIN AÑO';
    yearSet.add(yr);
    return { c, yr };
  });

  const vaccineDosesWithYear: Array<{ yr: string; label: string }> = [];
  if (matchedImm) {
    const breakdown = buildVaccineBreakdown(matchedImm, datasets.vaccineScheme);
    breakdown.forEach((v) => {
      v.slots.forEach((d) => {
        if (d.status === 'applied') {
          const yr = extractYearFromAnyDate(d.isoDate || d.rawValue) || 'SIN AÑO';
          yearSet.add(yr);
          vaccineDosesWithYear.push({
            yr,
            label: `${v.name} (${d.label})`,
          });
        }
      });
    });
  }

  const sortedYears = Array.from(yearSet).sort((a, b) => {
    if (a === 'SIN AÑO') return 1;
    if (b === 'SIN AÑO') return -1;
    return a.localeCompare(b);
  });

  let prevYearWithPeso: PatientYearBreakdown | null = null;
  let prevYearWithImc: PatientYearBreakdown | null = null;
  let prevYearWithChem: PatientYearBreakdown | null = null;
  let prevYearWithHgb: PatientYearBreakdown | null = null;

  const getChemVal = (y: PatientYearBreakdown, key: string): number | null =>
    y.chemistry.find((c) => c.key === key)?.value ?? null;

  const years: PatientYearBreakdown[] = sortedYears.map((yr) => {
    const yearEmos = emoRowsWithYear
      .filter((item) => item.yr === yr)
      .sort((a, b) => b.isoDate.localeCompare(a.isoDate));
    const latestEmo = yearEmos[0] || null;
    const row = latestEmo?.row || null;

    const yearAnthros = anthroWithYear
      .filter((item) => item.yr === yr)
      .sort((a, b) => b.isoDate.localeCompare(a.isoDate));
    const latestAnthro = yearAnthros[0]?.ah || null;

    const yearPrioEvs = prioEvWithYear
      .filter((item) => item.yr === yr)
      .map((item) => item.ev);

    // Antropometría priorizando EMO de ese año, luego historial antropométrico, luego evolución prioritaria
    let peso: number | null = null;
    let tallaM: number | null = null;
    let cinturaCm: number | null = null;
    let imc: number | null = null;

    if (row) {
      const p = parseDm18Num(row['PESO']);
      if (!Number.isNaN(p) && p > 0) peso = Number(p.toFixed(1));
      let t = parseDm18Num(row['TALLA']);
      if (!Number.isNaN(t) && t > 0) {
        if (t > 3) t = t / 100;
        tallaM = Number(t.toFixed(2));
      }
      const c = normalizeWaistToCm(row['CIRC. ABDOMINAL']);
      if (c !== null && c > 0) cinturaCm = Number(c.toFixed(1));
      const imcVal = parseDm18Num(row['IMC']);
      if (!Number.isNaN(imcVal) && imcVal > 0) imc = Number(imcVal.toFixed(2));
    }

    if (peso === null && latestAnthro) {
      const p = parseMetricNumber(latestAnthro.peso);
      if (p !== null && p > 0) peso = Number(p.toFixed(1));
    }
    if (tallaM === null && latestAnthro) {
      const tCm = normalizeHeightToCm(latestAnthro.talla);
      if (tCm !== null && tCm > 0) tallaM = Number((tCm / 100).toFixed(2));
    }
    if (cinturaCm === null && latestAnthro) {
      const c = normalizeWaistToCm(latestAnthro.cintura);
      if (c !== null && c > 0) cinturaCm = Number(c.toFixed(1));
    }
    if (peso === null && yearPrioEvs.length > 0) {
      const p = parseMetricNumber(yearPrioEvs[0].peso);
      if (p !== null && p > 0) peso = Number(p.toFixed(1));
    }
    if (tallaM === null) {
      const wTalla = normalizeHeightToCm(worker.talla);
      if (wTalla !== null && wTalla > 0) tallaM = Number((wTalla / 100).toFixed(2));
    }
    if (imc === null && peso !== null && tallaM !== null && tallaM > 0) {
      const bmiCalc = calculateBMIValue(peso, tallaM * 100);
      if (bmiCalc.num !== null) imc = Number(bmiCalc.num.toFixed(2));
    }

    let nutricion = (row?.['VALORACIÓN NUTRICIONAL'] || '').trim();
    if (!nutricion && imc !== null) {
      if (imc < 18.5) nutricion = 'BAJO PESO';
      else if (imc < 25) nutricion = 'NORMAL';
      else if (imc < 30) nutricion = 'SOBREPESO';
      else if (imc < 35) nutricion = 'OBESIDAD GI';
      else if (imc < 40) nutricion = 'OBESIDAD GII';
      else nutricion = 'OBESIDAD GIII';
    }

    const cardio = calculateWaistToHeightRisk(
      cinturaCm,
      tallaM !== null ? tallaM * 100 : null
    );
    const cardioRiskLabel =
      cardio.ratio !== null ? `${cardio.title} (${cardio.ratio.toFixed(2)})` : '—';

    // Biometría y Química
    const hgbNum = row ? parseDm18Num(row['HGB']) : NaN;
    const htoNum = row ? parseDm18Num(row['HTO']) : NaN;
    const platNum = row ? parseDm18Num(row['PLAQUETAS']) : NaN;

    const chemistry: PatientChemMetric[] = DM18_CHEM_CHECKS.map((chk) => {
      const raw = row ? String(row[chk.col] || '').trim() : '';
      const num = row ? parseDm18Num(raw) : NaN;
      const status = row ? String(row[chk.statusCol] || '').trim() : '';
      return {
        key: chk.col,
        label: chk.label,
        unit: chk.unit,
        value: !Number.isNaN(num) && num > 0 ? Number(num.toFixed(2)) : null,
        rawValue: raw,
        status,
      };
    });

    const chemAlteredLabels = chemistry
      .filter((c) => isPositiveOrAlteredStatus(c.status))
      .map((c) => `${c.label}: ${c.rawValue || ''} (${c.status})`);

    const specAlteredLabels: string[] = [];
    if (row) {
      DM18_SPECIAL_CHECKS.forEach((key) => {
        const val = String(row[key] || '').trim();
        if (val && !isNormalSpecialExam(val, key)) {
          specAlteredLabels.push(`${key}: ${val}`);
        }
      });
    }

    const diagnosesEmo = Array.from(
      new Set(
        yearEmos
          .map((e) => String(e.row['DIAGNÓSTICO'] || '').trim())
          .filter((d) => d && d !== '-' && d !== 'N/A' && d !== 'SIN DATO')
      )
    );
    const recommendationsEmo = Array.from(
      new Set(
        yearEmos
          .map((e) => String(e.row['RECOMENDACIONES'] || '').trim())
          .filter((r) => r && r !== '-' && r !== 'N/A' && r !== 'NINGUNA')
      )
    );

    // Morbilidad del año
    const yearMorb = morbWithYear.filter((m) => m.yr === yr).map((m) => m.r);
    let morbEnfComun = 0;
    let morbEnfOcup = 0;
    let morbAccidentes = 0;
    let morbReposoDias = 0;
    const morbDxSet = new Set<string>();
    yearMorb.forEach((r) => {
      const enfC = Number(r.enf?.[0] || 0);
      const enfO = Number(r.enf?.[1] || 0);
      const acc = Number(r.acc?.[0] || 0) + Number(r.acc?.[1] || 0);
      morbReposoDias += Number(r.enf?.[2] || 0) + Number(r.acc?.[2] || 0);
      if (acc > 0) morbAccidentes += 1;
      else if (enfO > 0) morbEnfOcup += 1;
      else if (enfC > 0) morbEnfComun += 1;
      const dx = (r.dx || '').trim().toUpperCase();
      if (dx) morbDxSet.add(dx);
    });

    // Prioritarios del año
    const prioDiasIncapacidad = yearPrioEvs.reduce(
      (sum, ev) => sum + Number(ev.diasIncapacidad || 0),
      0
    );
    const prioDxSet = new Set<string>();
    yearPrioEvs.forEach((ev) => {
      if (ev.diagnostico) prioDxSet.add(ev.diagnostico.trim().toUpperCase());
      (ev.diagnosticos || []).forEach((d) => {
        if (d.trim()) prioDxSet.add(d.trim().toUpperCase());
      });
    });

    // Certificados del año
    const yearCerts = certWithYear.filter((c) => c.yr === yr).map((c) => c.c);
    const certRisks = Array.from(
      new Set(
        yearCerts.flatMap((c) =>
          (c.risks || []).map((r) =>
            r === 'electrico' ? 'Eléctrico' : r === 'alturas' ? 'Alturas' : 'Confinados'
          )
        )
      )
    );

    // Vacunas aplicadas ese año
    const yearVacs = vaccineDosesWithYear.filter((v) => v.yr === yr);

    const entry: PatientYearBreakdown = {
      year: yr,
      emoCount: yearEmos.length,
      latestEmoDate: latestEmo?.isoDate || '',
      examType: row?.['TIPO DE EXÁMEN'] || (yearEmos.length > 0 ? 'PERIÓDICO' : '—'),
      aptitude: latestEmo?.emo.aptitude || (row ? row._aptitude : '—'),
      peso,
      tallaM,
      cinturaCm,
      imc,
      nutricion: nutricion || '—',
      cardioRiskLabel,
      hgb: !Number.isNaN(hgbNum) && hgbNum > 0 ? Number(hgbNum.toFixed(1)) : null,
      hgbStatus: row?.['ESTADO HGB'] || '',
      hto: !Number.isNaN(htoNum) && htoNum > 0 ? Number(htoNum.toFixed(1)) : null,
      plaquetas: !Number.isNaN(platNum) && platNum > 0 ? Math.round(platNum) : null,
      chemistry,
      chemAlteredCount: chemAlteredLabels.length,
      chemAlteredLabels,
      specAlteredLabels,
      diagnosesEmo,
      recommendationsEmo,
      tabaco: row?.['TABACO'] || '',
      alcohol: row?.['ALCOHOL'] || '',
      morbConsultas: yearMorb.length,
      morbEnfComun,
      morbEnfOcup,
      morbAccidentes,
      morbReposoDias,
      morbDiagnoses: Array.from(morbDxSet),
      prioEvoluciones: yearPrioEvs.length,
      prioDiasIncapacidad,
      prioDiagnoses: Array.from(prioDxSet),
      certCount: yearCerts.length,
      certAptos: yearCerts.filter(
        (c) => c.aptitude === 'APTO' || c.aptitude === 'APTO CON RESTRICCIONES'
      ).length,
      certRisks,
      vaccineDosesApplied: yearVacs.length,
      vaccineLabels: yearVacs.map((v) => v.label),
      deltaPeso: null,
      deltaImc: null,
      deltaGlucosa: null,
      deltaColesterol: null,
      deltaTrigliceridos: null,
      deltaHgb: null,
    };

    if (peso !== null) {
      if (prevYearWithPeso?.peso !== null && prevYearWithPeso?.peso !== undefined) {
        entry.deltaPeso = Number((peso - prevYearWithPeso.peso).toFixed(1));
      }
      prevYearWithPeso = entry;
    }
    if (imc !== null) {
      if (prevYearWithImc?.imc !== null && prevYearWithImc?.imc !== undefined) {
        entry.deltaImc = Number((imc - prevYearWithImc.imc).toFixed(2));
      }
      prevYearWithImc = entry;
    }
    if (entry.hgb !== null) {
      if (prevYearWithHgb?.hgb !== null && prevYearWithHgb?.hgb !== undefined) {
        entry.deltaHgb = Number((entry.hgb - prevYearWithHgb.hgb).toFixed(1));
      }
      prevYearWithHgb = entry;
    }
    const glu = getChemVal(entry, 'GLUCOSA');
    const col = getChemVal(entry, 'COLESTEROL');
    const tri = getChemVal(entry, 'TRIGLICÉRIDOS');
    if (prevYearWithChem) {
      const pGlu = getChemVal(prevYearWithChem, 'GLUCOSA');
      const pCol = getChemVal(prevYearWithChem, 'COLESTEROL');
      const pTri = getChemVal(prevYearWithChem, 'TRIGLICÉRIDOS');
      if (glu !== null && pGlu !== null) entry.deltaGlucosa = Number((glu - pGlu).toFixed(1));
      if (col !== null && pCol !== null) entry.deltaColesterol = Number((col - pCol).toFixed(1));
      if (tri !== null && pTri !== null) entry.deltaTrigliceridos = Number((tri - pTri).toFixed(1));
    }
    if (glu !== null || col !== null || tri !== null) {
      prevYearWithChem = entry;
    }

    return entry;
  });

  const sortedEmosAll = [...(worker.emoRecords || [])].sort((a, b) =>
    (normalizeBirthDateToISO(b.examDate) || b.examDate).localeCompare(
      normalizeBirthDateToISO(a.examDate) || a.examDate
    )
  );
  const latestEmoVigencia = getDm18VigenciaInfo(sortedEmosAll[0]?.examDate || '');

  return {
    worker,
    company: normalizeCompanyName(worker.company) || 'PECSAMBIENTE',
    area: getWorkAreaLabel(worker) || 'SIN ÁREA ASIGNADA',
    age:
      calculateAgeFromBirthDate(worker.birthDate || '') ||
      String(worker.workerAge || '').trim() ||
      '—',
    years,
    totals: {
      yearsEvaluated: years.filter((y) => y.year !== 'SIN AÑO').length,
      totalEmos: (worker.emoRecords || []).length,
      totalMorbidity: matchedMorb.length,
      totalReposoDias: years.reduce((s, y) => s + y.morbReposoDias, 0),
      totalPrioEvols: matchedPrio?.evoluciones?.length || 0,
      totalCerts: matchedCerts.length,
      totalVaccineDoses: vaccineDosesWithYear.length,
    },
    latestEmoVigencia,
  };
}

// ---------------------------------------------------------------------------
// 2. ESTADÍSTICA POR EMPRESA (BASADA EN EL APARTADO EMPRESAS)
// ---------------------------------------------------------------------------

export interface CompanyStatRow {
  company: string;
  isConfiguredInEmpresas: boolean;
  configuredAreasCount: number;
  configuredAreas: string[];
  trabajadores: number;
  activos: number;
  retirados: number;
  hombres: number;
  mujeres: number;
  emoVigentes: number;
  emoProximos: number;
  emoVencidos: number;
  emoSinFecha: number;
  emoCompliancePct: number;
  alteredChem: number;
  alteredSpec: number;
  overweightOrObese: number;
  morbAtenciones: number;
  morbAccidentes: number;
  morbReposoDias: number;
  immWorkersCount: number;
  immApplied: number;
  immTotalSlots: number;
  immCoveragePct: number;
  prioritarios: number;
  prioritariosAlto: number;
  certificados: number;
  certVigentes: number;
}

export function computeCompanyStatistics(
  companyAreas: CompanyAreasItem[],
  datasets: {
    workers: WorkerProfile[];
    morbidityRecords: Md19Record[];
    immunizationWorkers: VaccineWorkerRecord[];
    priorityWorkers: PriorityWorkerRecord[];
    certificates: CertificateRecord[];
    vaccineScheme: VaccineCatalogItem[];
  }
): CompanyStatRow[] {
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMs = new Date(`${todayStr}T00:00:00`).getTime();

  const map = new Map<string, CompanyStatRow>();
  const ensureCompany = (
    rawName: string,
    configured = false,
    areas: string[] = []
  ): CompanyStatRow => {
    const comp = normalizeCompanyName(rawName) || 'PECSAMBIENTE';
    const existing = map.get(comp);
    if (existing) {
      if (configured) {
        existing.isConfiguredInEmpresas = true;
        existing.configuredAreas = areas;
        existing.configuredAreasCount = areas.length;
      }
      return existing;
    }
    const created: CompanyStatRow = {
      company: comp,
      isConfiguredInEmpresas: configured,
      configuredAreasCount: areas.length,
      configuredAreas: areas,
      trabajadores: 0,
      activos: 0,
      retirados: 0,
      hombres: 0,
      mujeres: 0,
      emoVigentes: 0,
      emoProximos: 0,
      emoVencidos: 0,
      emoSinFecha: 0,
      emoCompliancePct: 0,
      alteredChem: 0,
      alteredSpec: 0,
      overweightOrObese: 0,
      morbAtenciones: 0,
      morbAccidentes: 0,
      morbReposoDias: 0,
      immWorkersCount: 0,
      immApplied: 0,
      immTotalSlots: 0,
      immCoveragePct: 0,
      prioritarios: 0,
      prioritariosAlto: 0,
      certificados: 0,
      certVigentes: 0,
    };
    map.set(comp, created);
    return created;
  };

  // Sembrar primero todas las empresas registradas en el apartado Empresas
  companyAreas.forEach((c) => {
    ensureCompany(c.name, true, c.areas || []);
  });

  // Índice rápido de empresa por cédula y nombre de trabajador
  const workerCompanyById = new Map<string, string>();
  const workerCompanyByName = new Map<string, string>();

  datasets.workers.forEach((w) => {
    const comp = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
    if (w.workerId.trim()) workerCompanyById.set(w.workerId.trim(), comp);
    if (w.workerName.trim()) {
      workerCompanyByName.set(normalizeLookupKey(w.workerName), comp);
    }

    const row = ensureCompany(comp);
    row.trabajadores += 1;
    if (w.estado === 'Retirado') row.retirados += 1;
    else row.activos += 1;
    if (w.sexo === 'F') row.mujeres += 1;
    else if (w.sexo === 'M') row.hombres += 1;

    // Último EMO del trabajador
    const sortedEmos = [...(w.emoRecords || [])].sort((a, b) =>
      (normalizeBirthDateToISO(b.examDate) || b.examDate).localeCompare(
        normalizeBirthDateToISO(a.examDate) || a.examDate
      )
    );
    const latestEmo = sortedEmos[0];
    if (!latestEmo) {
      row.emoSinFecha += 1;
    } else {
      const vig = getDm18VigenciaInfo(latestEmo.examDate);
      if (vig.status === 'VIGENTE') row.emoVigentes += 1;
      else if (vig.status === 'PROXIMO') row.emoProximos += 1;
      else if (vig.status === 'VENCIDO') row.emoVencidos += 1;
      else row.emoSinFecha += 1;

      const dm18Row = workerAndEmoToDm18Row(w, latestEmo, 1);
      if (rowHasChemAlteration(dm18Row)) row.alteredChem += 1;
      if (rowHasSpecAlteration(dm18Row)) row.alteredSpec += 1;
    }

    const bmi = calculateBMIValue(
      parseMetricNumber(w.peso),
      normalizeHeightToCm(w.talla)
    );
    if (bmi.num !== null && bmi.num >= 25) {
      row.overweightOrObese += 1;
    }
  });

  // Morbilidad MD-19 vinculada a empresa por trabajador
  datasets.morbidityRecords.forEach((r) => {
    const comp =
      workerCompanyByName.get(normalizeLookupKey(r.nombre)) || 'PECSAMBIENTE';
    const row = ensureCompany(comp);
    row.morbAtenciones += 1;
    row.morbAccidentes +=
      Number(r.acc?.[0] || 0) + Number(r.acc?.[1] || 0) > 0 ? 1 : 0;
    row.morbReposoDias += Number(r.enf?.[2] || 0) + Number(r.acc?.[2] || 0);
  });

  // Inmunizaciones DM-16
  datasets.immunizationWorkers.forEach((iw) => {
    const comp =
      normalizeCompanyName(iw.empresa || iw.empresaOrigen) ||
      (iw.cedula ? workerCompanyById.get(iw.cedula.trim()) : undefined) ||
      workerCompanyByName.get(normalizeLookupKey(iw.nombre)) ||
      'PECSAMBIENTE';
    const row = ensureCompany(comp);
    row.immWorkersCount += 1;
    const breakdown = buildVaccineBreakdown(iw, datasets.vaccineScheme);
    breakdown.forEach((v) => {
      row.immApplied += v.appliedCount;
      row.immTotalSlots += v.appliedCount + v.scheduledCount + v.missingCount;
    });
  });

  // Grupos prioritarios DM-07
  datasets.priorityWorkers.forEach((pw) => {
    const comp =
      (pw.cedula ? workerCompanyById.get(pw.cedula.trim()) : undefined) ||
      workerCompanyByName.get(normalizeLookupKey(pw.nombre)) ||
      'PECSAMBIENTE';
    const row = ensureCompany(comp);
    row.prioritarios += 1;
    if (pw.prioridad === 'Alto') row.prioritariosAlto += 1;
  });

  // Certificados Alto Riesgo
  datasets.certificates.forEach((c) => {
    const comp =
      normalizeCompanyName(c.companyName) ||
      (c.workerId ? workerCompanyById.get(c.workerId.trim()) : undefined) ||
      workerCompanyByName.get(normalizeLookupKey(c.workerName)) ||
      'PECSAMBIENTE';
    const row = ensureCompany(comp);
    row.certificados += 1;
    const expIso = normalizeBirthDateToISO(c.expiryDate) || c.expiryDate;
    const expMs = expIso ? new Date(`${expIso}T00:00:00`).getTime() : NaN;
    if (!Number.isNaN(expMs) && expMs >= todayMs) {
      row.certVigentes += 1;
    }
  });

  // Porcentajes finales y orden (empresas configuradas primero o por población)
  return Array.from(map.values())
    .map((r) => {
      const evaluated = r.emoVigentes + r.emoProximos + r.emoVencidos;
      r.emoCompliancePct =
        evaluated > 0 ? Math.round((r.emoVigentes / evaluated) * 100) : 0;
      r.immCoveragePct =
        r.immTotalSlots > 0 ? Math.round((r.immApplied / r.immTotalSlots) * 100) : 0;
      return r;
    })
    .sort((a, b) => {
      if (a.isConfiguredInEmpresas !== b.isConfiguredInEmpresas) {
        return a.isConfiguredInEmpresas ? -1 : 1;
      }
      return b.trabajadores - a.trabajadores || a.company.localeCompare(b.company);
    });
}

// ---------------------------------------------------------------------------
// 3. ESTADÍSTICA POR ÁREAS OPERATIVAS (RESPETANDO CATÁLOGO DE EMPRESAS)
// ---------------------------------------------------------------------------

export interface AreaStatRow {
  area: string;
  companies: string[];
  isConfiguredInCatalog: boolean;
  trabajadores: number;
  activos: number;
  retirados: number;
  hombres: number;
  mujeres: number;
  emoVigentes: number;
  emoProximos: number;
  emoVencidos: number;
  emoSinFecha: number;
  emoCompliancePct: number;
  alteredChem: number;
  alteredSpec: number;
  overweightOrObese: number;
  morbAtenciones: number;
  morbAccidentes: number;
  morbReposoDias: number;
  topDiagnoses: Array<{ dx: string; count: number }>;
  immApplied: number;
  immTotalSlots: number;
  immCoveragePct: number;
  prioritarios: number;
  prioritariosAlto: number;
  certificados: number;
}

export function computeAreaStatistics(
  companyAreas: CompanyAreasItem[],
  operationalAreas: string[],
  datasets: {
    workers: WorkerProfile[];
    morbidityRecords: Md19Record[];
    immunizationWorkers: VaccineWorkerRecord[];
    priorityWorkers: PriorityWorkerRecord[];
    certificates: CertificateRecord[];
    vaccineScheme: VaccineCatalogItem[];
  },
  selectedCompany = '',
  statusFilter: 'ALL' | 'Activo' | 'Retirado' = 'ALL'
): AreaStatRow[] {
  const normSelectedComp = selectedCompany ? normalizeCompanyName(selectedCompany) : '';

  const areaMap = new Map<
    string,
    AreaStatRow & { _companiesSet: Set<string>; _dxMap: Map<string, number> }
  >();

  const ensureArea = (rawArea: string, configured = false, compTag?: string) => {
    const label = normalizeOperationalAreaName(rawArea) || 'SIN ÁREA ASIGNADA';
    const key = normalizeLookupKey(label);
    const existing = areaMap.get(key);
    if (existing) {
      if (configured) existing.isConfiguredInCatalog = true;
      if (compTag) existing._companiesSet.add(compTag);
      return existing;
    }
    const companiesSet = new Set<string>();
    if (compTag) companiesSet.add(compTag);
    const created: AreaStatRow & {
      _companiesSet: Set<string>;
      _dxMap: Map<string, number>;
    } = {
      area: label,
      companies: [],
      isConfiguredInCatalog: configured,
      trabajadores: 0,
      activos: 0,
      retirados: 0,
      hombres: 0,
      mujeres: 0,
      emoVigentes: 0,
      emoProximos: 0,
      emoVencidos: 0,
      emoSinFecha: 0,
      emoCompliancePct: 0,
      alteredChem: 0,
      alteredSpec: 0,
      overweightOrObese: 0,
      morbAtenciones: 0,
      morbAccidentes: 0,
      morbReposoDias: 0,
      topDiagnoses: [],
      immApplied: 0,
      immTotalSlots: 0,
      immCoveragePct: 0,
      prioritarios: 0,
      prioritariosAlto: 0,
      certificados: 0,
      _companiesSet: companiesSet,
      _dxMap: new Map(),
    };
    areaMap.set(key, created);
    return created;
  };

  // Sembrar áreas desde el apartado Empresas (filtradas por empresa si aplica)
  if (normSelectedComp) {
    const compItem = companyAreas.find(
      (c) => normalizeCompanyName(c.name) === normSelectedComp
    );
    (compItem?.areas || []).forEach((a) => {
      ensureArea(a, true, normSelectedComp);
    });
  } else {
    companyAreas.forEach((c) => {
      const cName = normalizeCompanyName(c.name);
      (c.areas || []).forEach((a) => {
        ensureArea(a, true, cName);
      });
    });
    operationalAreas.forEach((a) => {
      ensureArea(a, true);
    });
  }

  // Mapas para vincular empresa cuando registros (MD-19 / DM-07) no tienen company explícito
  const workerByName = new Map<string, WorkerProfile>();
  const workerById = new Map<string, WorkerProfile>();
  datasets.workers.forEach((w) => {
    if (w.workerId.trim()) workerById.set(w.workerId.trim(), w);
    if (w.workerName.trim()) workerByName.set(normalizeLookupKey(w.workerName), w);
  });

  // 1. Trabajadores
  datasets.workers.forEach((w) => {
    const wComp = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
    if (normSelectedComp && wComp !== normSelectedComp) return;
    if (statusFilter !== 'ALL' && (w.estado || 'Activo') !== statusFilter) return;

    const areaLabel = getWorkAreaLabel(w) || 'SIN ÁREA ASIGNADA';
    const row = ensureArea(areaLabel, false, wComp);
    row.trabajadores += 1;
    if (w.estado === 'Retirado') row.retirados += 1;
    else row.activos += 1;
    if (w.sexo === 'F') row.mujeres += 1;
    else if (w.sexo === 'M') row.hombres += 1;

    const sortedEmos = [...(w.emoRecords || [])].sort((a, b) =>
      (normalizeBirthDateToISO(b.examDate) || b.examDate).localeCompare(
        normalizeBirthDateToISO(a.examDate) || a.examDate
      )
    );
    const latestEmo = sortedEmos[0];
    if (!latestEmo) {
      row.emoSinFecha += 1;
    } else {
      const vig = getDm18VigenciaInfo(latestEmo.examDate);
      if (vig.status === 'VIGENTE') row.emoVigentes += 1;
      else if (vig.status === 'PROXIMO') row.emoProximos += 1;
      else if (vig.status === 'VENCIDO') row.emoVencidos += 1;
      else row.emoSinFecha += 1;

      const dm18Row = workerAndEmoToDm18Row(w, latestEmo, 1);
      if (rowHasChemAlteration(dm18Row)) row.alteredChem += 1;
      if (rowHasSpecAlteration(dm18Row)) row.alteredSpec += 1;
    }

    const bmi = calculateBMIValue(
      parseMetricNumber(w.peso),
      normalizeHeightToCm(w.talla)
    );
    if (bmi.num !== null && bmi.num >= 25) {
      row.overweightOrObese += 1;
    }
  });

  // 2. Morbilidad MD-19
  datasets.morbidityRecords.forEach((r) => {
    const matchedW = workerByName.get(normalizeLookupKey(r.nombre));
    const wComp = matchedW
      ? normalizeCompanyName(matchedW.company) || 'PECSAMBIENTE'
      : 'PECSAMBIENTE';
    if (normSelectedComp && (!matchedW || wComp !== normSelectedComp)) return;
    if (statusFilter !== 'ALL' && matchedW && (matchedW.estado || 'Activo') !== statusFilter) {
      return;
    }

    const areaLabel =
      r.area ||
      operationalAreas[r.areaIdx] ||
      MD19_AREAS[r.areaIdx] ||
      (matchedW ? getWorkAreaLabel(matchedW) : '') ||
      'SIN ÁREA ASIGNADA';
    const row = ensureArea(areaLabel, false, wComp);
    row.morbAtenciones += 1;
    if (Number(r.acc?.[0] || 0) + Number(r.acc?.[1] || 0) > 0) {
      row.morbAccidentes += 1;
    }
    row.morbReposoDias += Number(r.enf?.[2] || 0) + Number(r.acc?.[2] || 0);
    const dx = (r.dx || '').trim().toUpperCase();
    if (dx) row._dxMap.set(dx, (row._dxMap.get(dx) || 0) + 1);
  });

  // 3. Inmunizaciones DM-16
  datasets.immunizationWorkers.forEach((iw) => {
    const wEstado = iw.activo ? 'Activo' : 'Retirado';
    if (statusFilter !== 'ALL' && wEstado !== statusFilter) return;

    const matchedW =
      (iw.cedula ? workerById.get(iw.cedula.trim()) : undefined) ||
      workerByName.get(normalizeLookupKey(iw.nombre));
    const comp =
      normalizeCompanyName(iw.empresa || iw.empresaOrigen) ||
      (matchedW ? normalizeCompanyName(matchedW.company) : '') ||
      'PECSAMBIENTE';
    if (normSelectedComp && comp !== normSelectedComp) return;

    const areaLabel =
      iw.area || (matchedW ? getWorkAreaLabel(matchedW) : '') || 'SIN ÁREA ASIGNADA';
    const row = ensureArea(areaLabel, false, comp);
    const breakdown = buildVaccineBreakdown(iw, datasets.vaccineScheme);
    breakdown.forEach((v) => {
      row.immApplied += v.appliedCount;
      row.immTotalSlots += v.appliedCount + v.scheduledCount + v.missingCount;
    });
  });

  // 4. Grupos Prioritarios DM-07
  datasets.priorityWorkers.forEach((pw) => {
    if (statusFilter !== 'ALL' && pw.estado !== statusFilter) return;
    const matchedW =
      (pw.cedula ? workerById.get(pw.cedula.trim()) : undefined) ||
      workerByName.get(normalizeLookupKey(pw.nombre));
    const comp = matchedW
      ? normalizeCompanyName(matchedW.company) || 'PECSAMBIENTE'
      : 'PECSAMBIENTE';
    if (normSelectedComp && (!matchedW || comp !== normSelectedComp)) return;

    const areaLabel =
      pw.area || (matchedW ? getWorkAreaLabel(matchedW) : '') || 'SIN ÁREA ASIGNADA';
    const row = ensureArea(areaLabel, false, comp);
    row.prioritarios += 1;
    if (pw.prioridad === 'Alto') row.prioritariosAlto += 1;
  });

  // 5. Certificados Alto Riesgo
  datasets.certificates.forEach((c) => {
    const matchedW =
      (c.workerId ? workerById.get(c.workerId.trim()) : undefined) ||
      workerByName.get(normalizeLookupKey(c.workerName));
    if (statusFilter !== 'ALL' && matchedW && (matchedW.estado || 'Activo') !== statusFilter) {
      return;
    }
    const comp =
      normalizeCompanyName(c.companyName) ||
      (matchedW ? normalizeCompanyName(matchedW.company) : '') ||
      'PECSAMBIENTE';
    if (normSelectedComp && comp !== normSelectedComp) return;

    const areaLabel =
      c.projectArea || (matchedW ? getWorkAreaLabel(matchedW) : '') || 'SIN ÁREA ASIGNADA';
    const row = ensureArea(areaLabel, false, comp);
    row.certificados += 1;
  });

  return Array.from(areaMap.values())
    .map((r) => {
      const evaluated = r.emoVigentes + r.emoProximos + r.emoVencidos;
      const emoCompliancePct =
        evaluated > 0 ? Math.round((r.emoVigentes / evaluated) * 100) : 0;
      const immCoveragePct =
        r.immTotalSlots > 0 ? Math.round((r.immApplied / r.immTotalSlots) * 100) : 0;
      const topDiagnoses = Array.from(r._dxMap.entries())
        .map(([dx, count]) => ({ dx, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);
      return {
        area: r.area,
        companies: Array.from(r._companiesSet).sort((a, b) => a.localeCompare(b)),
        isConfiguredInCatalog: r.isConfiguredInCatalog,
        trabajadores: r.trabajadores,
        activos: r.activos,
        retirados: r.retirados,
        hombres: r.hombres,
        mujeres: r.mujeres,
        emoVigentes: r.emoVigentes,
        emoProximos: r.emoProximos,
        emoVencidos: r.emoVencidos,
        emoSinFecha: r.emoSinFecha,
        emoCompliancePct,
        alteredChem: r.alteredChem,
        alteredSpec: r.alteredSpec,
        overweightOrObese: r.overweightOrObese,
        morbAtenciones: r.morbAtenciones,
        morbAccidentes: r.morbAccidentes,
        morbReposoDias: r.morbReposoDias,
        topDiagnoses,
        immApplied: r.immApplied,
        immTotalSlots: r.immTotalSlots,
        immCoveragePct,
        prioritarios: r.prioritarios,
        prioritariosAlto: r.prioritariosAlto,
        certificados: r.certificados,
      };
    })
    .filter(
      (r) =>
        r.isConfiguredInCatalog ||
        r.trabajadores > 0 ||
        r.morbAtenciones > 0 ||
        r.prioritarios > 0 ||
        r.certificados > 0 ||
        r.immTotalSlots > 0
    )
    .sort((a, b) => b.trabajadores - a.trabajadores || a.area.localeCompare(b.area));
}

// ---------------------------------------------------------------------------
// 4. EXPORTADORES PDF Y EXCEL PARA INDIVIDUAL ANUAL, EMPRESAS Y ÁREAS
// ---------------------------------------------------------------------------

export async function exportIndividualAnnualPdf(
  report: IndividualPatientAnnualReport
): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const m = 12;

  doc.setFillColor(11, 37, 69);
  doc.roundedRect(m, 10, w - m * 2, 22, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('ESTADÍSTICA CLÍNICA INDIVIDUAL ANUAL POR PACIENTE — SSO', m + 5, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Paciente: ${report.worker.workerName} | H.C./C.I.: ${report.worker.workerId} | Empresa: ${report.company} | Área: ${report.area} | Edad: ${report.age} años`,
    m + 5,
    26
  );

  autoTable(doc, {
    startY: 36,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.5 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    head: [
      [
        'Año',
        'EMOs',
        'Aptitud',
        'Peso (kg)',
        'IMC',
        'Nutrición',
        'HGB',
        'Glucosa',
        'Colest.',
        'Trigl.',
        'Alt. Quím/Esp',
        'MD-19',
        'Reposo (d)',
        'Vacunas',
        'Cert. AR',
      ],
    ],
    body: report.years.map((y) => {
      const findChem = (k: string) => {
        const c = y.chemistry.find((item) => item.key === k);
        return c?.value !== null && c?.value !== undefined ? String(c.value) : '—';
      };
      return [
        y.year,
        String(y.emoCount),
        y.aptitude || '—',
        y.peso !== null ? `${y.peso}${y.deltaPeso !== null ? ` (${y.deltaPeso > 0 ? '+' : ''}${y.deltaPeso})` : ''}` : '—',
        y.imc !== null ? `${y.imc}` : '—',
        y.nutricion,
        y.hgb !== null ? String(y.hgb) : '—',
        findChem('GLUCOSA'),
        findChem('COLESTEROL'),
        findChem('TRIGLICÉRIDOS'),
        `${y.chemAlteredCount} / ${y.specAlteredLabels.length}`,
        String(y.morbConsultas),
        String(y.morbReposoDias),
        String(y.vaccineDosesApplied),
        String(y.certCount),
      ];
    }),
  });

  doc.save(
    `Estadistica_Anual_${report.worker.workerId || 'Paciente'}_${new Date().toISOString().split('T')[0]}.pdf`
  );
}

export async function exportIndividualAnnualExcel(
  report: IndividualPatientAnnualReport
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ??
    ExcelJSModule
  ) as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Evolución Anual Paciente');
  ws.addRow([`ESTADÍSTICA ANUAL — ${report.worker.workerName} (${report.worker.workerId})`]);
  ws.getRow(1).font = { bold: true, size: 13 };
  ws.addRow([
    `Empresa: ${report.company}`,
    `Área: ${report.area}`,
    `Cargo: ${report.worker.workerRole}`,
    `Estado: ${report.worker.estado || 'Activo'}`,
  ]);
  ws.addRow([]);
  ws.addRow([
    'Año',
    'EMOs',
    'Tipo Examen',
    'Aptitud',
    'Peso (kg)',
    'Talla (m)',
    'IMC',
    'Valoración Nutricional',
    'Cintura (cm)',
    'HGB',
    'Glucosa',
    'Úrea',
    'Creatinina',
    'Ác. Úrico',
    'Colesterol',
    'Triglicéridos',
    'HDL',
    'LDL',
    'TGO',
    'TGP',
    'Alt. Química',
    'Alt. Especiales',
    'Atenciones MD-19',
    'Días Reposo',
    'Evoluciones DM-07',
    'Vacunas Aplicadas',
    'Certificados AR',
  ]);
  ws.getRow(4).font = { bold: true };
  report.years.forEach((y) => {
    const val = (k: string) => y.chemistry.find((c) => c.key === k)?.value ?? '';
    ws.addRow([
      y.year,
      y.emoCount,
      y.examType,
      y.aptitude,
      y.peso ?? '',
      y.tallaM ?? '',
      y.imc ?? '',
      y.nutricion,
      y.cinturaCm ?? '',
      y.hgb ?? '',
      val('GLUCOSA'),
      val('ÚREA'),
      val('CREATININA'),
      val('AC. ÚRICO'),
      val('COLESTEROL'),
      val('TRIGLICÉRIDOS'),
      val('HDL'),
      val('LDL'),
      val('TGO/AST'),
      val('TGP/ALT'),
      y.chemAlteredCount,
      y.specAlteredLabels.length,
      y.morbConsultas,
      y.morbReposoDias,
      y.prioEvoluciones,
      y.vaccineDosesApplied,
      y.certCount,
    ]);
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Estadistica_Anual_${report.worker.workerId || 'Paciente'}_${new Date().toISOString().split('T')[0]}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportCompanyBreakdownPdf(rows: CompanyStatRow[]): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const m = 12;

  doc.setFillColor(11, 37, 69);
  doc.roundedRect(m, 10, w - m * 2, 20, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('ESTADÍSTICA COMPARATIVA POR EMPRESA (CATÁLOGO EMPRESAS SSO)', m + 5, 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generado: ${new Date().toLocaleDateString()} | Empresas: ${rows.length}`, m + 5, 25);

  autoTable(doc, {
    startY: 34,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.6 },
    headStyles: { fillColor: [4, 120, 87], textColor: 255 },
    head: [
      [
        'Empresa',
        'Áreas Cat.',
        'Trab.',
        'Activos',
        'Retirados',
        'EMO Vig.',
        '% Cump.',
        'Sobrepeso/Ob.',
        'Alt. Quím.',
        'MD-19',
        'Reposo (d)',
        'Vac. %',
        'Priorit.',
        'Cert. AR',
      ],
    ],
    body: rows.map((r) => [
      r.company,
      String(r.configuredAreasCount),
      String(r.trabajadores),
      String(r.activos),
      String(r.retirados),
      String(r.emoVigentes),
      `${r.emoCompliancePct}%`,
      String(r.overweightOrObese),
      String(r.alteredChem),
      String(r.morbAtenciones),
      String(r.morbReposoDias),
      `${r.immCoveragePct}%`,
      String(r.prioritarios),
      String(r.certificados),
    ]),
  });

  doc.save(`Estadistica_Por_Empresa_SSO_${new Date().toISOString().split('T')[0]}.pdf`);
}

export async function exportCompanyBreakdownExcel(rows: CompanyStatRow[]): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ??
    ExcelJSModule
  ) as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Por Empresa');
  ws.addRow([
    'Empresa',
    'En Apartado Empresas',
    'Áreas Configuradas',
    'Trabajadores',
    'Activos',
    'Retirados',
    'Hombres',
    'Mujeres',
    'EMO Vigentes',
    'EMO Próximos',
    'EMO Vencidos',
    'Sin EMO',
    '% Cumplimiento EMO',
    'Química Alterada',
    'Especiales Alt.',
    'Sobrepeso / Obesidad',
    'Atenciones MD-19',
    'Accidentes',
    'Días Reposo',
    'Cobertura Vacunación %',
    'Grupos Prioritarios',
    'Prioridad Alto',
    'Certificados AR',
  ]);
  ws.getRow(1).font = { bold: true };
  rows.forEach((r) =>
    ws.addRow([
      r.company,
      r.isConfiguredInEmpresas ? 'Sí' : 'Adicional en registros',
      r.configuredAreasCount,
      r.trabajadores,
      r.activos,
      r.retirados,
      r.hombres,
      r.mujeres,
      r.emoVigentes,
      r.emoProximos,
      r.emoVencidos,
      r.emoSinFecha,
      r.emoCompliancePct,
      r.alteredChem,
      r.alteredSpec,
      r.overweightOrObese,
      r.morbAtenciones,
      r.morbAccidentes,
      r.morbReposoDias,
      r.immCoveragePct,
      r.prioritarios,
      r.prioritariosAlto,
      r.certificados,
    ])
  );
  ws.getColumn(1).width = 28;
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Estadistica_Por_Empresa_SSO_${new Date().toISOString().split('T')[0]}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportAreaBreakdownPdf(
  rows: AreaStatRow[],
  companyScopeLabel: string
): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const m = 12;

  doc.setFillColor(11, 37, 69);
  doc.roundedRect(m, 10, w - m * 2, 20, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('ESTADÍSTICA DETALLADA POR ÁREAS OPERATIVAS — SSO', m + 5, 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Empresa: ${companyScopeLabel || 'Todas las empresas'} | Áreas: ${rows.length} | Generado: ${new Date().toLocaleDateString()}`,
    m + 5,
    25
  );

  autoTable(doc, {
    startY: 34,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.4 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255 },
    head: [
      [
        'Área Operativa',
        'Trab.',
        'Activos',
        'EMO Vig.',
        '% Cump.',
        'Quím. Alt.',
        'Esp. Alt.',
        'Sobrepeso/Ob.',
        'MD-19',
        'Accid.',
        'Reposo (d)',
        'Vac. %',
        'Priorit.',
        'Cert. AR',
      ],
    ],
    body: rows.map((r) => [
      r.area,
      String(r.trabajadores),
      String(r.activos),
      String(r.emoVigentes),
      `${r.emoCompliancePct}%`,
      String(r.alteredChem),
      String(r.alteredSpec),
      String(r.overweightOrObese),
      String(r.morbAtenciones),
      String(r.morbAccidentes),
      String(r.morbReposoDias),
      `${r.immCoveragePct}%`,
      String(r.prioritarios),
      String(r.certificados),
    ]),
  });

  doc.save(`Estadistica_Por_Areas_SSO_${new Date().toISOString().split('T')[0]}.pdf`);
}

export async function exportAreaBreakdownExcel(
  rows: AreaStatRow[],
  companyScopeLabel: string
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ??
    ExcelJSModule
  ) as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Por Área Operativa');
  ws.addRow([`ESTADÍSTICA POR ÁREAS — ${companyScopeLabel || 'Todas las empresas'}`]);
  ws.getRow(1).font = { bold: true, size: 12 };
  ws.addRow([
    'Área Operativa',
    'Empresas',
    'Trabajadores',
    'Activos',
    'Retirados',
    'EMO Vigentes',
    'EMO Próximos',
    'EMO Vencidos',
    'Sin EMO',
    '% Cumplimiento EMO',
    'Química Alterada',
    'Especiales Alt.',
    'Sobrepeso / Obesidad',
    'Atenciones MD-19',
    'Accidentes',
    'Días Reposo',
    'Cobertura Vacunación %',
    'Grupos Prioritarios',
    'Certificados AR',
  ]);
  ws.getRow(2).font = { bold: true };
  rows.forEach((r) =>
    ws.addRow([
      r.area,
      r.companies.join(', '),
      r.trabajadores,
      r.activos,
      r.retirados,
      r.emoVigentes,
      r.emoProximos,
      r.emoVencidos,
      r.emoSinFecha,
      r.emoCompliancePct,
      r.alteredChem,
      r.alteredSpec,
      r.overweightOrObese,
      r.morbAtenciones,
      r.morbAccidentes,
      r.morbReposoDias,
      r.immCoveragePct,
      r.prioritarios,
      r.certificados,
    ])
  );
  ws.getColumn(1).width = 34;
  ws.getColumn(2).width = 24;
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Estadistica_Por_Areas_SSO_${new Date().toISOString().split('T')[0]}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
