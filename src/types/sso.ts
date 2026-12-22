export type UserRole = 'admin' | 'sso' | 'medico' | 'supervisor';

export interface UserAccount {
  id?: string;
  uid: string;
  email: string;
  username: string;
  fullName: string;
  role: UserRole;
  roleLabel: string;
  isPrimaryAdmin?: boolean;
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const PRIMARY_OWNER_EMAIL = 'jefersoncatota@gmail.com';

export const ROLE_LABELS: Record<UserRole, string> = {
  sso: 'Evaluador SSO',
  medico: 'Médico Ocupacional',
  supervisor: 'Solo Consulta',
  admin: 'Administrador General',
};

export type AppTab =
  | 'dashboard'
  | 'total-stats'
  | 'certificate-form'
  | 'morbidity'
  | 'immunizations'
  | 'priority-groups'
  | 'pending-tasks'
  | 'botiquines'
  | 'inventory'
  | 'workers'
  | 'clinical-history'
  | 'operational-areas'
  | 'records'
  | 'users';

export interface OpenWorkerTarget {
  key: number;
  tab: 'immunizations' | 'priority-groups';
  workerId?: string;
  cedula?: string;
  workerName?: string;
}

export type RiskType = 'electrico' | 'alturas' | 'confinados';

export type AptitudeStatus =
  | 'APTO'
  | 'APTO CON RESTRICCIONES'
  | 'NO APTO TEMPORALMENTE'
  | 'NO APTO';

export const BLOOD_TYPES = [
  'O+',
  'O-',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
] as const;

export function normalizeBirthDateToISO(raw?: string | number | null): string {
  if (raw === undefined || raw === null) return '';
  const str = String(raw).trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  if (/^\d{5}$/.test(str)) {
    const serial = parseInt(str, 10);
    const utc = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    if (!Number.isNaN(utc.getTime())) {
      return utc.toISOString().split('T')[0];
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return '';
}

export function calculateAgeFromBirthDate(birthDate?: string): string {
  const iso = normalizeBirthDateToISO(birthDate);
  if (!iso) return '';
  const [yStr, mStr, dStr] = iso.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  const d = parseInt(dStr, 10);
  if (!y || !m || !d) return '';
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? String(age) : '';
}

export interface CompanyAreasItem {
  id: string;
  name: string;
  areas: string[];
}

export function sanitizeCedulaDigits(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  let str = String(raw).trim();
  if (!str) return '';
  if (/^\d+\.0+$/.test(str)) {
    str = str.replace(/\.0+$/, '');
  }
  return str.replace(/\D+/g, '').slice(0, 10);
}

export function normalizeCedulaInput(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  let str = String(raw).trim();
  if (!str) return '';
  // Remover sufijo decimal típico de Excel (.0)
  if (/^\d+\.0+$/.test(str)) {
    str = str.replace(/\.0+$/, '');
  }
  // Remover guiones, espacios y cualquier carácter no numérico
  const digitsOnly = str.replace(/\D+/g, '');
  if (!digitsOnly) return '';
  // Restaurar cero inicial en cédulas ecuatorianas de 10 dígitos leídas como número en Excel
  if (digitsOnly.length === 9) {
    return digitsOnly.padStart(10, '0');
  }
  return digitsOnly.slice(0, 10);
}

export function isValidCedula10(raw: unknown): boolean {
  return /^\d{10}$/.test(normalizeCedulaInput(raw));
}

export type AnthropometrySource =
  | 'historia-clinica'
  | 'atenciones'
  | 'grupos-prioritarios'
  | 'certificados';

export interface AnthropometryEntry {
  id: string;
  sourceId?: string;
  fecha: string;
  source: AnthropometrySource;
  peso?: number | '';
  talla?: number | '';
  cintura?: number | '';
  imc?: string;
  ratio?: string;
  riskTitle?: string;
  updatedAt: string;
}

export type OccupationalExamType =
  | 'Pre-ocupacional'
  | 'Periódico'
  | 'Reintegro'
  | 'Retiro'
  | 'Especial';

export type OccupationalExamAptitude =
  | 'Apto'
  | 'Apto con observaciones'
  | 'Apto con restricciones'
  | 'No apto'
  | 'Pendiente';

export interface OccupationalExamRecord {
  id: string;
  examType: OccupationalExamType;
  examDate: string;
  nextExamDate?: string;
  aptitude: OccupationalExamAptitude;
  doctorOrEntity?: string;
  entity?: string;
  physician?: string;
  findings?: string;
  restrictions?: string;
  /** Datos clínicos completos de la matriz PECS-SSA-DM-18 (56 columnas A-BD) */
  dm18Data?: Record<string, string>;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  module: string;
  action: 'create' | 'update' | 'delete' | 'backup' | 'restore';
  detail: string;
}

export interface WorkerProfile {
  workerId: string;
  workerName: string;
  birthDate?: string;
  workerAge: string;
  bloodType?: string;
  workerRole: string;
  workArea?: string;
  company?: string;
  workerMedications?: string;
  allergies?: string;
  phone?: string;
  sexo?: 'M' | 'F' | '';
  areaIdx?: number | null;
  estado?: 'Activo' | 'Retirado';
  fechaRetiro?: string;
  fechaInicio?: string;
  peso?: number | '';
  talla?: number | '';
  cintura?: number | '';
  anthropometryHistory?: AnthropometryEntry[];
  emoRecords?: OccupationalExamRecord[];
  immunizationData?: WorkerImmunizationData;
  updatedAt: string;
}

export type PriorityLevel = 'Alto' | 'Moderado' | 'Control periódico';

export interface PriorityEvolution {
  id: string;
  fecha: string;
  motivo: string;
  evolucion: string;
  ta: string;
  fc: number | '';
  fr: number | '';
  sato2: number | '';
  peso: number | '';
  talla?: number | '';
  cintura?: number | '';
  diagnostico: string;
  diagnosticos?: string[];
  tratamiento: string;
  diasIncapacidad: number;
  proximaCita?: string;
}

export interface PriorityWorkerRecord {
  id: string;
  nombre: string;
  cedula: string;
  fechaNac: string;
  edad: number | '';
  cargo: string;
  area: string;
  fechaInicio: string;
  peso: number | '';
  talla: number | '';
  cintura?: number | '';
  imc: string;
  pa: string;
  sangre: string;
  estado: 'Activo' | 'Retirado';
  fechaRetiro: string;
  grupos: string[];
  prioridad: PriorityLevel;
  antPersonales: string;
  antFamiliares: string;
  medicacion: string;
  proximaCita: string;
  proximaCitaNota: string;
  evoluciones: PriorityEvolution[];
}

export type PendPriority = 'Baja' | 'Media' | 'Alta' | 'Crítica';
export type PendColor = 'blue' | 'emerald' | 'indigo' | 'amber' | 'rose' | 'purple' | 'cyan';

export interface PendResponsible {
  uid?: string;
  email?: string;
  name: string;
}

export interface TeamMemberDirectoryItem {
  uid: string;
  email: string;
  username?: string;
  fullName: string;
  roleLabel?: string;
}

export interface PendActivity {
  id: string;
  title: string;
  desc: string;
  progress: number;
  dueDate: string;
  priority: PendPriority;
  responsibles?: PendResponsible[];
  closedBy?: string;
  closedAt?: string;
}

export interface PendSubsection {
  id: string;
  name: string;
  collapsed: boolean;
  activities: PendActivity[];
}

export interface PendSection {
  id: string;
  name: string;
  color: PendColor;
  icon: string;
  collapsed: boolean;
  subsections: PendSubsection[];
}

export interface PendQuickNote {
  id: string;
  text: string;
  alarmDate: string;
  urgent: boolean;
  done: boolean;
  createdAt: string;
}

export type BotiquinItemStatus = 'OK' | 'NO OK' | 'N/A';

export interface BotiquinItemEntry {
  row: number;
  minQty: number;
  name: string;
  actualQty: number;
  status: BotiquinItemStatus;
  expiryDate: string;
  observation: string;
  isExtra: boolean;
}

export const BOTIQUIN_CLASSES = [
  'BOTIQUINES FIJOS',
  'SHELTER',
  'PROYECTOS',
  'CABEZALES',
  'CAMIONETAS',
  'CAMIONES',
  'M. PESADA',
  'VEHICULARES ENAP',
] as const;

export type BotiquinClass = (typeof BOTIQUIN_CLASSES)[number];

export interface BotiquinCatalogItem {
  id: string;
  clasificacion?: BotiquinClass;
  registroPlaca: string;
  ubicacion?: string;
  responsable?: string;
}

export interface BotiquinInspection {
  id: string;
  clasificacion?: BotiquinClass;
  registroPlaca?: string;
  responsable: string;
  ubicacion: string;
  fecha: string;
  revisadoPor: string;
  mantenimiento: 'NO' | 'SÍ';
  obsGenerales: string;
  firmaDataUrl: string;
  items: BotiquinItemEntry[];
  updatedAt?: string;
}

export interface VitalSigns {
  sys: string;
  dia: string;
  hr: string;
  rpm: string;
  spo2: string;
  glu: string;
  weight: string;
  height: string;
  waist?: string;
  imc: string;
}

export interface VestibularResult {
  romberg: string;
  unterberger: string;
  angle: string;
}

export interface ProtocolCheckItem {
  label: string;
  result: string;
}

export type ProtocolTemplates = Record<RiskType, string[]>;

export interface CertificateRecord {
  id: string;
  companyName: string;
  regNumber: string;
  issueDate: string;
  expiryDate: string;
  validityType: string;
  projectArea: string;
  riskSpec: string;
  workerMedications: string;
  activityToPerform: string;
  workerName: string;
  workerId: string;
  workerAge: string;
  workerRole: string;
  risks: RiskType[];
  vitals: VitalSigns;
  vestibular: VestibularResult | null;
  checks: Record<string, string>;
  customProtocols?: Partial<Record<RiskType, { med: ProtocolCheckItem[] }>>;
  aptitude: AptitudeStatus;
  medicalNotes: string;
  ssoOfficer: string;
  doctorName: string;
  sigSso: string | null;
  sigDoctor: string | null;
  includeSsoInPdf: boolean;
  includeDoctorInPdf: boolean;
  createdBy: string;
  updatedAt: string;
}

export const BASE_PROTOCOLS: Record<
  RiskType,
  { title: string; shortLabel: string; vestibular?: boolean; med: string[] }
> = {
  electrico: {
    title: 'Riesgo Eléctrico (BT / MT / AT)',
    shortLabel: 'Eléctrico',
    med: [
      'Electrocardiograma (EKG) — Ritmo sinusal normal',
      'Valoración Neurológica (Reflejos, equilibrio, sin síncope)',
      'Agudeza Visual y Test Cromático Ishihara',
      'Audiometría / Tamizaje Auditivo',
      'Evaluación Psicosensométrica / Fatiga KSS',
    ],
  },
  alturas: {
    title: 'Trabajo en Alturas (≥ 1.80 m)',
    shortLabel: 'Alturas',
    vestibular: true,
    med: [
      'Agudeza Visual y Estereopsis (Profundidad)',
      'Tamizaje Psicológico (Sin acrofobia)',
      'Evaluación Osteomuscular (Peso < 130 kg ANSI)',
    ],
  },
  confinados: {
    title: 'Espacios Confinados',
    shortLabel: 'Confinados',
    med: [
      'Espirometría Forzada (Apto para respirador / SCBA)',
      'Tolerancia Cardiovascular y Estrés Térmico',
      'Tamizaje Psicológico (Sin claustrofobia)',
    ],
  },
};

export interface MorbidityRecord {
  id: string;
  monthKey: string;
  fechaISO: string;
  fecha: string;
  hora: string;
  nombres: string;
  cargo: string;
  edad: number | '';
  sexo: 'M' | 'F' | '';
  cie10: string;
  reposoEnf: number | '';
  reposoAcc: number | '';
  medicacion: string;
  checkedIndices: number[];
}

export const MD19_MONTHS = [
  'ENERO',
  'FEBRERO',
  'MARZO',
  'ABRIL',
  'MAYO',
  'JUNIO',
  'JULIO',
  'AGOSTO',
  'SEPTIEMBRE',
  'OCTUBRE',
  'NOVIEMBRE',
  'DICIEMBRE',
] as const;

export const MD19_AREAS = [
  'OFICINA STAFF',
  'BODEGA',
  'OPERACIONES',
  'PLANTA Y RECUPERACIÓN',
  'MANTENIMIENTO',
  'TRATAMIENTO DE AGUA',
  'LAVADO DE SUELOS',
  'CDA E INCINERACIÓN',
  'CAMPAMENTO',
  'GUARDIA',
  'PROYECTOS',
  'CSI-GAV',
] as const;

export interface Md19VaccineDetail {
  lote?: string;
  aplicadoPor?: string;
  institucion?: string;
  dosisLabel?: string;
}

export interface Md19Record {
  id: string;
  mes: string;
  fecha: string;
  hora: string;
  areaIdx: number;
  area?: string;
  nombre: string;
  cargo: string;
  edad: number | '';
  sexo: 'M' | 'F';
  grupoEdadIdx: number;
  inmun: number[];
  motivo: number[];
  dx: string;
  enf: number[];
  acc: number[];
  med: string;
  pat: number[];
  peso?: number | '';
  talla?: number | '';
  cintura?: number | '';
  vaccineDetails?: Record<string, Md19VaccineDetail>;
}

export interface VaccineDoseConfig {
  label: string;
  offsetAmount: number;
  offsetUnit: 'days' | 'months' | 'years';
  fixedDate?: string;
  isBooster?: boolean;
}

export interface VaccineCatalogItem {
  key: string;
  name: string;
  shortName: string;
  isBuiltIn: boolean;
  includeInAlerts: boolean;
  doses: VaccineDoseConfig[];
}

export interface VaccineDoseDetail {
  lote?: string;
  aplicadoPor?: string;
  institucion?: string;
}

export interface WorkerImmunizationData {
  recordId?: string;
  estadoDoc?: string;
  fa: string[];
  tif: string[];
  hep: string[];
  tet: string[];
  cov: string[];
  inf: string;
  sar: string;
  customVaccines?: Record<string, string[]>;
  doseDetails?: Record<string, VaccineDoseDetail[]>;
  extraCols?: Record<string, unknown>;
  updatedAt?: string;
}

export interface VaccineWorkerRecord {
  id: string;
  empresa: string;
  empresaOrigen: string;
  activo: boolean;
  fechaRetiro: string;
  nombre: string;
  cedula: string;
  cargo: string;
  area: string;
  estadoDoc: string;
  fa: string[];
  tif: string[];
  hep: string[];
  tet: string[];
  cov: string[];
  inf: string;
  sar: string;
  customVaccines?: Record<string, string[]>;
  doseDetails?: Record<string, VaccineDoseDetail[]>;
  extraCols?: Record<string, unknown>;
}

export interface MonthDef {
  code: string;
  name: string;
}

export const MONTHS: MonthDef[] = [
  { code: '01', name: 'Enero' },
  { code: '02', name: 'Febrero' },
  { code: '03', name: 'Marzo' },
  { code: '04', name: 'Abril' },
  { code: '05', name: 'Mayo' },
  { code: '06', name: 'Junio' },
  { code: '07', name: 'Julio' },
  { code: '08', name: 'Agosto' },
  { code: '09', name: 'Septiembre' },
  { code: '10', name: 'Octubre' },
  { code: '11', name: 'Noviembre' },
  { code: '12', name: 'Diciembre' },
];

export type ColumnGroup =
  | 'area'
  | 'sexo'
  | 'edad_grupo'
  | 'inmunizacion'
  | 'motivo'
  | 'enfermedad'
  | 'accidente'
  | 'patologia'
  | null;

export interface ExcelColumnDef {
  idx: number;
  col: string;
  label: string;
  group: ColumnGroup;
}

export const EXCEL_COLUMNS: ExcelColumnDef[] = [
  { idx: 0, col: 'A', label: 'FECHA', group: null },
  { idx: 1, col: 'B', label: 'HORA DE ATENCION', group: null },
  { idx: 2, col: 'C', label: 'OFICINA STAFF', group: 'area' },
  { idx: 3, col: 'D', label: 'BODEGA', group: 'area' },
  { idx: 4, col: 'E', label: 'OPERACIONES', group: 'area' },
  { idx: 5, col: 'F', label: 'PLANTA Y RECUPERACION', group: 'area' },
  { idx: 6, col: 'G', label: 'MANTENIMIENTO', group: 'area' },
  { idx: 7, col: 'H', label: 'TRATAMIENTO DE AGUA', group: 'area' },
  { idx: 8, col: 'I', label: 'LAVADO DE SUELOS', group: 'area' },
  { idx: 9, col: 'J', label: 'CDA E INCINERACIÓN', group: 'area' },
  { idx: 10, col: 'K', label: 'CAMPAMENTO', group: 'area' },
  { idx: 11, col: 'L', label: 'GUARDIA', group: 'area' },
  { idx: 12, col: 'M', label: 'PROYECTOS', group: 'area' },
  { idx: 13, col: 'N', label: 'CSI-GAV', group: 'area' },
  { idx: 14, col: 'O', label: 'NOMBRES Y APELLIDOS', group: null },
  { idx: 15, col: 'P', label: 'CARGO', group: null },
  { idx: 16, col: 'Q', label: 'EDAD', group: null },
  { idx: 17, col: 'R', label: 'M', group: 'sexo' },
  { idx: 18, col: 'S', label: 'F', group: 'sexo' },
  { idx: 19, col: 'T', label: '18 - 40 AÑOS', group: 'edad_grupo' },
  { idx: 20, col: 'U', label: '41 - 65 AÑOS', group: 'edad_grupo' },
  { idx: 21, col: 'V', label: '> 65 AÑOS', group: 'edad_grupo' },
  { idx: 22, col: 'W', label: 'HEPATITIS A/B', group: 'inmunizacion' },
  { idx: 23, col: 'X', label: 'DIFTERIA - TETANOS (0)', group: 'inmunizacion' },
  { idx: 24, col: 'Y', label: 'FIEBRE TIFOIDEA', group: 'inmunizacion' },
  { idx: 25, col: 'Z', label: 'INFLUENZA', group: 'inmunizacion' },
  { idx: 26, col: 'AA', label: 'CONSULTA', group: 'motivo' },
  { idx: 27, col: 'AB', label: 'SUBSECUENTE', group: 'motivo' },
  { idx: 28, col: 'AC', label: 'URGENCIA', group: 'motivo' },
  { idx: 29, col: 'AD', label: 'EXAM. PREOCUPACIONAL', group: 'motivo' },
  { idx: 30, col: 'AE', label: 'EXAM. OCUPACIONAL', group: 'motivo' },
  { idx: 31, col: 'AF', label: 'EXAM. REINTEGRO - ESPECIAL', group: 'motivo' },
  { idx: 32, col: 'AG', label: 'EXAMEN DE ETIRO', group: 'motivo' },
  { idx: 33, col: 'AH', label: 'OTROS', group: 'motivo' },
  { idx: 34, col: 'AI', label: 'IMPRESIÓN DIAGNOSTICA CIE 10', group: null },
  { idx: 35, col: 'AJ', label: 'ENFER. COMÚN (casa)', group: 'enfermedad' },
  { idx: 36, col: 'AK', label: 'ENFER. OCUPACIONAL', group: 'enfermedad' },
  { idx: 37, col: 'AL', label: 'DIAS DE REPOSO - JORNADAS PERDIDAS', group: null },
  { idx: 38, col: 'AM', label: 'ACCIDENTE DE TRABAJO', group: 'accidente' },
  { idx: 39, col: 'AN', label: 'INCIDENTE - PRIMEROS AUXILIOS', group: 'accidente' },
  { idx: 40, col: 'AO', label: 'DIAS DE REPOSO - JORNADAS PERDIDAS', group: null },
  { idx: 41, col: 'AP', label: 'MEDICACION RECETADA - ENTREGADA', group: null },
  { idx: 42, col: 'AQ', label: 'ENF. RESPIRATORIAS', group: 'patologia' },
  { idx: 43, col: 'AR', label: 'ENF. OSTEOMUSCULARES', group: 'patologia' },
  { idx: 44, col: 'AS', label: 'ENF. DIGESTIVAS', group: 'patologia' },
  { idx: 45, col: 'AT', label: 'ENF. ENDOCRINAS METABOLICAS', group: 'patologia' },
  { idx: 46, col: 'AU', label: 'ENF. DERMATOLOGICAS', group: 'patologia' },
  { idx: 47, col: 'AV', label: 'ENF. GENITOUROLOGICAS', group: 'patologia' },
  { idx: 48, col: 'AW', label: 'ENF. CARDIOCIRCULATORIAS', group: 'patologia' },
  { idx: 49, col: 'AX', label: 'ENF. OFTALMOLOGICAS', group: 'patologia' },
  { idx: 50, col: 'AY', label: 'ENF. INFECCIOSAS Y PARASITARIAS', group: 'patologia' },
  { idx: 51, col: 'AZ', label: 'ENF. SNC', group: 'patologia' },
  { idx: 52, col: 'BA', label: 'ENF. OIDO, APOFISIS, MASTOIDES', group: 'patologia' },
  { idx: 53, col: 'BB', label: 'ODONTOLOGICAS', group: 'patologia' },
  { idx: 54, col: 'BC', label: 'CAIDAS Y GOLPES - TRAUMATISMOS', group: 'patologia' },
  { idx: 55, col: 'BD', label: 'QUEMADURAS', group: 'patologia' },
  { idx: 56, col: 'BE', label: 'DE LA SANGRE Y HEMATOPOYETICAS', group: 'patologia' },
  { idx: 57, col: 'BF', label: 'ENVENENAMIENTO', group: 'patologia' },
  { idx: 58, col: 'BG', label: 'OTRAS', group: 'patologia' },
];

export const WORK_AREAS = EXCEL_COLUMNS.filter((c) => c.group === 'area');

export function findWorkAreaByLabel(
  raw?: string | null,
  customAreas?: readonly string[]
): {
  idx: number | null;
  label: string;
} {
  const clean = String(raw || '').trim();
  if (!clean) return { idx: null, label: '' };
  const norm = clean
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const matched = WORK_AREAS.find((a) => {
    const aNorm = a.label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return aNorm === norm || aNorm.includes(norm) || norm.includes(aNorm);
  });
  if (matched) {
    return { idx: matched.idx, label: matched.label };
  }

  if (customAreas && customAreas.length > 0) {
    const matchedCustom = customAreas.find((a) => {
      const aNorm = a
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return aNorm === norm;
    });
    if (matchedCustom) {
      return { idx: null, label: matchedCustom.toUpperCase() };
    }
  }

  return { idx: null, label: clean.toUpperCase() };
}

export function getWorkAreaLabel(w: {
  workArea?: string;
  areaIdx?: number | null;
}): string {
  if (w.workArea && w.workArea.trim()) return w.workArea.trim();
  if (w.areaIdx !== null && w.areaIdx !== undefined) {
    const found = WORK_AREAS.find((a) => a.idx === w.areaIdx);
    if (found) return found.label;
  }
  return '';
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export type InventoryMovementType = 'entrada' | 'salida';

export const INVENTORY_CATEGORIES = [
  'Medicamentos',
  'Material de Curación',
  'Bioseguridad y EPP',
  'Insumos Médicos',
  'Reposición Botiquines',
  'Equipos e Instrumental',
  'Otros',
] as const;

export const INVENTORY_UNITS = [
  'Unidad',
  'Caja',
  'Paquete',
  'Frasco',
  'Botella',
  'Rollo',
  'Par',
  'Sobre',
  'Ampolla',
  'Blíster',
  'Kit',
  'Litro',
] as const;

export interface InventoryItem {
  id: string;
  code?: string;
  name: string;
  category: string;
  unit: string;
  stock: number;
  minStock: number;
  lote?: string;
  expiryDate?: string;
  location?: string;
  notes?: string;
  updatedAt: string;
}

export interface InventoryMovement {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  type: InventoryMovementType;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  fecha: string;
  hora?: string;
  destination?: string;
  originOrSupplier?: string;
  responsible?: string;
  reference?: string;
  notes?: string;
  createdBy?: string;
  createdAt: string;
}

