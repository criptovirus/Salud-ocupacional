import {
  getDm18VigenciaInfo,
  inferAptitudeFromDiagnostico,
  parseDm18Num,
  type Dm18Row,
} from './dm18Matrix';
import {
  calculateWaistToHeightRisk,
  normalizeHeightToCm,
  normalizeWaistToCm,
} from './clinicalCloudSync';
import { renderChartToDataUrl } from './pdfChartRenderer';
import { getBrandConfig } from './brandingConfig';

export interface Dm18ChemistryStat {
  key: string;
  label: string;
  statusCol: string;
  unit: string;
  evaluated: number;
  normal: number;
  altered: number;
  high: number;
  low: number;
  missing: number;
  avg: number | null;
  min: number | null;
  max: number | null;
  alteredPct: number;
}

export interface Dm18SpecialExamStat {
  key: string;
  label: string;
  evaluated: number;
  normal: number;
  altered: number;
  notApplicable: number;
  missing: number;
  alteredPct: number;
}

export interface Dm18LabStat {
  key: string;
  label: string;
  evaluated: number;
  normalOrNegative: number;
  alteredOrPositive: number;
  notApplicable: number;
  missing: number;
  alteredPct: number;
}

export interface Dm18AreaBreakdown {
  area: string;
  total: number;
  vigentes: number;
  proximos: number;
  vencidos: number;
  sinFecha: number;
  alteredChem: number;
  alteredSpec: number;
  overweightOrObese: number;
}

export interface Dm18CompleteStats {
  total: number;
  activosCount: number;
  retiradosCount: number;
  // Vigencia
  vigentes: number;
  proximos: number;
  vencidos: number;
  sinFecha: number;
  evaluatedCount: number;
  compliancePct: number;
  // Demografia & General
  sexCounts: { M: number; F: number; ND: number };
  avgAge: number | null;
  minAge: number | null;
  maxAge: number | null;
  ageGroupBuckets: Array<{ group: string; M: number; F: number; ND: number; total: number }>;
  examTypes: Record<string, number>;
  topAreas: Dm18AreaBreakdown[];
  allAreasList: string[];
  topOccupations: Array<{ name: string; count: number }>;
  // Habitos y alergias
  allergiesReported: number;
  allergiesNone: number;
  allergiesMissing: number;
  tobaccoYes: number;
  tobaccoNo: number;
  tobaccoMissing: number;
  alcoholYes: number;
  alcoholNo: number;
  alcoholMissing: number;
  // Biometria hematica
  hgb: {
    evaluated: number;
    normal: number;
    low: number;
    high: number;
    missing: number;
    avg: number | null;
  };
  hto: { count: number; avg: number | null };
  plaquetas: { count: number; avg: number | null };
  bloodTypes: Array<{ type: string; count: number }>;
  // Quimica sanguinea (10 analitos)
  chemistry: Dm18ChemistryStat[];
  // Laboratorio clinico (3)
  laboratory: Dm18LabStat[];
  // Examenes especiales (9)
  specialExams: Dm18SpecialExamStat[];
  // Antropometria
  avgPeso: number | null;
  avgTalla: number | null;
  avgCintura: number | null;
  avgImc: number | null;
  nutritionalCounts: Record<string, number>;
  cardioRisk: { normal: number; alert: number; high: number; missing: number };
  // Aptitud, Diagnosticos y Recomendaciones
  aptitudeCounts: Record<string, number>;
  withDiagnosisCount: number;
  withRecommendationsCount: number;
  topDiagnoses: Array<{ text: string; count: number }>;
}

const AGE_GROUPS = [
  '18-19 AÑOS',
  '20-29 AÑOS',
  '30-39 AÑOS',
  '40-49 AÑOS',
  '50-59 AÑOS',
  '60 MAS AÑOS',
];

const CHEMISTRY_SPECS: Array<{
  key: string;
  label: string;
  statusCol: string;
  unit: string;
}> = [
  { key: 'GLUCOSA', label: 'Glucosa', statusCol: 'ESTD GLUCOSA', unit: 'mg/dL' },
  { key: 'ÚREA', label: 'Úrea', statusCol: 'ESTD UREA', unit: 'mg/dL' },
  { key: 'CREATININA', label: 'Creatinina', statusCol: 'ESTD CREATINA', unit: 'mg/dL' },
  { key: 'AC. ÚRICO', label: 'Ácido Úrico', statusCol: 'ESTD URICO', unit: 'mg/dL' },
  { key: 'COLESTEROL', label: 'Colesterol Total', statusCol: 'ESTD COLESTEROL', unit: 'mg/dL' },
  { key: 'TRIGLICÉRIDOS', label: 'Triglicéridos', statusCol: 'ESTD TRIGLICERIO', unit: 'mg/dL' },
  { key: 'HDL', label: 'Colesterol HDL', statusCol: 'ESTD HDL', unit: 'mg/dL' },
  { key: 'LDL', label: 'Colesterol LDL', statusCol: 'ESTD LDL', unit: 'mg/dL' },
  { key: 'TGO/AST', label: 'TGO / AST', statusCol: 'ESTD TGO', unit: 'U/L' },
  { key: 'TGP/ALT', label: 'TGP / ALT', statusCol: 'ESTD TGP', unit: 'U/L' },
];

const SPECIAL_EXAM_COLS: Array<{ key: string; label: string }> = [
  { key: 'AGUDEZA VISUAL', label: 'Agudeza Visual' },
  { key: 'AUDIOMETRÍA', label: 'Audiometría' },
  { key: 'ESPIROMETRÍA', label: 'Espirometría' },
  { key: 'EKG', label: 'Electrocardiograma (EKG)' },
  { key: 'RX COLUMNA CERVICAL', label: 'Rx Columna Cervical' },
  { key: 'RX DE TORAX', label: 'Rx de Tórax' },
  { key: 'RX DE COLUMNA LUMBAR', label: 'Rx Columna Lumbar' },
  { key: 'TEST EPWORHT', label: 'Test Epworth (Somnolencia)' },
  { key: 'TEST BENDER', label: 'Test Bender' },
];

const LAB_EXAM_COLS: Array<{ key: string; label: string }> = [
  { key: 'COPROANÁLISIS', label: 'Coproanálisis' },
  { key: 'UROANÁLISIS', label: 'Uroanálisis' },
  { key: 'TEST DE DROGAS', label: 'Test de Drogas' },
];

function isNotApplicableText(val: string): boolean {
  const up = val.trim().toUpperCase();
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

function isNormalExamText(val: string, colKey: string): boolean {
  const up = val.trim().toUpperCase();
  if (!up) return false;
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

export function computeDm18CompleteStats(
  rows: Dm18Row[],
  activosCountOverride?: number,
  retiradosCountOverride?: number
): Dm18CompleteStats {
  const total = rows.length;
  const activosCount = activosCountOverride ?? rows.filter((r) => !r._fechaRetiro).length;
  const retiradosCount =
    retiradosCountOverride ?? Math.max(0, total - activosCount);

  let vigentes = 0;
  let proximos = 0;
  let vencidos = 0;
  let sinFecha = 0;

  const sexCounts = { M: 0, F: 0, ND: 0 };
  const ages: number[] = [];
  const ageGroupMap = new Map<string, { M: number; F: number; ND: number }>();
  AGE_GROUPS.forEach((g) => ageGroupMap.set(g, { M: 0, F: 0, ND: 0 }));

  const examTypes: Record<string, number> = {};
  const occMap = new Map<string, number>();
  const areaMap = new Map<string, Dm18AreaBreakdown>();

  let allergiesReported = 0;
  let allergiesNone = 0;
  let allergiesMissing = 0;
  let tobaccoYes = 0;
  let tobaccoNo = 0;
  let tobaccoMissing = 0;
  let alcoholYes = 0;
  let alcoholNo = 0;
  let alcoholMissing = 0;

  const hgbVals: number[] = [];
  let hgbNorm = 0;
  let hgbLow = 0;
  let hgbHigh = 0;
  let hgbMiss = 0;
  const htoVals: number[] = [];
  const platVals: number[] = [];
  const bloodTypeMap = new Map<string, number>();

  const chemAccum = CHEMISTRY_SPECS.map((spec) => ({
    ...spec,
    vals: [] as number[],
    normal: 0,
    high: 0,
    low: 0,
    missing: 0,
  }));

  const labAccum = LAB_EXAM_COLS.map((spec) => ({
    ...spec,
    normalOrNegative: 0,
    alteredOrPositive: 0,
    notApplicable: 0,
    missing: 0,
  }));

  const specAccum = SPECIAL_EXAM_COLS.map((spec) => ({
    ...spec,
    normal: 0,
    altered: 0,
    notApplicable: 0,
    missing: 0,
  }));

  const pesoVals: number[] = [];
  const tallaVals: number[] = [];
  const cinturaVals: number[] = [];
  const imcVals: number[] = [];
  const nutritionalCounts: Record<string, number> = {
    'BAJO PESO': 0,
    NORMAL: 0,
    SOBREPESO: 0,
    'OBESIDAD GI': 0,
    'OBESIDAD GII': 0,
    'OBESIDAD GIII': 0,
    'SIN DATO': 0,
  };
  const cardioRisk = { normal: 0, alert: 0, high: 0, missing: 0 };

  const aptitudeCounts: Record<string, number> = {
    Apto: 0,
    'Apto con observaciones': 0,
    'Apto con restricciones': 0,
    'No apto': 0,
    Pendiente: 0,
  };
  let withDiagnosisCount = 0;
  let withRecommendationsCount = 0;
  const diagMap = new Map<string, number>();

  rows.forEach((r) => {
    // Vigencia
    const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
    if (vig.status === 'VIGENTE') vigentes += 1;
    else if (vig.status === 'PROXIMO') proximos += 1;
    else if (vig.status === 'VENCIDO') vencidos += 1;
    else sinFecha += 1;

    // Sexo y Edad
    const sxRaw = String(r['SEXO'] || '').trim().toUpperCase();
    const sxKey: 'M' | 'F' | 'ND' = sxRaw.startsWith('F')
      ? 'F'
      : sxRaw.startsWith('M')
        ? 'M'
        : 'ND';
    sexCounts[sxKey] += 1;

    const ageNum = parseDm18Num(r['EDAD']);
    if (!Number.isNaN(ageNum) && ageNum > 0 && ageNum < 110) {
      ages.push(ageNum);
    }
    const grp = (r['GRUPO DE EDAD'] || '').trim().toUpperCase();
    if (grp) {
      const bucket = ageGroupMap.get(grp) || { M: 0, F: 0, ND: 0 };
      bucket[sxKey] += 1;
      ageGroupMap.set(grp, bucket);
    }

    // Tipo de examen & Ocupacion & Area
    const examType = (r['TIPO DE EXÁMEN'] || '').trim().toUpperCase() || 'SIN REGISTRO';
    examTypes[examType] = (examTypes[examType] || 0) + 1;

    const occ = (r['OCUPACIÓN'] || '').trim().toUpperCase();
    if (occ && occ !== '-' && occ !== 'N/A') {
      occMap.set(occ, (occMap.get(occ) || 0) + 1);
    }

    const area = (r['AREA DE TRABAJO'] || '').trim().toUpperCase() || 'SIN ÁREA ASIGNADA';
    const areaEntry = areaMap.get(area) || {
      area,
      total: 0,
      vigentes: 0,
      proximos: 0,
      vencidos: 0,
      sinFecha: 0,
      alteredChem: 0,
      alteredSpec: 0,
      overweightOrObese: 0,
    };
    areaEntry.total += 1;
    if (vig.status === 'VIGENTE') areaEntry.vigentes += 1;
    else if (vig.status === 'PROXIMO') areaEntry.proximos += 1;
    else if (vig.status === 'VENCIDO') areaEntry.vencidos += 1;
    else areaEntry.sinFecha += 1;

    // Alergias / Tabaco / Alcohol
    const alg = String(r['ALERGIAS'] || '').trim().toUpperCase();
    if (!alg || alg === '-' || alg === 'N/A' || alg === 'SIN DATO') {
      allergiesMissing += 1;
    } else if (/NO REFIERE|NINGUNA|NO TIENE|NEGATIVO|SIN ALERG|^NO$/i.test(alg)) {
      allergiesNone += 1;
    } else {
      allergiesReported += 1;
    }

    const tab = String(r['TABACO'] || '').trim().toUpperCase();
    if (!tab || tab === '-' || tab === 'N/A' || tab === 'SIN DATO') {
      tobaccoMissing += 1;
    } else if (/^(NO|NEGATIVO|NUNCA|NO REFIERE|NO FUMA)/i.test(tab)) {
      tobaccoNo += 1;
    } else {
      tobaccoYes += 1;
    }

    const alc = String(r['ALCOHOL'] || '').trim().toUpperCase();
    if (!alc || alc === '-' || alc === 'N/A' || alc === 'SIN DATO') {
      alcoholMissing += 1;
    } else if (/^(NO|NEGATIVO|NUNCA|NO REFIERE|NO TOMA|NO CONSUME)/i.test(alc)) {
      alcoholNo += 1;
    } else {
      alcoholYes += 1;
    }

    // Biometria hematica
    const hgbN = parseDm18Num(r['HGB']);
    if (!Number.isNaN(hgbN) && hgbN > 0) hgbVals.push(hgbN);
    const estHgb = String(r['ESTADO HGB'] || '').trim().toUpperCase();
    if (!estHgb) hgbMiss += 1;
    else if (estHgb.includes('BAJO')) hgbLow += 1;
    else if (estHgb.includes('ALTO')) hgbHigh += 1;
    else hgbNorm += 1;

    const htoN = parseDm18Num(r['HTO']);
    if (!Number.isNaN(htoN) && htoN > 0) htoVals.push(htoN);
    const platN = parseDm18Num(r['PLAQUETAS']);
    if (!Number.isNaN(platN) && platN > 0) platVals.push(platN);

    const blood = String(r['G SANGUÍNEO'] || '').trim().toUpperCase().replace(/\s+/g, '');
    if (blood && blood !== '-' && blood !== 'N/A' && blood !== 'SINDATO') {
      bloodTypeMap.set(blood, (bloodTypeMap.get(blood) || 0) + 1);
    }

    // Quimica sanguinea
    let hasChemAlteration = false;
    chemAccum.forEach((acc) => {
      const valNum = parseDm18Num(r[acc.key]);
      if (!Number.isNaN(valNum) && valNum > 0) acc.vals.push(valNum);
      const st = String(r[acc.statusCol] || '').trim().toUpperCase();
      if (!st) {
        acc.missing += 1;
      } else if (st.includes('BAJO')) {
        acc.low += 1;
        hasChemAlteration = true;
      } else if (st.includes('ALTO') || st.includes('ELEVAD') || st.includes('ALTER')) {
        acc.high += 1;
        hasChemAlteration = true;
      } else {
        acc.normal += 1;
      }
    });
    if (hasChemAlteration) areaEntry.alteredChem += 1;

    // Laboratorio
    labAccum.forEach((acc) => {
      const raw = String(r[acc.key] || '').trim();
      if (!raw || raw === '-' || raw === '--') {
        acc.missing += 1;
      } else if (isNotApplicableText(raw)) {
        acc.notApplicable += 1;
      } else if (isNormalExamText(raw, acc.key)) {
        acc.normalOrNegative += 1;
      } else {
        acc.alteredOrPositive += 1;
      }
    });

    // Examenes especiales
    let hasSpecAlteration = false;
    specAccum.forEach((acc) => {
      const raw = String(r[acc.key] || '').trim();
      if (!raw || raw === '-' || raw === '--') {
        acc.missing += 1;
      } else if (isNotApplicableText(raw)) {
        acc.notApplicable += 1;
      } else if (isNormalExamText(raw, acc.key)) {
        acc.normal += 1;
      } else {
        acc.altered += 1;
        hasSpecAlteration = true;
      }
    });
    if (hasSpecAlteration) areaEntry.alteredSpec += 1;

    // Antropometria
    const peso = parseDm18Num(r['PESO']);
    if (!Number.isNaN(peso) && peso > 0) pesoVals.push(peso);
    let talla = parseDm18Num(r['TALLA']);
    if (!Number.isNaN(talla) && talla > 0) {
      if (talla > 3) talla = talla / 100;
      tallaVals.push(talla);
    }
    const cinCm = normalizeWaistToCm(r['CIRC. ABDOMINAL']);
    if (cinCm !== null && cinCm > 0) cinturaVals.push(cinCm);
    const imc = parseDm18Num(r['IMC']);
    if (!Number.isNaN(imc) && imc > 0) imcVals.push(imc);

    const nut = (r['VALORACIÓN NUTRICIONAL'] || '').trim().toUpperCase() || 'SIN DATO';
    if (nut in nutritionalCounts) {
      nutritionalCounts[nut] += 1;
    } else {
      nutritionalCounts[nut] = (nutritionalCounts[nut] || 0) + 1;
    }
    if (nut.includes('SOBREPESO') || nut.includes('OBESIDAD')) {
      areaEntry.overweightOrObese += 1;
    }

    const tallaCm = normalizeHeightToCm(r['TALLA']);
    const cardio = calculateWaistToHeightRisk(cinCm, tallaCm);
    if (cardio.ratio === null) cardioRisk.missing += 1;
    else if (cardio.riskLevel === 'low') cardioRisk.normal += 1;
    else if (cardio.ratio >= 0.6) cardioRisk.high += 1;
    else cardioRisk.alert += 1;

    // Aptitud, Diagnosticos y Recomendaciones
    const diag = String(r['DIAGNÓSTICO'] || '').trim();
    const rec = String(r['RECOMENDACIONES'] || '').trim();
    if (r['FECHA REALIZADA'] || diag || r._aptitude) {
      const apt = r._aptitude || inferAptitudeFromDiagnostico(diag);
      aptitudeCounts[apt] = (aptitudeCounts[apt] || 0) + 1;
    }
    if (diag && !isNotApplicableText(diag)) {
      withDiagnosisCount += 1;
      const cleanDx = diag.toUpperCase().slice(0, 120);
      diagMap.set(cleanDx, (diagMap.get(cleanDx) || 0) + 1);
    }
    if (rec && !isNotApplicableText(rec) && rec.toUpperCase() !== 'NINGUNA') {
      withRecommendationsCount += 1;
    }

    areaMap.set(area, areaEntry);
  });

  const avgOf = (arr: number[]): number | null =>
    arr.length > 0
      ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2))
      : null;

  const evaluatedCount = vigentes + proximos + vencidos;
  const compliancePct =
    evaluatedCount > 0 ? Math.round((vigentes / evaluatedCount) * 100) : 0;

  const ageGroupBuckets = Array.from(ageGroupMap.entries()).map(([group, b]) => ({
    group,
    M: b.M,
    F: b.F,
    ND: b.ND,
    total: b.M + b.F + b.ND,
  }));

  const topAreas = Array.from(areaMap.values()).sort((a, b) => b.total - a.total);
  const allAreasList = topAreas.map((a) => a.area).sort((a, b) => a.localeCompare(b));

  const chemistry: Dm18ChemistryStat[] = chemAccum.map((acc) => {
    const evaluated = acc.normal + acc.high + acc.low;
    const altered = acc.high + acc.low;
    return {
      key: acc.key,
      label: acc.label,
      statusCol: acc.statusCol,
      unit: acc.unit,
      evaluated,
      normal: acc.normal,
      altered,
      high: acc.high,
      low: acc.low,
      missing: acc.missing,
      avg: avgOf(acc.vals),
      min: acc.vals.length > 0 ? Number(Math.min(...acc.vals).toFixed(2)) : null,
      max: acc.vals.length > 0 ? Number(Math.max(...acc.vals).toFixed(2)) : null,
      alteredPct: evaluated > 0 ? Math.round((altered / evaluated) * 100) : 0,
    };
  });

  const laboratory: Dm18LabStat[] = labAccum.map((acc) => {
    const evaluated = acc.normalOrNegative + acc.alteredOrPositive;
    return {
      key: acc.key,
      label: acc.label,
      evaluated,
      normalOrNegative: acc.normalOrNegative,
      alteredOrPositive: acc.alteredOrPositive,
      notApplicable: acc.notApplicable,
      missing: acc.missing,
      alteredPct:
        evaluated > 0 ? Math.round((acc.alteredOrPositive / evaluated) * 100) : 0,
    };
  });

  const specialExams: Dm18SpecialExamStat[] = specAccum.map((acc) => {
    const evaluated = acc.normal + acc.altered;
    return {
      key: acc.key,
      label: acc.label,
      evaluated,
      normal: acc.normal,
      altered: acc.altered,
      notApplicable: acc.notApplicable,
      missing: acc.missing,
      alteredPct: evaluated > 0 ? Math.round((acc.altered / evaluated) * 100) : 0,
    };
  });

  return {
    total,
    activosCount,
    retiradosCount,
    vigentes,
    proximos,
    vencidos,
    sinFecha,
    evaluatedCount,
    compliancePct,
    sexCounts,
    avgAge: avgOf(ages),
    minAge: ages.length > 0 ? Math.min(...ages) : null,
    maxAge: ages.length > 0 ? Math.max(...ages) : null,
    ageGroupBuckets,
    examTypes,
    topAreas,
    allAreasList,
    topOccupations: Array.from(occMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    allergiesReported,
    allergiesNone,
    allergiesMissing,
    tobaccoYes,
    tobaccoNo,
    tobaccoMissing,
    alcoholYes,
    alcoholNo,
    alcoholMissing,
    hgb: {
      evaluated: hgbNorm + hgbLow + hgbHigh,
      normal: hgbNorm,
      low: hgbLow,
      high: hgbHigh,
      missing: hgbMiss,
      avg: avgOf(hgbVals),
    },
    hto: { count: htoVals.length, avg: avgOf(htoVals) },
    plaquetas: { count: platVals.length, avg: avgOf(platVals) },
    bloodTypes: Array.from(bloodTypeMap.entries())
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count),
    chemistry,
    laboratory,
    specialExams,
    avgPeso: avgOf(pesoVals),
    avgTalla: avgOf(tallaVals),
    avgCintura: avgOf(cinturaVals),
    avgImc: avgOf(imcVals),
    nutritionalCounts,
    cardioRisk,
    aptitudeCounts,
    withDiagnosisCount,
    withRecommendationsCount,
    topDiagnoses: Array.from(diagMap.entries())
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
  };
}

export async function exportDm18FullStatsPdf(
  stats: Dm18CompleteStats,
  scopeLabel: string
): Promise<void> {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const m = 14;
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(4, 120, 87);
  doc.rect(0, 0, pageW, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`ESTADÍSTICA INTEGRAL ${getBrandConfig().codes.dm18} (56 COLUMNAS)`, m, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `PECKSAMBIENTE S.A. · Alcance: ${scopeLabel} · Registros: ${stats.total} · Generado: ${new Date().toLocaleDateString()}`,
    m,
    18
  );

  doc.setTextColor(15, 23, 42);
  let y = 32;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. Resumen General, Vigencia y Antropometría', m, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 8 },
    headStyles: { fillColor: [11, 37, 69] },
    head: [['Indicador', 'Valor', 'Indicador', 'Valor']],
    body: [
      [
        'Total Registros',
        String(stats.total),
        'Cumplimiento EMO Vigente',
        `${stats.compliancePct}% (${stats.vigentes}/${stats.evaluatedCount})`,
      ],
      [
        'Vigentes / Próximos / Vencidos',
        `${stats.vigentes} / ${stats.proximos} / ${stats.vencidos}`,
        'Sin Fecha EMO',
        String(stats.sinFecha),
      ],
      [
        'Sexo (M / F / S/D)',
        `${stats.sexCounts.M} / ${stats.sexCounts.F} / ${stats.sexCounts.ND}`,
        'Edad Promedio',
        stats.avgAge !== null ? `${stats.avgAge.toFixed(1)} años` : '—',
      ],
      [
        'IMC Promedio',
        stats.avgImc !== null ? `${stats.avgImc.toFixed(2)}` : '—',
        'Cintura/Talla Riesgo Elevado',
        `${stats.cardioRisk.alert + stats.cardioRisk.high}`,
      ],
      [
        'Tabaco (Sí / No)',
        `${stats.tobaccoYes} / ${stats.tobaccoNo}`,
        'Alcohol (Sí / No) · Alergias',
        `${stats.alcoholYes}/${stats.alcoholNo} · ${stats.allergiesReported}`,
      ],
    ],
  });

  const getY = () =>
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ||
    y + 30;

  y = getY() + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('2. Biometría Hemática y Química Sanguínea', m, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.8 },
    headStyles: { fillColor: [30, 64, 175] },
    head: [['Parámetro', 'Evaluados', 'Normal', 'Alterados (Alto/Bajo)', 'Promedio', '% Alt.']],
    body: [
      [
        'Hemoglobina (HGB)',
        String(stats.hgb.evaluated),
        String(stats.hgb.normal),
        `${stats.hgb.high + stats.hgb.low} (${stats.hgb.high}A / ${stats.hgb.low}B)`,
        stats.hgb.avg !== null ? `${stats.hgb.avg} g/dL` : '—',
        stats.hgb.evaluated > 0
          ? `${Math.round(((stats.hgb.high + stats.hgb.low) / stats.hgb.evaluated) * 100)}%`
          : '0%',
      ],
      ...stats.chemistry.map((c) => [
        c.label,
        String(c.evaluated),
        String(c.normal),
        `${c.altered} (${c.high}A / ${c.low}B)`,
        c.avg !== null ? `${c.avg} ${c.unit}` : '—',
        `${c.alteredPct}%`,
      ]),
    ],
  });

  y = getY() + 6;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('3. Laboratorio Clínico y Exámenes Especiales', m, y);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: m, right: m },
    theme: 'grid',
    styles: { fontSize: 7.8 },
    headStyles: { fillColor: [15, 118, 110] },
    head: [['Examen / Estudio', 'Realizados', 'Normal / Neg.', 'Hallazgo / Alt.', 'No Aplica / S/D', '% Alt.']],
    body: [
      ...stats.laboratory.map((l) => [
        `Lab · ${l.label}`,
        String(l.evaluated),
        String(l.normalOrNegative),
        String(l.alteredOrPositive),
        String(l.notApplicable + l.missing),
        `${l.alteredPct}%`,
      ]),
      ...stats.specialExams.map((s) => [
        s.label,
        String(s.evaluated),
        String(s.normal),
        String(s.altered),
        String(s.notApplicable + s.missing),
        `${s.alteredPct}%`,
      ]),
    ],
  });

  // 4. Gráficos Estadísticos PECS-SSA-DM-18
  const textColor = '#1e293b';
  const gridColor = 'rgba(148, 163, 184, 0.25)';

  const tipoEntries = Object.entries(stats.examTypes);
  const nutEntries = Object.entries(stats.nutritionalCounts).filter(
    ([k, v]) => v > 0 || k !== 'SIN DATO'
  );

  const chartSpecs: Array<{ title: string; img: string | null }> = [
    {
      title: '1. Cumplimiento / Vigencia de Exámenes',
      img: renderChartToDataUrl(
        {
          type: 'doughnut',
          data: {
            labels: [
              `Vigente (${stats.vigentes})`,
              `Próximo <=30d (${stats.proximos})`,
              `Vencido (${stats.vencidos})`,
              `Sin registro (${stats.sinFecha})`,
            ],
            datasets: [
              {
                data: [stats.vigentes, stats.proximos, stats.vencidos, stats.sinFecha],
                backgroundColor: ['#10b981', '#f59e0b', '#ef4444', '#94a3b8'],
                borderWidth: 1,
                borderColor: '#ffffff',
              },
            ],
          },
          options: {
            plugins: {
              legend: {
                position: 'bottom',
                labels: { color: textColor, font: { size: 13, weight: 'bold' } },
              },
            },
          },
        },
        760,
        420
      ),
    },
    {
      title: '2. Distribución por Tipo de Examen',
      img: renderChartToDataUrl(
        {
          type: 'bar',
          data: {
            labels: tipoEntries.map(([k]) => k),
            datasets: [
              {
                label: 'Trabajadores',
                data: tipoEntries.map(([, v]) => v),
                backgroundColor: '#0284c7',
                borderRadius: 6,
              },
            ],
          },
          options: {
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: textColor, font: { size: 12 } }, grid: { display: false } },
              y: { ticks: { color: textColor, precision: 0, font: { size: 12 } }, grid: { color: gridColor } },
            },
          },
        },
        760,
        420
      ),
    },
    {
      title: '3. Grupo de Edad y Sexo (Apilado)',
      img: renderChartToDataUrl(
        {
          type: 'bar',
          data: {
            labels: stats.ageGroupBuckets.map((b) => b.group),
            datasets: [
              {
                label: 'Masculino',
                data: stats.ageGroupBuckets.map((b) => b.M),
                backgroundColor: '#3b82f6',
                borderRadius: 4,
              },
              {
                label: 'Femenino',
                data: stats.ageGroupBuckets.map((b) => b.F),
                backgroundColor: '#ec4899',
                borderRadius: 4,
              },
            ],
          },
          options: {
            plugins: {
              legend: { position: 'bottom', labels: { color: textColor, font: { size: 12 } } },
            },
            scales: {
              x: { stacked: true, ticks: { color: textColor, font: { size: 12 } }, grid: { display: false } },
              y: { stacked: true, ticks: { color: textColor, precision: 0, font: { size: 12 } }, grid: { color: gridColor } },
            },
          },
        },
        760,
        420
      ),
    },
    {
      title: '4. Valoración Nutricional (IMC)',
      img: renderChartToDataUrl(
        {
          type: 'bar',
          data: {
            labels: nutEntries.map(([k]) => k),
            datasets: [
              {
                label: 'Cantidad',
                data: nutEntries.map(([, v]) => v),
                backgroundColor: '#10b981',
                borderRadius: 6,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: textColor, precision: 0, font: { size: 12 } }, grid: { color: gridColor } },
              y: { ticks: { color: textColor, font: { size: 12 } }, grid: { display: false } },
            },
          },
        },
        760,
        420
      ),
    },
    {
      title: '5. Química Sanguínea: Normal vs Alterado',
      img: renderChartToDataUrl(
        {
          type: 'bar',
          data: {
            labels: stats.chemistry.map((c) => c.label),
            datasets: [
              {
                label: 'Normal',
                data: stats.chemistry.map((c) => c.normal),
                backgroundColor: '#10b981',
                borderRadius: 4,
              },
              {
                label: 'Alterado (Alto/Bajo)',
                data: stats.chemistry.map((c) => c.altered),
                backgroundColor: '#f43f5e',
                borderRadius: 4,
              },
            ],
          },
          options: {
            plugins: {
              legend: { position: 'bottom', labels: { color: textColor, font: { size: 12 } } },
            },
            scales: {
              x: { stacked: true, ticks: { color: textColor, font: { size: 11 } }, grid: { display: false } },
              y: { stacked: true, ticks: { color: textColor, precision: 0, font: { size: 12 } }, grid: { color: gridColor } },
            },
          },
        },
        820,
        450
      ),
    },
    {
      title: '6. Exámenes Especiales: Normal vs Hallazgo',
      img: renderChartToDataUrl(
        {
          type: 'bar',
          data: {
            labels: stats.specialExams.map((s) => s.label),
            datasets: [
              {
                label: 'Normal',
                data: stats.specialExams.map((s) => s.normal),
                backgroundColor: '#0ea5e9',
                borderRadius: 4,
              },
              {
                label: 'Hallazgo / Alterado',
                data: stats.specialExams.map((s) => s.altered),
                backgroundColor: '#f59e0b',
                borderRadius: 4,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            plugins: {
              legend: { position: 'bottom', labels: { color: textColor, font: { size: 12 } } },
            },
            scales: {
              x: { stacked: true, ticks: { color: textColor, precision: 0, font: { size: 12 } }, grid: { color: gridColor } },
              y: { stacked: true, ticks: { color: textColor, font: { size: 11 } }, grid: { display: false } },
            },
          },
        },
        820,
        450
      ),
    },
  ].filter((c) => Boolean(c.img));

  if (chartSpecs.length > 0) {
    doc.addPage();
    let cy = 16;
    doc.setFillColor(4, 120, 87);
    doc.roundedRect(m, cy, pageW - m * 2, 11, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`4. GRÁFICOS ESTADÍSTICOS ${getBrandConfig().codes.dm18}`, m + 4, cy + 7.2);
    cy += 16;

    const gap = 6;
    const cardW = (pageW - m * 2 - gap) / 2;
    const cardH = 66;
    const pageH = doc.internal.pageSize.getHeight();

    for (let i = 0; i < chartSpecs.length; i += 2) {
      if (cy + cardH > pageH - 12) {
        doc.addPage();
        cy = 16;
      }
      const rowItems = [chartSpecs[i], chartSpecs[i + 1]].filter(Boolean);
      rowItems.forEach((item, colIdx) => {
        if (!item?.img) return;
        const x = m + colIdx * (cardW + gap);
        doc.setDrawColor(203, 213, 225);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(x, cy, cardW, cardH, 2, 2, 'FD');

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.text(item.title, x + 3, cy + 6);

        doc.addImage(item.img, 'PNG', x + 2.5, cy + 8.5, cardW - 5, cardH - 11);
      });
      cy += cardH + 6;
    }
  }

  doc.save(`Estadistica_Completa_PECS_SSA_DM_18_${new Date().toISOString().split('T')[0]}.pdf`);
}
