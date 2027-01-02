import type {
  CertificateRecord,
  FormEo2025Data,
  FormEo2025DiagnosticoRow,
  FormEo2025ExamRow,
  FormEo2025ExtraActivityRow,
  FormEo2025SubstanceRow,
  FormEo2025WorkHistoryRow,
  Md19Record,
  OccupationalExamRecord,
  PriorityWorkerRecord,
  VaccineCatalogItem,
  VaccineWorkerRecord,
  WorkerProfile,
} from '../types/sso';
import {
  calculateAgeFromBirthDate,
  normalizeBirthDateToISO,
} from '../types/sso';
import { sanitizeFilenameToken } from './brandingConfig';

// =============================================================================
// FORMULARIO OFICIAL: SNS-MSP / Form. E.O / 2025
// FORMULARIO DE EVALUACIÓN MÉDICA OCUPACIONAL (3 páginas A4 verticales)
// Medidas exactas extraídas de los 3 PDF oficiales adjuntos:
//   - Página 1 (A-F): left 25.6 pt | ancho 547.0 pt
//   - Página 2 (G):   left 24.2 pt | ancho 544.8 pt
//   - Página 3 (H-P): left 28.6 pt | ancho 540.9 pt
// Generación 100% local en navegador (0 lecturas / escrituras en Firebase).
// =============================================================================

export interface ClinicalHistoryExportData {
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  immunizationRecord: VaccineWorkerRecord | null;
  priorityRecord: PriorityWorkerRecord | null;
  operationalAreas?: string[];
  vaccineScheme?: VaccineCatalogItem[];
}

const COLORS = {
  secBar: '#CCCCFF',
  green: '#CCFFCC',
  cyan: '#CCFFFF',
  white: '#FFFFFF',
  black: '#000000',
  grayOuter: '#808080',
  red: '#FF0000',
};

// ---------------- REGIONES EXACTAS DE EXAMEN FÍSICO (SECCIÓN F) --------------
export interface PhysicalRegionDef {
  num: string;
  title: string;
  items: ReadonlyArray<{ key: string; label: string }>;
}

export const FORM_EO_PHYSICAL_REGIONS: ReadonlyArray<PhysicalRegionDef> = [
  {
    num: '1',
    title: '1. Piel',
    items: [
      { key: '1a', label: 'a. Cicatrices' },
      { key: '1b', label: 'b. Tatuajes' },
      { key: '1c', label: 'c. Piel y faneras' },
    ],
  },
  {
    num: '2',
    title: '2. Ojos',
    items: [
      { key: '2a', label: 'a. Párpados' },
      { key: '2b', label: 'b. Conjuntivas' },
      { key: '2c', label: 'c. Pupilas' },
      { key: '2d', label: 'd. Córnea' },
      { key: '2e', label: 'e. Motilidad' },
    ],
  },
  {
    num: '3',
    title: '3. Oído',
    items: [
      { key: '3a', label: 'a. C. auditivo externo' },
      { key: '3b', label: 'b. Pabellón' },
      { key: '3c', label: 'c. Tímpanos' },
    ],
  },
  {
    num: '4',
    title: '4. Oro faringe',
    items: [
      { key: '4a', label: 'a. Labios' },
      { key: '4b', label: 'b. Lengua' },
      { key: '4c', label: 'c. Faringe' },
      { key: '4d', label: 'd. Amígdalas' },
      { key: '4e', label: 'e. Dentadura' },
    ],
  },
  {
    num: '5',
    title: '5. Nariz',
    items: [
      { key: '5a', label: 'a. Tabique' },
      { key: '5b', label: 'b. Cornetes' },
      { key: '5c', label: 'c. Mucosas' },
      { key: '5d', label: 'd. Senos paranasales' },
    ],
  },
  {
    num: '6',
    title: '6. Cuello',
    items: [
      { key: '6a', label: 'a. Tiroides / masas' },
      { key: '6b', label: 'b. Movilidad' },
    ],
  },
  {
    num: '7',
    title: '7. Tórax',
    items: [
      { key: '7a', label: 'a. Mamas' },
      { key: '7b', label: 'b. Corazón' },
    ],
  },
  {
    num: '8',
    title: '8. Tórax',
    items: [
      { key: '8a', label: 'a. Pulmones' },
      { key: '8b', label: 'b. Corazón' },
      { key: '8c', label: 'c. Parrilla costal' },
    ],
  },
  {
    num: '9',
    title: '9. Abdomen',
    items: [
      { key: '9a', label: 'a. Vísceras' },
      { key: '9b', label: 'b. Pared abdominal' },
    ],
  },
  {
    num: '10',
    title: '10. Columna',
    items: [
      { key: '10a', label: 'a. Flexibilidad' },
      { key: '10b', label: 'b. Desviación' },
      { key: '10c', label: 'c. Dolor' },
    ],
  },
  {
    num: '11',
    title: '11. Pelvis',
    items: [
      { key: '11a', label: 'a. Pelvis' },
      { key: '11b', label: 'b. Genitales' },
    ],
  },
  {
    num: '12',
    title: '12. Extremidades',
    items: [
      { key: '12a', label: 'a. Vascular' },
      { key: '12b', label: 'b. Miembros superiores' },
      { key: '12c', label: 'c. Miembros inferiores' },
    ],
  },
  {
    num: '13',
    title: '13. Neurológico',
    items: [
      { key: '13a', label: 'a. Fuerza' },
      { key: '13b', label: 'b. Sensibilidad' },
      { key: '13c', label: 'c. Marcha' },
      { key: '13d', label: 'd. Reflejos' },
    ],
  },
];

// ---------------------- DATOS DE TABLA PÁGINA 2 (G) -------------------------
export const FORM_EO_RISK_GROUPS: ReadonlyArray<{
  category: string;
  items: ReadonlyArray<{ sub?: string; label: string }>;
}> = [
  {
    category: 'FÍSICO',
    items: [
      { label: 'Temperaturas altas' },
      { label: 'Temperaturas bajas' },
      { label: 'Radiación Ionizante' },
      { label: 'Radiación No Ionizante' },
      { label: 'Ruido' },
      { label: 'Vibración' },
      { label: 'Iluminación' },
      { label: 'Ventilación' },
      { label: 'Fluido eléctrico' },
      { label: 'Otros ______' },
    ],
  },
  {
    category: 'DE SEGURIDAD',
    items: [
      { sub: 'LOCATIVOS', label: 'Falta de señalización, aseo, desorden' },
      { sub: 'MECÁNICOS', label: 'Atrapamiento entre Máquinas y o superficies' },
      { sub: 'MECÁNICOS', label: 'Atrapamiento entre objetos' },
      { sub: 'MECÁNICOS', label: 'Caída de objetos' },
      { sub: 'MECÁNICOS', label: 'Caídas al mismo nivel' },
      { sub: 'MECÁNICOS', label: 'Caídas a diferente nivel' },
      { sub: 'MECÁNICOS', label: 'Pinchazos' },
      { sub: 'MECÁNICOS', label: 'Cortes' },
      { sub: 'MECÁNICOS', label: 'Choques /colisión vehicular' },
      { sub: 'MECÁNICOS', label: 'Atropellamientos por vehículos' },
      { sub: 'MECÁNICOS', label: 'Proyección de fluidos' },
      { sub: 'MECÁNICOS', label: 'Proyección de partículas - fragmentos' },
      { sub: 'MECÁNICOS', label: 'Contacto con superficies de trabajos' },
      { sub: 'ELÉCTRICOS', label: 'Contacto eléctrico' },
      { sub: 'OTROS', label: '' },
    ],
  },
  {
    category: 'QUÍMICO',
    items: [
      { label: 'Polvos' },
      { label: 'Sólidos' },
      { label: 'Humos' },
      { label: 'líquidos' },
      { label: 'vapores' },
      { label: 'Aerosoles' },
      { label: 'Neblinas' },
      { label: 'Gaseosos' },
      { label: 'Otros ______' },
    ],
  },
  {
    category: 'BIOLÓGICO',
    items: [
      { label: 'Virus' },
      { label: 'Hongos' },
      { label: 'Bacterias' },
      { label: 'Parásitos' },
      { label: 'Exposición a vectores' },
      { label: 'Exposición a animales selváticos' },
      { label: 'Otros ______' },
    ],
  },
  {
    category: 'ERGONÓMICO',
    items: [
      { label: 'Manejo manual de cargas' },
      { label: 'Movimiento repetitivos' },
      { label: 'Posturas forzadas' },
      { label: 'Trabajos con PVD' },
      { label: 'Diseño Inadecuado del puesto' },
      { label: 'Otros ______' },
    ],
  },
  {
    category: 'PSICOSOCIAL',
    items: [
      { label: 'Monotonía del trabajo' },
      { label: 'Sobrecarga laboral' },
      { label: 'Minuciosidad de la tarea' },
      { label: 'Alta responsabilidad' },
      { label: 'Autonomía en la toma de decisiones' },
      { label: 'Supervisión y estilos de dirección deficiente' },
      { label: 'Conflicto de rol' },
      { label: 'Falta de Claridad en las funciones' },
      { label: 'Incorrecta distribución del trabajo' },
      { label: 'Turnos rotativos' },
      { label: 'Relaciones interpersonales' },
      { label: 'inestabilidad laboral' },
      { label: 'Amenaza Delincuencial' },
      { label: 'Otros ______' },
    ],
  },
];

export const FORM_EO_PREVENTIVE_MEASURES: readonly string[] = [
  'USO PERMANENTE DE EPP COMPLETO',
  'PAUSAS ACTIVAS CADA 2 HORAS',
  'PROTECCIÓN CONTRA EL SOL (BLOQUEADOR, HIDRATACIÓN)',
  'BUEN MANEJO DE CARGAS, ADOPTAR POSTURAS ERGÓMICAS',
  'NO REALIZAR ACTIVIDADES SIN AUTORIZACIÓN O CAPACITACIÓN',
  'REPORTAR CONDICIONES INSEGURAS',
];

export function formEoRiskKey(groupIdx: number, itemIdx: number, col1to7: number): string {
  return `${groupIdx}-${itemIdx}-${col1to7}`;
}

// ----------------------- UTILIDADES DE MAPEO DE DATOS -----------------------

function splitEcuadorianFullName(fullName?: string): {
  pApellido: string;
  sApellido: string;
  pNombre: string;
  sNombre: string;
} {
  const parts = String(fullName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (parts.length >= 4) {
    return { pApellido: parts[0], sApellido: parts[1], pNombre: parts[2], sNombre: parts.slice(3).join(' ') };
  }
  if (parts.length === 3) {
    return { pApellido: parts[0], sApellido: parts[1], pNombre: parts[2], sNombre: '' };
  }
  if (parts.length === 2) {
    return { pApellido: parts[0], sApellido: '', pNombre: parts[1], sNombre: '' };
  }
  return { pApellido: parts[0] || '', sApellido: '', pNombre: '', sNombre: '' };
}

function formatYMD(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(clean)) return clean;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean.replace(/-/g, '/');
  const dmy = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}/${dmy[2].padStart(2, '0')}/${dmy[1].padStart(2, '0')}`;
  }
  const iso = normalizeBirthDateToISO(clean);
  return iso ? iso.replace(/-/g, '/') : clean;
}

function normalizeStr(s?: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getLatestEmo(worker: WorkerProfile): OccupationalExamRecord | null {
  const list = [...(worker.emoRecords || [])];
  if (list.length === 0) return null;
  list.sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''));
  return list[0];
}

function getLatestCert(certs: CertificateRecord[]): CertificateRecord | null {
  const list = [...certs];
  if (list.length === 0) return null;
  list.sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''));
  return list[0];
}

function getLatestMd19(records: Md19Record[]): Md19Record | null {
  const list = [...records];
  if (list.length === 0) return null;
  list.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  return list[0];
}

export function computeImcSafe(pesoStr?: string, tallaCmStr?: string): string {
  const p = parseFloat(String(pesoStr || '').replace(',', '.'));
  let t = parseFloat(String(tallaCmStr || '').replace(',', '.'));
  if (Number.isNaN(p) || p <= 0 || Number.isNaN(t) || t <= 0) return '';
  if (t < 3) t *= 100;
  const m = t / 100;
  return (p / (m * m)).toFixed(2);
}

function parseSubstanceFromString(raw?: string): FormEo2025SubstanceRow {
  const val = String(raw || '').trim();
  if (!val) return {};
  if (/^no$|^nunca$|^ningun/i.test(val)) return { noConsume: true };
  if (/^ex/i.test(val)) return { exConsumidor: true, tiempoAbstinencia: val };
  return { tiempoConsumo: val };
}

/**
 * Construye los datos iniciales/auto-llenados de FormEo2025Data a partir de
 * WorkerProfile, último EMO (DM-18), Grupos Prioritarios, MD-19 y Certificados.
 * Útil para el botón "Auto-llenar desde ficha" en el dashboard.
 */
export function buildInitialFormEo2025Data(
  worker: WorkerProfile,
  data: ClinicalHistoryExportData
): FormEo2025Data {
  const latestEmo = getLatestEmo(worker);
  const latestCert = getLatestCert(data.certificates || []);
  const latestMd19 = getLatestMd19(data.morbidityRecords || []);
  const pr = data.priorityRecord;
  const dm = latestEmo?.dm18Data || {};

  const rawAge =
    calculateAgeFromBirthDate(worker.birthDate) ||
    worker.workerAge ||
    dm['EDAD'] ||
    (pr?.edad ? String(pr.edad) : '');
  const ageNum = parseInt(String(rawAge || ''), 10);

  const groupsNorm = (pr?.grupos || []).map(normalizeStr).join(' | ');
  let motivoTipo: FormEo2025Data['motivoTipo'] = '';
  const etNorm = normalizeStr(latestEmo?.examType || dm['TIPO DE EXÁMEN']);
  if (etNorm.includes('pre') || etNorm.includes('ingreso')) motivoTipo = 'INGRESO';
  else if (etNorm.includes('period')) motivoTipo = 'PERIODICO';
  else if (etNorm.includes('reintegr')) motivoTipo = 'REINTEGRO';
  else if (etNorm.includes('retir')) motivoTipo = 'RETIRO';

  const antParts: string[] = [];
  if (pr?.antPersonales?.trim()) antParts.push(pr.antPersonales.trim());
  const allergyStr = (worker.allergies || dm['ALERGIAS'] || '').trim();
  if (allergyStr && !normalizeStr(antParts.join(' ')).includes(normalizeStr(allergyStr))) {
    antParts.push(`Alergias: ${allergyStr}`);
  }

  const latestPrEvo =
    pr?.evoluciones && pr.evoluciones.length > 0
      ? [...pr.evoluciones].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))[0]
      : null;

  const pesoRaw =
    dm['PESO'] ||
    (worker.peso !== '' && worker.peso !== undefined ? String(worker.peso) : '') ||
    (latestPrEvo?.peso !== '' && latestPrEvo?.peso !== undefined ? String(latestPrEvo.peso) : '') ||
    (pr?.peso !== '' && pr?.peso !== undefined ? String(pr.peso) : '') ||
    latestCert?.vitals?.weight ||
    (latestMd19?.peso !== '' && latestMd19?.peso !== undefined ? String(latestMd19.peso) : '');
  const tallaRaw =
    dm['TALLA'] ||
    (worker.talla !== '' && worker.talla !== undefined ? String(worker.talla) : '') ||
    (latestPrEvo?.talla !== '' && latestPrEvo?.talla !== undefined ? String(latestPrEvo.talla) : '') ||
    (pr?.talla !== '' && pr?.talla !== undefined ? String(pr.talla) : '') ||
    latestCert?.vitals?.height ||
    (latestMd19?.talla !== '' && latestMd19?.talla !== undefined ? String(latestMd19.talla) : '');
  const cinturaRaw =
    dm['CIRC. ABDOMINAL'] ||
    (worker.cintura !== '' && worker.cintura !== undefined ? String(worker.cintura) : '') ||
    (latestPrEvo?.cintura !== '' && latestPrEvo?.cintura !== undefined ? String(latestPrEvo.cintura) : '') ||
    (pr?.cintura !== '' && pr?.cintura !== undefined ? String(pr.cintura) : '') ||
    latestCert?.vitals?.waist ||
    (latestMd19?.cintura !== '' && latestMd19?.cintura !== undefined ? String(latestMd19.cintura) : '');

  const tallaNum = parseFloat(String(tallaRaw).replace(',', '.'));
  const tallaCm =
    !Number.isNaN(tallaNum) && tallaNum > 0
      ? tallaNum < 3
        ? String(Math.round(tallaNum * 100))
        : String(tallaNum)
      : '';
  const pesoClean = !Number.isNaN(parseFloat(String(pesoRaw).replace(',', '.')))
    ? String(parseFloat(String(pesoRaw).replace(',', '.')))
    : '';
  const imcCalc = (dm['IMC'] || '').trim() || computeImcSafe(pesoClean, tallaCm);

  const paVal =
    (latestPrEvo?.ta || '').trim() ||
    (pr?.pa || '').trim() ||
    (latestCert?.vitals?.sys && latestCert?.vitals?.dia
      ? `${latestCert.vitals.sys}/${latestCert.vitals.dia}`
      : '');

  const examDate = formatYMD(latestEmo?.examDate || dm['FECHA REALIZADA']);
  const examMap: Array<[string, string]> = [
    ['Biometría Hemática (HGB / HTO / Plaq.)', [dm['HGB'] && `HGB ${dm['HGB']}`, dm['HTO'] && `HTO ${dm['HTO']}`, dm['PLAQUETAS'] && `PLAQ ${dm['PLAQUETAS']}`].filter(Boolean).join(' · ')],
    ['Glucosa', [dm['GLUCOSA'], dm['ESTD GLUCOSA']].filter(Boolean).join(' - ')],
    ['Úrea', [dm['ÚREA'], dm['ESTD UREA']].filter(Boolean).join(' - ')],
    ['Creatinina', [dm['CREATININA'], dm['ESTD CREATINA']].filter(Boolean).join(' - ')],
    ['Ácido Úrico', [dm['AC. ÚRICO'], dm['ESTD URICO']].filter(Boolean).join(' - ')],
    ['Perfil Lipídico (Col / TG / HDL / LDL)', [dm['COLESTEROL'] && `Col: ${dm['COLESTEROL']}`, dm['TRIGLICÉRIDOS'] && `TG: ${dm['TRIGLICÉRIDOS']}`, dm['HDL'] && `HDL: ${dm['HDL']}`, dm['LDL'] && `LDL: ${dm['LDL']}`].filter(Boolean).join(' · ')],
    ['Transaminasas (TGO / TGP)', [dm['TGO/AST'] && `TGO: ${dm['TGO/AST']}`, dm['TGP/ALT'] && `TGP: ${dm['TGP/ALT']}`].filter(Boolean).join(' · ')],
    ['Coproanálisis', dm['COPROANÁLISIS'] || ''],
    ['Uroanálisis', dm['UROANÁLISIS'] || ''],
    ['Test de Drogas', dm['TEST DE DROGAS'] || ''],
    ['Agudeza Visual', dm['AGUDEZA VISUAL'] || ''],
    ['Audiometría', dm['AUDIOMETRÍA'] || ''],
    ['Espirometría', dm['ESPIROMETRÍA'] || ''],
    ['Electrocardiograma (EKG)', dm['EKG'] || ''],
    ['Rx Columna Cervical', dm['RX COLUMNA CERVICAL'] || ''],
    ['Rx de Tórax', dm['RX DE TORAX'] || ''],
    ['Rx Columna Lumbar', dm['RX DE COLUMNA LUMBAR'] || ''],
    ['Test Epworth / Bender', [dm['TEST EPWORHT'] && `Epworth: ${dm['TEST EPWORHT']}`, dm['TEST BENDER'] && `Bender: ${dm['TEST BENDER']}`].filter(Boolean).join(' · ')],
  ];
  const examenes: FormEo2025ExamRow[] = examMap
    .filter(([, res]) => String(res || '').trim().length > 0)
    .map(([nombre, resultado]) => ({ nombre, fecha: examDate, resultado: resultado.trim() }));

  const rawDx = (dm['DIAGNÓSTICO'] || latestEmo?.findings || '').trim();
  const diagnosticos: FormEo2025DiagnosticoRow[] = [];
  if (rawDx) {
    rawDx
      .split(/\r?\n|;\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 7)
      .forEach((line) => {
        const cieMatch = line.match(/^([A-Z]\d{2}(?:\.\d{1,2})?)\s*[-:]?\s*(.*)$/i);
        if (cieMatch && cieMatch[2]) {
          diagnosticos.push({ cie: cieMatch[1].toUpperCase(), desc: cieMatch[2].trim(), pre: false, def: true });
        } else {
          diagnosticos.push({ cie: '', desc: line, pre: false, def: true });
        }
      });
  }

  let aptitud: FormEo2025Data['aptitud'] = '';
  const aptRaw = normalizeStr(latestEmo?.aptitude || latestCert?.aptitude || '');
  if (aptRaw === 'apto') aptitud = 'APTO';
  else if (aptRaw.includes('observ')) aptitud = 'OBSERVACION';
  else if (aptRaw.includes('limit') || aptRaw.includes('restric')) aptitud = 'LIMITACIONES';
  else if (aptRaw.includes('no apto')) aptitud = 'NO_APTO';

  const fechaAtencion = formatYMD(
    latestEmo?.examDate || dm['FECHA REALIZADA'] || latestMd19?.fecha || latestCert?.issueDate || ''
  );

  return {
    empresa: (worker.company || 'PECKSAMBIENTE SA').toUpperCase(),
    ruc: '1792286972001',
    ciiu: '52303',
    establecimiento: 'PRIVADO',
    historiaClinica: worker.workerId || '',
    numeroArchivo: '',
    lateralidad: '',
    priEmbarazada: /embaraz|gestant/.test(groupsNorm),
    priDiscapacidad: /discap/.test(groupsNorm),
    priCatastrofica: /catastrof|enfermedad rara|oncolog|renal/.test(groupsNorm),
    priLactancia: /lactan/.test(groupsNorm),
    priAdultoMayor: /adulto mayor/.test(groupsNorm) || (!Number.isNaN(ageNum) && ageNum >= 65),
    puestoCiuo: (worker.workerRole || dm['OCUPACIÓN'] || '').trim(),
    fechaAtencion,
    fechaIngreso: formatYMD(worker.fechaInicio || pr?.fechaInicio),
    fechaReintegro: motivoTipo === 'REINTEGRO' ? fechaAtencion : '',
    fechaRetiro: formatYMD(worker.fechaRetiro || pr?.fechaRetiro),
    motivoTipo,
    motivoObs: '',
    antClinicos: antParts.join(' | '),
    antFamiliares: (pr?.antFamiliares || '').trim(),
    transfusionesAutoriza: '',
    tratamientoHormonal: '',
    tratamientoHormonalCual: '',
    gineco: {},
    masculino: {},
    tabaco: parseSubstanceFromString(dm['TABACO']),
    alcohol: parseSubstanceFromString(dm['ALCOHOL']),
    otrasSustancias: {},
    actividadFisicaCual: '',
    actividadFisicaTiempo: '',
    medicacionHabitual: (pr?.medicacion || worker.workerMedications || latestCert?.workerMedications || '').trim(),
    medicacionCantidad: '',
    antecedentesObs: '',
    enfermedadActual: '',
    temperatura: '',
    presionArterial: paVal,
    frecuenciaCardiaca: latestPrEvo?.fc ? String(latestPrEvo.fc) : latestCert?.vitals?.hr || '',
    frecuenciaRespiratoria: latestPrEvo?.fr ? String(latestPrEvo.fr) : latestCert?.vitals?.rpm || '',
    saturacionO2: latestPrEvo?.sato2 ? String(latestPrEvo.sato2) : latestCert?.vitals?.spo2 || '',
    peso: pesoClean,
    talla: tallaCm,
    imc: imcCalc,
    perimetroAbdominal: String(cinturaRaw || '').trim(),
    examenFisicoMarks: {},
    examenFisicoDesc: '',
    examenFisicoObs: '',
    factoresRiesgo: {},
    actividadLaboral: [],
    actividadesExtra: [],
    examenes,
    examenesObs: '',
    diagnosticos,
    aptitud,
    aptitudObs: (latestEmo?.restrictions || '').trim(),
    recomendaciones: (dm['RECOMENDACIONES'] || latestCert?.medicalNotes || '').trim(),
    retiroRealiza: motivoTipo === 'RETIRO' ? 'SI' : 'NA',
    retiroRelacionada: motivoTipo === 'RETIRO' ? '' : 'NA',
    retiroObs: motivoTipo === 'RETIRO' ? '' : 'N/A',
    medicoNombre: (
      latestEmo?.physician ||
      latestCert?.doctorName ||
      'DR. ANDRÉS JESUS RIVERO NARANJO'
    ).trim(),
    medicoCodigo: '1758472334',
  };
}

interface EoResolvedPayload {
  empresa: string;
  ruc: string;
  ciiu: string;
  establecimiento: string;
  hc: string;
  archivo: string;
  pApellido: string;
  sApellido: string;
  pNombre: string;
  sNombre: string;
  sexo: 'M' | 'F' | '';
  fechaNac: string;
  edad: string;
  sangre: string;
  lateralidad: string;
  priEmbarazada: boolean;
  priDiscapacidad: boolean;
  priCatastrofica: boolean;
  priLactancia: boolean;
  priAdultoMayor: boolean;
  puesto: string;
  fechaAtencion: string;
  fechaIngreso: string;
  fechaReintegro: string;
  fechaRetiro: string;
  motivoTipo: 'INGRESO' | 'PERIODICO' | 'REINTEGRO' | 'RETIRO' | '';
  motivoObs: string;
  antClinicos: string;
  antFamiliares: string;
  transfusionesAutoriza: 'SI' | 'NO' | '';
  tratamientoHormonal: 'SI' | 'NO' | '';
  tratamientoHormonalCual: string;
  gineco: NonNullable<FormEo2025Data['gineco']>;
  masculino: NonNullable<FormEo2025Data['masculino']>;
  tabaco: FormEo2025SubstanceRow;
  alcohol: FormEo2025SubstanceRow;
  otrasSustancias: FormEo2025SubstanceRow;
  actividadFisicaCual: string;
  actividadFisicaTiempo: string;
  medicacionHabitual: string;
  medicacionCantidad: string;
  antecedentesObs: string;
  enfermedadActual: string;
  temp: string;
  pa: string;
  fc: string;
  fr: string;
  spo2: string;
  peso: string;
  talla: string;
  imc: string;
  cintura: string;
  examenFisicoMarks: Record<string, boolean>;
  examenFisicoDesc: string;
  examenFisicoObs: string;
  factoresRiesgo: Record<string, boolean>;
  actividadLaboral: FormEo2025WorkHistoryRow[];
  actividadesExtra: FormEo2025ExtraActivityRow[];
  examenes: Array<{ nombre: string; fecha: string; resultado: string }>;
  examenesObs: string;
  diagnosticos: Array<{ cie: string; desc: string; pre: boolean; def: boolean }>;
  aptitud: 'APTO' | 'OBSERVACION' | 'LIMITACIONES' | 'NO_APTO' | '';
  aptitudObs: string;
  recomendaciones: string;
  retiroRealiza: 'SI' | 'NO' | 'NA' | '';
  retiroRelacionada: 'SI' | 'NO' | 'NA' | '';
  retiroObs: string;
  medicoNombre: string;
  medicoCodigo: string;
  sigDoctor: string | null;
}

function buildResolvedPayload(
  worker: WorkerProfile,
  data: ClinicalHistoryExportData
): EoResolvedPayload {
  const auto = buildInitialFormEo2025Data(worker, data);
  const saved = worker.formEo2025 || {};
  const latestEmo = getLatestEmo(worker);
  const latestCert = getLatestCert(data.certificates || []);
  const latestMd19 = getLatestMd19(data.morbidityRecords || []);
  const pr = data.priorityRecord;
  const dm = latestEmo?.dm18Data || {};
  const names = splitEcuadorianFullName(worker.workerName);

  const pick = (s: string | undefined, a: string | undefined): string =>
    s !== undefined && s !== null && s !== '' ? s : a || '';

  const rawAge =
    calculateAgeFromBirthDate(worker.birthDate) ||
    worker.workerAge ||
    dm['EDAD'] ||
    (pr?.edad ? String(pr.edad) : '');

  let sexo: 'M' | 'F' | '' = '';
  const sxRaw = String(worker.sexo || dm['SEXO'] || latestMd19?.sexo || '')
    .trim()
    .toUpperCase();
  if (sxRaw.startsWith('F') || sxRaw.startsWith('MUJ')) sexo = 'F';
  else if (sxRaw.startsWith('M') || sxRaw.startsWith('HOM')) sexo = 'M';

  const peso = pick(saved.peso, auto.peso);
  const talla = pick(saved.talla, auto.talla);
  const imc = pick(saved.imc, auto.imc) || computeImcSafe(peso, talla);

  const hasSavedExam = saved.examenes !== undefined && saved.examenes.length > 0;
  const examenesRaw = hasSavedExam ? saved.examenes! : auto.examenes || [];
  const hasSavedDx = saved.diagnosticos !== undefined && saved.diagnosticos.length > 0;
  const dxRaw = hasSavedDx ? saved.diagnosticos! : auto.diagnosticos || [];

  return {
    empresa: pick(saved.empresa, auto.empresa),
    ruc: pick(saved.ruc, auto.ruc),
    ciiu: pick(saved.ciiu, auto.ciiu),
    establecimiento: pick(saved.establecimiento, auto.establecimiento),
    hc: pick(saved.historiaClinica, auto.historiaClinica),
    archivo: saved.numeroArchivo || '',
    pApellido: names.pApellido,
    sApellido: names.sApellido,
    pNombre: names.pNombre,
    sNombre: names.sNombre,
    sexo,
    fechaNac: formatYMD(worker.birthDate || pr?.fechaNac),
    edad: rawAge ? String(rawAge) : '',
    sangre: (worker.bloodType || dm['G SANGUÍNEO'] || pr?.sangre || '').trim(),
    lateralidad: saved.lateralidad || '',
    priEmbarazada: saved.priEmbarazada ?? Boolean(auto.priEmbarazada),
    priDiscapacidad: saved.priDiscapacidad ?? Boolean(auto.priDiscapacidad),
    priCatastrofica: saved.priCatastrofica ?? Boolean(auto.priCatastrofica),
    priLactancia: saved.priLactancia ?? Boolean(auto.priLactancia),
    priAdultoMayor: saved.priAdultoMayor ?? Boolean(auto.priAdultoMayor),
    puesto: pick(saved.puestoCiuo, auto.puestoCiuo),
    fechaAtencion: formatYMD(pick(saved.fechaAtencion, auto.fechaAtencion)),
    fechaIngreso: formatYMD(pick(saved.fechaIngreso, auto.fechaIngreso)),
    fechaReintegro: formatYMD(pick(saved.fechaReintegro, auto.fechaReintegro)),
    fechaRetiro: formatYMD(pick(saved.fechaRetiro, auto.fechaRetiro)),
    motivoTipo: (saved.motivoTipo !== undefined ? saved.motivoTipo : auto.motivoTipo) || '',
    motivoObs: saved.motivoObs || '',
    antClinicos: pick(saved.antClinicos, auto.antClinicos),
    antFamiliares: pick(saved.antFamiliares, auto.antFamiliares),
    transfusionesAutoriza: saved.transfusionesAutoriza || '',
    tratamientoHormonal: saved.tratamientoHormonal || '',
    tratamientoHormonalCual: saved.tratamientoHormonalCual || '',
    gineco:
      sexo === 'M'
        ? {
            fum: 'N/A',
            gestas: 'N/A',
            partos: 'N/A',
            cesareas: 'N/A',
            abortos: 'N/A',
            mpfSi: false,
            mpfCual: 'N/A',
            mpfNo: false,
            mpfNoResponde: false,
            examen1: 'N/A',
            examen1Tiempo: 'N/A',
            examen1Resultado: 'N/A',
            examen2: '',
            examen2Tiempo: '',
            examen2Resultado: '',
          }
        : saved.gineco || {},
    masculino:
      sexo === 'F'
        ? {
            antigenoTiempo: 'N/A',
            antigenoResultado: 'N/A',
            ecoTiempo: 'N/A',
            ecoResultado: 'N/A',
            mpfSi: false,
            mpfCual: 'N/A',
            mpfNo: false,
            mpfNoResponde: false,
          }
        : saved.masculino || {},
    tabaco: saved.tabaco || auto.tabaco || {},
    alcohol: saved.alcohol || auto.alcohol || {},
    otrasSustancias: saved.otrasSustancias || {},
    actividadFisicaCual: saved.actividadFisicaCual || '',
    actividadFisicaTiempo: saved.actividadFisicaTiempo || '',
    medicacionHabitual: pick(saved.medicacionHabitual, auto.medicacionHabitual),
    medicacionCantidad: saved.medicacionCantidad || '',
    antecedentesObs: saved.antecedentesObs || '',
    enfermedadActual: saved.enfermedadActual || '',
    temp: saved.temperatura || '',
    pa: pick(saved.presionArterial, auto.presionArterial),
    fc: pick(saved.frecuenciaCardiaca, auto.frecuenciaCardiaca),
    fr: pick(saved.frecuenciaRespiratoria, auto.frecuenciaRespiratoria),
    spo2: pick(saved.saturacionO2, auto.saturacionO2),
    peso,
    talla,
    imc,
    cintura: pick(saved.perimetroAbdominal, auto.perimetroAbdominal),
    examenFisicoMarks: saved.examenFisicoMarks || {},
    examenFisicoDesc: saved.examenFisicoDesc || '',
    examenFisicoObs: saved.examenFisicoObs || '',
    factoresRiesgo: saved.factoresRiesgo || {},
    actividadLaboral: saved.actividadLaboral || [],
    actividadesExtra: saved.actividadesExtra || [],
    examenes: examenesRaw.map((e) => ({
      nombre: e.nombre || '',
      fecha: formatYMD(e.fecha),
      resultado: e.resultado || '',
    })),
    examenesObs: saved.examenesObs || '',
    diagnosticos: dxRaw.map((d) => ({
      cie: d.cie || '',
      desc: d.desc || '',
      pre: Boolean(d.pre),
      def: Boolean(d.def),
    })),
    aptitud: (saved.aptitud !== undefined ? saved.aptitud : auto.aptitud) || '',
    aptitudObs: pick(saved.aptitudObs, auto.aptitudObs),
    recomendaciones: pick(saved.recomendaciones, auto.recomendaciones),
    retiroRealiza:
      saved.retiroRealiza !== undefined ? saved.retiroRealiza : auto.retiroRealiza || 'NA',
    retiroRelacionada:
      saved.retiroRelacionada !== undefined
        ? saved.retiroRelacionada
        : auto.retiroRelacionada || 'NA',
    retiroObs: saved.retiroObs !== undefined ? saved.retiroObs : auto.retiroObs || 'N/A',
    medicoNombre: pick(saved.medicoNombre, auto.medicoNombre || 'DR. ANDRÉS JESUS RIVERO NARANJO'),
    medicoCodigo: pick(saved.medicoCodigo, auto.medicoCodigo || '1758472334'),
    sigDoctor: latestCert?.sigDoctor || null,
  };
}

export interface FormEo2025FilenameOptions {
  baseName?: string;
  extraSuffix?: string;
}

function sanitizeFilenameBase(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_]+|[_]+$/g, '');
}

export function buildOutputFilename(
  worker: WorkerProfile,
  ext: 'pdf' | 'xlsx',
  opts?: FormEo2025FilenameOptions
): string {
  const baseRaw = sanitizeFilenameBase(opts?.baseName || 'F.E.M.O.') || 'F.E.M.O.';
  const safeName = sanitizeFilenameToken(worker.workerName || 'Trabajador');
  const safeId = sanitizeFilenameToken(worker.workerId || 'HC');
  const extraRaw = sanitizeFilenameBase(opts?.extraSuffix || '');
  const parts = [baseRaw, safeName, safeId];
  if (extraRaw) parts.push(extraRaw);
  return `${parts.join('_')}.${ext}`;
}

export function previewFormEo2025Filename(
  worker: WorkerProfile,
  ext: 'pdf' | 'xlsx',
  opts?: FormEo2025FilenameOptions
): string {
  return buildOutputFilename(worker, ext, opts);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function hexToArgb(hex: string): string {
  return `FF${hex.replace('#', '').toUpperCase()}`;
}

function ptToExcelColWidth(pt: number): number {
  const px = (pt * 96) / 72;
  return Math.max(1.8, Number(((px - 5) / 7).toFixed(2)));
}

export function getFormEoYear(eo?: { fechaAtencion?: string; updatedAt?: string } | null): string {
  const raw = String(eo?.fechaAtencion || '').trim();
  const iso = raw.match(/^(\d{4})/);
  if (iso) return iso[1];
  const dmy = raw.match(/^\d{1,2}[/-]\d{1,2}[/-](\d{4})/);
  if (dmy) return dmy[1];
  const upd = String(eo?.updatedAt || '').match(/^(\d{4})/);
  if (upd) return upd[1];
  return String(new Date().getFullYear());
}

export function getWorkerFormEoYears(worker: WorkerProfile): string[] {
  const years = new Set<string>();
  if (worker.formEo2025ByYear) {
    Object.keys(worker.formEo2025ByYear).forEach((y) => {
      if (/^\d{4}$/.test(y)) years.add(y);
    });
  }
  if (worker.formEo2025) {
    const legacyYear = getFormEoYear(worker.formEo2025);
    if (/^\d{4}$/.test(legacyYear)) years.add(legacyYear);
  }
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

export function getWorkerFormEoForYear(
  worker: WorkerProfile,
  year: string
): WorkerProfile['formEo2025'] | undefined {
  if (worker.formEo2025ByYear && worker.formEo2025ByYear[year]) {
    return worker.formEo2025ByYear[year];
  }
  if (worker.formEo2025 && getFormEoYear(worker.formEo2025) === year) {
    return worker.formEo2025;
  }
  return undefined;
}

// =============================================================================
// GENERADOR PDF EXACTO — 3 PÁGINAS EN UN SOLO DOCUMENTO (jsPDF en pt, A4)
// =============================================================================

export async function generateFormEo2025Pdf(
  worker: WorkerProfile,
  data: ClinicalHistoryExportData,
  opts?: FormEo2025FilenameOptions
): Promise<void> {
  const { blob, filename } = await generateFormEo2025PdfBlob(worker, data, opts);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function generateFormEo2025PdfBlob(
  worker: WorkerProfile,
  data: ClinicalHistoryExportData,
  opts?: FormEo2025FilenameOptions
): Promise<{ blob: Blob; filename: string }> {
  const { default: jsPDF } = await import('jspdf');
  const p = buildResolvedPayload(worker, data);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const thin = 0.38;
  const med = 0.9;

  const box = (x: number, y: number, w: number, h: number, fillHex?: string, lw = thin) => {
    if (fillHex) {
      const [r, g, b] = hexToRgb(fillHex);
      doc.setFillColor(r, g, b);
      doc.rect(x, y, w, h, 'F');
    }
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(lw);
    doc.rect(x, y, w, h);
  };

  /** Marco exterior doble/sólido característico de los bloques del formulario MSP oficial */
  const blockFrame = (x: number, y: number, w: number, h: number) => {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.95);
    doc.rect(x, y, w, h);
    doc.setDrawColor(130, 130, 130);
    doc.setLineWidth(0.5);
    doc.rect(x - 1.3, y - 1.3, w + 2.6, h + 2.6);
    doc.setDrawColor(0, 0, 0);
  };

  const txt = (
    value: string | string[],
    x: number,
    y: number,
    w: number,
    h: number,
    opts?: {
      size?: number;
      bold?: boolean;
      align?: 'left' | 'center' | 'right';
      valign?: 'top' | 'middle' | 'bottom';
      color?: string;
      padX?: number;
      padY?: number;
      wrap?: boolean;
      lineFactor?: number;
    }
  ) => {
    if (!value || (Array.isArray(value) && value.length === 0)) return;
    const size = opts?.size ?? 6.2;
    const align = opts?.align ?? 'center';
    const valign = opts?.valign ?? 'middle';
    const padX = opts?.padX ?? 2.2;
    const padY = opts?.padY ?? 1.6;
    const lineFactor = opts?.lineFactor ?? 1.15;
    const [r, g, b] = hexToRgb(opts?.color || COLORS.black);
    doc.setTextColor(r, g, b);
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(size);

    const maxW = Math.max(4, w - padX * 2);
    const lines = Array.isArray(value)
      ? value
      : opts?.wrap === false
        ? [String((doc.splitTextToSize(value, maxW) as string[])[0] || '')]
        : (doc.splitTextToSize(value, maxW) as string[]);

    const step = size * lineFactor;
    const capH = size * 0.7;
    const blockH = capH + (lines.length - 1) * step;

    let startY = y + (h - blockH) / 2 + capH;
    if (valign === 'top') startY = y + padY + capH;
    if (valign === 'bottom') startY = y + h - padY - (lines.length - 1) * step;

    const tx = align === 'center' ? x + w / 2 : align === 'right' ? x + w - padX : x + padX;
    doc.text(lines, tx, startY, { align, lineHeightFactor: lineFactor });
    doc.setTextColor(0, 0, 0);
  };

  /**
   * Dibuja texto rotado 90° antihorario (abajo hacia arriba) centrado exactamente
   * dentro del rectángulo (bx, by, bw, bh). Evita el desfase de jsPDF al combinar
   * angle: 90 con align: 'center' y reduce el tamaño de fuente si no cabe.
   */
  const drawVerticalText = (
    rawText: string,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    opts?: {
      size?: number;
      minSize?: number;
      bold?: boolean;
      color?: string;
      padY?: number;
      padX?: number;
      lineFactor?: number;
    }
  ) => {
    const clean = String(rawText || '').trim();
    if (!clean) return;
    const lines = clean.split('\n');
    const padY = opts?.padY ?? 2.0;
    const padX = opts?.padX ?? 1.4;
    const lineFactor = opts?.lineFactor ?? 1.15;
    const minSize = opts?.minSize ?? 3.0;
    let size = opts?.size ?? 4.7;

    const [r, g, b] = hexToRgb(opts?.color || COLORS.black);
    doc.setTextColor(r, g, b);
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');

    const maxLen = Math.max(4, bh - padY * 2);
    const maxThick = Math.max(4, bw - padX * 2);

    const measureMaxLine = (fs: number) => {
      doc.setFontSize(fs);
      return lines.reduce((m, ln) => Math.max(m, doc.getTextWidth(ln)), 0);
    };
    const measureThick = (fs: number) => fs * 0.7 + (lines.length - 1) * fs * lineFactor;

    while (size > minSize && (measureMaxLine(size) > maxLen || measureThick(size) > maxThick)) {
      size = Math.max(minSize, Number((size - 0.15).toFixed(2)));
    }
    doc.setFontSize(size);

    const capH = size * 0.7;
    const step = size * lineFactor;
    const totalThick = capH + (lines.length - 1) * step;
    const cy = by + bh / 2;
    const baseStartX = bx + bw / 2 - totalThick / 2 + capH;

    lines.forEach((ln, idx) => {
      const tw = doc.getTextWidth(ln);
      const sx = baseStartX + idx * step;
      const sy = cy + tw / 2;
      doc.text(ln, sx, sy, { angle: 90 });
    });
    doc.setTextColor(0, 0, 0);
  };

  const drawFooter = (pageNum: number, leftX: number, totalW: number) => {
    const fy = 824.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(0, 0, 0);
    doc.text('SNS-MSP / Form. E.O / 2025', leftX + 24, fy);
    doc.text(`EVALUACIÓN OCUPACIONAL  ${pageNum}/3`, leftX + totalW - 14, fy, {
      align: 'right',
    });
  };

  // =========================================================================
  // PÁGINA 1 / 3 — COORDENADAS EXACTAS DEL PDF ORIGINAL (A–F)
  // =========================================================================
  {
    const L = 25.6;
    const W = 547.0;

    // Título principal (y=26.4..37.1)
    let y = 26.4;
    box(L, y, W, 10.7, COLORS.secBar, med);
    txt('FORMULARIO DE EVALUACIÓN MÉDICA OCUPACIONAL', L, y, W, 10.7, {
      size: 7.4,
      bold: true,
    });
    blockFrame(L, y, W, 10.7);

    // ---- A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO (y=40.8..141.0) ----
    const aTop = 40.8;
    y = aTop;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO', L, y, W, 12.8, {
      size: 7.0,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;

    // Fila A1: Institución / RUC / CIIU / Establecimiento / HC / Archivo
    const aCols1 = [138.0, 96.0, 56.0, 126.0, 81.0, 50.0]; // 547.0
    const aHdr1 = [
      'INSTITUCIÓN DEL SISTEMA',
      'RUC',
      'CIIU',
      'ESTABLECIMIENTO /CENTRO DE TRABAJO',
      'NÚMERO DE HISTORIA CLÍNICA',
      'NÚMERO DE ARCHIVO',
    ];
    const aVal1 = [p.empresa, p.ruc, p.ciiu, p.establecimiento, p.hc, p.archivo];
    let cx = L;
    aCols1.forEach((cw, i) => {
      box(cx, y, cw, 14.8, COLORS.green);
      txt(aHdr1[i], cx, y, cw, 14.8, { size: 5.1, bold: true });
      box(cx, y + 14.8, cw, 12.2, COLORS.white);
      txt(aVal1[i], cx, y + 14.8, cw, 12.2, { size: 6.4, bold: true, wrap: false });
      cx += cw;
    });
    y += 27.0;

    // Fila A2: Apellidos y Nombres
    const aCols2 = [138.0, 136.5, 136.5, 136.0]; // 547.0
    const aHdr2 = ['PRIMER APELLIDO', 'SEGUNDO APELLIDO', 'PRIMER NOMBRE', 'SEGUNDO NOMBRE'];
    const aVal2 = [p.pApellido, p.sApellido, p.pNombre, p.sNombre];
    cx = L;
    aCols2.forEach((cw, i) => {
      box(cx, y, cw, 9.6, COLORS.green);
      txt(aHdr2[i], cx, y, cw, 9.6, { size: 5.2, bold: true });
      box(cx, y + 9.6, cw, 12.2, COLORS.white);
      txt(aVal2[i], cx, y + 9.6, cw, 12.2, { size: 6.4, bold: true, wrap: false });
      cx += cw;
    });
    y += 21.8;

    // Fila A3: ATENCIÓN PRIORITARIA (153.8) | SEXO (77.0) | FECHA NAC (84.7) | EDAD (43.0) | GRUPO SANG (105.6) | LATERALIDAD (82.9)
    const priW = 153.8;
    const sexW = 77.0;
    const dobW = 84.7;
    const ageW = 43.0;
    const bloodW = 105.6;
    const latW = W - (priW + sexW + dobW + ageW + bloodW); // 82.9

    const hdrTopH = 10.0;
    const hdrSubH = 17.8;
    const valH = 11.4;

    cx = L;
    // Atención Prioritaria
    box(cx, y, priW, hdrTopH, COLORS.green);
    txt('ATENCIÓN PRIORITARIA', cx, y, priW, hdrTopH, { size: 5.1, bold: true });
    const priLabels = ['Embarazada', 'Persona con\nDiscapacidad', 'E. Catastrófica', 'Lactancia', 'Adulto\nMayor'];
    const priFlags = [p.priEmbarazada, p.priDiscapacidad, p.priCatastrofica, p.priLactancia, p.priAdultoMayor];
    const pSubW = priW / 5;
    priLabels.forEach((lb, i) => {
      box(cx + i * pSubW, y + hdrTopH, pSubW, hdrSubH, COLORS.green);
      txt(lb.split('\n'), cx + i * pSubW, y + hdrTopH, pSubW, hdrSubH, {
        size: 4.35,
        padX: 0.6,
        lineFactor: 1.15,
      });
      box(cx + i * pSubW, y + hdrTopH + hdrSubH, pSubW, valH, COLORS.white);
      txt(priFlags[i] ? 'X' : '', cx + i * pSubW, y + hdrTopH + hdrSubH, pSubW, valH, {
        size: 6.5,
        bold: true,
      });
    });
    cx += priW;

    // Sexo
    box(cx, y, sexW, hdrTopH, COLORS.green);
    txt('SEXO', cx, y, sexW, hdrTopH, { size: 5.1, bold: true });
    box(cx, y + hdrTopH, sexW / 2, hdrSubH, COLORS.green);
    txt('Hombre', cx, y + hdrTopH, sexW / 2, hdrSubH, { size: 4.9 });
    box(cx + sexW / 2, y + hdrTopH, sexW / 2, hdrSubH, COLORS.green);
    txt('Mujer', cx + sexW / 2, y + hdrTopH, sexW / 2, hdrSubH, { size: 4.9 });
    box(cx, y + hdrTopH + hdrSubH, sexW / 2, valH, COLORS.white);
    txt(p.sexo === 'M' ? 'X' : '', cx, y + hdrTopH + hdrSubH, sexW / 2, valH, {
      size: 6.5,
      bold: true,
    });
    box(cx + sexW / 2, y + hdrTopH + hdrSubH, sexW / 2, valH, COLORS.white);
    txt(p.sexo === 'F' ? 'X' : '', cx + sexW / 2, y + hdrTopH + hdrSubH, sexW / 2, valH, {
      size: 6.5,
      bold: true,
    });
    cx += sexW;

    // Fecha de Nacimiento / Edad / Grupo Sanguíneo / Lateralidad
    const restA3: Array<[string, string, number]> = [
      ['FECHA DE NACIMIENTO', p.fechaNac, dobW],
      ['EDAD', p.edad, ageW],
      ['GRUPO SANGUÍNEO', p.sangre, bloodW],
      ['LATERALIDAD', p.lateralidad, latW],
    ];
    restA3.forEach(([label, val, cw]) => {
      box(cx, y, cw, hdrTopH + hdrSubH, COLORS.green);
      txt(label, cx, y, cw, hdrTopH + hdrSubH, { size: 5.1, bold: true });
      box(cx, y + hdrTopH + hdrSubH, cw, valH, COLORS.white);
      txt(val, cx, y + hdrTopH + hdrSubH, cw, valH, { size: 6.3, bold: true });
      cx += cw;
    });
    y += hdrTopH + hdrSubH + valH;
    blockFrame(L, aTop, W, y - aTop);

    // ---- B. MOTIVO DE CONSULTA (y=145.6..218.6 — medidas vectoriales exactas del PDF oficial) ----
    const bTop = 145.6;
    y = bTop;
    const fillRect = (rx: number, ry: number, rw: number, rh: number, fillHex: string) => {
      const [cr, cg, cb] = hexToRgb(fillHex);
      doc.setFillColor(cr, cg, cb);
      doc.rect(rx, ry, rw, rh, 'F');
    };
    const hLine = (lx: number, ly: number, lw: number, thickness = thin) => {
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(thickness);
      doc.line(lx, ly, lx + lw, ly);
    };
    const vLine = (lx: number, ly: number, lh: number, thickness = thin) => {
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(thickness);
      doc.line(lx, ly, lx, ly + lh);
    };

    // Encabezado B
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('B. MOTIVO DE CONSULTA', L, y, W, 12.8, {
      size: 7.0,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;

    // Fila B1 (y=158.4..170.0): Puesto / Fecha de Atención — sin líneas verticales internas
    const b1H = 11.6;
    fillRect(L, y, 72.4, b1H, COLORS.green);
    txt('Puesto de Trabajo CIUO', L, y, 72.4, b1H, { size: 5.0, bold: true, align: 'center', padX: 2 });
    fillRect(L + 72.4, y, 144.7, b1H, COLORS.white);
    txt(p.puesto, L + 72.4, y, 144.7, b1H, { size: 5.8, wrap: false });
    fillRect(L + 217.1, y, 112.4, b1H, COLORS.green);
    txt('Fecha de Atención aaaa/mm/dd', L + 217.1, y, 112.4, b1H, { size: 5.0, bold: true, align: 'center', padX: 2 });
    fillRect(L + 329.5, y, W - 329.5, b1H, COLORS.white);
    txt(p.fechaAtencion, L + 329.5, y, W - 329.5, b1H, { size: 5.9 });
    y += b1H;
    hLine(L, y, W, thin);

    // Fila B2 (y=170.0..181.6): Franja verde continua con los 3 encabezados de fecha (sin divisores verticales)
    const b2H = 11.6;
    fillRect(L, y, W, b2H, COLORS.green);
    txt('Fecha de Ingreso al trabajo  aaaa/mm/dd', L, y, 126.4, b2H, {
      size: 5.1,
      bold: true,
      align: 'left',
      padX: 2.0,
      wrap: false,
    });
    txt('Fecha de Reintegro aaaa/mm/dd', L + 245.0, y, 144.4, b2H, {
      size: 5.1,
      bold: true,
      align: 'left',
      padX: 2.0,
      wrap: false,
    });
    txt('Fecha del Último día laboral/salida aaaa/mm/dd', L + 400.3, y, W - 400.3, b2H, {
      size: 5.1,
      bold: true,
      align: 'left',
      padX: 2.0,
      wrap: false,
    });
    y += b2H;
    hLine(L, y, W, thin);

    // Fila B3 (y=181.6..193.7): Fila blanca debajo con los valores de fecha (divisores en x=226.8 y x=404.1)
    const b3H = 12.1;
    fillRect(L, y, W, b3H, COLORS.white);
    const bDateSplit1 = 201.2; // 226.8 - 25.6
    const bDateSplit2 = 378.5; // 404.1 - 25.6
    txt(p.fechaIngreso, L, y, bDateSplit1, b3H, { size: 5.8 });
    txt(p.fechaReintegro, L + bDateSplit1, y, bDateSplit2 - bDateSplit1, b3H, { size: 5.8 });
    txt(p.fechaRetiro, L + bDateSplit2, y, W - bDateSplit2, b3H, { size: 5.8 });
    vLine(L + bDateSplit1, y, b3H, thin);
    vLine(L + bDateSplit2, y, b3H, thin);
    y += b3H;
    hLine(L, y, W, thin);

    // Fila B4 (y=193.7..206.5): INGRESO / PERIÓDICO / REINTEGRO / RETIRO con anchos exactos del PDF oficial
    const b4H = 12.8;
    const bTypes: Array<[string, EoResolvedPayload['motivoTipo'], number, number]> = [
      ['INGRESO', 'INGRESO', 72.4, 54.0],
      ['PERIÓDICO', 'PERIODICO', 104.4, 45.1],
      ['REINTEGRO', 'REINTEGRO', 82.9, 41.5],
      ['RETIRO', 'RETIRO', 96.3, 50.4],
    ];
    cx = L;
    bTypes.forEach(([lbl, key, lw, vw]) => {
      box(cx, y, lw, b4H, COLORS.green);
      txt(lbl, cx, y, lw, b4H, { size: 5.4, bold: true });
      box(cx + lw, y, vw, b4H, COLORS.white);
      txt(p.motivoTipo === key ? 'X' : '', cx + lw, y, vw, b4H, { size: 6.8, bold: true });
      cx += lw + vw;
    });
    y += b4H;

    // Fila B5 (y=206.5..218.6): Observación (12.1pt exactos, con línea vertical en x=73.0)
    const b5H = 12.1;
    fillRect(L, y, W, b5H, COLORS.white);
    const obsLabelW = 47.4; // 73.0 - 25.6
    txt('Observación:', L, y, obsLabelW, b5H, {
      size: 5.3,
      bold: true,
      align: 'left',
      valign: 'middle',
      padX: 2.0,
    });
    vLine(L + obsLabelW, y, b5H, thin);
    txt(p.motivoObs || '', L + obsLabelW, y, W - obsLabelW, b5H, {
      size: 5.5,
      align: 'left',
      valign: 'middle',
      padX: 3.0,
    });
    y += b5H;
    blockFrame(L, bTop, W, y - bTop);

    // ---- C. ANTECEDENTES PERSONALES (y=222.5..554.6) ----
    const cTop = 222.5;
    y = cTop;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('C. ANTECEDENTES PERSONALES', L, y, W, 12.8, {
      size: 7.0,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;

    box(L, y, W, 11.7, COLORS.green);
    txt('ANTECEDENTES CLÍNICOS Y QUIRÚRGICOS', L, y, W, 11.7, {
      size: 5.5,
      bold: true,
      align: 'left',
      padX: 3,
    });
    y += 11.7;
    box(L, y, W, 22.3, COLORS.white);
    txt(p.antClinicos, L, y, W, 22.3, {
      size: 5.6,
      align: 'left',
      valign: 'top',
      padX: 3,
      padY: 2.2,
    });
    y += 22.3;

    box(L, y, W, 11.7, COLORS.green);
    txt('ANTECEDENTES FAMILIARES', L, y, W, 11.7, {
      size: 5.5,
      bold: true,
      align: 'left',
      padX: 3,
    });
    y += 11.7;
    box(L, y, W, 22.6, COLORS.white);
    txt(p.antFamiliares, L, y, W, 22.6, {
      size: 5.6,
      align: 'left',
      valign: 'top',
      padX: 3,
      padY: 2.2,
    });
    y += 22.6;

    // Condición especial
    box(L, y, W, 10.3, COLORS.green);
    txt(
      'Condición especial para las atenciones de urgencia, emergencia y tratamiento médico (referido por el paciente).',
      L,
      y,
      W,
      10.3,
      { size: 4.8, align: 'left', padX: 3 }
    );
    y += 10.3;

    const cSpH = 12.5;
    box(L, y, 134, cSpH * 2, COLORS.cyan);
    txt('En caso de requerir transfusiones autoriza :', L, y, 134, cSpH * 2, {
      size: 4.8,
      padX: 2,
    });
    box(L + 134, y, 27, cSpH, COLORS.green);
    txt('SI', L + 134, y, 27, cSpH, { size: 5.0, bold: true });
    box(L + 161, y, 27, cSpH, COLORS.green);
    txt('NO', L + 161, y, 27, cSpH, { size: 5.0, bold: true });
    box(L + 134, y + cSpH, 27, cSpH, COLORS.white);
    txt(p.transfusionesAutoriza === 'SI' ? 'X' : '', L + 134, y + cSpH, 27, cSpH, { size: 6.2, bold: true });
    box(L + 161, y + cSpH, 27, cSpH, COLORS.white);
    txt(p.transfusionesAutoriza === 'NO' ? 'X' : '', L + 161, y + cSpH, 27, cSpH, { size: 6.2, bold: true });

    box(L + 188, y, 136, cSpH * 2, COLORS.cyan);
    txt('Se encuentra bajo algún tratamiento hormonal', L + 188, y, 136, cSpH * 2, {
      size: 4.8,
    });
    box(L + 324, y, 42, cSpH, COLORS.green);
    txt('SI', L + 324, y, 42, cSpH, { size: 5.0, bold: true });
    box(L + 366, y, 151, cSpH, COLORS.green);
    txt('¿ CUÁL DESCRIBIR?', L + 366, y, 151, cSpH, { size: 4.9, bold: true });
    box(L + 517, y, W - 517, cSpH, COLORS.green);
    txt('NO', L + 517, y, W - 517, cSpH, { size: 5.0, bold: true });
    box(L + 324, y + cSpH, 42, cSpH, COLORS.white);
    txt(p.tratamientoHormonal === 'SI' ? 'X' : '', L + 324, y + cSpH, 42, cSpH, { size: 6.2, bold: true });
    box(L + 366, y + cSpH, 151, cSpH, COLORS.white);
    txt(p.tratamientoHormonalCual, L + 366, y + cSpH, 151, cSpH, { size: 5.0, wrap: false });
    box(L + 517, y + cSpH, W - 517, cSpH, COLORS.white);
    txt(p.tratamientoHormonal === 'NO' ? 'X' : '', L + 517, y + cSpH, W - 517, cSpH, { size: 6.2, bold: true });
    y += cSpH * 2;

    // Antecedentes Gineco-Obstétricos
    box(L, y, W, 11.7, COLORS.green);
    txt('ANTECEDENTES GINECO OBSTÉTRICOS', L, y, W, 11.7, {
      size: 5.3,
      bold: true,
      align: 'left',
      padX: 3,
    });
    y += 11.7;

    const gCols = [134, 62, 42, 42, 42, 42, 24, 66, 30, 63]; // 547
    const gHdr = ['FECHA DE LA ÚLTIMA MENSTRUACIÓN', 'aaaa /mm/dd', 'GESTAS', 'PARTOS', 'CESÁREAS', 'ABORTOS'];
    const gVals = [
      p.gineco.fum || '',
      '',
      p.gineco.gestas || '',
      p.gineco.partos || '',
      p.gineco.cesareas || '',
      p.gineco.abortos || '',
    ];
    cx = L;
    gCols.slice(0, 6).forEach((cw, i) => {
      box(cx, y, cw, 18.2, COLORS.green);
      txt(gHdr[i], cx, y, cw, 18.2, { size: 4.8, bold: true });
      if (i === 0) {
        box(cx, y + 18.2, cw + gCols[1], 12.0, COLORS.white);
        txt(gVals[0], cx, y + 18.2, cw + gCols[1], 12.0, { size: 5.4 });
      } else if (i > 1) {
        box(cx, y + 18.2, cw, 12.0, COLORS.white);
        txt(gVals[i], cx, y + 18.2, cw, 12.0, { size: 5.6 });
      }
      cx += cw;
    });
    const mpfW = gCols.slice(6).reduce((a, b) => a + b, 0);
    box(cx, y, mpfW, 9.1, COLORS.green);
    txt('MÉTODO DE PLANIFICACION FAMILIAR', cx, y, mpfW, 9.1, { size: 4.6, bold: true });
    const gMpfVals = [
      p.gineco.mpfSi ? 'X' : '',
      p.gineco.mpfCual || '',
      p.gineco.mpfNo ? 'X' : '',
      p.gineco.mpfNoResponde ? 'X' : '',
    ];
    ['SI', '¿ CUÁL?', 'NO', 'NO RESPONDE'].forEach((lbl, i) => {
      const cw = gCols[6 + i];
      box(cx, y + 9.1, cw, 9.1, COLORS.green);
      txt(lbl, cx, y + 9.1, cw, 9.1, { size: 4.5, bold: true });
      box(cx, y + 18.2, cw, 12.0, COLORS.white);
      txt(gMpfVals[i], cx, y + 18.2, cw, 12.0, { size: 5.4, bold: i !== 1 });
      cx += cw;
    });
    y += 30.2;

    // Exámenes gineco
    box(L, y, 134, 11.8, COLORS.cyan);
    txt('EXÁMENES REALIZADOS ¿CUÁL?', L, y, 134, 11.8, { size: 4.5 });
    box(L + 134, y, 42, 11.8, COLORS.cyan);
    txt('TIEMPO (años)', L + 134, y, 42, 11.8, { size: 4.2 });
    box(L + 176, y, W - 176, 11.8, COLORS.cyan);
    txt(
      'Registrar resultado únicamente si interfiere con la actividad laboral y previa autorización del titular',
      L + 176,
      y,
      W - 176,
      11.8,
      { size: 4.5 }
    );
    y += 11.8;
    [
      [p.gineco.examen1 || '', p.gineco.examen1Tiempo || '', p.gineco.examen1Resultado || ''],
      [p.gineco.examen2 || '', p.gineco.examen2Tiempo || '', p.gineco.examen2Resultado || ''],
    ].forEach(([e1, e2, e3]) => {
      box(L, y, 134, 12.7, COLORS.white);
      txt(e1, L, y, 134, 12.7, { size: 5.0, align: 'left', wrap: false });
      box(L + 134, y, 42, 12.7, COLORS.white);
      txt(e2, L + 134, y, 42, 12.7, { size: 5.0 });
      box(L + 176, y, W - 176, 12.7, COLORS.white);
      txt(e3, L + 176, y, W - 176, 12.7, { size: 5.0, align: 'left', wrap: false });
      y += 12.7;
    });

    // Antecedentes Reproductivos Masculinos (medidas vectoriales exactas del PDF oficial)
    box(L, y, W, 11.7, COLORS.green);
    txt('ANTECEDENTES REPRODUCTIVOS MASCULINOS', L, y, W, 11.7, {
      size: 5.3,
      bold: true,
      align: 'left',
      padX: 3,
    });
    y += 11.7;

    const mExW = 126.4;
    const mTiW = 37.4;
    const mRegW = 124.6;
    const mp2X = L + mExW + mTiW + mRegW; // L + 288.4
    const mp2W = W - (mExW + mTiW + mRegW); // 258.6
    const mp2Cols = [18.6, 123.2, 60.4, mp2W - 202.2]; // [SI, ¿CUÁL?, NO, NO RESPONDE]

    box(L, y, mExW, 20.4, COLORS.cyan);
    txt('EXÁMENES REALIZADOS ¿CUÁL?', L, y, mExW, 20.4, { size: 4.5 });
    box(L + mExW, y, mTiW, 20.4, COLORS.cyan);
    txt('TIEMPO\n(años)', L + mExW, y, mTiW, 20.4, { size: 4.3 });
    box(L + mExW + mTiW, y, mRegW, 20.4, COLORS.cyan);
    txt(
      'Registrar resultado únicamente si interfiere con la actividad laboral y previa autorización del titular',
      L + mExW + mTiW,
      y,
      mRegW,
      20.4,
      { size: 4.1 }
    );
    box(mp2X, y, mp2W, 11.1, COLORS.green);
    txt('MÉTODO DE PLANIFICACIÓN FAMILIAR', mp2X, y, mp2W, 11.1, { size: 4.6, bold: true });
    let mx = mp2X;
    ['SI', '¿ CUÁL?', 'NO', 'NO RESPONDE'].forEach((lb, i) => {
      box(mx, y + 11.1, mp2Cols[i], 9.3, COLORS.green);
      txt(lb, mx, y + 11.1, mp2Cols[i], 9.3, { size: 4.3, bold: true });
      mx += mp2Cols[i];
    });
    y += 20.4;

    const mascRows: Array<[string, string, string]> = [
      ['ANTÍGENO PROSTÁTICO', p.masculino.antigenoTiempo || '', p.masculino.antigenoResultado || ''],
      ['ECO PROSTÁTICO', p.masculino.ecoTiempo || '', p.masculino.ecoResultado || ''],
    ];
    const mascMpfVals = [
      p.masculino.mpfSi ? 'X' : '',
      p.masculino.mpfCual || '',
      p.masculino.mpfNo ? 'X' : '',
      p.masculino.mpfNoResponde ? 'X' : '',
    ];
    const mascStartY = y;
    const mascRowH = 12.1;
    mascRows.forEach(([lbl, tVal, rVal]) => {
      box(L, y, mExW, mascRowH, COLORS.white);
      txt(lbl, L, y, mExW, mascRowH, { size: 5.0 });
      box(L + mExW, y, mTiW, mascRowH, COLORS.white);
      txt(tVal, L + mExW, y, mTiW, mascRowH, { size: 5.0 });
      box(L + mExW + mTiW, y, mRegW, mascRowH, COLORS.white);
      txt(rVal, L + mExW + mTiW, y, mRegW, mascRowH, { size: 5.0, align: 'left', wrap: false });
      y += mascRowH;
    });
    // SI, NO y NO RESPONDE llevan línea divisoria horizontal entre las 2 filas; ¿CUÁL? va unificada (exacto al PDF)
    let mxx = mp2X;
    mp2Cols.forEach((cw, i) => {
      if (i === 1) {
        box(mxx, mascStartY, cw, mascRowH * 2, COLORS.white);
        txt(mascMpfVals[i], mxx, mascStartY, cw, mascRowH * 2, { size: 5.4, bold: false });
      } else {
        box(mxx, mascStartY, cw, mascRowH, COLORS.white);
        box(mxx, mascStartY + mascRowH, cw, mascRowH, COLORS.white);
        txt(mascMpfVals[i], mxx, mascStartY, cw, mascRowH, { size: 5.6, bold: true });
      }
      mxx += cw;
    });

    // Consumo de sustancias / Estilo de vida / Condición preexistente (exacto al PDF oficial)
    const csBlockW = 288.4;
    const evBlockW = 133.2;
    const cpBlockW = W - csBlockW - evBlockW; // 125.4
    const evX = L + csBlockW;
    const cpX = evX + evBlockW;

    box(L, y, csBlockW, 11.7, COLORS.green);
    txt('CONSUMO DE SUSTANCIAS', L, y, csBlockW, 11.7, { size: 5.2, bold: true, align: 'left', padX: 3 });
    box(evX, y, evBlockW, 11.7, COLORS.green);
    txt('ESTILO DE VIDA', evX, y, evBlockW, 11.7, { size: 5.2, bold: true });
    box(cpX, y, cpBlockW, 11.7, COLORS.green);
    txt('CONDICION PREEXISTENTE', cpX, y, cpBlockW, 11.7, { size: 5.2, bold: true });
    y += 11.7;

    const csHdrH = 17.0;
    const subRowH = 12.1;
    const subTotalH = subRowH * 3;
    const csCols = [119.9, 33.9, 47.4, 43.9, csBlockW - 245.1]; // 288.4
    const csHdr = ['', 'TIEMPO DE\nCONSUMO\n(meses)', 'EX\nCONSUMIDOR', 'TIEMPO DE\nABSTINENCIA\n(meses)', 'NO\nCONSUME'];
    cx = L;
    csCols.forEach((cw, i) => {
      box(cx, y, cw, csHdrH, COLORS.cyan);
      txt(csHdr[i], cx, y, cw, csHdrH, { size: 4.0, bold: true, lineFactor: 1.08 });
      cx += cw;
    });

    const evLabelW = 70.4;
    const evCualW = 30.6;
    const evTiempoW = evBlockW - evLabelW - evCualW; // 32.2
    const cpLabelW = 42.8;
    const cpCualW = 47.3;
    const cpCantW = cpBlockW - cpLabelW - cpCualW; // 35.3

    // ACTIVIDAD FÍSICA y MEDICACIÓN HABITUAL ocupan desde debajo del encabezado verde hasta el final (celda blanca continua)
    box(evX, y, evLabelW, csHdrH + subTotalH, COLORS.white);
    txt('ACTIVIDAD\nFÍSICA', evX, y, evLabelW, csHdrH + subTotalH, { size: 5.0 });
    box(evX + evLabelW, y, evCualW, csHdrH, COLORS.cyan);
    txt('¿CUÁL?', evX + evLabelW, y, evCualW, csHdrH, { size: 4.5, bold: true });
    box(evX + evLabelW + evCualW, y, evTiempoW, csHdrH, COLORS.cyan);
    txt('TIEMPO', evX + evLabelW + evCualW, y, evTiempoW, csHdrH, { size: 4.5, bold: true });

    box(cpX, y, cpLabelW, csHdrH + subTotalH, COLORS.white);
    txt('MEDICACIÓN\nHABITUAL', cpX, y, cpLabelW, csHdrH + subTotalH, { size: 4.6 });
    box(cpX + cpLabelW, y, cpCualW, csHdrH, COLORS.cyan);
    txt('¿CUÁL?', cpX + cpLabelW, y, cpCualW, csHdrH, { size: 4.5, bold: true });
    box(cpX + cpLabelW + cpCualW, y, cpCantW, csHdrH, COLORS.cyan);
    txt('CANTIDAD', cpX + cpLabelW + cpCualW, y, cpCantW, csHdrH, { size: 4.4, bold: true });
    y += csHdrH;

    const subDefs: Array<[string, FormEo2025SubstanceRow]> = [
      ['TABACO', p.tabaco],
      ['ALCOHOL', p.alcohol],
      [p.otrasSustancias.cual ? `OTRAS: ${p.otrasSustancias.cual}` : 'OTRAS. ¿Cuál?', p.otrasSustancias],
    ];
    subDefs.forEach(([lbl, s], rIdx) => {
      box(L, y, csCols[0], subRowH, COLORS.white);
      txt(lbl, L, y, csCols[0], subRowH, { size: 5.0, align: 'left', padX: 3, wrap: false });
      box(L + csCols[0], y, csCols[1], subRowH, COLORS.white);
      txt(s.tiempoConsumo || '', L + csCols[0], y, csCols[1], subRowH, { size: 4.8 });
      box(L + csCols[0] + csCols[1], y, csCols[2], subRowH, COLORS.white);
      txt(s.exConsumidor ? 'X' : '', L + csCols[0] + csCols[1], y, csCols[2], subRowH, { size: 5.8, bold: true });
      box(L + csCols[0] + csCols[1] + csCols[2], y, csCols[3], subRowH, COLORS.white);
      txt(s.tiempoAbstinencia || '', L + csCols[0] + csCols[1] + csCols[2], y, csCols[3], subRowH, { size: 4.8 });
      box(L + csCols[0] + csCols[1] + csCols[2] + csCols[3], y, csCols[4], subRowH, COLORS.white);
      txt(s.noConsume ? 'X' : '', L + csCols[0] + csCols[1] + csCols[2] + csCols[3], y, csCols[4], subRowH, {
        size: 5.8,
        bold: true,
      });

      // 3 filas individuales bajo ¿CUÁL? / TIEMPO y ¿CUÁL? / CANTIDAD (exacto al PDF oficial)
      box(evX + evLabelW, y, evCualW, subRowH, COLORS.white);
      box(evX + evLabelW + evCualW, y, evTiempoW, subRowH, COLORS.white);
      if (rIdx === 0) {
        txt(p.actividadFisicaCual, evX + evLabelW, y, evCualW, subRowH, { size: 4.5, wrap: false });
        txt(p.actividadFisicaTiempo, evX + evLabelW + evCualW, y, evTiempoW, subRowH, { size: 4.5, wrap: false });
      }
      box(cpX + cpLabelW, y, cpCualW, subRowH, COLORS.white);
      box(cpX + cpLabelW + cpCualW, y, cpCantW, subRowH, COLORS.white);
      if (rIdx === 0) {
        txt(p.medicacionHabitual, cpX + cpLabelW, y, cpCualW, subRowH, { size: 4.3, wrap: false });
        txt(p.medicacionCantidad, cpX + cpLabelW + cpCualW, y, cpCantW, subRowH, { size: 4.4, wrap: false });
      }
      y += subRowH;
    });

    // Observación C (con línea vertical en x=64.9 -> w=39.3, exacto al PDF)
    const obsCH = 16.0;
    const obsCLabelW = 39.3;
    fillRect(L, y, W, obsCH, COLORS.white);
    hLine(L, y, W, thin);
    txt('Observación:', L, y, obsCLabelW, obsCH, {
      size: 5.0,
      bold: true,
      align: 'left',
      valign: 'middle',
      padX: 2.0,
    });
    vLine(L + obsCLabelW, y, obsCH, thin);
    txt(p.antecedentesObs || '', L + obsCLabelW, y, W - obsCLabelW, obsCH, {
      size: 5.2,
      align: 'left',
      valign: 'middle',
      padX: 3.0,
    });
    y += obsCH;
    blockFrame(L, cTop, W, y - cTop);

    // ---- D. ENFERMEDAD O PROBLEMA ACTUAL (y=554.6..591.6 — 2 líneas horizontales exactas al PDF) ----
    const dTop = 554.6;
    y = dTop;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('D. ENFERMEDAD O PROBLEMA ACTUAL', L, y, W, 12.8, {
      size: 7.0,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;
    const dBoxH = 24.2;
    fillRect(L, y, W, dBoxH, COLORS.white);
    hLine(L, y + dBoxH / 2, W, thin);
    txt(p.enfermedadActual, L, y, W, dBoxH, {
      size: 5.8,
      align: 'left',
      valign: 'top',
      padX: 3,
      padY: 2.5,
      lineFactor: 2.0,
    });
    y += dBoxH;
    blockFrame(L, dTop, W, y - dTop);

    // ---- E. CONSTANTES VITALES Y ANTROPOMETRÍA (y=595.6..633.0) ----
    const eTop = 595.6;
    y = eTop;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('E. CONSTANTES VITALES Y ANTROPOMETRÍA', L, y, W, 12.8, {
      size: 7.0,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;

    const eDefs: Array<[string, string, number]> = [
      ['TEMPERATURA (°C)', p.temp, 56],
      ['PRESIÓN ARTERIAL\n(mmHg)', p.pa, 64],
      ['FRECUENCIA CARDIACA\n(lat/min)', p.fc, 64],
      ['FRECUENCIA RESPIRATORIA\n(fr/min)', p.fr, 66],
      ['SATURACIÓN DE\nOXÍGENO (O2%)', p.spo2, 62],
      ['PESO (Kg)', p.peso, 52],
      ['TALLA (cm)', p.talla, 50],
      ['INDICE DE MASA\nCORPORAL (kg/m2)', p.imc, 66],
      ['PERÍMETRO ABDOMINAL\n(cm)', p.cintura, 67],
    ];
    cx = L;
    eDefs.forEach(([lbl, val, cw]) => {
      box(cx, y, cw, 12.6, COLORS.green);
      txt(lbl, cx, y, cw, 12.6, { size: 4.35, bold: true, lineFactor: 1.08 });
      box(cx, y + 12.6, cw, 12.0, COLORS.white);
      txt(val, cx, y + 12.6, cw, 12.0, { size: 6.2, bold: true });
      cx += cw;
    });
    y += 24.6;
    blockFrame(L, eTop, W, y - eTop);

    // ---- F. EXAMEN FÍSICO REGIONAL (y=636.9..809.5) ----
    const fTop = 636.9;
    y = fTop;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('F. EXAMEN FÍSICO REGIONAL', L, y, W, 12.8, {
      size: 7.0,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;

    box(L, y, W, 11.8, COLORS.green);
    txt('REGIONES', L, y, W, 11.8, { size: 5.5, bold: true });
    y += 11.8;

    // Exacto al PDF: 98.2 pt de alto total para las 13 regiones
    const fGridH = 98.2;
    const fRowUnit = fGridH / 8; // 12.275 pt
    // 5 columnas con ancho exacto total 547.0 pt
    const fColsW = [106, 108, 108, 108, 117]; // suma = 547
    const catBarW = 14.5;
    const chkW = 12.5;

    const drawRegionBlock = (
      xStart: number,
      colW: number,
      yStart: number,
      regionH: number,
      reg: PhysicalRegionDef
    ) => {
      box(xStart, yStart, catBarW, regionH, COLORS.cyan);
      drawVerticalText(reg.title, xStart, yStart, catBarW, regionH, {
        size: 4.7,
        minSize: 3.1,
        padY: 1.8,
        padX: 1.4,
      });
      const ih = regionH / reg.items.length;
      const lblW = colW - catBarW - chkW;
      reg.items.forEach((it, idx) => {
        const iy = yStart + idx * ih;
        box(xStart + catBarW, iy, lblW, ih, COLORS.cyan);
        txt(it.label, xStart + catBarW, iy, lblW, ih, {
          size: 4.9,
          align: 'left',
          padX: 2.2,
          wrap: false,
        });
        box(xStart + catBarW + lblW, iy, chkW, ih, COLORS.white);
        if (p.examenFisicoMarks[it.key]) {
          txt('X', xStart + catBarW + lblW, iy, chkW, ih, {
            size: 6.2,
            bold: true,
            color: COLORS.red,
          });
        }
      });
    };

    let fx = L;
    // Col 1: 1. Piel (3), 2. Ojos (5)
    drawRegionBlock(fx, fColsW[0], y, 3 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[0]);
    drawRegionBlock(fx, fColsW[0], y + 3 * fRowUnit, 5 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[1]);
    fx += fColsW[0];

    // Col 2: 3. Oído (3), 4. Oro faringe (5)
    drawRegionBlock(fx, fColsW[1], y, 3 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[2]);
    drawRegionBlock(fx, fColsW[1], y + 3 * fRowUnit, 5 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[3]);
    fx += fColsW[1];

    // Col 3: 5. Nariz (4), 6. Cuello (2), 7. Tórax (2)
    drawRegionBlock(fx, fColsW[2], y, 4 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[4]);
    drawRegionBlock(fx, fColsW[2], y + 4 * fRowUnit, 2 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[5]);
    drawRegionBlock(fx, fColsW[2], y + 6 * fRowUnit, 2 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[6]);
    fx += fColsW[2];

    // Col 4: 8. Tórax (3), 9. Abdomen (2), 10. Columna (3)
    drawRegionBlock(fx, fColsW[3], y, 3 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[7]);
    drawRegionBlock(fx, fColsW[3], y + 3 * fRowUnit, 2 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[8]);
    drawRegionBlock(fx, fColsW[3], y + 5 * fRowUnit, 3 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[9]);
    fx += fColsW[3];

    // Col 5: 11. Pelvis (2.0), 12. Extremidades (2.8), 13. Neurológico (3.2)
    drawRegionBlock(fx, fColsW[4], y, 2 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[10]);
    drawRegionBlock(fx, fColsW[4], y + 2 * fRowUnit, 2.8 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[11]);
    drawRegionBlock(fx, fColsW[4], y + 4.8 * fRowUnit, 3.2 * fRowUnit, FORM_EO_PHYSICAL_REGIONS[12]);

    y += fGridH;

    box(L, y, W, 10.0, COLORS.white);
    txt(
      'SI EXISTE EVIDENCIA DE PATOLOGÍA MARCAR CON "X" Y DESCRIBIR EN LA SIGUIENTE SECCIÓN COLOCANDO EL NUMERAL',
      L,
      y,
      W,
      10.0,
      { size: 4.5, align: 'left', padX: 3 }
    );
    y += 10.0;

    box(L, y, W, 27.5, COLORS.white);
    txt(p.examenFisicoDesc, L, y, W, 27.5, {
      size: 5.5,
      align: 'left',
      valign: 'top',
      padX: 3,
      padY: 2.5,
    });
    y += 27.5;

    box(L, y, W, 12.0, COLORS.white);
    txt(p.examenFisicoObs ? `Observación: ${p.examenFisicoObs}` : 'Observación:', L, y, W, 12.0, {
      size: 5.2,
      align: 'left',
      padX: 3,
    });
    y += 12.0;
    blockFrame(L, fTop, W, y - fTop);

    drawFooter(1, L, W);
  }

  // =========================================================================
  // PÁGINA 2 / 3 — SECCIÓN G (FACTORES DE RIESGO DEL TRABAJO ACTUAL)
  // =========================================================================
  doc.addPage('a4', 'portrait');
  {
    const L = 24.2;
    const W = 544.8;
    const gCols = [58.0, 45.6, 125.4, 45.1, 45.1, 45.1, 45.1, 45.1, 45.1, 45.2];
    const gx: number[] = [L];
    for (let i = 0; i < gCols.length; i++) gx.push(gx[i] + gCols[i]);

    const gTop = 24.9;
    let y = gTop;
    box(L, y, W, 11.5, COLORS.secBar, med);
    txt('G. FACTORES DE RIESGO DEL TRABAJO ACTUAL', L, y, W, 11.5, {
      size: 6.8,
      bold: true,
    });
    y += 11.5;

    box(gx[0], y, gx[3] - gx[0], 15.6, COLORS.secBar, med);
    txt('PUESTO DE TRABAJO', gx[0], y, gx[3] - gx[0], 15.6, { size: 6.4, bold: true });
    box(gx[3], y, gx[10] - gx[3], 15.6, COLORS.white, med);
    txt(p.puesto.toUpperCase() || '', gx[3], y, gx[10] - gx[3], 15.6, {
      size: 6.6,
      bold: true,
      wrap: false,
    });
    y += 15.6;

    box(gx[0], y, gx[3] - gx[0], 15.9, COLORS.green, med);
    txt('ACTIVIDADES IMPORTANTES DENTRO DE LA JORNADA LABORAL', gx[0], y, gx[3] - gx[0], 15.9, {
      size: 5.2,
      bold: true,
    });
    for (let i = 0; i < 7; i++) {
      box(gx[3 + i], y, gCols[3 + i], 15.9, COLORS.green, med);
      txt(String(i + 1), gx[3 + i], y, gCols[3 + i], 15.9, { size: 6.2, bold: true });
    }
    y += 15.9;

    const rH = 10.9;
    FORM_EO_RISK_GROUPS.forEach((group, groupIdx) => {
      const gStartY = y;
      const gHeight = group.items.length * rH;
      const isSeguridad = group.category === 'DE SEGURIDAD';

      box(gx[0], gStartY, gCols[0], gHeight, COLORS.green);
      txt(group.category, gx[0], gStartY, gCols[0], gHeight, { size: 5.5, bold: true });

      if (isSeguridad) {
        let idx = 0;
        while (idx < group.items.length) {
          const sub = group.items[idx].sub || '';
          let end = idx + 1;
          while (end < group.items.length && (group.items[end].sub || '') === sub) end++;
          const sh = (end - idx) * rH;
          const sy = gStartY + idx * rH;
          box(gx[1], sy, gCols[1], sh, COLORS.green);
          if (sub === 'MECÁNICOS') {
            drawVerticalText(sub, gx[1], sy, gCols[1], sh, {
              size: 5.4,
              minSize: 3.8,
              bold: true,
              padY: 3,
              padX: 2,
            });
          } else {
            txt(sub, gx[1], sy, gCols[1], sh, { size: 5.2, bold: true });
          }
          idx = end;
        }
      }

      group.items.forEach((item, itemIdx) => {
        const labelX = isSeguridad ? gx[2] : gx[1];
        const labelW = isSeguridad ? gCols[2] : gCols[1] + gCols[2];
        box(labelX, y, labelW, rH, COLORS.green);
        txt(item.label, labelX, y, labelW, rH, { size: 5.2, align: 'center', wrap: false });
        for (let c = 0; c < 7; c++) {
          box(gx[3 + c], y, gCols[3 + c], rH, COLORS.white);
          if (p.factoresRiesgo[formEoRiskKey(groupIdx, itemIdx, c + 1)]) {
            txt('X', gx[3 + c], y, gCols[3 + c], rH, { size: 6.4, bold: true });
          }
        }
        y += rH;
      });
    });

    const pmH = 13.3;
    const pmTotalH = FORM_EO_PREVENTIVE_MEASURES.length * pmH;
    box(gx[0], y, gx[3] - gx[0], pmTotalH, COLORS.green, med);
    txt('MEDIDAS PREVENTIVAS', gx[0], y, gx[3] - gx[0], pmTotalH, { size: 5.8, bold: true });
    FORM_EO_PREVENTIVE_MEASURES.forEach((measure, idx) => {
      box(gx[3], y + idx * pmH, gx[10] - gx[3], pmH, COLORS.white);
      txt(measure, gx[3], y + idx * pmH, gx[10] - gx[3], pmH, { size: 5.6 });
    });
    y += pmTotalH;
    blockFrame(L, gTop, W, y - gTop);

    drawFooter(2, L, W);
  }

  // =========================================================================
  // PÁGINA 3 / 3 — SECCIONES H–P
  // =========================================================================
  doc.addPage('a4', 'portrait');
  {
    const L = 28.6;
    const W = 540.9;
    let y = 20.8;

    // ---- H. ACTIVIDAD LABORAL ----
    const hTop = y;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('H. ACTIVIDAD LABORAL/ INCIDENTES/ACCIDENTES / ENFERMEDADES OCUPACIONALES', L, y, W, 12.8, {
      size: 6.7,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;
    box(L, y, W, 10.2, COLORS.green);
    txt('ANTECEDENTES DE EMPLEOS ANTERIORES Y/O TRABAJO ACTUAL', L, y, W, 10.2, {
      size: 5.2,
      bold: true,
      align: 'left',
      padX: 3,
    });
    y += 10.2;

    const hCols = [68, 128, 22, 22, 22, 24, 24, 26, 22, 22, 42, 62, 56.9];
    const hx: number[] = [L];
    for (let i = 0; i < hCols.length; i++) hx.push(hx[i] + hCols[i]);

    const hhTop = 14.0;
    const hhSub = 30.0;
    box(hx[0], y, hCols[0], hhTop + hhSub, COLORS.green);
    txt('CENTRO DE TRABAJO', hx[0], y, hCols[0], hhTop + hhSub, { size: 4.8, bold: true });
    box(hx[1], y, hCols[1], hhTop + hhSub, COLORS.green);
    txt('ACTIVIDADES QUE DESEMPEÑABA', hx[1], y, hCols[1], hhTop + hhSub, { size: 4.8, bold: true });
    box(hx[2], y, hx[5] - hx[2], hhTop, COLORS.green);
    txt('TRABAJO', hx[2], y, hx[5] - hx[2], hhTop, { size: 4.7, bold: true });
    ['ANTERIOR', 'ACTUAL', 'TIEMPO DE\nTRABAJO'].forEach((lbl, i) => {
      box(hx[2 + i], y + hhTop, hCols[2 + i], hhSub, COLORS.green);
      drawVerticalText(lbl, hx[2 + i], y + hhTop, hCols[2 + i], hhSub, {
        size: 4.2,
        minSize: 3.0,
        padY: 1.8,
        padX: 1.0,
      });
    });
    box(hx[5], y, hx[8] - hx[5], hhTop, COLORS.green);
    txt('De los Accidentes de Trabajo y las\nEnfermedades Profesionales', hx[5], y, hx[8] - hx[5], hhTop, {
      size: 3.9,
      bold: true,
    });
    ['INCIDENTE', 'ACCIDENTE', 'ENFERMEDAD\nPROFESIONAL'].forEach((lbl, i) => {
      box(hx[5 + i], y + hhTop, hCols[5 + i], hhSub, COLORS.green);
      drawVerticalText(lbl, hx[5 + i], y + hhTop, hCols[5 + i], hhSub, {
        size: 4.2,
        minSize: 3.0,
        padY: 1.8,
        padX: 1.0,
      });
    });
    box(hx[8], y, hx[13] - hx[8], hhTop, COLORS.green);
    txt('CALIFICADO POR INSTITUTO ECUATORIANO DE SEGURIDAD SOCIAL', hx[8], y, hx[13] - hx[8], hhTop, {
      size: 4.1,
      bold: true,
    });
    ['SI', 'NO', 'FECHA\naaaa/mm/dd', 'ESPECIFICAR', 'Observaciones'].forEach((lbl, i) => {
      box(hx[8 + i], y + hhTop, hCols[8 + i], hhSub, COLORS.green);
      txt(lbl, hx[8 + i], y + hhTop, hCols[8 + i], hhSub, { size: 4.4, bold: true });
    });
    y += hhTop + hhSub;

    for (let r = 0; r < 5; r++) {
      const row = p.actividadLaboral[r];
      hCols.forEach((cw, ci) => box(hx[ci], y, cw, 11.4, COLORS.white));
      if (row) {
        txt(row.centro || '', hx[0], y, hCols[0], 11.4, { size: 4.8, align: 'left', wrap: false });
        txt(row.actividades || '', hx[1], y, hCols[1], 11.4, { size: 4.8, align: 'left', wrap: false });
        txt(row.anterior ? 'X' : '', hx[2], y, hCols[2], 11.4, { size: 5.8, bold: true });
        txt(row.actual ? 'X' : '', hx[3], y, hCols[3], 11.4, { size: 5.8, bold: true });
        txt(row.tiempoTrabajo || '', hx[4], y, hCols[4], 11.4, { size: 4.6 });
        txt(row.incidente ? 'X' : '', hx[5], y, hCols[5], 11.4, { size: 5.8, bold: true });
        txt(row.accidente ? 'X' : '', hx[6], y, hCols[6], 11.4, { size: 5.8, bold: true });
        txt(row.enfermedadProf ? 'X' : '', hx[7], y, hCols[7], 11.4, { size: 5.8, bold: true });
        txt(row.calificadoSi ? 'X' : '', hx[8], y, hCols[8], 11.4, { size: 5.8, bold: true });
        txt(row.calificadoNo ? 'X' : '', hx[9], y, hCols[9], 11.4, { size: 5.8, bold: true });
        txt(formatYMD(row.fecha), hx[10], y, hCols[10], 11.4, { size: 4.6 });
        txt(row.especificar || '', hx[11], y, hCols[11], 11.4, { size: 4.6, align: 'left', wrap: false });
        txt(row.observaciones || '', hx[12], y, hCols[12], 11.4, { size: 4.6, align: 'left', wrap: false });
      }
      y += 11.4;
    }
    blockFrame(L, hTop, W, y - hTop);
    y += 5.5;

    // ---- I. ACTIVIDADES EXTRA LABORALES ----
    const iTop = y;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('I. ACTIVIDADES EXTRA LABORALES', L, y, W, 12.8, {
      size: 6.8,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;
    const iW1 = 472.7;
    const iW2 = W - iW1;
    box(L, y, iW1, 12.8, COLORS.green);
    txt('TIPO DE ACTIVIDAD', L, y, iW1, 12.8, { size: 5.2, bold: true });
    box(L + iW1, y, iW2, 12.8, COLORS.green);
    txt('( FECHA ) aaaa/mm/dd', L + iW1, y, iW2, 12.8, { size: 4.8, bold: true });
    y += 12.8;
    for (let r = 0; r < 2; r++) {
      const ex = p.actividadesExtra[r];
      box(L, y, iW1, 12.6, COLORS.white);
      box(L + iW1, y, iW2, 12.6, COLORS.white);
      if (ex) {
        txt(ex.tipo || '', L, y, iW1, 12.6, { size: 5.2, align: 'left', padX: 3 });
        txt(formatYMD(ex.fecha), L + iW1, y, iW2, 12.6, { size: 5.0 });
      }
      y += 12.6;
    }
    blockFrame(L, iTop, W, y - iTop);
    y += 5.0;

    // ---- J. RESULTADOS DE EXÁMENES ----
    const jTop = y;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt(
      'J. RESULTADOS DE EXÁMENES GENERALES Y ESPECÍFICOS DE ACUERDO AL RIESGO Y PUESTO DE TRABAJO (IMAGEN, LABORATORIO Y OTROS)',
      L,
      y,
      W,
      12.8,
      { size: 5.9, bold: true, align: 'left', padX: 4 }
    );
    y += 12.8;
    const jC1 = 138;
    const jC2 = 76;
    const jC3 = W - jC1 - jC2;
    box(L, y, jC1, 13.8, COLORS.green);
    txt('NOMBRE DEL EXAMEN', L, y, jC1, 13.8, { size: 5.2, bold: true });
    box(L + jC1, y, jC2, 13.8, COLORS.green);
    txt('FECHA aaaa/mm/dd', L + jC1, y, jC2, 13.8, { size: 5.0, bold: true });
    box(L + jC1 + jC2, y, jC3, 13.8, COLORS.green);
    txt('RESULTADOS', L + jC1 + jC2, y, jC3, 13.8, { size: 5.2, bold: true });
    y += 13.8;

    const jRowCount = Math.max(10, p.examenes.length);
    const jRowH = jRowCount === 10 ? 11.4 : Math.max(8.2, 114 / jRowCount);
    for (let r = 0; r < jRowCount; r++) {
      const ex = p.examenes[r];
      box(L, y, jC1, jRowH, COLORS.white);
      box(L + jC1, y, jC2, jRowH, COLORS.white);
      box(L + jC1 + jC2, y, jC3, jRowH, COLORS.white);
      if (ex) {
        txt(ex.nombre, L, y, jC1, jRowH, { size: 5.1, align: 'left', padX: 3, wrap: false });
        txt(ex.fecha, L + jC1, y, jC2, jRowH, { size: 5.1 });
        txt(ex.resultado, L + jC1 + jC2, y, jC3, jRowH, {
          size: 5.0,
          align: 'left',
          padX: 3,
          wrap: false,
        });
      }
      y += jRowH;
    }
    box(L, y, W, 14.0, COLORS.white);
    txt(p.examenesObs ? `OBSERVACIONES: ${p.examenesObs}` : 'OBSERVACIONES:', L, y, W, 14.0, {
      size: 5.2,
      bold: true,
      align: 'left',
      padX: 3,
      wrap: false,
    });
    y += 14.0;
    blockFrame(L, jTop, W, y - jTop);
    y += 5.0;

    // ---- K. DIAGNÓSTICO ----
    const kTop = y;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('K. DIAGNÓSTICO', L, y, W - 135, 12.8, {
      size: 6.8,
      bold: true,
      align: 'left',
      padX: 4,
    });
    txt('PRE: PRESUNTIVO  DEF: DEFINITIVO', L + W - 138, y, 134, 12.8, {
      size: 4.8,
      bold: true,
      align: 'right',
    });
    y += 12.8;

    const kC1 = 62;
    const kC3 = 26;
    const kC4 = 26;
    const kC2 = W - kC1 - kC3 - kC4;
    box(L, y, kC1, 10.6, COLORS.green);
    txt('CIE-10', L, y, kC1, 10.6, { size: 5.1, bold: true });
    box(L + kC1, y, kC2, 10.6, COLORS.green);
    txt('DESCRIPCIÓN', L + kC1, y, kC2, 10.6, { size: 5.1, bold: true });
    box(L + kC1 + kC2, y, kC3, 10.6, COLORS.green);
    txt('PRE', L + kC1 + kC2, y, kC3, 10.6, { size: 5.0, bold: true });
    box(L + kC1 + kC2 + kC3, y, kC4, 10.6, COLORS.green);
    txt('DEF', L + kC1 + kC2 + kC3, y, kC4, 10.6, { size: 5.0, bold: true });
    y += 10.6;

    for (let r = 0; r < 7; r++) {
      const dx = p.diagnosticos[r];
      const kh = 12.2;
      box(L, y, kC1, kh, COLORS.white);
      txt(dx?.cie ? `${r + 1}. ${dx.cie}` : `${r + 1}`, L, y, kC1, kh, {
        size: 5.4,
        align: 'left',
        padX: 3,
      });
      box(L + kC1, y, kC2, kh, COLORS.white);
      if (dx?.desc) {
        txt(dx.desc, L + kC1, y, kC2, kh, { size: 5.4, align: 'left', padX: 3, wrap: false });
      }
      box(L + kC1 + kC2, y, kC3, kh, COLORS.white);
      txt(dx?.pre ? 'X' : '', L + kC1 + kC2, y, kC3, kh, {
        size: 6.4,
        bold: true,
        color: COLORS.red,
      });
      box(L + kC1 + kC2 + kC3, y, kC4, kh, COLORS.white);
      txt(dx?.def ? 'X' : '', L + kC1 + kC2 + kC3, y, kC4, kh, {
        size: 6.4,
        bold: true,
        color: COLORS.red,
      });
      y += kh;
    }
    blockFrame(L, kTop, W, y - kTop);
    y += 5.0;

    // ---- L. APTITUD MÉDICA ----
    const lTop = y;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('L. APTITUD MÉDICA PARA EL TRABAJO', L, y, W, 12.8, {
      size: 6.8,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;
    const aptItems: Array<[string, EoResolvedPayload['aptitud']]> = [
      ['APTO', 'APTO'],
      ['APTO EN OBSERVACIÓN', 'OBSERVACION'],
      ['APTO CON LIMITACIONES', 'LIMITACIONES'],
      ['NO APTO', 'NO_APTO'],
    ];
    const aptW = W / 4;
    let cx = L;
    aptItems.forEach(([lbl, key]) => {
      box(cx, y, aptW - 22, 13.8, COLORS.green);
      txt(lbl, cx, y, aptW - 22, 13.8, { size: 5.2, bold: true });
      box(cx + aptW - 22, y, 22, 13.8, COLORS.white);
      txt(p.aptitud === key ? 'X' : '', cx + aptW - 22, y, 22, 13.8, { size: 6.8, bold: true });
      cx += aptW;
    });
    y += 13.8;
    // Dos filas con líneas divisorias, luego OBSERVACIONES: y una fila adicional abajo (exacto al PDF oficial)
    box(L, y, W, 12.0, COLORS.white, thin);
    box(L, y + 12.0, W, 12.0, COLORS.white, thin);
    box(L, y + 24.0, W, 12.0, COLORS.white, thin);
    txt(
      p.aptitudObs ? `OBSERVACIONES: ${p.aptitudObs}` : 'OBSERVACIONES:',
      L,
      y + 24.0,
      W,
      12.0,
      { size: 5.2, bold: true, align: 'left', padX: 3, wrap: false }
    );
    box(L, y + 36.0, W, 12.0, COLORS.white, thin);
    y += 48.0;
    blockFrame(L, lTop, W, y - lTop);
    y += 4.0;

    // ---- M. RECOMENDACIONES Y/O TRATAMIENTO ----
    const mTop = y;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('M. RECOMENDACIONES Y/O TRATAMIENTO', L, y, W, 12.8, {
      size: 6.8,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;
    box(L, y, W, 56.0, COLORS.white, thin);
    for (let r = 1; r <= 3; r++) {
      doc.setDrawColor(100, 100, 100);
      doc.setLineWidth(0.45);
      doc.line(L, y + r * 14, L + W, y + r * 14);
    }
    if (p.recomendaciones) {
      txt(p.recomendaciones, L, y, W, 56.0, {
        size: 5.8,
        align: 'left',
        valign: 'top',
        padX: 4,
        padY: 3.5,
      });
    }
    y += 56.0;
    blockFrame(L, mTop, W, y - mTop);
    y += 4.0;

    // ---- N. RETIRO (evaluación) ----
    const nTop = y;
    box(L, y, W, 12.8, COLORS.secBar, med);
    txt('N. RETIRO (evaluación)', L, y, W, 12.8, {
      size: 6.8,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;
    const nDefs: Array<[string, 'SI' | 'NO' | 'NA' | '']> = [
      ['SE REALIZA LA EVALUACIÓN', p.retiroRealiza],
      ['LA CONDICIÓN DE SALUD ESTA RELACIONADA CON EL TRABAJO', p.retiroRelacionada],
    ];
    nDefs.forEach(([lbl, val]) => {
      box(L, y, 224, 13.0, COLORS.green);
      txt(lbl, L, y, 224, 13.0, { size: 5.0, bold: true, align: 'left', padX: 3 });
      box(L + 224, y, 82, 13.0, COLORS.green);
      txt('SI', L + 224, y, 82, 13.0, { size: 5.2, align: 'left', padX: 4 });
      box(L + 306, y, 26, 13.0, COLORS.white);
      txt(val === 'SI' ? 'X' : val === 'NA' ? 'N/A' : '', L + 306, y, 26, 13.0, { size: 5.0, bold: val === 'SI' });
      box(L + 332, y, 120, 13.0, COLORS.green);
      txt('NO', L + 332, y, 120, 13.0, { size: 5.2, align: 'left', padX: 4 });
      box(L + 452, y, W - 452, 13.0, COLORS.white);
      txt(val === 'NO' ? 'X' : val === 'NA' ? 'N/A' : '', L + 452, y, W - 452, 13.0, { size: 5.0, bold: val === 'NO' });
      y += 13.0;
    });
    box(L, y, W, 13.0, COLORS.white);
    txt(`Observación: ${p.retiroObs || ''}`, L, y, W, 13.0, {
      size: 5.2,
      align: 'left',
      padX: 3,
      wrap: false,
    });
    y += 13.0;
    box(L, y, W, 36.0, COLORS.white, thin);
    for (let r = 1; r <= 2; r++) {
      doc.setDrawColor(100, 100, 100);
      doc.setLineWidth(0.45);
      doc.line(L, y + r * 12.0, L + W, y + r * 12.0);
    }
    y += 36.0;
    blockFrame(L, nTop, W, y - nTop);
    y += 5.0;

    // ---- O. DATOS DEL PROFESIONAL | P. FIRMA DEL TRABAJADOR ----
    const oTop = y;
    const oW = 417.5;
    const gap = 7.4;
    const pX = L + oW + gap;
    const pW = W - oW - gap;

    box(L, y, oW, 12.8, COLORS.secBar, med);
    txt('O. DATOS DEL PROFESIONAL', L, y, oW, 12.8, {
      size: 6.4,
      bold: true,
      align: 'left',
      padX: 4,
    });
    box(pX, y, pW, 12.8, COLORS.secBar, med);
    txt('P. FIRMA DEL TRABAJADOR', pX, y, pW, 12.8, {
      size: 6.4,
      bold: true,
      align: 'left',
      padX: 4,
    });
    y += 12.8;

    const oCols = [86, 108, 36, 46, 52, 89.5];
    let ox = L;
    box(ox, y, oCols[0], 30.0, COLORS.green);
    txt('NOMBRES Y APELLIDOS DEL PROFESIONAL', ox, y, oCols[0], 30.0, { size: 5.0, bold: true });
    ox += oCols[0];
    box(ox, y, oCols[1], 30.0, COLORS.white);
    txt(p.medicoNombre, ox, y, oCols[1], 30.0, { size: 5.8 });
    ox += oCols[1];
    box(ox, y, oCols[2], 30.0, COLORS.green);
    txt('CÓDIGO MÉDICO', ox, y, oCols[2], 30.0, { size: 4.9, bold: true });
    ox += oCols[2];
    box(ox, y, oCols[3], 30.0, COLORS.white);
    txt(p.medicoCodigo, ox, y, oCols[3], 30.0, { size: 5.8 });
    ox += oCols[3];
    box(ox, y, oCols[4], 30.0, COLORS.green);
    txt('FIRMA Y SELLO', ox, y, oCols[4], 30.0, { size: 4.9, bold: true });
    ox += oCols[4];
    box(ox, y, oCols[5], 30.0, COLORS.white);
    if (p.sigDoctor) {
      try {
        doc.addImage(p.sigDoctor, 'PNG', ox + 4, y + 3, oCols[5] - 8, 24);
      } catch {
        // ignore invalid sig
      }
    }
    box(pX, y, pW, 30.0, COLORS.white);
    y += 30.0;
    blockFrame(L, oTop, oW, y - oTop);
    blockFrame(pX, oTop, pW, y - oTop);

    drawFooter(3, L, W);
  }

  const filename = buildOutputFilename(worker, 'pdf', opts);
  const blob = doc.output('blob');
  return { blob, filename };
}

// =============================================================================
// GENERADOR EXCEL EXACTO — UN SOLO ARCHIVO .XLSX CON 3 HOJAS A4 (PÁG 1, 2, 3)
// =============================================================================

export async function generateFormEo2025Excel(
  worker: WorkerProfile,
  data: ClinicalHistoryExportData,
  opts?: FormEo2025FilenameOptions
): Promise<void> {
  const { blob, filename } = await generateFormEo2025ExcelBlob(worker, data, opts);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function generateFormEo2025ExcelBlob(
  worker: WorkerProfile,
  data: ClinicalHistoryExportData,
  opts?: FormEo2025FilenameOptions
): Promise<{ blob: Blob; filename: string }> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const wb = new ExcelJS.Workbook();
  const basePayload = buildResolvedPayload(worker, data);
  wb.creator = basePayload.empresa;
  wb.created = new Date();

  const yearEntries: Array<{ year: string; eoData: WorkerProfile['formEo2025'] }> = [];
  const seenYears = new Set<string>();
  const savedYears = getWorkerFormEoYears(worker);
  if (savedYears.length > 0) {
    savedYears.forEach((yr) => {
      const rec = getWorkerFormEoForYear(worker, yr);
      if (rec) {
        yearEntries.push({ year: yr, eoData: rec });
        seenYears.add(yr);
      }
    });
  }
  if (worker.formEo2025) {
    const activeYr = getFormEoYear(worker.formEo2025);
    if (!seenYears.has(activeYr)) {
      yearEntries.unshift({ year: activeYr, eoData: worker.formEo2025 });
    }
  }
  if (yearEntries.length === 0) {
    yearEntries.push({ year: String(new Date().getFullYear()), eoData: worker.formEo2025 });
  }

  const thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const med = { style: 'medium' as const, color: { argb: 'FF000000' } };
  const fontName = 'Arial';

  const makeFill = (hex: string) => ({
    type: 'pattern' as const,
    pattern: 'solid' as const,
    fgColor: { argb: hexToArgb(hex) },
  });

  const makeSheet = (name: string, colWidthsPt: number[], pageNum: number) => {
    const ws = wb.addWorksheet(name, {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        horizontalCentered: true,
        margins: { left: 0.25, right: 0.25, top: 0.25, bottom: 0.35, header: 0.1, footer: 0.15 },
      },
      headerFooter: {
        oddFooter: `&L&"Arial,Bold"&7SNS-MSP / Form. E.O / 2025&R&"Arial,Bold"&7EVALUACIÓN OCUPACIONAL  ${pageNum}/3`,
      },
    });
    ws.columns = colWidthsPt.map((pt) => ({ width: ptToExcelColWidth(pt) }));
    return ws;
  };

  const paintBox = (
    ws: import('exceljs').Worksheet,
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    opts: {
      value?: string | number;
      fill?: string;
      size?: number;
      bold?: boolean;
      align?: 'left' | 'center' | 'right';
      valign?: 'top' | 'middle' | 'bottom';
      color?: string;
      border?: typeof thin | typeof med;
      borders?: {
        top?: typeof thin | typeof med | null;
        bottom?: typeof thin | typeof med | null;
        left?: typeof thin | typeof med | null;
        right?: typeof thin | typeof med | null;
      };
      wrap?: boolean;
      rotation?: number;
    }
  ) => {
    if (r1 !== r2 || c1 !== c2) {
      ws.mergeCells(r1, c1, r2, c2);
    }
    const cell = ws.getCell(r1, c1);
    if (opts.value !== undefined) cell.value = opts.value;
    cell.font = {
      name: fontName,
      size: opts.size ?? 6.5,
      bold: Boolean(opts.bold),
      color: { argb: hexToArgb(opts.color || COLORS.black) },
    };
    cell.alignment = {
      horizontal: opts.align ?? 'center',
      vertical: opts.valign ?? 'middle',
      wrapText: opts.wrap ?? true,
      textRotation: opts.rotation,
    };
    const bs = opts.border ?? thin;
    const topSide = opts.borders ? opts.borders.top ?? undefined : bs;
    const bottomSide = opts.borders ? opts.borders.bottom ?? undefined : bs;
    const leftSide = opts.borders ? opts.borders.left ?? undefined : bs;
    const rightSide = opts.borders ? opts.borders.right ?? undefined : bs;
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cur = ws.getCell(r, c);
        if (opts.fill) cur.fill = makeFill(opts.fill);
        cur.border = {
          top: r === r1 ? topSide : undefined,
          bottom: r === r2 ? bottomSide : undefined,
          left: c === c1 ? leftSide : undefined,
          right: c === c2 ? rightSide : undefined,
        };
      }
    }
  };

  for (const { year: yrLabel, eoData } of yearEntries) {
    const p = buildResolvedPayload(
      { ...worker, formEo2025: eoData },
      data
    );

  // ==================== HOJA 1: PÁG 1 (SECCIONES A–F) ====================
  {
    const cols1 = [30.76, 30.76, 30.76, 30.76, 30.76, 38.5, 38.5, 28.2, 28.2, 28.3, 21.5, 21.5, 35.2, 35.2, 35.2, 27.6, 27.6, 27.7]; // suma = 547.0 pt exactos!
    const ws = makeSheet(`${yrLabel} Pág 1 (A-F)`.slice(0, 31), cols1, 1);

    let r = 1;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 18, { value: 'FORMULARIO DE EVALUACIÓN MÉDICA OCUPACIONAL', fill: COLORS.secBar, size: 8.2, bold: true, border: med });
    r++;
    ws.getRow(r).height = 4;
    r++;

    // A
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 18, { value: 'A. DATOS DEL ESTABLECIMIENTO - DATOS DEL USUARIO', fill: COLORS.secBar, size: 7.4, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 15.5;
    ws.getRow(r + 1).height = 13;
    ([
      [1, 4, 'INSTITUCIÓN DEL SISTEMA', p.empresa],
      [5, 7, 'RUC', p.ruc],
      [8, 9, 'CIIU', p.ciiu],
      [10, 14, 'ESTABLECIMIENTO /CENTRO DE TRABAJO', p.establecimiento],
      [15, 16, 'NÚMERO DE HISTORIA CLÍNICA', p.hc],
      [17, 18, 'NÚMERO DE ARCHIVO', p.archivo],
    ] as Array<[number, number, string, string]>).forEach(([c1, c2, h, v]) => {
      paintBox(ws, r, c1, r, c2, { value: h, fill: COLORS.green, size: 5.5, bold: true });
      paintBox(ws, r + 1, c1, r + 1, c2, { value: v, fill: COLORS.white, size: 6.8, bold: true });
    });
    r += 2;
    ws.getRow(r).height = 10.5;
    ws.getRow(r + 1).height = 13;
    ([
      [1, 4, 'PRIMER APELLIDO', p.pApellido],
      [5, 9, 'SEGUNDO APELLIDO', p.sApellido],
      [10, 14, 'PRIMER NOMBRE', p.pNombre],
      [15, 18, 'SEGUNDO NOMBRE', p.sNombre],
    ] as Array<[number, number, string, string]>).forEach(([c1, c2, h, v]) => {
      paintBox(ws, r, c1, r, c2, { value: h, fill: COLORS.green, size: 5.5, bold: true });
      paintBox(ws, r + 1, c1, r + 1, c2, { value: v, fill: COLORS.white, size: 6.8, bold: true });
    });
    r += 2;
    ws.getRow(r).height = 10.5;
    ws.getRow(r + 1).height = 19;
    ws.getRow(r + 2).height = 12;
    paintBox(ws, r, 1, r, 5, { value: 'ATENCIÓN PRIORITARIA', fill: COLORS.green, size: 5.4, bold: true });
    [
      ['Embarazada', p.priEmbarazada],
      ['Persona con Discapacidad', p.priDiscapacidad],
      ['E. Catastrófica', p.priCatastrofica],
      ['Lactancia', p.priLactancia],
      ['Adulto Mayor', p.priAdultoMayor],
    ].forEach(([lb, fl], i) => {
      paintBox(ws, r + 1, 1 + i, r + 1, 1 + i, { value: lb as string, fill: COLORS.green, size: 4.6 });
      paintBox(ws, r + 2, 1 + i, r + 2, 1 + i, { value: fl ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true });
    });
    paintBox(ws, r, 6, r, 7, { value: 'SEXO', fill: COLORS.green, size: 5.4, bold: true });
    paintBox(ws, r + 1, 6, r + 1, 6, { value: 'Hombre', fill: COLORS.green, size: 5.2 });
    paintBox(ws, r + 1, 7, r + 1, 7, { value: 'Mujer', fill: COLORS.green, size: 5.2 });
    paintBox(ws, r + 2, 6, r + 2, 6, { value: p.sexo === 'M' ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true });
    paintBox(ws, r + 2, 7, r + 2, 7, { value: p.sexo === 'F' ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true });
    paintBox(ws, r, 8, r + 1, 10, { value: 'FECHA DE NACIMIENTO', fill: COLORS.green, size: 5.4, bold: true });
    paintBox(ws, r + 2, 8, r + 2, 10, { value: p.fechaNac, fill: COLORS.white, size: 6.6, bold: true });
    paintBox(ws, r, 11, r + 1, 12, { value: 'EDAD', fill: COLORS.green, size: 5.4, bold: true });
    paintBox(ws, r + 2, 11, r + 2, 12, { value: p.edad, fill: COLORS.white, size: 6.6, bold: true });
    paintBox(ws, r, 13, r + 1, 15, { value: 'GRUPO SANGUÍNEO', fill: COLORS.green, size: 5.4, bold: true });
    paintBox(ws, r + 2, 13, r + 2, 15, { value: p.sangre, fill: COLORS.white, size: 6.6, bold: true });
    paintBox(ws, r, 16, r + 1, 18, { value: 'LATERALIDAD', fill: COLORS.green, size: 5.4, bold: true });
    paintBox(ws, r + 2, 16, r + 2, 18, { value: p.lateralidad, fill: COLORS.white, size: 6.6, bold: true });
    r += 3;
    ws.getRow(r).height = 4.5;
    r++;

    // B (formato exacto del PDF oficial)
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 18, { value: 'B. MOTIVO DE CONSULTA', fill: COLORS.secBar, size: 7.4, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 3, {
      value: 'Puesto de Trabajo CIUO',
      fill: COLORS.green,
      size: 5.2,
      bold: true,
      align: 'center',
      borders: { top: med, bottom: thin, left: med, right: null },
    });
    paintBox(ws, r, 4, r, 7, {
      value: p.puesto,
      fill: COLORS.white,
      size: 6.0,
      borders: { top: med, bottom: thin, left: null, right: null },
    });
    paintBox(ws, r, 8, r, 11, {
      value: 'Fecha de Atención aaaa/mm/dd',
      fill: COLORS.green,
      size: 5.2,
      bold: true,
      align: 'center',
      borders: { top: med, bottom: thin, left: null, right: null },
    });
    paintBox(ws, r, 12, r, 18, {
      value: p.fechaAtencion,
      fill: COLORS.white,
      size: 6.2,
      borders: { top: med, bottom: thin, left: null, right: med },
    });
    r++;
    // Franja verde continua con encabezados de fecha (sin divisores verticales)
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 6, {
      value: 'Fecha de Ingreso al trabajo  aaaa/mm/dd',
      fill: COLORS.green,
      size: 5.2,
      bold: true,
      align: 'left',
      borders: { top: thin, bottom: thin, left: med, right: null },
    });
    paintBox(ws, r, 7, r, 13, {
      value: 'Fecha de Reintegro aaaa/mm/dd',
      fill: COLORS.green,
      size: 5.2,
      bold: true,
      align: 'left',
      borders: { top: thin, bottom: thin, left: null, right: null },
    });
    paintBox(ws, r, 14, r, 18, {
      value: 'Fecha del Último día laboral/salida aaaa/mm/dd',
      fill: COLORS.green,
      size: 5.2,
      bold: true,
      align: 'left',
      borders: { top: thin, bottom: thin, left: null, right: med },
    });
    r++;
    // Fila blanca inferior con las 3 fechas alineadas debajo
    ws.getRow(r).height = 12.5;
    paintBox(ws, r, 1, r, 6, {
      value: p.fechaIngreso,
      fill: COLORS.white,
      size: 6.0,
      borders: { top: thin, bottom: thin, left: med, right: thin },
    });
    paintBox(ws, r, 7, r, 13, {
      value: p.fechaReintegro,
      fill: COLORS.white,
      size: 6.0,
      borders: { top: thin, bottom: thin, left: thin, right: thin },
    });
    paintBox(ws, r, 14, r, 18, {
      value: p.fechaRetiro,
      fill: COLORS.white,
      size: 6.0,
      borders: { top: thin, bottom: thin, left: thin, right: med },
    });
    r++;
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 2, {
      value: 'INGRESO',
      fill: COLORS.green,
      size: 5.6,
      bold: true,
      borders: { top: thin, bottom: thin, left: med, right: thin },
    });
    paintBox(ws, r, 3, r, 4, { value: p.motivoTipo === 'INGRESO' ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true });
    paintBox(ws, r, 5, r, 7, { value: 'PERIÓDICO', fill: COLORS.green, size: 5.6, bold: true });
    paintBox(ws, r, 8, r, 8, { value: p.motivoTipo === 'PERIODICO' ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true });
    paintBox(ws, r, 9, r, 12, { value: 'REINTEGRO', fill: COLORS.green, size: 5.6, bold: true });
    paintBox(ws, r, 13, r, 13, { value: p.motivoTipo === 'REINTEGRO' ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true });
    paintBox(ws, r, 14, r, 16, { value: 'RETIRO', fill: COLORS.green, size: 5.6, bold: true });
    paintBox(ws, r, 17, r, 18, {
      value: p.motivoTipo === 'RETIRO' ? 'X' : '',
      fill: COLORS.white,
      size: 6.8,
      bold: true,
      borders: { top: thin, bottom: thin, left: thin, right: med },
    });
    r++;
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 2, {
      value: 'Observación:',
      fill: COLORS.white,
      size: 5.6,
      bold: true,
      align: 'left',
      valign: 'middle',
      borders: { top: thin, bottom: med, left: med, right: thin },
    });
    paintBox(ws, r, 3, r, 18, {
      value: p.motivoObs || '',
      fill: COLORS.white,
      size: 5.8,
      align: 'left',
      valign: 'middle',
      borders: { top: thin, bottom: med, left: thin, right: med },
    });
    r++;
    ws.getRow(r).height = 4.5;
    r++;

    // C
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 18, { value: 'C. ANTECEDENTES PERSONALES', fill: COLORS.secBar, size: 7.4, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 18, { value: 'ANTECEDENTES CLÍNICOS Y QUIRÚRGICOS', fill: COLORS.green, size: 5.9, bold: true, align: 'left' });
    r++;
    ws.getRow(r).height = 24;
    paintBox(ws, r, 1, r, 18, { value: p.antClinicos, fill: COLORS.white, size: 6.1, align: 'left', valign: 'top' });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 18, { value: 'ANTECEDENTES FAMILIARES', fill: COLORS.green, size: 5.9, bold: true, align: 'left' });
    r++;
    ws.getRow(r).height = 23;
    paintBox(ws, r, 1, r, 18, { value: p.antFamiliares, fill: COLORS.white, size: 6.1, align: 'left', valign: 'top' });
    r++;
    ws.getRow(r).height = 11;
    paintBox(ws, r, 1, r, 18, { value: 'Condición especial para las atenciones de urgencia, emergencia y tratamiento médico (referido por el paciente).', fill: COLORS.green, size: 5.0, align: 'left' });
    r++;
    ws.getRow(r).height = 12.5;
    ws.getRow(r + 1).height = 12.5;
    paintBox(ws, r, 1, r + 1, 4, { value: 'En caso de requerir transfusiones autoriza :', fill: COLORS.cyan, size: 5.1 });
    paintBox(ws, r, 5, r, 5, { value: 'SI', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 6, r, 6, { value: 'NO', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r + 1, 5, r + 1, 5, { value: p.transfusionesAutoriza === 'SI' ? 'X' : '', fill: COLORS.white, size: 6.5, bold: true });
    paintBox(ws, r + 1, 6, r + 1, 6, { value: p.transfusionesAutoriza === 'NO' ? 'X' : '', fill: COLORS.white, size: 6.5, bold: true });
    paintBox(ws, r, 7, r + 1, 11, { value: 'Se encuentra bajo algún tratamiento hormonal', fill: COLORS.cyan, size: 5.1 });
    paintBox(ws, r, 12, r, 12, { value: 'SI', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 13, r, 17, { value: '¿ CUÁL DESCRIBIR?', fill: COLORS.green, size: 5.1, bold: true });
    paintBox(ws, r, 18, r, 18, { value: 'NO', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r + 1, 12, r + 1, 12, { value: p.tratamientoHormonal === 'SI' ? 'X' : '', fill: COLORS.white, size: 6.5, bold: true });
    paintBox(ws, r + 1, 13, r + 1, 17, { value: p.tratamientoHormonalCual, fill: COLORS.white, size: 5.5 });
    paintBox(ws, r + 1, 18, r + 1, 18, { value: p.tratamientoHormonal === 'NO' ? 'X' : '', fill: COLORS.white, size: 6.5, bold: true });
    r += 2;

    // Gineco
    ws.getRow(r).height = 11.5;
    paintBox(ws, r, 1, r, 18, { value: 'ANTECEDENTES GINECO OBSTÉTRICOS', fill: COLORS.green, size: 5.7, bold: true, align: 'left' });
    r++;
    ws.getRow(r).height = 10;
    ws.getRow(r + 1).height = 10;
    ws.getRow(r + 2).height = 12;
    paintBox(ws, r, 1, r + 1, 4, { value: 'FECHA DE LA ÚLTIMA MENSTRUACIÓN', fill: COLORS.green, size: 5.1, bold: true });
    paintBox(ws, r, 5, r + 1, 6, { value: 'aaaa /mm/dd', fill: COLORS.green, size: 5.1, bold: true });
    paintBox(ws, r + 2, 1, r + 2, 6, { value: p.gineco.fum || '', fill: COLORS.white, size: 5.8 });
    [
      ['GESTAS', p.gineco.gestas || ''],
      ['PARTOS', p.gineco.partos || ''],
      ['CESÁREAS', p.gineco.cesareas || ''],
      ['ABORTOS', p.gineco.abortos || ''],
    ].forEach(([lb, v], i) => {
      paintBox(ws, r, 7 + i, r + 1, 7 + i, { value: lb, fill: COLORS.green, size: 5.0, bold: true });
      paintBox(ws, r + 2, 7 + i, r + 2, 7 + i, { value: v, fill: COLORS.white, size: 5.8 });
    });
    paintBox(ws, r, 11, r, 18, { value: 'MÉTODO DE PLANIFICACION FAMILIAR', fill: COLORS.green, size: 5.0, bold: true });
    paintBox(ws, r + 1, 11, r + 1, 11, { value: 'SI', fill: COLORS.green, size: 4.8, bold: true });
    paintBox(ws, r + 1, 12, r + 1, 14, { value: '¿ CUÁL?', fill: COLORS.green, size: 4.8, bold: true });
    paintBox(ws, r + 1, 15, r + 1, 15, { value: 'NO', fill: COLORS.green, size: 4.8, bold: true });
    paintBox(ws, r + 1, 16, r + 1, 18, { value: 'NO RESPONDE', fill: COLORS.green, size: 4.6, bold: true });
    paintBox(ws, r + 2, 11, r + 2, 11, { value: p.gineco.mpfSi ? 'X' : '', fill: COLORS.white, bold: true });
    paintBox(ws, r + 2, 12, r + 2, 14, { value: p.gineco.mpfCual || '', fill: COLORS.white, size: 5.4 });
    paintBox(ws, r + 2, 15, r + 2, 15, { value: p.gineco.mpfNo ? 'X' : '', fill: COLORS.white, bold: true });
    paintBox(ws, r + 2, 16, r + 2, 18, { value: p.gineco.mpfNoResponde ? 'X' : '', fill: COLORS.white, bold: true });
    r += 3;
    ws.getRow(r).height = 12.5;
    paintBox(ws, r, 1, r, 4, { value: 'EXÁMENES REALIZADOS ¿CUÁL?', fill: COLORS.cyan, size: 4.9 });
    paintBox(ws, r, 5, r, 6, { value: 'TIEMPO (años)', fill: COLORS.cyan, size: 4.9 });
    paintBox(ws, r, 7, r, 18, { value: 'Registrar resultado únicamente si interfiere con la actividad laboral y previa autorización del titular', fill: COLORS.cyan, size: 4.9 });
    r++;
    [
      [p.gineco.examen1 || '', p.gineco.examen1Tiempo || '', p.gineco.examen1Resultado || ''],
      [p.gineco.examen2 || '', p.gineco.examen2Tiempo || '', p.gineco.examen2Resultado || ''],
    ].forEach(([e1, e2, e3]) => {
      ws.getRow(r).height = 12.5;
      paintBox(ws, r, 1, r, 4, { value: e1, fill: COLORS.white, size: 5.4, align: 'left' });
      paintBox(ws, r, 5, r, 6, { value: e2, fill: COLORS.white, size: 5.4 });
      paintBox(ws, r, 7, r, 18, { value: e3, fill: COLORS.white, size: 5.4, align: 'left' });
      r++;
    });

    // Masculinos (líneas y proporciones exactas del PDF oficial)
    ws.getRow(r).height = 11.5;
    paintBox(ws, r, 1, r, 18, { value: 'ANTECEDENTES REPRODUCTIVOS MASCULINOS', fill: COLORS.green, size: 5.7, bold: true, align: 'left' });
    r++;
    ws.getRow(r).height = 11;
    ws.getRow(r + 1).height = 9.5;
    paintBox(ws, r, 1, r + 1, 4, { value: 'EXÁMENES REALIZADOS ¿CUÁL?', fill: COLORS.cyan, size: 4.9 });
    paintBox(ws, r, 5, r + 1, 5, { value: 'TIEMPO (años)', fill: COLORS.cyan, size: 4.5 });
    paintBox(ws, r, 6, r + 1, 9, { value: 'Registrar resultado únicamente si interfiere con la actividad laboral y previa autorización del titular', fill: COLORS.cyan, size: 4.3 });
    paintBox(ws, r, 10, r, 18, { value: 'MÉTODO DE PLANIFICACIÓN FAMILIAR', fill: COLORS.green, size: 5.0, bold: true });
    paintBox(ws, r + 1, 10, r + 1, 10, { value: 'SI', fill: COLORS.green, size: 4.7, bold: true });
    paintBox(ws, r + 1, 11, r + 1, 14, { value: '¿ CUÁL?', fill: COLORS.green, size: 4.7, bold: true });
    paintBox(ws, r + 1, 15, r + 1, 16, { value: 'NO', fill: COLORS.green, size: 4.7, bold: true });
    paintBox(ws, r + 1, 17, r + 1, 18, { value: 'NO RESPONDE', fill: COLORS.green, size: 4.5, bold: true });
    r += 2;
    const msr = r;
    [
      ['ANTÍGENO PROSTÁTICO', p.masculino.antigenoTiempo || '', p.masculino.antigenoResultado || ''],
      ['ECO PROSTÁTICO', p.masculino.ecoTiempo || '', p.masculino.ecoResultado || ''],
    ].forEach(([lb, tv, rv], idx) => {
      ws.getRow(r).height = 12;
      paintBox(ws, r, 1, r, 4, { value: lb, fill: COLORS.white, size: 5.4 });
      paintBox(ws, r, 5, r, 5, { value: tv, fill: COLORS.white, size: 5.4 });
      paintBox(ws, r, 6, r, 9, { value: rv, fill: COLORS.white, size: 5.4, align: 'left' });
      // SI, NO y NO RESPONDE con línea divisoria entre las 2 filas (exacto al PDF oficial)
      paintBox(ws, r, 10, r, 10, { value: idx === 0 && p.masculino.mpfSi ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 15, r, 16, { value: idx === 0 && p.masculino.mpfNo ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 17, r, 18, { value: idx === 0 && p.masculino.mpfNoResponde ? 'X' : '', fill: COLORS.white, bold: true });
      r++;
    });
    paintBox(ws, msr, 11, msr + 1, 14, { value: p.masculino.mpfCual || '', fill: COLORS.white, size: 5.4 });

    // Consumo de sustancias / Estilo de vida / Condición preexistente (exacto al PDF oficial)
    ws.getRow(r).height = 11.5;
    paintBox(ws, r, 1, r, 9, { value: 'CONSUMO DE SUSTANCIAS', fill: COLORS.green, size: 5.5, bold: true, align: 'left' });
    paintBox(ws, r, 10, r, 14, { value: 'ESTILO DE VIDA', fill: COLORS.green, size: 5.5, bold: true });
    paintBox(ws, r, 15, r, 18, { value: 'CONDICION PREEXISTENTE', fill: COLORS.green, size: 5.5, bold: true });
    r++;
    ws.getRow(r).height = 18;
    const hdrRowSub = r;
    paintBox(ws, r, 1, r, 4, { value: '', fill: COLORS.cyan });
    paintBox(ws, r, 5, r, 5, { value: 'TIEMPO DE CONSUMO (meses)', fill: COLORS.cyan, size: 4.1, bold: true });
    paintBox(ws, r, 6, r, 6, { value: 'EX CONSUMIDOR', fill: COLORS.cyan, size: 4.2, bold: true });
    paintBox(ws, r, 7, r, 8, { value: 'TIEMPO DE ABSTINENCIA (meses)', fill: COLORS.cyan, size: 4.1, bold: true });
    paintBox(ws, r, 9, r, 9, { value: 'NO CONSUME', fill: COLORS.cyan, size: 4.1, bold: true });
    // Encabezados ¿CUÁL? / TIEMPO y ¿CUÁL? / CANTIDAD (ACTIVIDAD FÍSICA y MEDICACIÓN HABITUAL ocupan celda blanca continua desde aquí)
    paintBox(ws, r, 13, r, 13, { value: '¿CUÁL?', fill: COLORS.cyan, size: 4.6, bold: true });
    paintBox(ws, r, 14, r, 14, { value: 'TIEMPO', fill: COLORS.cyan, size: 4.6, bold: true });
    paintBox(ws, r, 16, r, 17, { value: '¿CUÁL?', fill: COLORS.cyan, size: 4.6, bold: true });
    paintBox(ws, r, 18, r, 18, { value: 'CANTIDAD', fill: COLORS.cyan, size: 4.4, bold: true });
    r++;
    const sr = r;
    ([
      ['TABACO', p.tabaco],
      ['ALCOHOL', p.alcohol],
      [p.otrasSustancias.cual ? `OTRAS: ${p.otrasSustancias.cual}` : 'OTRAS. ¿Cuál?', p.otrasSustancias],
    ] as Array<[string, FormEo2025SubstanceRow]>).forEach(([lb, s], rIdx) => {
      ws.getRow(r).height = 12.2;
      paintBox(ws, r, 1, r, 4, { value: lb, fill: COLORS.white, size: 5.4, align: 'left' });
      paintBox(ws, r, 5, r, 5, { value: s.tiempoConsumo || '', fill: COLORS.white, size: 5.2 });
      paintBox(ws, r, 6, r, 6, { value: s.exConsumidor ? 'X' : '', fill: COLORS.white, size: 6.2, bold: true });
      paintBox(ws, r, 7, r, 8, { value: s.tiempoAbstinencia || '', fill: COLORS.white, size: 5.2 });
      paintBox(ws, r, 9, r, 9, { value: s.noConsume ? 'X' : '', fill: COLORS.white, size: 6.2, bold: true });
      // 3 filas separadas bajo Estilo de vida y Condición preexistente
      paintBox(ws, r, 13, r, 13, { value: rIdx === 0 ? p.actividadFisicaCual : '', fill: COLORS.white, size: 4.8 });
      paintBox(ws, r, 14, r, 14, { value: rIdx === 0 ? p.actividadFisicaTiempo : '', fill: COLORS.white, size: 4.8 });
      paintBox(ws, r, 16, r, 17, { value: rIdx === 0 ? p.medicacionHabitual : '', fill: COLORS.white, size: 4.8 });
      paintBox(ws, r, 18, r, 18, { value: rIdx === 0 ? p.medicacionCantidad : '', fill: COLORS.white, size: 4.8 });
      r++;
    });
    paintBox(ws, hdrRowSub, 10, sr + 2, 12, { value: 'ACTIVIDAD FÍSICA', fill: COLORS.white, size: 5.3 });
    paintBox(ws, hdrRowSub, 15, sr + 2, 15, { value: 'MEDICACIÓN HABITUAL', fill: COLORS.white, size: 4.8 });
    ws.getRow(r).height = 15;
    paintBox(ws, r, 1, r, 2, {
      value: 'Observación:',
      fill: COLORS.white,
      size: 5.4,
      bold: true,
      align: 'left',
      valign: 'middle',
      borders: { top: thin, bottom: med, left: med, right: thin },
    });
    paintBox(ws, r, 3, r, 18, {
      value: p.antecedentesObs || '',
      fill: COLORS.white,
      size: 5.5,
      align: 'left',
      valign: 'middle',
      borders: { top: thin, bottom: med, left: thin, right: med },
    });
    r++;
    ws.getRow(r).height = 4.5;
    r++;

    // D (2 líneas horizontales exactas al PDF oficial)
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 18, { value: 'D. ENFERMEDAD O PROBLEMA ACTUAL', fill: COLORS.secBar, size: 7.4, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 18, {
      value: p.enfermedadActual,
      fill: COLORS.white,
      size: 6.0,
      align: 'left',
      valign: 'middle',
      borders: { top: thin, bottom: thin, left: med, right: med },
    });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 18, {
      value: '',
      fill: COLORS.white,
      size: 6.0,
      align: 'left',
      valign: 'middle',
      borders: { top: thin, bottom: med, left: med, right: med },
    });
    r++;
    ws.getRow(r).height = 4.5;
    r++;

    // E
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 18, { value: 'E. CONSTANTES VITALES Y ANTROPOMETRÍA', fill: COLORS.secBar, size: 7.4, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 16;
    ws.getRow(r + 1).height = 13;
    ([
      [1, 2, 'TEMPERATURA (°C)', p.temp],
      [3, 4, 'PRESIÓN ARTERIAL\n(mmHg)', p.pa],
      [5, 6, 'FRECUENCIA CARDIACA\n(lat/min)', p.fc],
      [7, 8, 'FRECUENCIA RESPIRATORIA\n(fr/min)', p.fr],
      [9, 10, 'SATURACIÓN DE\nOXÍGENO (O2%)', p.spo2],
      [11, 12, 'PESO (Kg)', p.peso],
      [13, 14, 'TALLA (cm)', p.talla],
      [15, 16, 'INDICE DE MASA\nCORPORAL (kg/m2)', p.imc],
      [17, 18, 'PERÍMETRO ABDOMINAL\n(cm)', p.cintura],
    ] as Array<[number, number, string, string]>).forEach(([c1, c2, h, v]) => {
      paintBox(ws, r, c1, r, c2, { value: h, fill: COLORS.green, size: 4.9, bold: true });
      paintBox(ws, r + 1, c1, r + 1, c2, { value: v, fill: COLORS.white, size: 6.6, bold: true });
    });
    r += 2;
    ws.getRow(r).height = 4.5;
    r++;

    // F
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 18, { value: 'F. EXAMEN FÍSICO REGIONAL', fill: COLORS.secBar, size: 7.4, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 11.5;
    paintBox(ws, r, 1, r, 18, { value: 'REGIONES', fill: COLORS.green, size: 5.9, bold: true });
    r++;
    const fStart = r;
    for (let i = 0; i < 8; i++) ws.getRow(fStart + i).height = 12.5;
    const fColsSets: Array<{ cCat: number; cIt: number; cX: number; regs: PhysicalRegionDef[] }> = [
      { cCat: 1, cIt: 2, cX: 3, regs: [FORM_EO_PHYSICAL_REGIONS[0], FORM_EO_PHYSICAL_REGIONS[1]] },
      { cCat: 4, cIt: 5, cX: 6, regs: [FORM_EO_PHYSICAL_REGIONS[2], FORM_EO_PHYSICAL_REGIONS[3]] },
      { cCat: 7, cIt: 8, cX: 9, regs: [FORM_EO_PHYSICAL_REGIONS[4], FORM_EO_PHYSICAL_REGIONS[5], FORM_EO_PHYSICAL_REGIONS[6]] },
      { cCat: 10, cIt: 11, cX: 13, regs: [FORM_EO_PHYSICAL_REGIONS[7], FORM_EO_PHYSICAL_REGIONS[8], FORM_EO_PHYSICAL_REGIONS[9]] },
    ];
    fColsSets.forEach(({ cCat, cIt, cX, regs }) => {
      let rr = fStart;
      regs.forEach((reg) => {
        paintBox(ws, rr, cCat, rr + reg.items.length - 1, cCat, {
          value: reg.title,
          fill: COLORS.cyan,
          size: 4.8,
          rotation: 90,
        });
        reg.items.forEach((it, idx) => {
          paintBox(ws, rr + idx, cIt, rr + idx, cX - 1, {
            value: it.label,
            fill: COLORS.cyan,
            size: 5.1,
            align: 'left',
          });
          paintBox(ws, rr + idx, cX, rr + idx, cX, {
            value: p.examenFisicoMarks[it.key] ? 'X' : '',
            fill: COLORS.white,
            bold: true,
            color: COLORS.red,
          });
        });
        rr += reg.items.length;
      });
    });
    // Col 5: 11. Pelvis (2), 12. Extremidades (3), 13. Neurológico (3 filas compactas)
    const c5Groups: Array<{ title: string; rows: Array<{ label: string; keys: string[] }> }> = [
      { title: '11. Pelvis', rows: [{ label: 'a. Pelvis', keys: ['11a'] }, { label: 'b. Genitales', keys: ['11b'] }] },
      { title: '12. Extrem.', rows: [{ label: 'a. Vascular', keys: ['12a'] }, { label: 'b. M. superiores', keys: ['12b'] }, { label: 'c. M. inferiores', keys: ['12c'] }] },
      { title: '13. Neurol.', rows: [{ label: 'a. Fuerza', keys: ['13a'] }, { label: 'b. Sensibilidad', keys: ['13b'] }, { label: 'c. Marcha / d. Refl.', keys: ['13c', '13d'] }] },
    ];
    let r5 = fStart;
    c5Groups.forEach((grp) => {
      paintBox(ws, r5, 14, r5 + grp.rows.length - 1, 14, { value: grp.title, fill: COLORS.cyan, size: 4.6, rotation: 90 });
      grp.rows.forEach((row, idx) => {
        const marked = row.keys.some((k) => p.examenFisicoMarks[k]);
        paintBox(ws, r5 + idx, 15, r5 + idx, 17, { value: row.label, fill: COLORS.cyan, size: 5.0, align: 'left' });
        paintBox(ws, r5 + idx, 18, r5 + idx, 18, { value: marked ? 'X' : '', fill: COLORS.white, bold: true, color: COLORS.red });
      });
      r5 += grp.rows.length;
    });
    r = fStart + 8;
    ws.getRow(r).height = 11;
    paintBox(ws, r, 1, r, 18, {
      value: 'SI EXISTE EVIDENCIA DE PATOLOGÍA MARCAR CON "X" Y DESCRIBIR EN LA SIGUIENTE SECCIÓN COLOCANDO EL NUMERAL',
      fill: COLORS.white,
      size: 4.9,
      align: 'left',
    });
    r++;
    ws.getRow(r).height = 30;
    paintBox(ws, r, 1, r, 18, { value: p.examenFisicoDesc, fill: COLORS.white, size: 5.8, align: 'left', valign: 'top' });
    r++;
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 18, {
      value: p.examenFisicoObs ? `Observación: ${p.examenFisicoObs}` : 'Observación:',
      fill: COLORS.white,
      size: 5.5,
      bold: true,
      align: 'left',
    });
    ws.pageSetup.printArea = `A1:R${r}`;
  }

  // ==================== HOJA 2: PÁG 2 (SECCIÓN G) ====================
  {
    const cols2 = [58.0, 45.6, 125.4, 45.1, 45.1, 45.1, 45.1, 45.1, 45.1, 45.2];
    const ws = makeSheet(`${yrLabel} Pág 2 (G)`.slice(0, 31), cols2, 2);
    let r = 1;
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 10, { value: 'G. FACTORES DE RIESGO DEL TRABAJO ACTUAL', fill: COLORS.secBar, size: 7.5, bold: true, border: med });
    r++;
    ws.getRow(r).height = 16.5;
    paintBox(ws, r, 1, r, 3, { value: 'PUESTO DE TRABAJO', fill: COLORS.secBar, size: 7, bold: true, border: med });
    paintBox(ws, r, 4, r, 10, { value: p.puesto.toUpperCase(), fill: COLORS.white, size: 7.2, bold: true, border: med });
    r++;
    ws.getRow(r).height = 16.5;
    paintBox(ws, r, 1, r, 3, { value: 'ACTIVIDADES IMPORTANTES DENTRO DE LA JORNADA LABORAL', fill: COLORS.green, size: 5.6, bold: true, border: med });
    for (let i = 1; i <= 7; i++) {
      paintBox(ws, r, 3 + i, r, 3 + i, { value: String(i), fill: COLORS.green, size: 6.8, bold: true, border: med });
    }
    r++;

    FORM_EO_RISK_GROUPS.forEach((group, groupIdx) => {
      const gStart = r;
      const gEnd = r + group.items.length - 1;
      const isSeg = group.category === 'DE SEGURIDAD';
      paintBox(ws, gStart, 1, gEnd, 1, { value: group.category, fill: COLORS.green, size: 6, bold: true });
      if (isSeg) {
        let idx = 0;
        while (idx < group.items.length) {
          const sub = group.items[idx].sub || '';
          let end = idx + 1;
          while (end < group.items.length && (group.items[end].sub || '') === sub) end++;
          paintBox(ws, gStart + idx, 2, gStart + end - 1, 2, {
            value: sub,
            fill: COLORS.green,
            size: 5.5,
            bold: true,
            rotation: sub === 'MECÁNICOS' ? 90 : undefined,
          });
          idx = end;
        }
      }
      group.items.forEach((it, itemIdx) => {
        ws.getRow(r).height = 11.4;
        if (isSeg) {
          paintBox(ws, r, 3, r, 3, { value: it.label, fill: COLORS.green, size: 5.5 });
        } else {
          paintBox(ws, r, 2, r, 3, { value: it.label, fill: COLORS.green, size: 5.5 });
        }
        for (let c = 1; c <= 7; c++) {
          paintBox(ws, r, 3 + c, r, 3 + c, {
            value: p.factoresRiesgo[formEoRiskKey(groupIdx, itemIdx, c)] ? 'X' : '',
            fill: COLORS.white,
            size: 6.8,
            bold: true,
          });
        }
        r++;
      });
    });

    const pmStart = r;
    const pmEnd = r + FORM_EO_PREVENTIVE_MEASURES.length - 1;
    paintBox(ws, pmStart, 1, pmEnd, 3, { value: 'MEDIDAS PREVENTIVAS', fill: COLORS.green, size: 6.5, bold: true, border: med });
    FORM_EO_PREVENTIVE_MEASURES.forEach((m) => {
      ws.getRow(r).height = 13.8;
      paintBox(ws, r, 4, r, 10, { value: m, fill: COLORS.white, size: 6.2 });
      r++;
    });
    ws.pageSetup.printArea = `A1:J${r - 1}`;
  }

  // ==================== HOJA 3: PÁG 3 (SECCIONES H–P) ====================
  {
    const cols3 = [68, 128, 22, 22, 22, 24, 24, 26, 22, 22, 42, 62, 56.9];
    const ws = makeSheet(`${yrLabel} Pág 3 (H-P)`.slice(0, 31), cols3, 3);
    let r = 1;

    // H
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, { value: 'H. ACTIVIDAD LABORAL/ INCIDENTES/ACCIDENTES / ENFERMEDADES OCUPACIONALES', fill: COLORS.secBar, size: 7.2, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 11;
    paintBox(ws, r, 1, r, 13, { value: 'ANTECEDENTES DE EMPLEOS ANTERIORES Y/O TRABAJO ACTUAL', fill: COLORS.green, size: 5.5, bold: true, align: 'left' });
    r++;
    ws.getRow(r).height = 15;
    ws.getRow(r + 1).height = 31;
    paintBox(ws, r, 1, r + 1, 1, { value: 'CENTRO DE TRABAJO', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 2, r + 1, 2, { value: 'ACTIVIDADES QUE DESEMPEÑABA', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 3, r, 5, { value: 'TRABAJO', fill: COLORS.green, size: 5.0, bold: true });
    ['ANTERIOR', 'ACTUAL', 'TIEMPO DE TRABAJO'].forEach((lb, i) => {
      paintBox(ws, r + 1, 3 + i, r + 1, 3 + i, { value: lb, fill: COLORS.green, size: 4.5, rotation: 90 });
    });
    paintBox(ws, r, 6, r, 8, { value: 'De los Accidentes de Trabajo y las\nEnfermedades Profesionales', fill: COLORS.green, size: 4.3, bold: true });
    ['INCIDENTE', 'ACCIDENTE', 'ENFERMEDAD PROFESIONAL'].forEach((lb, i) => {
      paintBox(ws, r + 1, 6 + i, r + 1, 6 + i, { value: lb, fill: COLORS.green, size: 4.3, rotation: 90 });
    });
    paintBox(ws, r, 9, r, 13, { value: 'CALIFICADO POR INSTITUTO ECUATORIANO DE SEGURIDAD SOCIAL', fill: COLORS.green, size: 4.6, bold: true });
    ['SI', 'NO', 'FECHA\naaaa/mm/dd', 'ESPECIFICAR', 'Observaciones'].forEach((lb, i) => {
      paintBox(ws, r + 1, 9 + i, r + 1, 9 + i, { value: lb, fill: COLORS.green, size: 4.8, bold: true });
    });
    r += 2;
    for (let i = 0; i < 5; i++) {
      ws.getRow(r).height = 12;
      const row = p.actividadLaboral[i];
      paintBox(ws, r, 1, r, 1, { value: row?.centro || '', fill: COLORS.white, size: 5.2, align: 'left' });
      paintBox(ws, r, 2, r, 2, { value: row?.actividades || '', fill: COLORS.white, size: 5.2, align: 'left' });
      paintBox(ws, r, 3, r, 3, { value: row?.anterior ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 4, r, 4, { value: row?.actual ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 5, r, 5, { value: row?.tiempoTrabajo || '', fill: COLORS.white, size: 5 });
      paintBox(ws, r, 6, r, 6, { value: row?.incidente ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 7, r, 7, { value: row?.accidente ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 8, r, 8, { value: row?.enfermedadProf ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 9, r, 9, { value: row?.calificadoSi ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 10, r, 10, { value: row?.calificadoNo ? 'X' : '', fill: COLORS.white, bold: true });
      paintBox(ws, r, 11, r, 11, { value: formatYMD(row?.fecha), fill: COLORS.white, size: 5 });
      paintBox(ws, r, 12, r, 12, { value: row?.especificar || '', fill: COLORS.white, size: 5, align: 'left' });
      paintBox(ws, r, 13, r, 13, { value: row?.observaciones || '', fill: COLORS.white, size: 5, align: 'left' });
      r++;
    }
    ws.getRow(r).height = 6;
    r++;

    // I
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, { value: 'I. ACTIVIDADES EXTRA LABORALES', fill: COLORS.secBar, size: 7.2, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 13.5;
    paintBox(ws, r, 1, r, 12, { value: 'TIPO DE ACTIVIDAD', fill: COLORS.green, size: 5.8, bold: true });
    paintBox(ws, r, 13, r, 13, { value: '( FECHA ) aaaa/mm/dd', fill: COLORS.green, size: 5.0, bold: true });
    r++;
    for (let i = 0; i < 2; i++) {
      ws.getRow(r).height = 13;
      const ex = p.actividadesExtra[i];
      paintBox(ws, r, 1, r, 12, { value: ex?.tipo || '', fill: COLORS.white, size: 5.6, align: 'left' });
      paintBox(ws, r, 13, r, 13, { value: formatYMD(ex?.fecha), fill: COLORS.white, size: 5.4 });
      r++;
    }
    ws.getRow(r).height = 5;
    r++;

    // J
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, {
      value: 'J. RESULTADOS DE EXÁMENES GENERALES Y ESPECÍFICOS DE ACUERDO AL RIESGO Y PUESTO DE TRABAJO (IMAGEN, LABORATORIO Y OTROS)',
      fill: COLORS.secBar,
      size: 6.2,
      bold: true,
      align: 'left',
      border: med,
    });
    r++;
    ws.getRow(r).height = 14.5;
    paintBox(ws, r, 1, r, 2, { value: 'NOMBRE DEL EXAMEN', fill: COLORS.green, size: 5.6, bold: true });
    paintBox(ws, r, 3, r, 5, { value: 'FECHA aaaa/mm/dd', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 6, r, 13, { value: 'RESULTADOS', fill: COLORS.green, size: 5.6, bold: true });
    r++;
    const jCount = Math.max(10, p.examenes.length);
    for (let i = 0; i < jCount; i++) {
      ws.getRow(r).height = 12;
      const ex = p.examenes[i];
      paintBox(ws, r, 1, r, 2, { value: ex?.nombre || '', fill: COLORS.white, size: 5.8, align: 'left' });
      paintBox(ws, r, 3, r, 5, { value: ex?.fecha || '', fill: COLORS.white, size: 5.6 });
      paintBox(ws, r, 6, r, 13, { value: ex?.resultado || '', fill: COLORS.white, size: 5.6, align: 'left' });
      r++;
    }
    ws.getRow(r).height = 15;
    paintBox(ws, r, 1, r, 13, {
      value: p.examenesObs ? `OBSERVACIONES: ${p.examenesObs}` : 'OBSERVACIONES:',
      fill: COLORS.white,
      size: 5.8,
      bold: true,
      align: 'left',
    });
    r++;
    ws.getRow(r).height = 5;
    r++;

    // K
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 10, { value: 'K. DIAGNÓSTICO', fill: COLORS.secBar, size: 7.2, bold: true, align: 'left', border: med });
    paintBox(ws, r, 11, r, 13, { value: 'PRE: PRESUNTIVO DEF: DEFINITIVO', fill: COLORS.secBar, size: 5.0, bold: true, align: 'right', border: med });
    r++;
    ws.getRow(r).height = 11.5;
    paintBox(ws, r, 1, r, 1, { value: 'CIE-10', fill: COLORS.green, size: 5.6, bold: true });
    paintBox(ws, r, 2, r, 11, { value: 'DESCRIPCIÓN', fill: COLORS.green, size: 5.6, bold: true });
    paintBox(ws, r, 12, r, 12, { value: 'PRE', fill: COLORS.green, size: 5.5, bold: true });
    paintBox(ws, r, 13, r, 13, { value: 'DEF', fill: COLORS.green, size: 5.5, bold: true });
    r++;
    for (let i = 0; i < 7; i++) {
      ws.getRow(r).height = 12.8;
      const dx = p.diagnosticos[i];
      paintBox(ws, r, 1, r, 1, { value: dx?.cie ? `${i + 1}. ${dx.cie}` : `${i + 1}`, fill: COLORS.white, size: 5.8, align: 'left' });
      paintBox(ws, r, 2, r, 11, { value: dx?.desc || '', fill: COLORS.white, size: 5.8, align: 'left' });
      paintBox(ws, r, 12, r, 12, { value: dx?.pre ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true, color: COLORS.red });
      paintBox(ws, r, 13, r, 13, { value: dx?.def ? 'X' : '', fill: COLORS.white, size: 6.8, bold: true, color: COLORS.red });
      r++;
    }
    ws.getRow(r).height = 5;
    r++;

    // L
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, { value: 'L. APTITUD MÉDICA PARA EL TRABAJO', fill: COLORS.secBar, size: 7.2, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 14.5;
    paintBox(ws, r, 1, r, 2, { value: 'APTO', fill: COLORS.green, size: 5.8, bold: true });
    paintBox(ws, r, 3, r, 3, { value: p.aptitud === 'APTO' ? 'X' : '', fill: COLORS.white, size: 7, bold: true });
    paintBox(ws, r, 4, r, 6, { value: 'APTO EN OBSERVACIÓN', fill: COLORS.green, size: 5.5, bold: true });
    paintBox(ws, r, 7, r, 7, { value: p.aptitud === 'OBSERVACION' ? 'X' : '', fill: COLORS.white, size: 7, bold: true });
    paintBox(ws, r, 8, r, 10, { value: 'APTO CON LIMITACIONES', fill: COLORS.green, size: 5.5, bold: true });
    paintBox(ws, r, 11, r, 11, { value: p.aptitud === 'LIMITACIONES' ? 'X' : '', fill: COLORS.white, size: 7, bold: true });
    paintBox(ws, r, 12, r, 12, { value: 'NO APTO', fill: COLORS.green, size: 5.8, bold: true });
    paintBox(ws, r, 13, r, 13, { value: p.aptitud === 'NO_APTO' ? 'X' : '', fill: COLORS.white, size: 7, bold: true });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 13, { value: '', fill: COLORS.white, border: thin });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 13, { value: '', fill: COLORS.white, border: thin });
    r++;
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, {
      value: p.aptitudObs ? `OBSERVACIONES: ${p.aptitudObs}` : 'OBSERVACIONES:',
      fill: COLORS.white,
      size: 5.6,
      bold: true,
      align: 'left',
      border: thin,
    });
    r++;
    ws.getRow(r).height = 12;
    paintBox(ws, r, 1, r, 13, { value: '', fill: COLORS.white, border: thin });
    r++;
    ws.getRow(r).height = 4;
    r++;

    // M (4 filas con líneas horizontales exactas al PDF oficial)
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, { value: 'M. RECOMENDACIONES Y/O TRATAMIENTO', fill: COLORS.secBar, size: 7.2, bold: true, align: 'left', border: med });
    r++;
    const recLinesRaw = (p.recomendaciones || '')
      .split(/\r?\n/)
      .flatMap((ln) => (ln.trim().length > 105 ? ln.match(/.{1,105}(?:\s|$)/g) || [ln] : [ln]))
      .map((s) => s.trim())
      .filter((s, i, arr) => s.length > 0 || i < arr.length - 1);
    const recLines: string[] = [];
    for (let i = 0; i < 4; i++) {
      if (i === 3 && recLinesRaw.length > 4) {
        recLines.push(recLinesRaw.slice(3).join(' '));
      } else {
        recLines.push(recLinesRaw[i] || '');
      }
    }
    recLines.forEach((lineText) => {
      ws.getRow(r).height = 14;
      paintBox(ws, r, 1, r, 13, { value: lineText, fill: COLORS.white, size: 6.0, align: 'left', border: thin });
      r++;
    });
    ws.getRow(r).height = 4;
    r++;

    // N (2 filas SI/NO + Observación + 2 filas con líneas horizontales exactas al PDF oficial)
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, { value: 'N. RETIRO (evaluación)', fill: COLORS.secBar, size: 7.2, bold: true, align: 'left', border: med });
    r++;
    ([
      ['SE REALIZA LA EVALUACIÓN', p.retiroRealiza],
      ['LA CONDICIÓN DE SALUD ESTA RELACIONADA CON EL TRABAJO', p.retiroRelacionada],
    ] as Array<[string, 'SI' | 'NO' | 'NA' | '']>).forEach(([lb, val]) => {
      ws.getRow(r).height = 13.5;
      paintBox(ws, r, 1, r, 2, { value: lb, fill: COLORS.green, size: 5.4, bold: true, align: 'left' });
      paintBox(ws, r, 3, r, 6, { value: 'SI', fill: COLORS.green, size: 5.6, align: 'left' });
      paintBox(ws, r, 7, r, 7, { value: val === 'SI' ? 'X' : val === 'NA' ? 'N/A' : '', fill: COLORS.white, size: 5.4, bold: val === 'SI' });
      paintBox(ws, r, 8, r, 11, { value: 'NO', fill: COLORS.green, size: 5.6, align: 'left' });
      paintBox(ws, r, 12, r, 13, { value: val === 'NO' ? 'X' : val === 'NA' ? 'N/A' : '', fill: COLORS.white, size: 5.4, bold: val === 'NO' });
      r++;
    });
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 13, { value: `Observación: ${p.retiroObs || ''}`, fill: COLORS.white, size: 5.6, align: 'left', border: thin });
    r++;
    ws.getRow(r).height = 12.5;
    paintBox(ws, r, 1, r, 13, { value: '', fill: COLORS.white, border: thin });
    r++;
    ws.getRow(r).height = 12.5;
    paintBox(ws, r, 1, r, 13, { value: '', fill: COLORS.white, border: thin });
    r++;
    ws.getRow(r).height = 5;
    r++;

    // O y P
    ws.getRow(r).height = 13;
    paintBox(ws, r, 1, r, 11, { value: 'O. DATOS DEL PROFESIONAL', fill: COLORS.secBar, size: 6.8, bold: true, align: 'left', border: med });
    paintBox(ws, r, 12, r, 13, { value: 'P. FIRMA DEL TRABAJADOR', fill: COLORS.secBar, size: 6.6, bold: true, align: 'left', border: med });
    r++;
    ws.getRow(r).height = 34;
    paintBox(ws, r, 1, r, 1, { value: 'NOMBRES Y APELLIDOS DEL PROFESIONAL', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 2, r, 4, { value: p.medicoNombre, fill: COLORS.white, size: 6.2 });
    paintBox(ws, r, 5, r, 6, { value: 'CÓDIGO MÉDICO', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 7, r, 8, { value: p.medicoCodigo, fill: COLORS.white, size: 6.0 });
    paintBox(ws, r, 9, r, 10, { value: 'FIRMA Y SELLO', fill: COLORS.green, size: 5.2, bold: true });
    paintBox(ws, r, 11, r, 11, { value: '', fill: COLORS.white });
    paintBox(ws, r, 12, r, 13, { value: '', fill: COLORS.white });

    if (p.sigDoctor) {
      try {
        const sigId = wb.addImage({ base64: p.sigDoctor, extension: 'png' });
        ws.addImage(sigId, {
          tl: { col: 10.05, row: r - 1 + 0.1 },
          ext: { width: 52, height: 34 },
        });
      } catch {
        // ignore invalid sig
      }
    }

    ws.pageSetup.printArea = `A1:M${r}`;
  }
  } // fin for yearEntries

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = buildOutputFilename(worker, 'xlsx', opts);
  return { blob, filename };
}
