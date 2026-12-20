import { useEffect, useMemo, useRef, useState } from 'react';
import { Chart, registerables } from 'chart.js';
import {
  Activity,
  Award,
  BarChart3,
  BriefcaseMedical,
  Building2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  HeartPulse,
  Layers,
  ListTodo,
  Package,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Syringe,
  UserCheck,
  Users,
} from 'lucide-react';
import { EditableText } from './EditableText';
import { SegmentedTabs } from './SegmentedTabs';
import { getBrandConfig } from '../utils/brandingConfig';
import {
  calculateAgeFromBirthDate,
  getWorkAreaLabel,
  MD19_AREAS,
  MD19_MONTHS,
  normalizeBirthDateToISO,
  type BotiquinInspection,
  type CertificateRecord,
  type CompanyAreasItem,
  type InventoryItem,
  type InventoryMovement,
  type Md19Record,
  type PendSection,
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
  normalizeWaistToCm,
  parseMetricNumber,
} from '../utils/clinicalCloudSync';
import { buildDm18ListsFromWorkers, getDm18VigenciaInfo } from '../utils/dm18Matrix';
import { computeDm18CompleteStats } from '../utils/dm18Stats';
import { computeCompanyStatistics } from '../utils/ssoBreakdownStats';
import { buildVaccineBreakdown } from '../utils/vaccineScheme';
import {
  AreaStatsPanel,
  CompanyStatsPanel,
  IndividualPatientAnnualPanel,
} from './TotalStatisticsBreakdownPanels';
import { SafetyIndicatorsPanel } from './SafetyIndicatorsPanel';
import {
  EMPTY_SAFETY_DATA,
  type SafetyIndicatorsData,
} from '../utils/safetyMetrics';
import {
  generateExecutiveReportExcel,
  generateExecutiveReportPdf,
} from '../utils/executiveReportExport';
import { getTodayISO } from '../utils/morbidityHelpers';

Chart.register(...registerables);

export type TotalStatsSubTab = 'overview' | 'companies' | 'areas' | 'individual' | 'safety';

export interface TotalStatsViewRequest {
  key: number;
  tab?: TotalStatsSubTab;
  workerId?: string;
}

interface TotalStatisticsViewProps {
  workers: WorkerProfile[];
  certificates: CertificateRecord[];
  morbidityRecords: Md19Record[];
  immunizationWorkers: VaccineWorkerRecord[];
  priorityWorkers: PriorityWorkerRecord[];
  botiquinInspections: BotiquinInspection[];
  inventoryItems: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  pendSections: PendSection[];
  operationalAreas: string[];
  companyAreas: CompanyAreasItem[];
  vaccineScheme: VaccineCatalogItem[];
  isDark: boolean;
  initialViewRequest?: TotalStatsViewRequest | null;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  safetyData?: SafetyIndicatorsData;
  canEditSafety?: boolean;
  onSaveSafetyData?: (
    next: SafetyIndicatorsData,
    auditDetail?: string
  ) => Promise<void> | void;
  currentUserLabel?: string;
}

function normalizeTextKey(val: string | undefined | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function TotalStatisticsView({
  workers,
  certificates,
  morbidityRecords,
  immunizationWorkers,
  priorityWorkers,
  botiquinInspections,
  inventoryItems,
  inventoryMovements,
  pendSections,
  operationalAreas,
  companyAreas,
  vaccineScheme,
  isDark,
  initialViewRequest,
  onNotify,
  safetyData,
  canEditSafety = false,
  onSaveSafetyData,
  currentUserLabel = 'Sistema SSO',
}: TotalStatisticsViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<TotalStatsSubTab>('overview');
  const [areaTabCompany, setAreaTabCompany] = useState<string>('');
  const [individualWorkerId, setIndividualWorkerId] = useState<string>('');
  const [filterCompany, setFilterCompany] = useState('');
  const [filterArea, setFilterArea] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'Activo' | 'Retirado'>('ALL');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [execMonth, setExecMonth] = useState<string>(() => getTodayISO().slice(0, 7));
  const [exportingExecPdf, setExportingExecPdf] = useState(false);
  const [exportingExecXlsx, setExportingExecXlsx] = useState(false);

  const effectiveSafetyData = useMemo(
    () => safetyData || EMPTY_SAFETY_DATA,
    [safetyData]
  );

  const handleExportExecutivePdf = async () => {
    setExportingExecPdf(true);
    try {
      await generateExecutiveReportPdf({
        monthKey: execMonth || 'ALL',
        generatedBy: currentUserLabel,
        workers,
        certificates,
        morbidityRecords,
        immunizationWorkers,
        priorityWorkers,
        botiquinInspections,
        inventoryItems,
        safetyData: effectiveSafetyData,
      });
      onNotify?.('Informe Ejecutivo Mensual PDF descargado correctamente.', 'success');
    } catch {
      onNotify?.('No se pudo generar el Informe Ejecutivo PDF.', 'error');
    } finally {
      setExportingExecPdf(false);
    }
  };

  const handleExportExecutiveExcel = async () => {
    setExportingExecXlsx(true);
    try {
      await generateExecutiveReportExcel({
        monthKey: execMonth || 'ALL',
        generatedBy: currentUserLabel,
        workers,
        certificates,
        morbidityRecords,
        immunizationWorkers,
        priorityWorkers,
        botiquinInspections,
        inventoryItems,
        safetyData: effectiveSafetyData,
      });
      onNotify?.('Informe Ejecutivo Mensual Excel descargado correctamente.', 'success');
    } catch {
      onNotify?.('No se pudo generar el Informe Ejecutivo Excel.', 'error');
    } finally {
      setExportingExecXlsx(false);
    }
  };

  useEffect(() => {
    if (!initialViewRequest) return;
    if (initialViewRequest.tab) {
      setActiveSubTab(initialViewRequest.tab);
    }
    if (initialViewRequest.workerId) {
      setIndividualWorkerId(initialViewRequest.workerId);
    }
  }, [initialViewRequest]);

  const chartAgeSexRef = useRef<HTMLCanvasElement | null>(null);
  const chartEmoRef = useRef<HTMLCanvasElement | null>(null);
  const chartMorbRef = useRef<HTMLCanvasElement | null>(null);
  const chartImmRef = useRef<HTMLCanvasElement | null>(null);
  const chartNutRef = useRef<HTMLCanvasElement | null>(null);
  const chartCertRiskRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstancesRef = useRef<Chart[]>([]);

  const companyOptions = useMemo(() => {
    const set = new Set<string>();
    companyAreas.forEach((c) => {
      const n = normalizeCompanyName(c.name);
      if (n) set.add(n);
    });
    workers.forEach((w) => {
      const n = normalizeCompanyName(w.company);
      if (n) set.add(n);
    });
    certificates.forEach((c) => {
      const n = normalizeCompanyName(c.companyName);
      if (n) set.add(n);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [companyAreas, workers, certificates]);

  const areaOptions = useMemo(() => {
    if (filterCompany) {
      const matchedComp = companyAreas.find(
        (c) => normalizeCompanyName(c.name) === filterCompany
      );
      const set = new Set<string>(matchedComp?.areas || []);
      workers.forEach((w) => {
        if (normalizeCompanyName(w.company) === filterCompany) {
          const a = getWorkAreaLabel(w);
          if (a) set.add(a);
        }
      });
      return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
    }
    const set = new Set<string>(
      operationalAreas.length > 0 ? operationalAreas : [...MD19_AREAS]
    );
    companyAreas.forEach((c) => {
      (c.areas || []).forEach((a) => {
        if (a) set.add(a);
      });
    });
    workers.forEach((w) => {
      const a = getWorkAreaLabel(w);
      if (a) set.add(a);
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [operationalAreas, companyAreas, workers, filterCompany]);

  const sharedDatasets = useMemo(
    () => ({
      workers,
      morbidityRecords,
      immunizationWorkers,
      priorityWorkers,
      certificates,
      vaccineScheme,
    }),
    [
      workers,
      morbidityRecords,
      immunizationWorkers,
      priorityWorkers,
      certificates,
      vaccineScheme,
    ]
  );

  const companySummaryRows = useMemo(
    () => computeCompanyStatistics(companyAreas, sharedDatasets),
    [companyAreas, sharedDatasets]
  );

  const filteredWorkers = useMemo(() => {
    return workers.filter((w) => {
      if (filterStatus !== 'ALL' && (w.estado || 'Activo') !== filterStatus) {
        return false;
      }
      if (filterCompany) {
        if (normalizeCompanyName(w.company) !== filterCompany) return false;
      }
      if (filterArea) {
        const a = normalizeTextKey(getWorkAreaLabel(w));
        if (a !== normalizeTextKey(filterArea)) return false;
      }
      return true;
    });
  }, [workers, filterStatus, filterCompany, filterArea]);

  const filteredWorkerIds = useMemo(
    () => new Set(filteredWorkers.map((w) => w.workerId.trim())),
    [filteredWorkers]
  );
  const filteredWorkerNames = useMemo(
    () => new Set(filteredWorkers.map((w) => normalizeTextKey(w.workerName))),
    [filteredWorkers]
  );

  const hasWorkerFilter = Boolean(filterCompany || filterArea || filterStatus !== 'ALL');

  const filteredCertificates = useMemo(() => {
    if (!hasWorkerFilter) return certificates;
    return certificates.filter((c) => {
      const idMatch = c.workerId && filteredWorkerIds.has(c.workerId.trim());
      const nameMatch =
        c.workerName && filteredWorkerNames.has(normalizeTextKey(c.workerName));
      if (idMatch || nameMatch) return true;
      if (filterCompany && !filterArea && filterStatus === 'ALL') {
        return normalizeCompanyName(c.companyName) === filterCompany;
      }
      return false;
    });
  }, [
    certificates,
    hasWorkerFilter,
    filteredWorkerIds,
    filteredWorkerNames,
    filterCompany,
    filterArea,
    filterStatus,
  ]);

  const filteredMorbidity = useMemo(() => {
    return morbidityRecords.filter((r) => {
      if (filterArea) {
        const rArea = normalizeTextKey(
          r.area || operationalAreas[r.areaIdx] || MD19_AREAS[r.areaIdx] || ''
        );
        if (rArea !== normalizeTextKey(filterArea)) return false;
      }
      if (filterCompany || filterStatus !== 'ALL') {
        return filteredWorkerNames.has(normalizeTextKey(r.nombre));
      }
      return true;
    });
  }, [
    morbidityRecords,
    filterArea,
    filterCompany,
    filterStatus,
    operationalAreas,
    filteredWorkerNames,
  ]);

  const filteredImmunizations = useMemo(() => {
    return immunizationWorkers.filter((iw) => {
      if (filterStatus !== 'ALL') {
        const iwEstado = iw.activo ? 'Activo' : 'Retirado';
        if (iwEstado !== filterStatus) return false;
      }
      if (filterCompany) {
        const comp = normalizeCompanyName(iw.empresa || iw.empresaOrigen);
        if (comp && comp !== filterCompany) return false;
      }
      if (filterArea) {
        if (normalizeTextKey(iw.area) !== normalizeTextKey(filterArea)) return false;
      }
      if (hasWorkerFilter && !filterArea && !filterCompany) {
        return (
          (iw.cedula && filteredWorkerIds.has(iw.cedula.trim())) ||
          filteredWorkerNames.has(normalizeTextKey(iw.nombre))
        );
      }
      return true;
    });
  }, [
    immunizationWorkers,
    filterStatus,
    filterCompany,
    filterArea,
    hasWorkerFilter,
    filteredWorkerIds,
    filteredWorkerNames,
  ]);

  const filteredPriority = useMemo(() => {
    return priorityWorkers.filter((pw) => {
      if (filterStatus !== 'ALL' && pw.estado !== filterStatus) return false;
      if (filterArea && normalizeTextKey(pw.area) !== normalizeTextKey(filterArea)) {
        return false;
      }
      if (filterCompany) {
        return (
          (pw.cedula && filteredWorkerIds.has(pw.cedula.trim())) ||
          filteredWorkerNames.has(normalizeTextKey(pw.nombre))
        );
      }
      return true;
    });
  }, [
    priorityWorkers,
    filterStatus,
    filterArea,
    filterCompany,
    filteredWorkerIds,
    filteredWorkerNames,
  ]);

  // Cálculo integral de estadísticas de todos los módulos
  const stats = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayMs = new Date(`${todayStr}T00:00:00`).getTime();

    // 1. Demografía & Antropometría
    let activosCount = 0;
    let retiradosCount = 0;
    let maleCount = 0;
    let femaleCount = 0;
    const ageBuckets: Record<string, { M: number; F: number }> = {
      '18-29': { M: 0, F: 0 },
      '30-39': { M: 0, F: 0 },
      '40-49': { M: 0, F: 0 },
      '50-59': { M: 0, F: 0 },
      '60+': { M: 0, F: 0 },
    };
    const bmiCounts: Record<string, number> = {
      'Bajo peso': 0,
      Normal: 0,
      Sobrepeso: 0,
      'Obesidad GI': 0,
      'Obesidad GII': 0,
      'Obesidad GIII': 0,
    };
    let cardioNormal = 0;
    let cardioAlert = 0;
    let cardioHigh = 0;
    const companyCounts = new Map<string, number>();

    filteredWorkers.forEach((w) => {
      if (w.estado === 'Retirado') retiradosCount += 1;
      else activosCount += 1;

      const isFem = w.sexo === 'F';
      const isMale = w.sexo === 'M';
      if (isFem) femaleCount += 1;
      else if (isMale) maleCount += 1;

      const comp = normalizeCompanyName(w.company) || 'PECSAMBIENTE';
      companyCounts.set(comp, (companyCounts.get(comp) || 0) + 1);

      const ageNum = Number(
        calculateAgeFromBirthDate(w.birthDate || '') ||
          String(w.workerAge || '').replace(/[^\d]/g, '')
      );
      if (!Number.isNaN(ageNum) && ageNum > 0) {
        const bucket =
          ageNum < 30
            ? '18-29'
            : ageNum < 40
              ? '30-39'
              : ageNum < 50
                ? '40-49'
                : ageNum < 60
                  ? '50-59'
                  : '60+';
        if (isFem) ageBuckets[bucket].F += 1;
        else ageBuckets[bucket].M += 1;
      }

      const peso = parseMetricNumber(w.peso);
      const tallaCm = normalizeHeightToCm(w.talla);
      const cinturaCm = normalizeWaistToCm(w.cintura);
      const bmi = calculateBMIValue(peso, tallaCm);
      if (bmi.num !== null) {
        if (bmi.num < 18.5) bmiCounts['Bajo peso'] += 1;
        else if (bmi.num < 25) bmiCounts.Normal += 1;
        else if (bmi.num < 30) bmiCounts.Sobrepeso += 1;
        else if (bmi.num < 35) bmiCounts['Obesidad GI'] += 1;
        else if (bmi.num < 40) bmiCounts['Obesidad GII'] += 1;
        else bmiCounts['Obesidad GIII'] += 1;
      }
      const cardio = calculateWaistToHeightRisk(cinturaCm, tallaCm);
      if (cardio.ratio !== null) {
        if (cardio.riskLevel === 'low') cardioNormal += 1;
        else if (cardio.ratio >= 0.6) cardioHigh += 1;
        else cardioAlert += 1;
      }
    });

    // 2. Exámenes Ocupacionales EMO / PECS-SSA-DM-18
    const dm18Lists = buildDm18ListsFromWorkers(filteredWorkers);
    const allDm18Rows = [...dm18Lists.activos, ...dm18Lists.retirados];
    const dm18Full = computeDm18CompleteStats(
      allDm18Rows,
      dm18Lists.activos.length,
      dm18Lists.retirados.length
    );
    let emoVigentes = 0;
    let emoProximos = 0;
    let emoVencidos = 0;
    let emoSinFecha = 0;
    const emoAptitudes: Record<string, number> = {
      Apto: 0,
      'Apto con observaciones': 0,
      'Apto con restricciones': 0,
      'No apto': 0,
      Pendiente: 0,
    };
    const emoTypes: Record<string, number> = {};
    const clinicalAlerts = {
      glucosaAlterada: 0,
      colesterolAlto: 0,
      trigliceridosAltos: 0,
      hgbAlterada: 0,
      audiometriaAlterada: 0,
      espirometriaAlterada: 0,
      visualAlterada: 0,
      tabacoSi: 0,
      alcoholFrecuente: 0,
    };

    allDm18Rows.forEach((r) => {
      const vig = getDm18VigenciaInfo(r['FECHA REALIZADA']);
      if (vig.status === 'VIGENTE') emoVigentes += 1;
      else if (vig.status === 'PROXIMO') emoProximos += 1;
      else if (vig.status === 'VENCIDO') emoVencidos += 1;
      else emoSinFecha += 1;

      if (r['FECHA REALIZADA']) {
        const apt = r._aptitude || 'Apto';
        emoAptitudes[apt] = (emoAptitudes[apt] || 0) + 1;
        const t = r['TIPO DE EXÁMEN'] || 'PERIÓDICO';
        emoTypes[t] = (emoTypes[t] || 0) + 1;
      }

      if (/ALTO|ELEVADO|BAJO/.test((r['ESTD GLUCOSA'] || '').toUpperCase())) {
        clinicalAlerts.glucosaAlterada += 1;
      }
      if (/ALTO/.test((r['ESTD COLESTEROL'] || '').toUpperCase())) {
        clinicalAlerts.colesterolAlto += 1;
      }
      if (/ALTO/.test((r['ESTD TRIGLICERIO'] || '').toUpperCase())) {
        clinicalAlerts.trigliceridosAltos += 1;
      }
      if (/ALTO|BAJO/.test((r['ESTADO HGB'] || '').toUpperCase())) {
        clinicalAlerts.hgbAlterada += 1;
      }
      if (
        r['AUDIOMETRÍA'] &&
        !/NORMAL|SIN ALTER/i.test(r['AUDIOMETRÍA']) &&
        !/NO APLICA/i.test(r['AUDIOMETRÍA'])
      ) {
        clinicalAlerts.audiometriaAlterada += 1;
      }
      if (
        r['ESPIROMETRÍA'] &&
        !/NORMAL|SIN ALTER/i.test(r['ESPIROMETRÍA']) &&
        !/NO APLICA/i.test(r['ESPIROMETRÍA'])
      ) {
        clinicalAlerts.espirometriaAlterada += 1;
      }
      if (
        r['AGUDEZA VISUAL'] &&
        !/20\/20|NORMAL|SIN ALTER/i.test(r['AGUDEZA VISUAL'])
      ) {
        clinicalAlerts.visualAlterada += 1;
      }
      if (/^(SI|SÍ|FUMADOR|EXFUMADOR)/i.test((r['TABACO'] || '').trim())) {
        clinicalAlerts.tabacoSi += 1;
      }
      if (/^(SI|SÍ|FRECUENTE|OCASIONAL)/i.test((r['ALCOHOL'] || '').trim())) {
        clinicalAlerts.alcoholFrecuente += 1;
      }
    });
    const emoEvaluated = emoVigentes + emoProximos + emoVencidos;
    const emoCompliancePct =
      emoEvaluated > 0 ? Math.round((emoVigentes / emoEvaluated) * 100) : 0;

    // 3. Morbilidad MD-19
    let morbEnfComun = 0;
    let morbEnfOcup = 0;
    let morbAccidentes = 0;
    let morbConsultas = 0;
    let morbReposoTotal = 0;
    const morbByMonth = MD19_MONTHS.map(() => 0);
    const dxCounts = new Map<string, number>();

    filteredMorbidity.forEach((r) => {
      const mIdx = MD19_MONTHS.findIndex(
        (m) => m.toUpperCase() === String(r.mes || '').toUpperCase()
      );
      if (mIdx >= 0) morbByMonth[mIdx] += 1;

      const enfC = Number(r.enf?.[0] || 0);
      const enfO = Number(r.enf?.[1] || 0);
      const acc = Number(r.acc?.[0] || 0) + Number(r.acc?.[1] || 0);
      const rep = Number(r.enf?.[2] || 0) + Number(r.acc?.[2] || 0);
      morbReposoTotal += rep;
      if (acc > 0) morbAccidentes += 1;
      else if (enfO > 0) morbEnfOcup += 1;
      else if (enfC > 0) morbEnfComun += 1;
      else morbConsultas += 1;

      const dx = (r.dx || '').trim().toUpperCase();
      if (dx) {
        dxCounts.set(dx, (dxCounts.get(dx) || 0) + 1);
      }
    });

    const topDiagnoses = Array.from(dxCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);

    // 4. Inmunizaciones DM-16
    let immApplied = 0;
    let immScheduled = 0;
    let immMissing = 0;
    const vaccineStatsMap = new Map<
      string,
      { name: string; applied: number; scheduled: number; missing: number }
    >();
    filteredImmunizations.forEach((iw) => {
      const breakdown = buildVaccineBreakdown(iw, vaccineScheme);
      breakdown.forEach((v) => {
        immApplied += v.appliedCount;
        immScheduled += v.scheduledCount;
        immMissing += v.missingCount;
        const curr = vaccineStatsMap.get(v.name) || {
          name: v.name,
          applied: 0,
          scheduled: 0,
          missing: 0,
        };
        curr.applied += v.appliedCount;
        curr.scheduled += v.scheduledCount;
        curr.missing += v.missingCount;
        vaccineStatsMap.set(v.name, curr);
      });
    });
    const immTotalSlots = immApplied + immScheduled + immMissing;
    const immCoveragePct =
      immTotalSlots > 0 ? Math.round((immApplied / immTotalSlots) * 100) : 0;
    const vaccineBreakdownList = Array.from(vaccineStatsMap.values());

    // 5. Grupos Prioritarios DM-07
    let prioHigh = 0;
    let prioModerate = 0;
    let prioControl = 0;
    let prioEvolutions = 0;
    const prioGroupCounts = new Map<string, number>();

    filteredPriority.forEach((pw) => {
      if (pw.prioridad === 'Alto') prioHigh += 1;
      else if (pw.prioridad === 'Moderado') prioModerate += 1;
      else prioControl += 1;
      prioEvolutions += Array.isArray(pw.evoluciones) ? pw.evoluciones.length : 0;
      (pw.grupos || []).forEach((g) => {
        prioGroupCounts.set(g, (prioGroupCounts.get(g) || 0) + 1);
      });
    });

    // 6. Certificados de Alto Riesgo
    let certVigentes = 0;
    let certPorVencer = 0;
    let certVencidos = 0;
    let certAptos = 0;
    const certRiskCounts: Record<string, number> = {
      Eléctrico: 0,
      Alturas: 0,
      Confinados: 0,
    };
    filteredCertificates.forEach((c) => {
      if (c.aptitude === 'APTO' || c.aptitude === 'APTO CON RESTRICCIONES') {
        certAptos += 1;
      }
      const expIso = normalizeBirthDateToISO(c.expiryDate) || c.expiryDate;
      const expMs = expIso ? new Date(`${expIso}T00:00:00`).getTime() : NaN;
      if (!Number.isNaN(expMs)) {
        const diffDays = Math.round((expMs - todayMs) / 86400000);
        if (diffDays < 0) certVencidos += 1;
        else if (diffDays <= 30) certPorVencer += 1;
        else certVigentes += 1;
      }
      (c.risks || []).forEach((r) => {
        if (r === 'electrico') certRiskCounts['Eléctrico'] += 1;
        else if (r === 'alturas') certRiskCounts.Alturas += 1;
        else if (r === 'confinados') certRiskCounts.Confinados += 1;
      });
    });

    // 7. Botiquines, Inventario y Pendientes (datos globales del sistema)
    let botTotalItems = 0;
    let botOkItems = 0;
    let botMaintenanceCount = 0;
    let botNoOkItems = 0;
    botiquinInspections.forEach((ins) => {
      if (ins.mantenimiento === 'SÍ') botMaintenanceCount += 1;
      (ins.items || []).forEach((it) => {
        if (it.status !== 'N/A') {
          botTotalItems += 1;
          if (it.status === 'OK') botOkItems += 1;
          else if (it.status === 'NO OK') botNoOkItems += 1;
        }
      });
    });
    const botCompliancePct =
      botTotalItems > 0 ? Math.round((botOkItems / botTotalItems) * 100) : 0;

    let invTotalStock = 0;
    let invLowStock = 0;
    let invExpiredOrSoon = 0;
    inventoryItems.forEach((item) => {
      invTotalStock += Number(item.stock || 0);
      if (item.stock <= item.minStock) invLowStock += 1;
      if (item.expiryDate) {
        const expMs = new Date(`${item.expiryDate}T00:00:00`).getTime();
        if (!Number.isNaN(expMs)) {
          const diff = Math.round((expMs - todayMs) / 86400000);
          if (diff <= 30) invExpiredOrSoon += 1;
        }
      }
    });

    let pendTotal = 0;
    let pendDone = 0;
    let pendOverdue = 0;
    let pendInProgress = 0;
    pendSections.forEach((sec) => {
      (sec.subsections || []).forEach((sub) => {
        (sub.activities || []).forEach((act) => {
          pendTotal += 1;
          if (act.progress >= 100) {
            pendDone += 1;
          } else {
            if (act.progress > 0) pendInProgress += 1;
            if (act.dueDate && act.dueDate < todayStr) pendOverdue += 1;
          }
        });
      });
    });
    const pendDonePct =
      pendTotal > 0 ? Math.round((pendDone / pendTotal) * 100) : 0;

    // 8. Consolidado por Área Operativa
    const areaStatsMap = new Map<
      string,
      {
        area: string;
        trabajadores: number;
        activos: number;
        emoVigentes: number;
        atenciones: number;
        reposoDias: number;
        prioritarios: number;
        certificados: number;
      }
    >();
    const ensureAreaRow = (areaName: string) => {
      const clean = areaName.trim() || 'SIN ÁREA ASIGNADA';
      const key = normalizeTextKey(clean);
      const existing = areaStatsMap.get(key);
      if (existing) return existing;
      const created = {
        area: clean,
        trabajadores: 0,
        activos: 0,
        emoVigentes: 0,
        atenciones: 0,
        reposoDias: 0,
        prioritarios: 0,
        certificados: 0,
      };
      areaStatsMap.set(key, created);
      return created;
    };

    filteredWorkers.forEach((w) => {
      const row = ensureAreaRow(getWorkAreaLabel(w));
      row.trabajadores += 1;
      if (w.estado !== 'Retirado') row.activos += 1;
      const latestEmo = Array.isArray(w.emoRecords) ? w.emoRecords[0] : undefined;
      if (latestEmo && getDm18VigenciaInfo(latestEmo.examDate).status === 'VIGENTE') {
        row.emoVigentes += 1;
      }
    });
    filteredMorbidity.forEach((r) => {
      const areaLabel = r.area || operationalAreas[r.areaIdx] || MD19_AREAS[r.areaIdx] || 'SIN ÁREA';
      const row = ensureAreaRow(areaLabel);
      row.atenciones += 1;
      row.reposoDias += Number(r.enf?.[2] || 0) + Number(r.acc?.[2] || 0);
    });
    filteredPriority.forEach((pw) => {
      const row = ensureAreaRow(pw.area || 'SIN ÁREA');
      row.prioritarios += 1;
    });
    filteredCertificates.forEach((c) => {
      const row = ensureAreaRow(c.projectArea || 'SIN ÁREA');
      row.certificados += 1;
    });

    const areaRows = Array.from(areaStatsMap.values()).sort(
      (a, b) => b.trabajadores - a.trabajadores
    );

    return {
      totalWorkers: filteredWorkers.length,
      activosCount,
      retiradosCount,
      maleCount,
      femaleCount,
      ageBuckets,
      bmiCounts,
      cardioNormal,
      cardioAlert,
      cardioHigh,
      companyEntries: Array.from(companyCounts.entries()).sort((a, b) => b[1] - a[1]),
      emoEvaluated,
      emoVigentes,
      emoProximos,
      emoVencidos,
      emoSinFecha,
      emoCompliancePct,
      emoAptitudes,
      emoTypes,
      clinicalAlerts,
      dm18Full,
      morbTotal: filteredMorbidity.length,
      morbEnfComun,
      morbEnfOcup,
      morbAccidentes,
      morbConsultas,
      morbReposoTotal,
      morbByMonth,
      topDiagnoses,
      immCount: filteredImmunizations.length,
      immApplied,
      immScheduled,
      immMissing,
      immCoveragePct,
      vaccineBreakdownList,
      prioTotal: filteredPriority.length,
      prioHigh,
      prioModerate,
      prioControl,
      prioEvolutions,
      prioGroupEntries: Array.from(prioGroupCounts.entries()).sort((a, b) => b[1] - a[1]),
      certTotal: filteredCertificates.length,
      certVigentes,
      certPorVencer,
      certVencidos,
      certAptos,
      certRiskCounts,
      botCount: botiquinInspections.length,
      botCompliancePct,
      botMaintenanceCount,
      botNoOkItems,
      invItemsCount: inventoryItems.length,
      invTotalStock,
      invLowStock,
      invExpiredOrSoon,
      invMovementsCount: inventoryMovements.length,
      pendTotal,
      pendDone,
      pendInProgress,
      pendOverdue,
      pendDonePct,
      areaRows,
    };
  }, [
    filteredWorkers,
    filteredMorbidity,
    filteredImmunizations,
    filteredPriority,
    filteredCertificates,
    botiquinInspections,
    inventoryItems,
    inventoryMovements.length,
    pendSections,
    operationalAreas,
    vaccineScheme,
  ]);

  // Gráficos Chart.js
  useEffect(() => {
    chartInstancesRef.current.forEach((c) => c.destroy());
    chartInstancesRef.current = [];
    if (activeSubTab !== 'overview') return;

    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(148, 163, 184, 0.24)';

    if (chartAgeSexRef.current) {
      const labels = Object.keys(stats.ageBuckets);
      chartInstancesRef.current.push(
        new Chart(chartAgeSexRef.current, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Hombres',
                data: labels.map((l) => stats.ageBuckets[l].M),
                backgroundColor: '#3b82f6',
                borderRadius: 4,
              },
              {
                label: 'Mujeres',
                data: labels.map((l) => stats.ageBuckets[l].F),
                backgroundColor: '#ec4899',
                borderRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
            scales: {
              x: { stacked: true, ticks: { color: textColor }, grid: { display: false } },
              y: {
                stacked: true,
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartEmoRef.current) {
      chartInstancesRef.current.push(
        new Chart(chartEmoRef.current, {
          type: 'doughnut',
          data: {
            labels: ['Vigentes', 'Próximos ≤30d', 'Vencidos', 'Sin EMO'],
            datasets: [
              {
                data: [
                  stats.emoVigentes,
                  stats.emoProximos,
                  stats.emoVencidos,
                  stats.emoSinFecha,
                ],
                backgroundColor: ['#10b981', '#f59e0b', '#ef4444', '#94a3b8'],
                borderWidth: 0,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
          },
        })
      );
    }

    if (chartMorbRef.current) {
      chartInstancesRef.current.push(
        new Chart(chartMorbRef.current, {
          type: 'line',
          data: {
            labels: MD19_MONTHS.map((m) => m.slice(0, 3)),
            datasets: [
              {
                label: 'Atenciones MD-19',
                data: stats.morbByMonth,
                borderColor: '#0284c7',
                backgroundColor: 'rgba(2, 132, 199, 0.16)',
                fill: true,
                tension: 0.32,
                pointRadius: 3.5,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: textColor }, grid: { display: false } },
              y: {
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartImmRef.current) {
      const vacList = stats.vaccineBreakdownList.slice(0, 8);
      chartInstancesRef.current.push(
        new Chart(chartImmRef.current, {
          type: 'bar',
          data: {
            labels: vacList.map((v) => v.name),
            datasets: [
              {
                label: 'Aplicadas',
                data: vacList.map((v) => v.applied),
                backgroundColor: '#10b981',
                borderRadius: 3,
              },
              {
                label: 'Programadas',
                data: vacList.map((v) => v.scheduled),
                backgroundColor: '#f59e0b',
                borderRadius: 3,
              },
              {
                label: 'Faltantes',
                data: vacList.map((v) => v.missing),
                backgroundColor: '#ef4444',
                borderRadius: 3,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
            scales: {
              x: {
                stacked: true,
                ticks: { color: textColor, font: { size: 10 } },
                grid: { display: false },
              },
              y: {
                stacked: true,
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    if (chartNutRef.current) {
      const labels = Object.keys(stats.bmiCounts);
      chartInstancesRef.current.push(
        new Chart(chartNutRef.current, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Trabajadores',
                data: labels.map((l) => stats.bmiCounts[l]),
                backgroundColor: [
                  '#38bdf8',
                  '#10b981',
                  '#f59e0b',
                  '#f97316',
                  '#ef4444',
                  '#991b1b',
                ],
                borderRadius: 5,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: {
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
              y: { ticks: { color: textColor }, grid: { display: false } },
            },
          },
        })
      );
    }

    if (chartCertRiskRef.current) {
      const labels = Object.keys(stats.certRiskCounts);
      chartInstancesRef.current.push(
        new Chart(chartCertRiskRef.current, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Certificados Emitidos',
                data: labels.map((l) => stats.certRiskCounts[l]),
                backgroundColor: ['#6366f1', '#0ea5e9', '#14b8a6'],
                borderRadius: 6,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: textColor }, grid: { display: false } },
              y: {
                ticks: { color: textColor, precision: 0 },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    return () => {
      chartInstancesRef.current.forEach((c) => c.destroy());
      chartInstancesRef.current = [];
    };
  }, [stats, isDark, activeSubTab]);

  const handleExportTotalPdf = async () => {
    setExportingPdf(true);
    try {
      const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const w = doc.internal.pageSize.getWidth();
      const m = 14;

      doc.setFillColor(11, 37, 69);
      doc.roundedRect(m, 12, w - m * 2, 22, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(255, 255, 255);
      doc.text('ESTADÍSTICA TOTAL INTEGRAL — SISTEMA DOCUMENTAL SSO', m + 5, 20);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(203, 213, 225);
      doc.text(
        `Fecha: ${new Date().toLocaleDateString()} | Filtros: ${filterCompany || 'Todas las empresas'} · ${filterArea || 'Todas las áreas'} · ${filterStatus === 'ALL' ? 'Todos' : filterStatus}`,
        m + 5,
        28
      );

      autoTable(doc, {
        startY: 39,
        margin: { left: m, right: m },
        theme: 'grid',
        headStyles: { fillColor: [4, 120, 87], textColor: 255, fontSize: 8.5 },
        bodyStyles: { fontSize: 8 },
        head: [['Módulo / Indicador', 'Valor Principal', 'Detalle Operativo']],
        body: [
          [
            'Población Laboral',
            `${stats.totalWorkers} trabajadores`,
            `Activos: ${stats.activosCount} | Retirados: ${stats.retiradosCount} | Hombres: ${stats.maleCount} | Mujeres: ${stats.femaleCount}`,
          ],
          [
            'Exámenes Ocupacionales (EMO / DM-18)',
            `${stats.emoEvaluated} con registro (${stats.emoCompliancePct}% vig.)`,
            `Vigentes: ${stats.emoVigentes} | Próximos ≤30d: ${stats.emoProximos} | Vencidos: ${stats.emoVencidos} | Sin EMO: ${stats.emoSinFecha}`,
          ],
          [
            'Morbilidad MD-19',
            `${stats.morbTotal} atenciones`,
            `Enf. Común: ${stats.morbEnfComun} | Enf. Ocup.: ${stats.morbEnfOcup} | Accidentes: ${stats.morbAccidentes} | Días reposo: ${stats.morbReposoTotal}`,
          ],
          [
            'Inmunizaciones DM-16',
            `${stats.immCoveragePct}% cobertura`,
            `Fichas: ${stats.immCount} | Dosis aplicadas: ${stats.immApplied} | Programadas: ${stats.immScheduled} | Faltantes: ${stats.immMissing}`,
          ],
          [
            'Grupos Prioritarios DM-07',
            `${stats.prioTotal} trabajadores`,
            `Alto: ${stats.prioHigh} | Moderado: ${stats.prioModerate} | Control: ${stats.prioControl} | Evoluciones: ${stats.prioEvolutions}`,
          ],
          [
            'Certificados Alto Riesgo',
            `${stats.certTotal} certificados`,
            `Vigentes: ${stats.certVigentes} | Por vencer: ${stats.certPorVencer} | Vencidos: ${stats.certVencidos}`,
          ],
          [
            'Botiquines e Inventario',
            `${stats.botCompliancePct}% cumplimiento botiquines`,
            `Inspecciones: ${stats.botCount} | Mantenimiento: ${stats.botMaintenanceCount} | Stock insumos: ${stats.invTotalStock} (${stats.invLowStock} bajo mínimo)`,
          ],
          [
            'Pendientes Operativos',
            `${stats.pendDonePct}% completado`,
            `Total: ${stats.pendTotal} | Completadas: ${stats.pendDone} | En progreso: ${stats.pendInProgress} | Vencidas: ${stats.pendOverdue}`,
          ],
        ],
      });

      const lastY =
        (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
          ?.finalY ?? 130;

      autoTable(doc, {
        startY: lastY + 6,
        margin: { left: m, right: m },
        theme: 'grid',
        headStyles: { fillColor: [11, 37, 69], textColor: 255, fontSize: 8 },
        bodyStyles: { fontSize: 7.5 },
        head: [
          ['Área Operativa', 'Trab.', 'Activos', 'EMO Vig.', 'MD-19', 'Reposo (d)', 'Priorit.', 'Cert.'],
        ],
        body: stats.areaRows.slice(0, 20).map((r) => [
          r.area,
          String(r.trabajadores),
          String(r.activos),
          String(r.emoVigentes),
          String(r.atenciones),
          String(r.reposoDias),
          String(r.prioritarios),
          String(r.certificados),
        ]),
      });

      doc.save(`Estadistica_Total_SSO_${new Date().toISOString().split('T')[0]}.pdf`);
      onNotify?.('Reporte PDF de Estadística Total descargado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('Error al generar el PDF de estadística total.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportTotalExcel = async () => {
    setExportingXlsx(true);
    try {
      const ExcelJSModule = await import('exceljs');
      const ExcelJS = (
        (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ??
        ExcelJSModule
      ) as typeof import('exceljs');
      const wb = new ExcelJS.Workbook();

      const wsSummary = wb.addWorksheet('Resumen Total');
      wsSummary.addRow(['ESTADÍSTICA TOTAL INTEGRAL — SISTEMA DOCUMENTAL SSO']);
      wsSummary.getRow(1).font = { bold: true, size: 13 };
      wsSummary.addRow(['Módulo / Indicador', 'Valor', 'Detalle']);
      wsSummary.getRow(2).font = { bold: true };
      [
        ['Población Total', stats.totalWorkers, `Activos: ${stats.activosCount} / Retirados: ${stats.retiradosCount}`],
        ['EMO Vigentes', stats.emoVigentes, `Cumplimiento: ${stats.emoCompliancePct}% (Próximos: ${stats.emoProximos}, Vencidos: ${stats.emoVencidos})`],
        ['Atenciones MD-19', stats.morbTotal, `Días reposo: ${stats.morbReposoTotal}`],
        ['Cobertura Vacunación', `${stats.immCoveragePct}%`, `Aplicadas: ${stats.immApplied} / Faltantes: ${stats.immMissing}`],
        ['Grupos Prioritarios', stats.prioTotal, `Alto: ${stats.prioHigh} / Evoluciones: ${stats.prioEvolutions}`],
        ['Certificados Alto Riesgo', stats.certTotal, `Vigentes: ${stats.certVigentes} / Vencidos: ${stats.certVencidos}`],
        ['Botiquines', `${stats.botCompliancePct}%`, `Inspecciones: ${stats.botCount} / Ítems NO OK: ${stats.botNoOkItems}`],
        ['Inventario Insumos', stats.invTotalStock, `Ítems catálogo: ${stats.invItemsCount} / Bajo mínimo: ${stats.invLowStock}`],
        ['Tareas Pendientes', `${stats.pendDonePct}%`, `Completadas: ${stats.pendDone} de ${stats.pendTotal}`],
      ].forEach((r) => wsSummary.addRow(r));
      wsSummary.getColumn(1).width = 28;
      wsSummary.getColumn(2).width = 18;
      wsSummary.getColumn(3).width = 56;

      const wsAreas = wb.addWorksheet('Por Área Operativa');
      wsAreas.addRow([
        'Área Operativa',
        'Trabajadores',
        'Activos',
        'EMO Vigentes',
        'Atenciones MD-19',
        'Días Reposo',
        'Grupos Prioritarios',
        'Certificados',
      ]);
      wsAreas.getRow(1).font = { bold: true };
      stats.areaRows.forEach((r) =>
        wsAreas.addRow([
          r.area,
          r.trabajadores,
          r.activos,
          r.emoVigentes,
          r.atenciones,
          r.reposoDias,
          r.prioritarios,
          r.certificados,
        ])
      );
      wsAreas.getColumn(1).width = 34;

      const wsVaccines = wb.addWorksheet('Inmunizaciones DM-16');
      wsVaccines.addRow(['Vacuna', 'Aplicadas', 'Programadas', 'Faltantes']);
      wsVaccines.getRow(1).font = { bold: true };
      stats.vaccineBreakdownList.forEach((v) =>
        wsVaccines.addRow([v.name, v.applied, v.scheduled, v.missing])
      );
      wsVaccines.getColumn(1).width = 30;

      const wsDx = wb.addWorksheet('Top Diagnósticos MD-19');
      wsDx.addRow(['Diagnóstico CIE-10', 'Atenciones']);
      wsDx.getRow(1).font = { bold: true };
      stats.topDiagnoses.forEach(([dx, count]) => wsDx.addRow([dx, count]));
      wsDx.getColumn(1).width = 48;

      const wsComp = wb.addWorksheet('Por Empresa');
      wsComp.addRow([
        'Empresa',
        'Áreas Cat.',
        'Trabajadores',
        'Activos',
        'Retirados',
        'EMO Vigentes',
        '% EMO',
        'Atenciones MD-19',
        'Días Reposo',
        'Vacunación %',
        'Grupos Prioritarios',
        'Certificados AR',
      ]);
      wsComp.getRow(1).font = { bold: true };
      companySummaryRows.forEach((c) =>
        wsComp.addRow([
          c.company,
          c.configuredAreasCount,
          c.trabajadores,
          c.activos,
          c.retirados,
          c.emoVigentes,
          c.emoCompliancePct,
          c.morbAtenciones,
          c.morbReposoDias,
          c.immCoveragePct,
          c.prioritarios,
          c.certificados,
        ])
      );
      wsComp.getColumn(1).width = 28;

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Estadistica_Total_SSO_${new Date().toISOString().split('T')[0]}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.('Libro Excel de Estadística Total exportado.', 'success');
    } catch (err) {
      console.error(err);
      onNotify?.('No se pudo exportar el Excel estadístico.', 'error');
    } finally {
      setExportingXlsx(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado y Acciones */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <EditableText
              id="totalStats.title"
              defaultText="Estadística Total Integral del Sistema SSO"
              as="h1"
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate"
            />
            <EditableText
              id="totalStats.subtitle"
              defaultText="Consolidado global en tiempo real de nómina, EMO PECS-SSA-DM-18, morbilidad MD-19, inmunizaciones, grupos prioritarios, certificados, botiquines, inventario y pendientes."
              as="p"
              className="text-xs text-slate-500 dark:text-slate-400"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Mes:</span>
            <input
              type="month"
              value={execMonth}
              onChange={(e) => setExecMonth(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={exportingExecPdf}
            onClick={() => void handleExportExecutivePdf()}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-sm"
            title="Descargar Informe Ejecutivo Mensual en PDF (1 clic)"
          >
            <Award className="w-4 h-4" />
            <span>{exportingExecPdf ? 'Generando...' : 'Informe Ejecutivo PDF'}</span>
          </button>
          <button
            type="button"
            disabled={exportingExecXlsx}
            onClick={() => void handleExportExecutiveExcel()}
            className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-sm"
            title="Descargar Informe Ejecutivo Mensual en Excel (1 clic)"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exportingExecXlsx ? 'Exportando...' : 'Informe Ejecutivo Excel'}</span>
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportTotalPdf()}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-sm"
          >
            <FileText className="w-4 h-4" />
            <span>{exportingPdf ? 'Generando PDF...' : 'Exportar PDF Total'}</span>
          </button>
          <button
            type="button"
            disabled={exportingXlsx}
            onClick={() => void handleExportTotalExcel()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>{exportingXlsx ? 'Exportando...' : 'Exportar Excel (.xlsx)'}</span>
          </button>
        </div>
      </div>

      {/* Selector de Vistas Estadísticas */}
      <SegmentedTabs
        ariaLabel="Vistas de Estadística Total"
        value={activeSubTab}
        onChange={setActiveSubTab}
        gridClassName="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
        className="no-print shadow-sm"
        items={[
          {
            id: 'overview',
            label: 'General Integral',
            icon: <BarChart3 className="w-4 h-4" />,
          },
          {
            id: 'companies',
            label: 'Por Empresa',
            icon: <Building2 className="w-4 h-4" />,
          },
          {
            id: 'areas',
            label: 'Por Áreas',
            icon: <Layers className="w-4 h-4" />,
          },
          {
            id: 'individual',
            label: 'Individual (Anual)',
            title: 'Individual (Anual por Paciente)',
            icon: <UserCheck className="w-4 h-4" />,
          },
          {
            id: 'safety',
            label: 'Accidentabilidad',
            title: 'Accidentabilidad y Ausentismo',
            icon: <ShieldCheck className="w-4 h-4" />,
          },
        ]}
      />

      {activeSubTab === 'safety' && (
        <SafetyIndicatorsPanel
          data={effectiveSafetyData}
          workers={workers}
          canEdit={canEditSafety && Boolean(onSaveSafetyData)}
          onSave={async (next, auditDetail) => {
            if (onSaveSafetyData) {
              await onSaveSafetyData(next, auditDetail);
            }
          }}
          onNotify={(msg, type) => onNotify?.(msg, type)}
        />
      )}

      {activeSubTab === 'companies' && (
        <CompanyStatsPanel
          companyAreas={companyAreas}
          datasets={sharedDatasets}
          isDark={isDark}
          onInspectCompanyAreas={(compName) => {
            setAreaTabCompany(compName);
            setActiveSubTab('areas');
          }}
          onInspectWorker={(wId) => {
            setIndividualWorkerId(wId);
            setActiveSubTab('individual');
          }}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'areas' && (
        <AreaStatsPanel
          companyAreas={companyAreas}
          operationalAreas={operationalAreas}
          datasets={sharedDatasets}
          isDark={isDark}
          initialCompany={areaTabCompany}
          onInspectWorker={(wId) => {
            setIndividualWorkerId(wId);
            setActiveSubTab('individual');
          }}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'individual' && (
        <IndividualPatientAnnualPanel
          datasets={sharedDatasets}
          isDark={isDark}
          initialWorkerId={individualWorkerId}
          onNotify={onNotify}
        />
      )}

      {activeSubTab === 'overview' && (
      <>
      {/* Filtros Globales */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-3.5 flex flex-wrap items-center gap-2.5 no-print">
        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-600 dark:text-slate-300 px-1">
          <Filter className="w-3.5 h-3.5 text-emerald-600" />
          <span>Filtros globales:</span>
        </div>

        <select
          value={filterCompany}
          onChange={(e) => {
            setFilterCompany(e.target.value);
            setFilterArea('');
          }}
          className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
        >
          <option value="">Empresa: Todas</option>
          {companyOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={filterArea}
          onChange={(e) => setFilterArea(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
        >
          <option value="">Área Operativa: Todas</option>
          {areaOptions.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) =>
            setFilterStatus(e.target.value as 'ALL' | 'Activo' | 'Retirado')
          }
          className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
        >
          <option value="ALL">Estado: Todos</option>
          <option value="Activo">Solo Activos</option>
          <option value="Retirado">Solo Retirados</option>
        </select>

        {hasWorkerFilter && (
          <button
            type="button"
            onClick={() => {
              setFilterCompany('');
              setFilterArea('');
              setFilterStatus('ALL');
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpiar</span>
          </button>
        )}
      </div>

      {/* 8 KPI Cards Totales */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>POBLACIÓN LABORAL</span>
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stats.totalWorkers}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Activos: <strong>{stats.activosCount}</strong> · Retirados:{' '}
            <strong>{stats.retiradosCount}</strong> · H:{' '}
            <strong>{stats.maleCount}</strong> / M:{' '}
            <strong>{stats.femaleCount}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-emerald-200 dark:border-emerald-900/50 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <span>EMO · {getBrandConfig().codes.dm18}</span>
            <Stethoscope className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {stats.emoCompliancePct}%{' '}
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              vigentes ({stats.emoVigentes}/{stats.emoEvaluated})
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Próximos: <strong>{stats.emoProximos}</strong> · Vencidos:{' '}
            <strong className="text-rose-600 dark:text-rose-400">
              {stats.emoVencidos}
            </strong>{' '}
            · Sin EMO: <strong>{stats.emoSinFecha}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-sky-200 dark:border-sky-900/50 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-sky-700 dark:text-sky-400">
            <span>MORBILIDAD MD-19</span>
            <Activity className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-sky-600 dark:text-sky-400 tabular-nums">
            {stats.morbTotal}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Enf. Común: <strong>{stats.morbEnfComun}</strong> · Accid.:{' '}
            <strong>{stats.morbAccidentes}</strong> · Reposo:{' '}
            <strong>{stats.morbReposoTotal} días</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-teal-200 dark:border-teal-900/50 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-teal-700 dark:text-teal-400">
            <span>INMUNIZACIONES DM-16</span>
            <Syringe className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-teal-600 dark:text-teal-400 tabular-nums">
            {stats.immCoveragePct}%{' '}
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              cobertura
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Aplicadas: <strong>{stats.immApplied}</strong> · Prog.:{' '}
            <strong>{stats.immScheduled}</strong> · Falt.:{' '}
            <strong>{stats.immMissing}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-amber-200 dark:border-amber-900/50 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-amber-700 dark:text-amber-400">
            <span>GRUPOS PRIORITARIOS</span>
            <HeartPulse className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
            {stats.prioTotal}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Riesgo Alto: <strong>{stats.prioHigh}</strong> · Moderado:{' '}
            <strong>{stats.prioModerate}</strong> · Evoluciones:{' '}
            <strong>{stats.prioEvolutions}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-indigo-200 dark:border-indigo-900/50 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-indigo-700 dark:text-indigo-400">
            <span>CERTIFICADOS ALTO RIESGO</span>
            <Award className="w-4 h-4" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {stats.certTotal}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Vigentes: <strong>{stats.certVigentes}</strong> · Por vencer:{' '}
            <strong>{stats.certPorVencer}</strong> · Venc.:{' '}
            <strong>{stats.certVencidos}</strong>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
            <span>BOTIQUINES E INVENTARIO</span>
            <BriefcaseMedical className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stats.botCompliancePct}%{' '}
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              botiquines OK
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Inspecciones: <strong>{stats.botCount}</strong> · Insumos:{' '}
            <strong>{stats.invItemsCount}</strong> ({stats.invLowStock} bajo mín.)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
            <span>PENDIENTES &amp; RIESGO CARDIO</span>
            <ListTodo className="w-4 h-4 text-purple-500" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {stats.pendDonePct}%{' '}
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              tareas ({stats.pendDone}/{stats.pendTotal})
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
            Vencidas: <strong>{stats.pendOverdue}</strong> · Riesgo Cardio Alto:{' '}
            <strong className="text-rose-600 dark:text-rose-400">
              {stats.cardioHigh}
            </strong>
          </div>
        </div>
      </div>

      {/* Gráficos Globales (6 paneles) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Demografía: Grupo de Edad y Sexo
          </h3>
          <div className="h-64">
            <canvas ref={chartAgeSexRef} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Vigencia de Exámenes Ocupacionales ({getBrandConfig().codes.dm18})
          </h3>
          <div className="h-64">
            <canvas ref={chartEmoRef} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Morbilidad MD-19: Tendencia Mensual de Atenciones
          </h3>
          <div className="h-64">
            <canvas ref={chartMorbRef} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Cobertura de Inmunizaciones por Vacuna (DM-16)
          </h3>
          <div className="h-64">
            <canvas ref={chartImmRef} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Perfil Nutricional (IMC) de Trabajadores Evaluados
          </h3>
          <div className="h-64">
            <canvas ref={chartNutRef} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-3">
            Certificados de Alto Riesgo Emitidos por Tipo
          </h3>
          <div className="h-64">
            <canvas ref={chartCertRiskRef} />
          </div>
        </div>
      </div>

      {/* Hallazgos Clínicos PECS-SSA-DM-18 + Top Diagnósticos MD-19 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Indicadores Clínicos {getBrandConfig().codes.dm18} &amp; Cardiometabólicos</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            {[
              { label: 'Glucosa alterada', value: stats.clinicalAlerts.glucosaAlterada },
              { label: 'Colesterol alto', value: stats.clinicalAlerts.colesterolAlto },
              { label: 'Triglicéridos altos', value: stats.clinicalAlerts.trigliceridosAltos },
              { label: 'Hemoglobina alterada', value: stats.clinicalAlerts.hgbAlterada },
              { label: 'Audiometría alterada', value: stats.clinicalAlerts.audiometriaAlterada },
              { label: 'Espirometría alterada', value: stats.clinicalAlerts.espirometriaAlterada },
              { label: 'Agudeza visual alt.', value: stats.clinicalAlerts.visualAlterada },
              { label: 'Consumo tabaco', value: stats.clinicalAlerts.tabacoSi },
              { label: 'Consumo alcohol', value: stats.clinicalAlerts.alcoholFrecuente },
              { label: 'Cintura/Talla Normal', value: stats.cardioNormal },
              { label: 'Cintura/Talla Alerta', value: stats.cardioAlert },
              { label: 'Cintura/Talla Alto', value: stats.cardioHigh },
            ].map((item) => (
              <div
                key={item.label}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70"
              >
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block truncate">
                  {item.label}
                </span>
                <strong className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {item.value}
                </strong>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-sky-600" />
            <span>Top 10 Diagnósticos CIE-10 (Morbilidad MD-19)</span>
          </h3>
          {stats.topDiagnoses.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              Sin diagnósticos registrados con los filtros actuales.
            </p>
          ) : (
            <div className="space-y-2">
              {stats.topDiagnoses.map(([dx, count], idx) => {
                const pct =
                  stats.morbTotal > 0 ? Math.round((count / stats.morbTotal) * 100) : 0;
                return (
                  <div key={dx} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                        {idx + 1}. {dx}
                      </span>
                      <span className="font-extrabold text-sky-700 dark:text-sky-400 tabular-nums shrink-0">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-600 dark:bg-sky-500 rounded-full"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Estadística Completa de todo el apartado PECS-SSA-DM-18 (56 Columnas) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Estadística Integral {getBrandConfig().codes.dm18} (Biometría, Química, Laboratorio y Especiales)</span>
          </h3>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            HGB prom: {stats.dm18Full.hgb.avg ?? '—'} g/dL · HTO prom: {stats.dm18Full.hto.avg ?? '—'}% · IMC prom: {stats.dm18Full.avgImc ?? '—'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2 px-2.5">Química Sanguínea</th>
                  <th className="py-2 px-2.5 text-center">Eval.</th>
                  <th className="py-2 px-2.5 text-center">Normal</th>
                  <th className="py-2 px-2.5 text-center">Alterado</th>
                  <th className="py-2 px-2.5 text-center">Prom.</th>
                  <th className="py-2 px-2.5 text-center">% Alt.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stats.dm18Full.chemistry.map((c) => (
                  <tr key={c.key}>
                    <td className="py-1.5 px-2.5 font-bold text-slate-800 dark:text-slate-100">
                      {c.label}
                    </td>
                    <td className="py-1.5 px-2.5 text-center tabular-nums">{c.evaluated}</td>
                    <td className="py-1.5 px-2.5 text-center text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                      {c.normal}
                    </td>
                    <td className="py-1.5 px-2.5 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                      {c.altered}
                    </td>
                    <td className="py-1.5 px-2.5 text-center tabular-nums">
                      {c.avg !== null ? `${c.avg} ${c.unit}` : '—'}
                    </td>
                    <td className="py-1.5 px-2.5 text-center font-bold tabular-nums">
                      {c.alteredPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3">
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 px-2.5">Exámenes Especiales y Lab.</th>
                    <th className="py-2 px-2.5 text-center">Eval.</th>
                    <th className="py-2 px-2.5 text-center">Normal</th>
                    <th className="py-2 px-2.5 text-center">Hallazgo</th>
                    <th className="py-2 px-2.5 text-center">% Alt.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stats.dm18Full.laboratory.map((l) => (
                    <tr key={l.key}>
                      <td className="py-1.5 px-2.5 font-bold text-purple-700 dark:text-purple-300">
                        Lab · {l.label}
                      </td>
                      <td className="py-1.5 px-2.5 text-center tabular-nums">{l.evaluated}</td>
                      <td className="py-1.5 px-2.5 text-center text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                        {l.normalOrNegative}
                      </td>
                      <td className="py-1.5 px-2.5 text-center text-rose-600 dark:text-rose-400 font-bold tabular-nums">
                        {l.alteredOrPositive}
                      </td>
                      <td className="py-1.5 px-2.5 text-center font-bold tabular-nums">
                        {l.alteredPct}%
                      </td>
                    </tr>
                  ))}
                  {stats.dm18Full.specialExams.map((s) => (
                    <tr key={s.key}>
                      <td className="py-1.5 px-2.5 font-bold text-slate-800 dark:text-slate-100">
                        {s.label}
                      </td>
                      <td className="py-1.5 px-2.5 text-center tabular-nums">{s.evaluated}</td>
                      <td className="py-1.5 px-2.5 text-center text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                        {s.normal}
                      </td>
                      <td className="py-1.5 px-2.5 text-center text-amber-600 dark:text-amber-400 font-bold tabular-nums">
                        {s.altered}
                      </td>
                      <td className="py-1.5 px-2.5 text-center font-bold tabular-nums">
                        {s.alteredPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Consolidado por Área Operativa */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-600" />
            <span>Consolidado Estadístico por Área Operativa ({stats.areaRows.length})</span>
          </h3>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5" />
            <span>Movimientos inventario: {stats.invMovementsCount}</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Área Operativa</th>
                <th className="py-2.5 px-3 text-center">Trabajadores</th>
                <th className="py-2.5 px-3 text-center">Activos</th>
                <th className="py-2.5 px-3 text-center">EMO Vigentes</th>
                <th className="py-2.5 px-3 text-center">Atenciones MD-19</th>
                <th className="py-2.5 px-3 text-center">Días Reposo</th>
                <th className="py-2.5 px-3 text-center">Grupos Prioritarios</th>
                <th className="py-2.5 px-3 text-center">Certificados AR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.areaRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-slate-400 dark:text-slate-500"
                  >
                    No hay registros para mostrar con los filtros actuales.
                  </td>
                </tr>
              ) : (
                stats.areaRows.map((row) => (
                  <tr
                    key={row.area}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                  >
                    <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                      {row.area}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                      {row.trabajadores}
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {row.activos}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {row.emoVigentes}
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {row.atenciones}
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {row.reposoDias}
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {row.prioritarios}
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {row.certificados}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
