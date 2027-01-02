import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  forwardRef,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import { getBrandConfig } from '../utils/brandingConfig';
import {
  ArrowUpDown,
  Award,
  BarChart3,
  Check,
  ChevronRight,
  CloudUpload,
  Edit2,
  Eye,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  PieChart,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { EditableText } from './EditableText';
import { SegmentedTabs } from './SegmentedTabs';
import {
  BASE_PROTOCOLS,
  calculateAgeFromBirthDate,
  cloneDefaultConfinedEvaluation,
  cloneDefaultElectricalEvaluation,
  CONFINED_EVAL_SECTIONS,
  ELECTRICAL_ACTIVITY_FIELDS,
  ELECTRICAL_INSPECTION_FIELDS,
  getWorkAreaLabel,
  isValidCedula10,
  MONTHS,
  normalizeCedulaInput,
  sanitizeCedulaDigits,
  type AptitudeStatus,
  type CertificateRecord,
  type ConfinedSpecificEvaluation,
  type ElectricalSpecificEvaluation,
  type ProtocolTemplates,
  type RiskType,
  type UserAccount,
  type WorkerProfile,
} from '../types/sso';
import { daysUntilExpiry, ValidityBadge } from './SsoDashboard';
import { AutocompleteInput, AutocompleteTextarea } from './AutocompleteInput';
import {
  loadFieldHistory,
  mergeUniquePhrases,
  recordFieldPhrase,
  recordFieldPhrases,
  removeFieldPhrase,
} from '../utils/fieldSuggestions';

Chart.register(...registerables);

interface SignaturePadHandle {
  clear: () => void;
  getDataUrl: () => string | null;
  hasStrokes: () => boolean;
}

const SignaturePad = forwardRef<
  SignaturePadHandle,
  { onDrawStart?: () => void }
>(function SignaturePad({ onDrawStart }, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasStrokesRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      if (hasStrokesRef.current) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && canvas.width !== Math.round(rect.width)) {
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
      }
    };
    resize();
    window.addEventListener('resize', resize);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(canvas);
    return () => {
      window.removeEventListener('resize', resize);
      if (observer) observer.disconnect();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    clear() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasStrokesRef.current = false;
    },
    getDataUrl() {
      const canvas = canvasRef.current;
      if (!canvas || !hasStrokesRef.current) return null;
      const tmp = document.createElement('canvas');
      tmp.width = 300;
      tmp.height = 100;
      const tCtx = tmp.getContext('2d');
      if (tCtx) tCtx.drawImage(canvas, 0, 0, 300, 100);
      return tmp.toDataURL('image/png');
    },
    hasStrokes() {
      return hasStrokesRef.current;
    },
  }));

  const getPos = (
    e: MouseEvent<HTMLCanvasElement> | TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e && e.touches[0]) {
      return {
        x: e.touches[0].clientX - rect.left,
        y: e.touches[0].clientY - rect.top,
      };
    }
    const me = e as MouseEvent<HTMLCanvasElement>;
    return { x: me.clientX - rect.left, y: me.clientY - rect.top };
  };

  const handleStart = (
    e: MouseEvent<HTMLCanvasElement> | TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    hasStrokesRef.current = true;
    if (onDrawStart) onDrawStart();
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const handleMove = (
    e: MouseEvent<HTMLCanvasElement> | TouchEvent<HTMLCanvasElement>
  ) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0b2545';
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handleEnd = () => {
    drawingRef.current = false;
  };

  return (
    <canvas
      ref={canvasRef}
      onMouseDown={handleStart}
      onMouseMove={handleMove}
      onMouseUp={handleEnd}
      onMouseLeave={handleEnd}
      onTouchStart={handleStart}
      onTouchMove={handleMove}
      onTouchEnd={handleEnd}
      className="sig-pad w-full h-24 bg-slate-50 border border-dashed border-slate-300 dark:border-slate-600 rounded-lg"
    />
  );
});

interface CertificateFormProps {
  initialCert: CertificateRecord | null;
  prefillWorker: WorkerProfile | null;
  records: CertificateRecord[];
  operationalAreas?: string[];
  isDark: boolean;
  nextRegNumber: string;
  workers: WorkerProfile[];
  protocolTemplates: ProtocolTemplates;
  currentUser: UserAccount;
  onSaveTemplates: (templates: ProtocolTemplates) => Promise<void>;
  onRestoreDefaultTemplates: () => Promise<void>;
  onSaveCertificate: (cert: CertificateRecord, downloadPdf: boolean) => Promise<void>;
  onOpenPreview: (cert: CertificateRecord) => void;
  onDownloadPdf: (cert: CertificateRecord) => void;
  onViewAllRecords: () => void;
  canEdit?: boolean;
  onEditCertificate?: (cert: CertificateRecord) => void;
  onDeleteCertificate?: (id: string) => void;
  onCancel: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function computeExpiry(issueDate: string, validityType: string): string {
  if (!issueDate) return '';
  const d = new Date(`${issueDate}T00:00:00`);
  if (validityType === '1_day') {
    d.setDate(d.getDate() + 1);
  } else {
    d.setMonth(d.getMonth() + parseInt(validityType, 10));
  }
  return d.toISOString().split('T')[0];
}

export function CertificateForm({
  initialCert,
  prefillWorker,
  records,
  operationalAreas = [],
  isDark,
  nextRegNumber,
  workers,
  protocolTemplates,
  currentUser,
  onSaveTemplates,
  onRestoreDefaultTemplates,
  onSaveCertificate,
  onOpenPreview,
  onDownloadPdf,
  onViewAllRecords,
  canEdit,
  onEditCertificate,
  onDeleteCertificate,
  onCancel,
  onNotify,
}: CertificateFormProps) {
  const effectiveCanEdit = canEdit ?? currentUser.role !== 'supervisor';
  const todayStr = new Date().toISOString().split('T')[0];

  const [activeSectionTab, setActiveSectionTab] = useState<
    'form' | 'stats' | 'workers' | 'charts'
  >('form');
  const [statsMonthFilter, setStatsMonthFilter] = useState<string>('ALL');
  const [statsAreaFilter, setStatsAreaFilter] = useState<string>('ALL');
  const [workerStatsSort, setWorkerStatsSort] = useState<'desc' | 'asc'>('desc');
  const [workerStatsRiskFilter, setWorkerStatsRiskFilter] = useState<'all' | RiskType>('all');
  const [workerStatsSearch, setWorkerStatsSearch] = useState('');
  const [exportingReport, setExportingReport] = useState<'pdf' | 'excel' | null>(null);
  const risksCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const aptCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const workerStatsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const risksChartRef = useRef<Chart | null>(null);
  const aptChartRef = useRef<Chart | null>(null);
  const workerStatsChartRef = useRef<Chart | null>(null);

  const [openSections, setOpenSections] = useState({
    trabajador: false,
    signos: false,
    evaluaciones: false,
    aptitud: false,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const normalizeStatsArea = (raw?: string): string => {
    const clean = String(raw || '').trim();
    return clean || 'Sin área asignada';
  };

  const formatYearMonthLabel = (ym: string): string => {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || 'Sin fecha';
    const [year, monthCode] = ym.split('-');
    const found = MONTHS.find((m) => m.code === monthCode);
    return found ? `${found.name} ${year}` : ym;
  };

  const availableStatsMonths = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      const ym = (r.issueDate || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records]);

  const availableStatsAreas = useMemo(() => {
    const map = new Map<string, string>();
    operationalAreas.forEach((a) => {
      const clean = String(a || '').trim();
      if (clean) map.set(clean.toUpperCase(), clean);
    });
    records.forEach((r) => {
      const area = normalizeStatsArea(r.projectArea);
      if (!map.has(area.toUpperCase())) map.set(area.toUpperCase(), area);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [records, operationalAreas]);

  const filteredStatsRecords = useMemo(() => {
    return records.filter((r) => {
      if (statsMonthFilter !== 'ALL') {
        const ym = (r.issueDate || '').slice(0, 7);
        if (ym !== statsMonthFilter) return false;
      }
      if (statsAreaFilter !== 'ALL') {
        const area = normalizeStatsArea(r.projectArea).toUpperCase();
        if (area !== statsAreaFilter.toUpperCase()) return false;
      }
      return true;
    });
  }, [records, statsMonthFilter, statsAreaFilter]);

  const kpiStats = useMemo(() => {
    let el = 0;
    let al = 0;
    let cf = 0;
    let aptos = 0;
    let rest = 0;
    let noApto = 0;
    let expiring = 0;
    let expired = 0;

    filteredStatsRecords.forEach((r) => {
      if ((r.risks || []).includes('electrico')) el++;
      if ((r.risks || []).includes('alturas')) al++;
      if ((r.risks || []).includes('confinados')) cf++;

      const d = daysUntilExpiry(r.expiryDate);
      if (d < 0) expired++;
      else if (d <= 30) expiring++;

      if (r.aptitude === 'APTO' && d >= 0) aptos++;
      if (r.aptitude === 'APTO CON RESTRICCIONES') rest++;
      else if (r.aptitude !== 'APTO') noApto++;
    });

    const aptosPct = filteredStatsRecords.length
      ? Math.round((aptos / filteredStatsRecords.length) * 100)
      : 0;
    return {
      total: filteredStatsRecords.length,
      el,
      al,
      cf,
      aptos,
      rest,
      noApto,
      expiring,
      expired,
      aptosPct,
    };
  }, [filteredStatsRecords]);

  const areaAndMonthAnalytics = useMemo(() => {
    interface AreaRow {
      key: string;
      area: string;
      electrico: number;
      alturas: number;
      confinados: number;
      totalCerts: number;
      totalRisks: number;
    }
    const areaMap = new Map<string, AreaRow>();

    filteredStatsRecords.forEach((r) => {
      const areaLabel = normalizeStatsArea(r.projectArea);
      const key = areaLabel.toUpperCase();
      const row = areaMap.get(key) || {
        key,
        area: areaLabel,
        electrico: 0,
        alturas: 0,
        confinados: 0,
        totalCerts: 0,
        totalRisks: 0,
      };
      row.totalCerts += 1;
      const rList = r.risks || [];
      if (rList.includes('electrico')) {
        row.electrico += 1;
        row.totalRisks += 1;
      }
      if (rList.includes('alturas')) {
        row.alturas += 1;
        row.totalRisks += 1;
      }
      if (rList.includes('confinados')) {
        row.confinados += 1;
        row.totalRisks += 1;
      }
      areaMap.set(key, row);
    });

    const areaRows = Array.from(areaMap.values()).sort(
      (a, b) => b.totalCerts - a.totalCerts || b.totalRisks - a.totalRisks || a.area.localeCompare(b.area)
    );

    const activeAreaColumns = Array.from(
      new Set(filteredStatsRecords.map((r) => normalizeStatsArea(r.projectArea)))
    ).sort((a, b) => a.localeCompare(b));

    interface MonthRow {
      ym: string;
      label: string;
      byArea: Record<string, number>;
      electrico: number;
      alturas: number;
      confinados: number;
      totalCerts: number;
      totalRisks: number;
    }

    const monthMap = new Map<string, MonthRow>();
    filteredStatsRecords.forEach((r) => {
      const rawYm = (r.issueDate || '').slice(0, 7);
      const ym = /^\d{4}-\d{2}$/.test(rawYm) ? rawYm : 'SIN_FECHA';
      const areaLabel = normalizeStatsArea(r.projectArea);
      const row = monthMap.get(ym) || {
        ym,
        label: ym === 'SIN_FECHA' ? 'Sin fecha' : formatYearMonthLabel(ym),
        byArea: {},
        electrico: 0,
        alturas: 0,
        confinados: 0,
        totalCerts: 0,
        totalRisks: 0,
      };
      row.totalCerts += 1;
      row.byArea[areaLabel] = (row.byArea[areaLabel] || 0) + 1;
      const rList = r.risks || [];
      if (rList.includes('electrico')) {
        row.electrico += 1;
        row.totalRisks += 1;
      }
      if (rList.includes('alturas')) {
        row.alturas += 1;
        row.totalRisks += 1;
      }
      if (rList.includes('confinados')) {
        row.confinados += 1;
        row.totalRisks += 1;
      }
      monthMap.set(ym, row);
    });

    const monthRows = Array.from(monthMap.values()).sort((a, b) => b.ym.localeCompare(a.ym));

    return {
      areaRows,
      activeAreaColumns,
      monthRows,
      grandTotalCerts: filteredStatsRecords.length,
      grandTotalRisks: areaRows.reduce((acc, x) => acc + x.totalRisks, 0),
      grandElectrico: areaRows.reduce((acc, x) => acc + x.electrico, 0),
      grandAlturas: areaRows.reduce((acc, x) => acc + x.alturas, 0),
      grandConfinados: areaRows.reduce((acc, x) => acc + x.confinados, 0),
    };
  }, [filteredStatsRecords]);

  const workerRiskAnalytics = useMemo(() => {
    interface WorkerWorkStat {
      key: string;
      workerId: string;
      workerName: string;
      workerRole: string;
      totalCerts: number;
      totalRiskTasks: number;
      electricoCount: number;
      alturasCount: number;
      confinadosCount: number;
      activities: string[];
      latestIssueDate: string;
      latestAptitude: AptitudeStatus;
    }

    const map = new Map<string, WorkerWorkStat>();

    filteredStatsRecords.forEach((r) => {
      const normId = normalizeCedulaInput(r.workerId);
      const cleanName = (r.workerName || 'SIN NOMBRE').trim();
      const key = normId || cleanName.toUpperCase();
      if (!key) return;

      const existing = map.get(key) || {
        key,
        workerId: normId || r.workerId || '—',
        workerName: cleanName,
        workerRole: r.workerRole || '—',
        totalCerts: 0,
        totalRiskTasks: 0,
        electricoCount: 0,
        alturasCount: 0,
        confinadosCount: 0,
        activities: [],
        latestIssueDate: '',
        latestAptitude: r.aptitude,
      };

      existing.totalCerts += 1;
      const riskList = r.risks || [];
      if (riskList.includes('electrico')) {
        existing.electricoCount += 1;
        existing.totalRiskTasks += 1;
      }
      if (riskList.includes('alturas')) {
        existing.alturasCount += 1;
        existing.totalRiskTasks += 1;
      }
      if (riskList.includes('confinados')) {
        existing.confinadosCount += 1;
        existing.totalRiskTasks += 1;
      }

      const act = (r.activityToPerform || '').trim();
      if (act && !existing.activities.includes(act)) {
        existing.activities.push(act);
      }
      if ((r.issueDate || '') >= existing.latestIssueDate) {
        existing.latestIssueDate = r.issueDate || '';
        existing.latestAptitude = r.aptitude;
        if (r.workerRole) existing.workerRole = r.workerRole;
      }

      map.set(key, existing);
    });

    const allDesc = Array.from(map.values()).sort(
      (a, b) =>
        b.totalCerts - a.totalCerts ||
        b.totalRiskTasks - a.totalRiskTasks ||
        a.workerName.localeCompare(b.workerName)
    );

    const topWorker = allDesc[0] || null;
    const bottomWorker =
      allDesc.length > 0 ? allDesc[allDesc.length - 1] : null;
    const avgCerts =
      allDesc.length > 0
        ? (filteredStatsRecords.length / allDesc.length).toFixed(1)
        : '0';

    const evaluatedKeys = new Set(allDesc.map((item) => item.key));
    const workersWithoutCerts = workers.filter((w) => {
      const k = normalizeCedulaInput(w.workerId) || (w.workerName || '').trim().toUpperCase();
      return (w.estado || 'Activo') !== 'Retirado' && k && !evaluatedKeys.has(k);
    }).length;

    const q = workerStatsSearch.trim().toLowerCase();
    const filteredList = allDesc
      .filter((item) => {
        if (workerStatsRiskFilter === 'electrico' && item.electricoCount === 0) return false;
        if (workerStatsRiskFilter === 'alturas' && item.alturasCount === 0) return false;
        if (workerStatsRiskFilter === 'confinados' && item.confinadosCount === 0) return false;
        if (!q) return true;
        return (
          item.workerName.toLowerCase().includes(q) ||
          item.workerId.toLowerCase().includes(q) ||
          item.workerRole.toLowerCase().includes(q) ||
          item.activities.some((a) => a.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const diff =
          workerStatsSort === 'desc'
            ? b.totalCerts - a.totalCerts || b.totalRiskTasks - a.totalRiskTasks
            : a.totalCerts - b.totalCerts || a.totalRiskTasks - b.totalRiskTasks;
        return diff !== 0 ? diff : a.workerName.localeCompare(b.workerName);
      });

    return {
      allDesc,
      filteredList,
      topWorker,
      bottomWorker,
      avgCerts,
      workersWithoutCerts,
    };
  }, [filteredStatsRecords, workers, workerStatsSort, workerStatsRiskFilter, workerStatsSearch]);

  useEffect(() => {
    const showCharts = activeSectionTab === 'charts';
    const showWorkers = activeSectionTab === 'workers';

    if (!showCharts) {
      if (risksChartRef.current) {
        risksChartRef.current.destroy();
        risksChartRef.current = null;
      }
      if (aptChartRef.current) {
        aptChartRef.current.destroy();
        aptChartRef.current = null;
      }
    }
    if (!showWorkers) {
      if (workerStatsChartRef.current) {
        workerStatsChartRef.current.destroy();
        workerStatsChartRef.current = null;
      }
    }
    if (!showCharts && !showWorkers) {
      return;
    }

    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148, 163, 184, 0.15)'
      : 'rgba(203, 213, 225, 0.5)';

    if (showCharts && risksCanvasRef.current) {
      if (risksChartRef.current) risksChartRef.current.destroy();
      risksChartRef.current = new Chart(risksCanvasRef.current, {
        type: 'bar',
        data: {
          labels: ['Eléctrico', 'Alturas', 'Confinados'],
          datasets: [
            {
              data: [kpiStats.el, kpiStats.al, kpiStats.cf],
              backgroundColor: ['#f59e0b', '#10b981', '#06b6d4'],
              borderRadius: 8,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: textColor }, grid: { color: gridColor } },
            y: {
              beginAtZero: true,
              ticks: { precision: 0, color: textColor },
              grid: { color: gridColor },
            },
          },
        },
      });
    }

    if (showCharts && aptCanvasRef.current) {
      if (aptChartRef.current) aptChartRef.current.destroy();
      let aptCount = 0;
      let restCount = 0;
      let noAptoCount = 0;
      filteredStatsRecords.forEach((r) => {
        if (r.aptitude === 'APTO') aptCount++;
        else if (r.aptitude === 'APTO CON RESTRICCIONES') restCount++;
        else noAptoCount++;
      });

      aptChartRef.current = new Chart(aptCanvasRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Apto', 'Con Restricciones', 'No Apto / Temp.'],
          datasets: [
            {
              data: [aptCount, restCount, noAptoCount],
              backgroundColor: ['#10b981', '#f59e0b', '#e11d48'],
              borderWidth: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: textColor } },
          },
        },
      });
    }

    if (showWorkers && workerStatsCanvasRef.current) {
      if (workerStatsChartRef.current) workerStatsChartRef.current.destroy();
      const chartRows = workerRiskAnalytics.filteredList.slice(0, 10);
      workerStatsChartRef.current = new Chart(workerStatsCanvasRef.current, {
        type: 'bar',
        data: {
          labels: chartRows.map((w) =>
            w.workerName.length > 26
              ? `${w.workerName.slice(0, 24)}…`
              : w.workerName
          ),
          datasets: [
            {
              label: 'Eléctrico',
              data: chartRows.map((w) => w.electricoCount),
              backgroundColor: '#f59e0b',
              borderRadius: 4,
            },
            {
              label: 'Alturas',
              data: chartRows.map((w) => w.alturasCount),
              backgroundColor: '#10b981',
              borderRadius: 4,
            },
            {
              label: 'Confinados',
              data: chartRows.map((w) => w.confinadosCount),
              backgroundColor: '#06b6d4',
              borderRadius: 4,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: textColor } },
          },
          scales: {
            x: {
              stacked: true,
              beginAtZero: true,
              ticks: { precision: 0, color: textColor },
              grid: { color: gridColor },
            },
            y: {
              stacked: true,
              ticks: { color: textColor, font: { size: 11 } },
              grid: { display: false },
            },
          },
        },
      });
    }

    const resizeTimer = window.setTimeout(() => {
      risksChartRef.current?.resize();
      aptChartRef.current?.resize();
      workerStatsChartRef.current?.resize();
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      if (risksChartRef.current) {
        risksChartRef.current.destroy();
        risksChartRef.current = null;
      }
      if (aptChartRef.current) {
        aptChartRef.current.destroy();
        aptChartRef.current = null;
      }
      if (workerStatsChartRef.current) {
        workerStatsChartRef.current.destroy();
        workerStatsChartRef.current = null;
      }
    };
  }, [
    activeSectionTab,
    filteredStatsRecords,
    isDark,
    kpiStats.el,
    kpiStats.al,
    kpiStats.cf,
    workerRiskAnalytics.filteredList,
  ]);

  const [risks, setRisks] = useState<RiskType[]>(
    initialCert?.risks || ['electrico']
  );
  const [companyName, setCompanyName] = useState(
    initialCert?.companyName || prefillWorker?.company || 'PECSAMBIENTE'
  );
  const [regNumber, setRegNumber] = useState(
    initialCert?.regNumber || nextRegNumber
  );
  const [issueDate, setIssueDate] = useState(
    initialCert?.issueDate || todayStr
  );
  const [validityType, setValidityType] = useState(
    initialCert?.validityType || '12'
  );
  const [expiryDate, setExpiryDate] = useState(
    initialCert?.expiryDate || computeExpiry(todayStr, '12')
  );

  const [workerName, setWorkerName] = useState(
    initialCert?.workerName || prefillWorker?.workerName || ''
  );
  const [workerId, setWorkerId] = useState(
    initialCert?.workerId || prefillWorker?.workerId || ''
  );
  const [workerAge, setWorkerAge] = useState(
    initialCert?.workerAge ||
      calculateAgeFromBirthDate(prefillWorker?.birthDate) ||
      prefillWorker?.workerAge ||
      ''
  );
  const [workerRole, setWorkerRole] = useState(
    initialCert?.workerRole || prefillWorker?.workerRole || ''
  );
  const [projectArea, setProjectArea] = useState(
    initialCert?.projectArea ||
      prefillWorker?.workArea ||
      'Puerto Francisco de Orellana (El Coca)'
  );
  const [riskSpec, setRiskSpec] = useState(initialCert?.riskSpec || '');
  const [workerMedications, setWorkerMedications] = useState(
    initialCert?.workerMedications || prefillWorker?.workerMedications || ''
  );
  const [activityToPerform, setActivityToPerform] = useState(
    initialCert?.activityToPerform || ''
  );
  const [showAutocomplete, setShowAutocomplete] = useState(false);

  // Vital signs
  const [vSys, setVSys] = useState(initialCert?.vitals?.sys || '118');
  const [vDia, setVDia] = useState(initialCert?.vitals?.dia || '76');
  const [vHr, setVHr] = useState(initialCert?.vitals?.hr || '72');
  const [vRpm, setVRpm] = useState(initialCert?.vitals?.rpm || '16');
  const [vSpo2, setVSpo2] = useState(initialCert?.vitals?.spo2 || '98');
  const [vGlu, setVGlu] = useState(initialCert?.vitals?.glu || '');
  const [vWeight, setVWeight] = useState(initialCert?.vitals?.weight || '');

  // Protocol items & checks
  const [activeProtocolItems, setActiveProtocolItems] = useState<ProtocolTemplates>(() => {
    if (initialCert?.customProtocols) {
      return {
        electrico:
          initialCert.customProtocols.electrico?.med.map((m) => m.label) ||
          protocolTemplates.electrico,
        alturas:
          initialCert.customProtocols.alturas?.med.map((m) => m.label) ||
          protocolTemplates.alturas,
        confinados:
          initialCert.customProtocols.confinados?.med.map((m) => m.label) ||
          protocolTemplates.confinados,
      };
    }
    return protocolTemplates;
  });

  const [checks, setChecks] = useState<Record<string, string>>(
    initialCert?.checks || {}
  );
  const [newItemInputs, setNewItemInputs] = useState<Record<RiskType, string>>({
    electrico: '',
    alturas: '',
    confinados: '',
  });

  // Vestibular
  const [includeVestibular, setIncludeVestibular] = useState<boolean>(() =>
    initialCert ? Boolean(initialCert.vestibular) : true
  );
  const [romberg, setRomberg] = useState(
    initialCert?.vestibular?.romberg || 'APTO (Negativo / Normal)'
  );
  const [unterberger, setUnterberger] = useState(
    initialCert?.vestibular?.unterberger || 'APTO (Negativo < 45°)'
  );
  const [vestAngle, setVestAngle] = useState(
    initialCert?.vestibular?.angle || '12'
  );

  // Espacios Confinados — evaluación específica
  const [includeConfinedEval, setIncludeConfinedEval] = useState<boolean>(() =>
    initialCert ? Boolean(initialCert.confinedEval) : true
  );
  const [confinedEval, setConfinedEval] = useState<ConfinedSpecificEvaluation>(() => {
    if (initialCert?.confinedEval) {
      const def = cloneDefaultConfinedEvaluation();
      return {
        antecedentes: { ...def.antecedentes, ...(initialCert.confinedEval.antecedentes || {}) },
        inspeccion: { ...def.inspeccion, ...(initialCert.confinedEval.inspeccion || {}) },
        examenFisico: { ...def.examenFisico, ...(initialCert.confinedEval.examenFisico || {}) },
      };
    }
    return cloneDefaultConfinedEvaluation();
  });

  // Trabajos Eléctricos — evaluación específica
  const [includeElectricalEval, setIncludeElectricalEval] = useState<boolean>(() =>
    initialCert ? Boolean(initialCert.electricalEval) : true
  );
  const [electricalEval, setElectricalEval] = useState<ElectricalSpecificEvaluation>(() => {
    if (initialCert?.electricalEval) {
      const def = cloneDefaultElectricalEvaluation();
      return {
        inspeccion: { ...def.inspeccion, ...(initialCert.electricalEval.inspeccion || {}) },
        actividades: { ...def.actividades, ...(initialCert.electricalEval.actividades || {}) },
      };
    }
    return cloneDefaultElectricalEvaluation();
  });
  const [activeClinicalField, setActiveClinicalField] = useState<string | null>(null);
  const [fieldHistory, setFieldHistory] = useState<Record<string, string[]>>(() =>
    loadFieldHistory()
  );

  const suggestionsByField = useMemo(() => {
    const evalKey = (rk: RiskType) => `cert.eval.${rk}`;
    const evalsFromCerts = (rk: RiskType) =>
      records.flatMap((r) => r.customProtocols?.[rk]?.med.map((m) => m.label) || []);

    return {
      companyName: mergeUniquePhrases(
        fieldHistory['cert.companyName'] || [],
        records.map((r) => r.companyName),
        ['PECKSAMBIENTE S.A.']
      ),
      workerRole: mergeUniquePhrases(
        fieldHistory['cert.workerRole'] || [],
        fieldHistory['morb.cargo'] || [],
        fieldHistory['workers.role'] || [],
        records.map((r) => r.workerRole),
        workers.map((w) => w.workerRole)
      ),
      projectArea: mergeUniquePhrases(
        fieldHistory['cert.projectArea'] || [],
        operationalAreas,
        records.map((r) => r.projectArea),
        ['Puerto Francisco de Orellana (El Coca)']
      ),
      riskSpec: mergeUniquePhrases(
        fieldHistory['cert.riskSpec'] || [],
        records.map((r) => r.riskSpec)
      ),
      workerMedications: mergeUniquePhrases(
        fieldHistory['cert.workerMedications'] || [],
        fieldHistory['morb.medicacion'] || [],
        records.map((r) => r.workerMedications),
        workers.map((w) => w.workerMedications)
      ),
      activityToPerform: mergeUniquePhrases(
        fieldHistory['cert.activityToPerform'] || [],
        records.map((r) => r.activityToPerform)
      ),
      medicalNotes: mergeUniquePhrases(
        fieldHistory['cert.medicalNotes'] || [],
        records.map((r) => r.medicalNotes)
      ),
      ssoOfficer: mergeUniquePhrases(
        fieldHistory['cert.ssoOfficer'] || [],
        records.map((r) => r.ssoOfficer)
      ),
      doctorName: mergeUniquePhrases(
        fieldHistory['cert.doctorName'] || [],
        records.map((r) => r.doctorName)
      ),
      evalElectrico: mergeUniquePhrases(
        fieldHistory[evalKey('electrico')] || [],
        evalsFromCerts('electrico'),
        protocolTemplates.electrico,
        BASE_PROTOCOLS.electrico.med
      ),
      evalAlturas: mergeUniquePhrases(
        fieldHistory[evalKey('alturas')] || [],
        evalsFromCerts('alturas'),
        protocolTemplates.alturas,
        BASE_PROTOCOLS.alturas.med
      ),
      evalConfinados: mergeUniquePhrases(
        fieldHistory[evalKey('confinados')] || [],
        evalsFromCerts('confinados'),
        protocolTemplates.confinados,
        BASE_PROTOCOLS.confinados.med
      ),
    };
  }, [fieldHistory, records, workers, protocolTemplates, operationalAreas]);

  const handleRemoveSavedPhrase = (key: string, phrase: string) => {
    setFieldHistory(removeFieldPhrase(key, phrase));
  };

  // Aptitude & signatures
  const [aptitude, setAptitude] = useState<AptitudeStatus>(
    initialCert?.aptitude || 'APTO'
  );
  const [medicalNotes, setMedicalNotes] = useState(
    initialCert?.medicalNotes || ''
  );
  const [ssoOfficer, setSsoOfficer] = useState(
    initialCert?.ssoOfficer ||
      (currentUser.role === 'sso'
        ? currentUser.fullName
        : 'Lic. Jeferson Alexander Catota Proaño')
  );
  const [doctorName, setDoctorName] = useState(
    initialCert?.doctorName ||
      (currentUser.role === 'medico'
        ? currentUser.fullName
        : 'Dr. Andres Rivero')
  );
  const [includeSsoInPdf, setIncludeSsoInPdf] = useState(
    Boolean(initialCert?.includeSsoInPdf || initialCert?.sigSso)
  );
  const [includeDoctorInPdf, setIncludeDoctorInPdf] = useState(
    Boolean(initialCert?.includeDoctorInPdf || initialCert?.sigDoctor)
  );

  const ssoSigRef = useRef<SignaturePadHandle | null>(null);
  const doctorSigRef = useRef<SignaturePadHandle | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!initialCert) {
      setActiveProtocolItems(protocolTemplates);
    }
  }, [protocolTemplates, initialCert]);

  useEffect(() => {
    if (prefillWorker && !initialCert) {
      setWorkerName(prefillWorker.workerName);
      setWorkerId(prefillWorker.workerId);
      setWorkerAge(
        calculateAgeFromBirthDate(prefillWorker.birthDate) ||
          prefillWorker.workerAge
      );
      setWorkerRole(prefillWorker.workerRole);
      if (prefillWorker.company) {
        setCompanyName(prefillWorker.company);
      }
      if (prefillWorker.workArea) {
        setProjectArea(prefillWorker.workArea);
      }
      if (prefillWorker.workerMedications) {
        setWorkerMedications(prefillWorker.workerMedications);
      }
      if (prefillWorker.peso !== undefined && prefillWorker.peso !== '') {
        setVWeight((prev) => prev || String(prefillWorker.peso));
      }
    }
  }, [prefillWorker, initialCert]);

  const toggleRisk = (rk: RiskType) => {
    setRisks((prev) =>
      prev.includes(rk) ? prev.filter((item) => item !== rk) : [...prev, rk]
    );
  };

  const handleIssueDateChange = (val: string) => {
    setIssueDate(val);
    setExpiryDate(computeExpiry(val, validityType));
  };

  const handleValidityChange = (val: string) => {
    setValidityType(val);
    setExpiryDate(computeExpiry(issueDate, val));
  };

  const handleAddMedicalItem = async (rk: RiskType) => {
    const label = newItemInputs[rk].trim();
    if (!label) return;
    const updatedActiveList = activeProtocolItems[rk].includes(label)
      ? activeProtocolItems[rk]
      : [...activeProtocolItems[rk], label];
    const updatedTemplateList = protocolTemplates[rk].includes(label)
      ? protocolTemplates[rk]
      : [...protocolTemplates[rk], label];

    const updatedActive: ProtocolTemplates = {
      ...activeProtocolItems,
      [rk]: updatedActiveList,
    };
    const updatedTemplates: ProtocolTemplates = {
      ...protocolTemplates,
      [rk]: updatedTemplateList,
    };

    setActiveProtocolItems(updatedActive);
    setChecks((prev) => ({ ...prev, [`${rk}__med__${label}`]: 'APTO' }));
    setNewItemInputs((prev) => ({ ...prev, [rk]: '' }));
    setFieldHistory(recordFieldPhrase(`cert.eval.${rk}`, label));
    await onSaveTemplates(updatedTemplates);
    onNotify(
      `Evaluación "${label}" agregada y guardada para futuros certificados.`,
      'success'
    );
  };

  const handleRemoveMedicalItem = async (rk: RiskType, idx: number) => {
    const removedLabel = activeProtocolItems[rk][idx];
    const updatedActiveList = activeProtocolItems[rk].filter((_, i) => i !== idx);
    const updatedTemplateList = protocolTemplates[rk].filter(
      (item) => item !== removedLabel
    );

    const updatedActive: ProtocolTemplates = {
      ...activeProtocolItems,
      [rk]: updatedActiveList,
    };
    const updatedTemplates: ProtocolTemplates = {
      ...protocolTemplates,
      [rk]: updatedTemplateList,
    };

    setActiveProtocolItems(updatedActive);
    await onSaveTemplates(updatedTemplates);
    onNotify(
      `Evaluación "${removedLabel}" quitada y lista actualizada.`,
      'info'
    );
  };

  const handleMarkAllApto = () => {
    const nextChecks: Record<string, string> = { ...checks };
    risks.forEach((rk) => {
      activeProtocolItems[rk].forEach((label) => {
        nextChecks[`${rk}__med__${label}`] = 'APTO';
      });
    });
    setChecks(nextChecks);
    setRomberg('APTO (Negativo / Normal)');
    setUnterberger('APTO (Negativo < 45°)');
    onNotify('Todas las evaluaciones médicas marcadas como APTO.', 'success');
  };

  const matchedWorkers = (() => {
    const q = workerName.trim().toLowerCase();
    if (!q) return [];
    return workers
      .filter(
        (w) =>
          (w.workerName || '').toLowerCase().includes(q) ||
          (w.workerId || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  })();

  const handleSelectWorker = (w: WorkerProfile) => {
    setWorkerName(w.workerName);
    setWorkerId(w.workerId);
    setWorkerAge(calculateAgeFromBirthDate(w.birthDate) || w.workerAge);
    setWorkerRole(w.workerRole);
    if (w.company) setCompanyName(w.company);
    if (w.workArea) setProjectArea(w.workArea);
    if (w.workerMedications) setWorkerMedications(w.workerMedications);
    setShowAutocomplete(false);
    onNotify(`Datos cargados: ${w.workerName}`, 'info');
  };

  const handleSubmit = async (downloadPdf: boolean) => {
    if (risks.length === 0) {
      onNotify('Selecciona al menos un trabajo de alto riesgo.', 'error');
      return;
    }
    if (
      !workerName.trim() ||
      !workerId.trim() ||
      !workerAge.trim() ||
      !workerRole.trim() ||
      !activityToPerform.trim()
    ) {
      setOpenSections((prev) => ({ ...prev, trabajador: true }));
      onNotify(
        'Completa Apellidos/Nombres, Cédula, Edad, Cargo y Actividad a Realizar.',
        'error'
      );
      return;
    }

    if (!isValidCedula10(workerId)) {
      setOpenSections((prev) => ({ ...prev, trabajador: true }));
      onNotify(
        'La cédula debe tener exactamente 10 dígitos numéricos sin guiones (-).',
        'error'
      );
      return;
    }

    const nextActiveItems: ProtocolTemplates = { ...activeProtocolItems };
    const nextTemplates: ProtocolTemplates = { ...protocolTemplates };
    let templatesChanged = false;

    risks.forEach((rk) => {
      const pendingLabel = newItemInputs[rk].trim();
      if (pendingLabel) {
        if (!nextActiveItems[rk].includes(pendingLabel)) {
          nextActiveItems[rk] = [...nextActiveItems[rk], pendingLabel];
        }
        if (!nextTemplates[rk].includes(pendingLabel)) {
          nextTemplates[rk] = [...nextTemplates[rk], pendingLabel];
          templatesChanged = true;
        }
      }
    });

    if (templatesChanged) {
      setActiveProtocolItems(nextActiveItems);
      setNewItemInputs({ electrico: '', alturas: '', confinados: '' });
      await onSaveTemplates(nextTemplates);
    }

    const customProtocols: CertificateRecord['customProtocols'] = {};
    const finalChecks: Record<string, string> = {};

    risks.forEach((rk) => {
      const items = nextActiveItems[rk] || [];
      customProtocols[rk] = {
        med: items.map((label) => {
          const key = `${rk}__med__${label}`;
          const result = checks[key] || 'APTO';
          finalChecks[key] = result;
          return { label, result };
        }),
      };
    });

    const sigSsoData = ssoSigRef.current?.getDataUrl() || initialCert?.sigSso || null;
    const sigDocData =
      doctorSigRef.current?.getDataUrl() || initialCert?.sigDoctor || null;

    const cert: CertificateRecord = {
      id: initialCert?.id || `CERT-${Date.now()}`,
      companyName: companyName.trim() || getBrandConfig().companyName,
      regNumber: regNumber.trim() || nextRegNumber,
      issueDate,
      expiryDate,
      validityType,
      projectArea: projectArea.trim(),
      riskSpec: riskSpec.trim(),
      workerMedications: workerMedications.trim() || 'Ninguno',
      activityToPerform: activityToPerform.trim(),
      workerName: workerName.trim(),
      workerId: workerId.trim(),
      workerAge: workerAge.trim(),
      workerRole: workerRole.trim(),
      risks,
      vitals: {
        sys: vSys,
        dia: vDia,
        hr: vHr,
        rpm: vRpm,
        spo2: vSpo2,
        glu: vGlu.trim(),
        weight: vWeight.trim(),
        height: '',
        imc: '',
      },
      vestibular:
        includeVestibular && risks.includes('alturas')
          ? { romberg, unterberger, angle: vestAngle }
          : null,
      confinedEval:
        includeConfinedEval && risks.includes('confinados')
          ? confinedEval
          : null,
      electricalEval:
        includeElectricalEval && risks.includes('electrico')
          ? electricalEval
          : null,
      checks: finalChecks,
      customProtocols,
      aptitude,
      medicalNotes: medicalNotes.trim(),
      ssoOfficer: ssoOfficer.trim(),
      doctorName: doctorName.trim() || 'Dr. Andres Rivero',
      sigSso: sigSsoData,
      sigDoctor: sigDocData,
      includeSsoInPdf: Boolean(includeSsoInPdf || sigSsoData),
      includeDoctorInPdf: Boolean(includeDoctorInPdf || sigDocData),
      createdBy: `${currentUser.fullName} (${currentUser.username})`,
      updatedAt: new Date().toISOString(),
    };

    const phraseEntries = [
      { key: 'cert.companyName', value: cert.companyName },
      { key: 'cert.workerRole', value: cert.workerRole },
      { key: 'cert.projectArea', value: cert.projectArea },
      { key: 'cert.riskSpec', value: cert.riskSpec },
      { key: 'cert.workerMedications', value: workerMedications },
      { key: 'cert.activityToPerform', value: cert.activityToPerform },
      { key: 'cert.medicalNotes', value: cert.medicalNotes },
      { key: 'cert.ssoOfficer', value: cert.ssoOfficer },
      { key: 'cert.doctorName', value: cert.doctorName },
    ];
    risks.forEach((rk) => {
      (nextActiveItems[rk] || []).forEach((label) => {
        phraseEntries.push({ key: `cert.eval.${rk}`, value: label });
      });
    });
    setFieldHistory(recordFieldPhrases(phraseEntries));

    setSaving(true);
    try {
      await onSaveCertificate(cert, downloadPdf);
    } finally {
      setSaving(false);
    }
  };

  const recentCertificatesCard = (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <h4 className="text-sm font-bold text-navy-900 dark:text-white">
          Últimos Certificados Registrados
        </h4>
        <button
          type="button"
          onClick={onViewAllRecords}
          className="text-xs font-bold text-navy-900 dark:text-emerald-400 hover:underline cursor-pointer"
        >
          Ver todos →
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 text-xs">
              <th className="py-2.5 px-4 font-bold">Registro</th>
              <th className="py-2.5 px-4 font-bold">Trabajador / Actividad</th>
              <th className="py-2.5 px-4 font-bold">Riesgos</th>
              <th className="py-2.5 px-4 font-bold">Aptitud</th>
              <th className="py-2.5 px-4 font-bold">Vigencia</th>
              <th className="py-2.5 px-4 font-bold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredStatsRecords.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                >
                  Sin evaluaciones para los filtros seleccionados. Completa el formulario para emitir un certificado.
                </td>
              </tr>
            ) : (
              filteredStatsRecords.slice(0, 5).map((r) => (
                <tr
                  key={r.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                >
                  <td className="py-2.5 px-4 font-mono text-xs font-bold text-navy-900 dark:text-emerald-300 tabular-nums whitespace-nowrap">
                    {r.regNumber}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {r.workerName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {r.activityToPerform || r.workerRole}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-xs font-semibold">
                    {(r.risks || [])
                      .map((x) => BASE_PROTOCOLS[x]?.shortLabel || x)
                      .join(' · ')}
                  </td>
                  <td className="py-2.5 px-4 text-xs font-extrabold">{r.aptitude}</td>
                  <td className="py-2.5 px-4">
                    <ValidityBadge expiryDate={r.expiryDate} />
                  </td>
                  <td className="py-2.5 px-4 text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenPreview(r)}
                      className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      title="Vista previa"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadPdf(r)}
                      className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-400 cursor-pointer"
                      title="Descargar PDF A4"
                    >
                      <FileDown className="w-4 h-4" />
                    </button>
                    {effectiveCanEdit && onEditCertificate && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSectionTab('form');
                          onEditCertificate(r);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-400 cursor-pointer"
                        title="Editar certificado"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    {effectiveCanEdit && onDeleteCertificate && (
                      <button
                        type="button"
                        onClick={() => onDeleteCertificate(r.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400 cursor-pointer"
                        title="Eliminar certificado"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Navegación superior estilo pestañas segmentadas */}
      <SegmentedTabs
        ariaLabel="Secciones de Certificados de Alto Riesgo"
        value={activeSectionTab}
        onChange={setActiveSectionTab}
        gridClassName="grid-cols-2 lg:grid-cols-4"
        className="no-print shadow-sm"
        items={[
          {
            id: 'form',
            label: 'Certificado',
            title: 'Emitir o editar certificado de alto riesgo',
            icon: <FilePlus2 className="w-4 h-4" />,
          },
          {
            id: 'stats',
            label: 'Estadísticas de Trabajo',
            title: 'Consolidado mensual, área operativa e indicadores',
            icon: <BarChart3 className="w-4 h-4" />,
          },
          {
            id: 'workers',
            label: 'Trabajos por Trabajador',
            title: 'Comparativa y desglose de trabajos por trabajador',
            icon: <Users className="w-4 h-4" />,
          },
          {
            id: 'charts',
            label: 'Gráficos',
            title: 'Gráficos de distribución por riesgo y aptitud',
            icon: <PieChart className="w-4 h-4" />,
          },
        ]}
      />

      {activeSectionTab === 'form' && (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-6">
        {initialCert && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                Editando certificado {initialCert.regNumber} — {initialCert.workerName}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Modifica los campos necesarios y guarda para actualizar el certificado.
              </p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer transition"
            >
              Cancelar edición
            </button>
          </div>
        )}

        {/* Paso 1: Selección de Riesgos (Fija) */}
        <div className="bg-navy-900 text-white rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <EditableText
              id="certForm.step1Title"
              defaultText="1. Seleccione Trabajos de Alto Riesgo"
              as="h2"
              darkSurface
              className="text-sm sm:text-base font-extrabold"
            />
            <span className="text-xs font-bold text-emerald-300 tabular-nums">
              {risks.length} seleccionado(s)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(
              [
                {
                  key: 'electrico' as RiskType,
                  title: 'Riesgo Eléctrico',
                  desc: 'EKG, Ishihara, Neurológico, Audiometría y Fatiga KSS',
                  activeBorder: 'border-amber-400 bg-amber-500/15',
                },
                {
                  key: 'alturas' as RiskType,
                  title: 'Trabajo en Alturas (≥ 1.80 m)',
                  desc: 'Romberg, Unterberger/Fukuda, Estereopsis y Osteomuscular',
                  activeBorder: 'border-emerald-400 bg-emerald-500/15',
                },
                {
                  key: 'confinados' as RiskType,
                  title: 'Espacios Confinados',
                  desc: 'Espirometría, Tolerancia Cardiovascular y Claustrofobia',
                  activeBorder: 'border-cyan-400 bg-cyan-500/15',
                },
              ] as const
            ).map((item) => {
              const active = risks.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleRisk(item.key)}
                  className={`text-left p-3.5 rounded-xl border-2 transition cursor-pointer ${
                    active
                      ? item.activeBorder
                      : 'border-white/15 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <span className="font-bold text-sm block">{item.title}</span>
                  <span className="text-xs text-slate-300">{item.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paso 2: Datos del Trabajador (Desplegable) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            data-collapsible-tab="true"
            onClick={() => toggleSection('trabajador')}
            className={`collapsible-tab-trigger w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer ${
              !openSections.trabajador ? 'collapsible-tab-collapsed rounded-2xl' : ''
            }`}
          >
            <div className="min-w-0">
              <EditableText
                id="certForm.step2Title"
                defaultText="2. Identificación del Trabajador y Evaluación"
                as="h2"
                className="text-sm font-bold text-navy-900 dark:text-white"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {workerName.trim()
                  ? `${workerName} · ${regNumber}`
                  : `Autocompletado conectado al directorio (${workers.length} trabajadores)`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden sm:inline text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {regNumber}
              </span>
              <ChevronRight
                className={`w-4 h-4 text-slate-500 collapsible-chevron ${
                  openSections.trabajador ? 'rotate-90' : ''
                }`}
              />
            </div>
          </button>

          <div
            className="collapsible-panel-shell"
            data-open={openSections.trabajador}
            aria-hidden={!openSections.trabajador}
          >
            <div className="collapsible-panel-inner">
            <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Empresa *
            </label>
            <AutocompleteInput
              type="text"
              value={companyName}
              onValueChange={setCompanyName}
              suggestions={suggestionsByField.companyName}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.companyName', phrase)
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-navy-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              N.º Registro *
            </label>
            <input
              type="text"
              value={regNumber}
              onChange={(e) => setRegNumber(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 rounded-xl font-mono font-bold text-navy-900 dark:text-emerald-200 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Fecha Emisión *
            </label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => handleIssueDateChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Vigencia *
            </label>
            <select
              value={validityType}
              onChange={(e) => handleValidityChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-semibold"
            >
              <option value="1_day">1 Día (Permiso Diario / Puntual)</option>
              <option value="12">12 Meses (Estándar Anual)</option>
              <option value="6">6 Meses (Control Alto Riesgo)</option>
              <option value="3">3 Meses (Seguimiento Clínico)</option>
            </select>
          </div>

          {/* Apellidos y Nombres con Autocompletado */}
          <div className="sm:col-span-2 relative">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Apellidos y Nombres del Trabajador *
            </label>
            <input
              type="text"
              autoComplete="off"
              value={workerName}
              onChange={(e) => {
                setWorkerName(e.target.value);
                setShowAutocomplete(true);
              }}
              onFocus={() => setShowAutocomplete(true)}
              onBlur={() => setTimeout(() => setShowAutocomplete(false), 180)}
              placeholder="Escribe apellidos o nombres para buscar o registrar..."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
            {showAutocomplete && matchedWorkers.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xl max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {matchedWorkers.map((w) => (
                  <button
                    key={w.workerId}
                    type="button"
                    onMouseDown={() => handleSelectWorker(w)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {w.workerName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        CI: {w.workerId} ·{' '}
                        {calculateAgeFromBirthDate(w.birthDate) || w.workerAge}{' '}
                        años · {w.workerRole}
                        {getWorkAreaLabel(w) ? ` · ${getWorkAreaLabel(w)}` : ''}
                        {w.bloodType ? ` · Sangre: ${w.bloodType}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      Seleccionar
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Cédula de Identidad *
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              pattern="\d{10}"
              value={workerId}
              onChange={(e) => setWorkerId(sanitizeCedulaDigits(e.target.value))}
              placeholder="Ej. 2200145896 (10 dígitos)"
              title="10 dígitos numéricos sin guiones (-)"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Edad *
              </label>
              <input
                type="number"
                value={workerAge}
                onChange={(e) => setWorkerAge(e.target.value)}
                placeholder="34"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cargo *
              </label>
              <AutocompleteInput
                type="text"
                value={workerRole}
                onValueChange={setWorkerRole}
                suggestions={suggestionsByField.workerRole}
                onRemoveSuggestion={(phrase) =>
                  handleRemoveSavedPhrase('cert.workerRole', phrase)
                }
                placeholder="Técnico"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Proyecto / Frente Operativo
            </label>
            <AutocompleteInput
              type="text"
              value={projectArea}
              onValueChange={setProjectArea}
              suggestions={suggestionsByField.projectArea}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.projectArea', phrase)
              }
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Especificación Técnica
            </label>
            <AutocompleteInput
              type="text"
              value={riskSpec}
              onValueChange={setRiskSpec}
              suggestions={suggestionsByField.riskSpec}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.riskSpec', phrase)
              }
              placeholder="Ej. 13.8 kV / Andamio 8m / Tanque API"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Fecha Vencimiento *
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-navy-900 dark:text-emerald-300 tabular-nums"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Medicamentos / Tratamiento Médico Actual
            </label>
            <AutocompleteInput
              type="text"
              value={workerMedications}
              onValueChange={setWorkerMedications}
              suggestions={suggestionsByField.workerMedications}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.workerMedications', phrase)
              }
              placeholder="Ej. Ninguno / Losartán 50 mg cada 24h / Metformina 850 mg..."
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Actividad a Realizar *
            </label>
            <AutocompleteTextarea
              rows={2}
              value={activityToPerform}
              onValueChange={setActivityToPerform}
              suggestions={suggestionsByField.activityToPerform}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.activityToPerform', phrase)
              }
              placeholder="Describa detalladamente la actividad operativa a ejecutar..."
              className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
            />
          </div>
              </div>
            </div>
            </div>
          </div>
        </div>

        {/* Paso 3: Signos Vitales (Desplegable) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            data-collapsible-tab="true"
            onClick={() => toggleSection('signos')}
            className={`collapsible-tab-trigger w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer ${
              !openSections.signos ? 'collapsible-tab-collapsed rounded-2xl' : ''
            }`}
          >
            <div className="min-w-0">
              <EditableText
                id="certForm.step3Title"
                defaultText="3. Signos Vitales"
                as="h2"
                className="text-sm font-bold text-navy-900 dark:text-white"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                PA {vSys}/{vDia} · FC {vHr} lpm · SpO₂ {vSpo2}%
                {vWeight.trim() ? ` · Peso ${vWeight.trim()} kg` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <ChevronRight
                className={`w-4 h-4 text-slate-500 collapsible-chevron ${
                  openSections.signos ? 'rotate-90' : ''
                }`}
              />
            </div>
          </button>

          <div
            className="collapsible-panel-shell"
            data-open={openSections.signos}
            aria-hidden={!openSections.signos}
          >
            <div className="collapsible-panel-inner">
            <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Glucemia y Peso son opcionales (solo aparecen en el PDF si ingresas un valor).
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              PA Sistólica *
            </label>
            <input
              type="number"
              value={vSys}
              onChange={(e) => setVSys(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              PA Diastólica *
            </label>
            <input
              type="number"
              value={vDia}
              onChange={(e) => setVDia(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              FC (lpm) *
            </label>
            <input
              type="number"
              value={vHr}
              onChange={(e) => setVHr(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              FR (rpm) *
            </label>
            <input
              type="number"
              min={8}
              max={60}
              value={vRpm}
              onChange={(e) => setVRpm(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              SpO₂ (%) *
            </label>
            <input
              type="number"
              value={vSpo2}
              onChange={(e) => setVSpo2(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Glucemia (Opc.)
            </label>
            <input
              type="number"
              value={vGlu}
              onChange={(e) => setVGlu(e.target.value)}
              placeholder="mg/dL"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Peso kg (Opc.)
            </label>
            <input
              type="number"
              step="0.1"
              value={vWeight}
              onChange={(e) => setVWeight(e.target.value)}
              placeholder="Ej. 72"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-bold tabular-nums"
            />
          </div>
              </div>
            </div>
            </div>
          </div>
        </div>

        {/* Paso 4: Evaluaciones Médicas Personalizables (Desplegable) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            data-collapsible-tab="true"
            onClick={() => toggleSection('evaluaciones')}
            className={`collapsible-tab-trigger w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer ${
              !openSections.evaluaciones ? 'collapsible-tab-collapsed rounded-2xl' : ''
            }`}
          >
            <div className="min-w-0">
              <EditableText
                id="certForm.step4Title"
                defaultText="4. Evaluaciones Médicas (Apto / No Apto)"
                as="h2"
                className="text-sm font-bold text-navy-900 dark:text-white"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {risks.length > 0
                  ? `${risks.map((rk) => BASE_PROTOCOLS[rk].shortLabel).join(' · ')} — protocolos personalizables`
                  : 'Seleccione al menos un trabajo de alto riesgo en el Paso 1'}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {risks.length > 0 && (() => {
                let totalCount = 0;
                let noAptoCount = 0;
                for (const rk of risks) {
                  for (const label of activeProtocolItems[rk] || []) {
                    totalCount++;
                    if ((checks[`${rk}__med__${label}`] || 'APTO') === 'NO APTO') noAptoCount++;
                  }
                }
                const aptoCount = totalCount - noAptoCount;
                return (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {aptoCount} apto{aptoCount === 1 ? '' : 's'}
                    </span>
                    {noAptoCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-rose-700 dark:text-rose-400 font-semibold">
                          {noAptoCount} no apto{noAptoCount === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                  </span>
                );
              })()}
              <ChevronRight
                className={`w-4 h-4 text-slate-500 shrink-0 collapsible-chevron ${
                  openSections.evaluaciones ? 'rotate-90' : ''
                }`}
              />
            </div>
          </button>

          <div
            className="collapsible-panel-shell"
            data-open={openSections.evaluaciones}
            aria-hidden={!openSections.evaluaciones}
          >
            <div className="collapsible-panel-inner">
            <div className="px-4 sm:px-5 pb-5 pt-3.5 border-t border-slate-200/80 dark:border-slate-700/80 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Toca <strong className="font-semibold text-slate-700 dark:text-slate-200">Apto</strong> o <strong className="font-semibold text-slate-700 dark:text-slate-200">No Apto</strong> en cada ítem. La lista se guarda automáticamente para futuros certificados.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onRestoreDefaultTemplates}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    Restaurar lista base
                  </button>
                  <button
                    type="button"
                    onClick={handleMarkAllApto}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Marcar todo Apto
                  </button>
                </div>
              </div>

        {risks.length === 0 ? (
          <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-sm font-medium">
            Seleccione al menos un trabajo de alto riesgo en el Paso 1.
          </div>
        ) : (
          <div className="space-y-5">
            {risks.map((rk) => {
              const proto = BASE_PROTOCOLS[rk];
              const items = activeProtocolItems[rk] || [];
              const noAptoInProto = items.filter(
                (label) => (checks[`${rk}__med__${label}`] || 'APTO') === 'NO APTO'
              ).length;
              const aptoInProto = items.length - noAptoInProto;
              const aptoPct = items.length > 0 ? Math.round((aptoInProto / items.length) * 100) : 100;

              return (
                <div
                  key={rk}
                  className="border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                >
                  <div className="bg-navy-900 text-white px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-xs sm:text-sm tracking-[0.01em]">
                      {proto.title}
                    </span>
                    <span className="inline-flex items-center gap-2 text-xs text-slate-200/90 tabular-nums">
                      <span>{aptoInProto} / {items.length} aptos</span>
                      {noAptoInProto > 0 && (
                        <>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="text-rose-200 font-semibold">
                            {noAptoInProto} no apto{noAptoInProto === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                  {/* Barra fina de progreso visual */}
                  <div className="h-[3px] w-full bg-rose-400/75 dark:bg-rose-500/60 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-200"
                      style={{ width: `${aptoPct}%` }}
                    />
                  </div>

                  <div className="p-4 sm:p-5 space-y-4">
                    {proto.vestibular && (() => {
                      const rombergIsNoApto = romberg.toUpperCase().includes('NO APTO');
                      const unterIsNoApto = unterberger.toUpperCase().includes('NO APTO');
                      const angleNum = parseFloat(String(vestAngle || ''));
                      const angleHigh = Number.isFinite(angleNum) && angleNum > 45;
                      return (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <h4 className="text-[13px] sm:text-sm font-bold text-navy-900 dark:text-white">
                                Evaluación Clínica Específica — Pruebas Vestibulares
                              </h4>
                              <span className="text-xs text-slate-500 dark:text-slate-400">
                                Equilibrio estático y dinámico
                                <span aria-hidden="true"> · </span>
                                {includeVestibular ? '3 parámetros' : 'Omitida'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setIncludeVestibular((prev) => !prev)}
                              className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            >
                              {includeVestibular ? 'Omitir de este certificado' : 'Incluir pruebas'}
                            </button>
                          </div>

                          {includeVestibular && (
                            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 divide-y divide-slate-200/75 dark:divide-slate-700/70 overflow-hidden bg-white dark:bg-slate-900">
                              {/* Romberg */}
                              <div
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 sm:px-4 py-3 transition-colors ${
                                  rombergIsNoApto
                                    ? 'bg-rose-50/65 dark:bg-rose-950/20'
                                    : 'hover:bg-slate-50/85 dark:hover:bg-slate-800/35'
                                }`}
                              >
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  <span
                                    aria-hidden="true"
                                    className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums w-5 pt-0.5 shrink-0 select-none"
                                  >
                                    01
                                  </span>
                                  <div className="min-w-0">
                                    <div className={`text-[13.5px] sm:text-sm font-medium leading-snug ${rombergIsNoApto ? 'text-rose-950 dark:text-rose-100' : 'text-slate-800 dark:text-slate-100'}`}>
                                      Prueba de Romberg (30 s)
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                      {rombergIsNoApto ? 'Positivo / Alterado' : 'Negativo / Normal'}
                                    </div>
                                  </div>
                                </div>
                                <div
                                  role="radiogroup"
                                  aria-label="Prueba de Romberg (30 s)"
                                  className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0 self-end sm:self-center"
                                >
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={!rombergIsNoApto}
                                    onClick={() => setRomberg('APTO (Negativo / Normal)')}
                                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-[10px] text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                                      !rombergIsNoApto
                                        ? 'bg-white dark:bg-emerald-950/65 text-emerald-800 dark:text-emerald-300 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-emerald-200/90 dark:ring-emerald-700/70'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    <Check className={`w-3.5 h-3.5 ${!rombergIsNoApto ? 'opacity-100' : 'opacity-0 w-0 -ml-1'}`} />
                                    Apto
                                  </button>
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={rombergIsNoApto}
                                    onClick={() => setRomberg('NO APTO (Positivo / Alterado)')}
                                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-[10px] text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50 ${
                                      rombergIsNoApto
                                        ? 'bg-white dark:bg-rose-950/75 text-rose-700 dark:text-rose-300 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-rose-300/90 dark:ring-rose-700/70'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    <X className={`w-3.5 h-3.5 ${rombergIsNoApto ? 'opacity-100' : 'opacity-0 w-0 -ml-1'}`} />
                                    No Apto
                                  </button>
                                </div>
                              </div>

                              {/* Unterberger / Fukuda */}
                              <div
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 sm:px-4 py-3 transition-colors ${
                                  unterIsNoApto
                                    ? 'bg-rose-50/65 dark:bg-rose-950/20'
                                    : 'hover:bg-slate-50/85 dark:hover:bg-slate-800/35'
                                }`}
                              >
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  <span
                                    aria-hidden="true"
                                    className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums w-5 pt-0.5 shrink-0 select-none"
                                  >
                                    02
                                  </span>
                                  <div className="min-w-0">
                                    <div className={`text-[13.5px] sm:text-sm font-medium leading-snug ${unterIsNoApto ? 'text-rose-950 dark:text-rose-100' : 'text-slate-800 dark:text-slate-100'}`}>
                                      Unterberger / Fukuda (50 pasos)
                                    </div>
                                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                      {unterIsNoApto ? 'Positivo (> 45°)' : 'Negativo (< 45°)'}
                                    </div>
                                  </div>
                                </div>
                                <div
                                  role="radiogroup"
                                  aria-label="Unterberger / Fukuda (50 pasos)"
                                  className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0 self-end sm:self-center"
                                >
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={!unterIsNoApto}
                                    onClick={() => setUnterberger('APTO (Negativo < 45°)')}
                                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-[10px] text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                                      !unterIsNoApto
                                        ? 'bg-white dark:bg-emerald-950/65 text-emerald-800 dark:text-emerald-300 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-emerald-200/90 dark:ring-emerald-700/70'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    <Check className={`w-3.5 h-3.5 ${!unterIsNoApto ? 'opacity-100' : 'opacity-0 w-0 -ml-1'}`} />
                                    Apto
                                  </button>
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={unterIsNoApto}
                                    onClick={() => setUnterberger('NO APTO (Positivo > 45°)')}
                                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-[10px] text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50 ${
                                      unterIsNoApto
                                        ? 'bg-white dark:bg-rose-950/75 text-rose-700 dark:text-rose-300 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-rose-300/90 dark:ring-rose-700/70'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    <X className={`w-3.5 h-3.5 ${unterIsNoApto ? 'opacity-100' : 'opacity-0 w-0 -ml-1'}`} />
                                    No Apto
                                  </button>
                                </div>
                              </div>

                              {/* Rotación (°) */}
                              <div
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 sm:px-4 py-3 transition-colors ${
                                  angleHigh
                                    ? 'bg-rose-50/65 dark:bg-rose-950/20'
                                    : 'hover:bg-slate-50/85 dark:hover:bg-slate-800/35'
                                }`}
                              >
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  <span
                                    aria-hidden="true"
                                    className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums w-5 pt-0.5 shrink-0 select-none"
                                  >
                                    03
                                  </span>
                                  <div className="min-w-0">
                                    <label
                                      htmlFor="vest-angle-input"
                                      className={`block text-[13.5px] sm:text-sm font-medium leading-snug ${angleHigh ? 'text-rose-950 dark:text-rose-100' : 'text-slate-800 dark:text-slate-100'}`}
                                    >
                                      Rotación angular medida
                                    </label>
                                    <div className={`text-xs mt-0.5 ${angleHigh ? 'text-rose-700 dark:text-rose-300 font-medium' : 'text-slate-500 dark:text-slate-400'}`}>
                                      {angleHigh ? 'Supera el límite de referencia (45°)' : 'Valor de referencia normal: menor a 45°'}
                                    </div>
                                  </div>
                                </div>
                                <div className="relative w-32 shrink-0 self-end sm:self-center">
                                  <input
                                    id="vest-angle-input"
                                    type="number"
                                    value={vestAngle}
                                    onChange={(e) => setVestAngle(e.target.value)}
                                    className={`w-full pl-3.5 pr-8 py-2 text-[13.5px] text-right font-semibold tabular-nums rounded-xl border bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 transition ${
                                      angleHigh
                                        ? 'border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 focus:ring-rose-500/35'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:ring-emerald-500/35 focus:border-emerald-500'
                                    }`}
                                  />
                                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                                    °
                                  </span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {rk === 'confinados' && (() => {
                      const totalConfFields = CONFINED_EVAL_SECTIONS.reduce(
                        (acc, s) => acc + s.fields.length,
                        0
                      );
                      return (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <h4 className="text-[13px] sm:text-sm font-bold text-navy-900 dark:text-white">
                                Evaluación Clínica Específica — Espacios Confinados
                              </h4>
                              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {includeConfinedEval ? `${totalConfFields} parámetros` : 'Omitida'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {includeConfinedEval && (
                                <button
                                  type="button"
                                  onClick={() => setConfinedEval(cloneDefaultConfinedEvaluation())}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                                  Valores base
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setIncludeConfinedEval((prev) => !prev)}
                                className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                              >
                                {includeConfinedEval ? 'Omitir de este certificado' : 'Incluir evaluación'}
                              </button>
                            </div>
                          </div>

                          {includeConfinedEval && (
                            <div className="space-y-3.5">
                              {CONFINED_EVAL_SECTIONS.map((sec, sIdx) => (
                                <div
                                  key={sec.sectionKey}
                                  className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900"
                                >
                                  <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700/75 flex items-center justify-between gap-2">
                                    <h5 className="text-xs font-semibold text-navy-900 dark:text-slate-100 flex items-center gap-2">
                                      <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                                        {String(sIdx + 1).padStart(2, '0')}
                                      </span>
                                      <span>
                                        {sec.title.charAt(0) + sec.title.slice(1).toLowerCase()}
                                      </span>
                                    </h5>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                      {sec.fields.length} campos
                                    </span>
                                  </div>

                                  <div className="divide-y divide-slate-200/70 dark:divide-slate-700/60">
                                    {sec.fields.map((field, fIdx) => {
                                      const dlId = `cf-${sec.sectionKey}-${field.key}`;
                                      const isFocused = activeClinicalField === dlId;
                                      const currentVal =
                                        (confinedEval[sec.sectionKey] as Record<string, string>)[
                                          field.key
                                        ] ?? '';
                                      return (
                                        <div
                                          key={field.key}
                                          className="px-3.5 sm:px-4 py-2.5 hover:bg-slate-50/75 dark:hover:bg-slate-800/30 transition-colors"
                                        >
                                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-4">
                                            <label
                                              htmlFor={dlId}
                                              className="flex items-start gap-2.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 md:w-[46%] leading-snug cursor-pointer"
                                            >
                                              <span
                                                aria-hidden="true"
                                                className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums w-5 shrink-0 pt-0.5 select-none"
                                              >
                                                {String(fIdx + 1).padStart(2, '0')}
                                              </span>
                                              <span>{field.label}</span>
                                            </label>
                                            <div className="md:w-[54%] space-y-1.5 pl-7 md:pl-0">
                                              <input
                                                id={dlId}
                                                type="text"
                                                list={`${dlId}-opts`}
                                                value={currentVal}
                                                onFocus={() => setActiveClinicalField(dlId)}
                                                onBlur={() =>
                                                  setActiveClinicalField((cur) =>
                                                    cur === dlId ? null : cur
                                                  )
                                                }
                                                onChange={(e) => {
                                                  const nextVal = e.target.value;
                                                  setConfinedEval((prev) => ({
                                                    ...prev,
                                                    [sec.sectionKey]: {
                                                      ...prev[sec.sectionKey],
                                                      [field.key]: nextVal,
                                                    },
                                                  }));
                                                }}
                                                className="w-full px-3 py-2 text-[13px] bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500 transition"
                                              />
                                              <datalist id={`${dlId}-opts`}>
                                                {field.suggestions.map((sug) => (
                                                  <option key={sug} value={sug} />
                                                ))}
                                              </datalist>
                                              {isFocused && field.suggestions.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                                  {field.suggestions.map((sug) => {
                                                    const active = currentVal.trim() === sug;
                                                    return (
                                                      <button
                                                        key={sug}
                                                        type="button"
                                                        onMouseDown={(e) => {
                                                          e.preventDefault();
                                                          setConfinedEval((prev) => ({
                                                            ...prev,
                                                            [sec.sectionKey]: {
                                                              ...prev[sec.sectionKey],
                                                              [field.key]: sug,
                                                            },
                                                          }));
                                                        }}
                                                        className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition cursor-pointer ${
                                                          active
                                                            ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-300'
                                                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                        }`}
                                                      >
                                                        {sug}
                                                      </button>
                                                    );
                                                  })}
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {rk === 'electrico' && (() => {
                      const activeActsCount = ELECTRICAL_ACTIVITY_FIELDS.filter(
                        (a) => Boolean(electricalEval.actividades[a.key])
                      ).length;
                      return (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <h4 className="text-[13px] sm:text-sm font-bold text-navy-900 dark:text-white">
                                Evaluación Clínica Específica — Trabajos Eléctricos
                              </h4>
                              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {includeElectricalEval
                                  ? `${ELECTRICAL_INSPECTION_FIELDS.length} parámetros · ${activeActsCount} actividad${activeActsCount === 1 ? '' : 'es'}`
                                  : 'Omitida'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              {includeElectricalEval && (
                                <button
                                  type="button"
                                  onClick={() => setElectricalEval(cloneDefaultElectricalEvaluation())}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                                  Valores base
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setIncludeElectricalEval((prev) => !prev)}
                                className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                              >
                                {includeElectricalEval ? 'Omitir de este certificado' : 'Incluir evaluación'}
                              </button>
                            </div>
                          </div>

                          {includeElectricalEval && (
                            <div className="space-y-3.5">
                              {/* Inspección clínica */}
                              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900">
                                <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700/75 flex items-center justify-between gap-2">
                                  <h5 className="text-xs font-semibold text-navy-900 dark:text-slate-100 flex items-center gap-2">
                                    <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                                      01
                                    </span>
                                    <span>Inspección clínica</span>
                                  </h5>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    {ELECTRICAL_INSPECTION_FIELDS.length} campos
                                  </span>
                                </div>

                                <div className="divide-y divide-slate-200/70 dark:divide-slate-700/60">
                                  {ELECTRICAL_INSPECTION_FIELDS.map((field, fIdx) => {
                                    const dlId = `el-insp-${field.key}`;
                                    const isFocused = activeClinicalField === dlId;
                                    const currentVal = electricalEval.inspeccion[field.key] ?? '';
                                    return (
                                      <div
                                        key={field.key}
                                        className="px-3.5 sm:px-4 py-2.5 hover:bg-slate-50/75 dark:hover:bg-slate-800/30 transition-colors"
                                      >
                                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 md:gap-4">
                                          <label
                                            htmlFor={dlId}
                                            className="flex items-start gap-2.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 md:w-[46%] leading-snug cursor-pointer"
                                          >
                                            <span
                                              aria-hidden="true"
                                              className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums w-5 shrink-0 pt-0.5 select-none"
                                            >
                                              {String(fIdx + 1).padStart(2, '0')}
                                            </span>
                                            <span>{field.label}</span>
                                          </label>
                                          <div className="md:w-[54%] space-y-1.5 pl-7 md:pl-0">
                                            <input
                                              id={dlId}
                                              type="text"
                                              list={`${dlId}-opts`}
                                              value={currentVal}
                                              onFocus={() => setActiveClinicalField(dlId)}
                                              onBlur={() =>
                                                setActiveClinicalField((cur) =>
                                                  cur === dlId ? null : cur
                                                )
                                              }
                                              onChange={(e) => {
                                                const nextVal = e.target.value;
                                                setElectricalEval((prev) => ({
                                                  ...prev,
                                                  inspeccion: {
                                                    ...prev.inspeccion,
                                                    [field.key]: nextVal,
                                                  },
                                                }));
                                              }}
                                              className="w-full px-3 py-2 text-[13px] bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500 transition"
                                            />
                                            <datalist id={`${dlId}-opts`}>
                                              {field.suggestions.map((sug) => (
                                                <option key={sug} value={sug} />
                                              ))}
                                            </datalist>
                                            {isFocused && field.suggestions.length > 0 && (
                                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                                {field.suggestions.map((sug) => {
                                                  const active = currentVal.trim() === sug;
                                                  return (
                                                    <button
                                                      key={sug}
                                                      type="button"
                                                      onMouseDown={(e) => {
                                                        e.preventDefault();
                                                        setElectricalEval((prev) => ({
                                                          ...prev,
                                                          inspeccion: {
                                                            ...prev.inspeccion,
                                                            [field.key]: sug,
                                                          },
                                                        }));
                                                      }}
                                                      className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition cursor-pointer ${
                                                        active
                                                          ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-300'
                                                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                      }`}
                                                    >
                                                      {sug}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Actividad eléctrica */}
                              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900">
                                <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-700/75 flex items-center justify-between gap-2">
                                  <h5 className="text-xs font-semibold text-navy-900 dark:text-slate-100 flex items-center gap-2">
                                    <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                                      02
                                    </span>
                                    <span>Actividad eléctrica para la cual se evalúa</span>
                                  </h5>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    {activeActsCount} / {ELECTRICAL_ACTIVITY_FIELDS.length} seleccionadas
                                  </span>
                                </div>
                                <div className="p-3 sm:p-3.5 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                  {ELECTRICAL_ACTIVITY_FIELDS.map((act) => {
                                    const checked = Boolean(electricalEval.actividades[act.key]);
                                    return (
                                      <label
                                        key={act.key}
                                        className={`flex items-center justify-between gap-2.5 px-3.5 py-3 rounded-xl border text-[13px] font-medium cursor-pointer transition-colors ${
                                          checked
                                            ? 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/65 dark:bg-emerald-950/30 text-slate-900 dark:text-emerald-100'
                                            : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                                        }`}
                                      >
                                        <span className="flex items-center gap-2.5 min-w-0">
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={(e) => {
                                              const nextChecked = e.target.checked;
                                              setElectricalEval((prev) => ({
                                                ...prev,
                                                actividades: {
                                                  ...prev.actividades,
                                                  [act.key]: nextChecked,
                                                },
                                              }));
                                            }}
                                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                          />
                                          <span className="leading-snug">{act.label}</span>
                                        </span>
                                        {checked && (
                                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                        )}
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Apartado principal: Evaluaciones Médicas (Apto / No Apto) con ergonomía visual */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                        <h4 className="text-[13px] sm:text-sm font-bold text-navy-900 dark:text-white">
                          Evaluaciones Médicas (Apto / No Apto)
                        </h4>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {items.length} ítem{items.length === 1 ? '' : 's'}
                          <span aria-hidden="true"> · </span>
                          Guardado automático
                        </span>
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 divide-y divide-slate-200/75 dark:divide-slate-700/70 overflow-hidden bg-white dark:bg-slate-900">
                        {items.map((label, idx) => {
                          const key = `${rk}__med__${label}`;
                          const val = checks[key] || 'APTO';
                          const isNoApto = val === 'NO APTO';
                          return (
                            <div
                              key={key}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 sm:px-4 py-3 transition-colors ${
                                isNoApto
                                  ? 'bg-rose-50/65 dark:bg-rose-950/20'
                                  : 'hover:bg-slate-50/85 dark:hover:bg-slate-800/35'
                              }`}
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <span
                                  aria-hidden="true"
                                  className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums w-5 pt-0.5 shrink-0 select-none"
                                >
                                  {String(idx + 1).padStart(2, '0')}
                                </span>
                                <span
                                  className={`text-[13.5px] sm:text-sm leading-relaxed font-medium ${
                                    isNoApto
                                      ? 'text-rose-950 dark:text-rose-100'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {label}
                                </span>
                              </div>

                              <div className="flex items-center justify-end gap-2 shrink-0 pl-8 sm:pl-0">
                                <div
                                  role="radiogroup"
                                  aria-label={`Resultado para ${label}`}
                                  className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
                                >
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={!isNoApto}
                                    onClick={() =>
                                      setChecks((prev) => ({
                                        ...prev,
                                        [key]: 'APTO',
                                      }))
                                    }
                                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-[10px] text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                                      !isNoApto
                                        ? 'bg-white dark:bg-emerald-950/65 text-emerald-800 dark:text-emerald-300 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-emerald-200/90 dark:ring-emerald-700/70'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    <Check className={`w-3.5 h-3.5 ${!isNoApto ? 'opacity-100' : 'opacity-0 w-0 -ml-1'}`} />
                                    Apto
                                  </button>
                                  <button
                                    type="button"
                                    role="radio"
                                    aria-checked={isNoApto}
                                    onClick={() =>
                                      setChecks((prev) => ({
                                        ...prev,
                                        [key]: 'NO APTO',
                                      }))
                                    }
                                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-[10px] text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50 ${
                                      isNoApto
                                        ? 'bg-white dark:bg-rose-950/75 text-rose-700 dark:text-rose-300 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-rose-300/90 dark:ring-rose-700/70'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    <X className={`w-3.5 h-3.5 ${isNoApto ? 'opacity-100' : 'opacity-0 w-0 -ml-1'}`} />
                                    No Apto
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveMedicalItem(rk, idx)}
                                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/45 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                                  title="Quitar evaluación y guardar lista"
                                  aria-label={`Quitar ${label}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="pt-2 flex flex-col sm:flex-row gap-2">
                        <AutocompleteInput
                          type="text"
                          wrapperClassName="flex-1"
                          value={newItemInputs[rk]}
                          onValueChange={(nextVal) =>
                            setNewItemInputs((prev) => ({
                              ...prev,
                              [rk]: nextVal,
                            }))
                          }
                          suggestions={
                            rk === 'electrico'
                              ? suggestionsByField.evalElectrico
                              : rk === 'alturas'
                              ? suggestionsByField.evalAlturas
                              : suggestionsByField.evalConfinados
                          }
                          onRemoveSuggestion={(phrase) =>
                            handleRemoveSavedPhrase(`cert.eval.${rk}`, phrase)
                          }
                          onEnterWhenClosed={() => {
                            void handleAddMedicalItem(rk);
                          }}
                          placeholder="Agregar nueva evaluación médica (se guarda para futuros certificados)..."
                          className="w-full px-3.5 py-2.5 text-[13.5px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/35 focus:border-emerald-500 transition"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddMedicalItem(rk)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs sm:text-[13px] font-semibold shrink-0 transition cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                        >
                          <Plus className="w-4 h-4" />
                          Agregar
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
              </div>
            )}
            </div>
            </div>
          </div>
        </div>

        {/* Paso 5: Concepto de Aptitud y Firmas (Desplegable, mantiene canvas montado) */}
        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden">
          <button
            type="button"
            data-collapsible-tab="true"
            onClick={() => toggleSection('aptitud')}
            className={`collapsible-tab-trigger w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/80 transition cursor-pointer ${
              !openSections.aptitud ? 'collapsible-tab-collapsed rounded-2xl' : ''
            }`}
          >
            <div className="min-w-0">
              <EditableText
                id="certForm.step5Title"
                defaultText="5. Concepto de Aptitud Médica y Firmas"
                as="h2"
                className="text-sm font-bold text-navy-900 dark:text-white"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Dictamen actual: {aptitude} · {doctorName}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                {aptitude}
              </span>
              <ChevronRight
                className={`w-4 h-4 text-slate-500 collapsible-chevron ${
                  openSections.aptitud ? 'rotate-90' : ''
                }`}
              />
            </div>
          </button>

          <div
            className="collapsible-panel-shell"
            data-open={openSections.aptitud}
            aria-hidden={!openSections.aptitud}
          >
            <div className="collapsible-panel-inner">
              <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 space-y-4">

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              {
                val: 'APTO' as AptitudeStatus,
                label: 'APTO (Sin Restricciones)',
                activeCls:
                  'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400',
              },
              {
                val: 'APTO CON RESTRICCIONES' as AptitudeStatus,
                label: 'APTO CON RESTRICCIONES',
                activeCls:
                  'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400',
              },
              {
                val: 'NO APTO TEMPORALMENTE' as AptitudeStatus,
                label: 'NO APTO TEMPORALMENTE',
                activeCls:
                  'border-orange-500 bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-400',
              },
              {
                val: 'NO APTO' as AptitudeStatus,
                label: 'NO APTO',
                activeCls:
                  'border-rose-600 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400',
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setAptitude(opt.val)}
              className={`p-3 rounded-xl border-2 text-left font-bold text-xs transition cursor-pointer ${
                aptitude === opt.val
                  ? opt.activeCls
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Recomendaciones / Restricciones Médicas
          </label>
          <AutocompleteTextarea
            rows={2}
            value={medicalNotes}
            onValueChange={setMedicalNotes}
            suggestions={suggestionsByField.medicalNotes}
            onRemoveSuggestion={(phrase) =>
              handleRemoveSavedPhrase('cert.medicalNotes', phrase)
            }
            placeholder="Ej. Uso obligatorio de lentes correctores sujetos, hidratación adecuada, control médico periódico..."
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Evaluador SSO / Atención Prehospitalaria
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSsoInPdf}
                  onChange={(e) => setIncludeSsoInPdf(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                <span>Incluir en PDF</span>
              </label>
            </div>
            <AutocompleteInput
              type="text"
              value={ssoOfficer}
              onValueChange={setSsoOfficer}
              suggestions={suggestionsByField.ssoOfficer}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.ssoOfficer', phrase)
              }
              className="w-full px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-medium"
            />
            <div className="flex justify-between items-center pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Firma digital SSO:
              </span>
              <button
                type="button"
                onClick={() => {
                  ssoSigRef.current?.clear();
                  setIncludeSsoInPdf(false);
                }}
                className="text-xs text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
              >
                Limpiar
              </button>
            </div>
            <SignaturePad
              ref={ssoSigRef}
              onDrawStart={() => setIncludeSsoInPdf(true)}
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-navy-900 dark:text-sky-400">
                Médico Ocupacional Aprobador
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeDoctorInPdf}
                  onChange={(e) => setIncludeDoctorInPdf(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                <span>Incluir en PDF</span>
              </label>
            </div>
            <AutocompleteInput
              type="text"
              value={doctorName}
              onValueChange={setDoctorName}
              suggestions={suggestionsByField.doctorName}
              onRemoveSuggestion={(phrase) =>
                handleRemoveSavedPhrase('cert.doctorName', phrase)
              }
              className="w-full px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-bold"
            />
            <div className="flex justify-between items-center pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Firma digital Médico:
              </span>
              <button
                type="button"
                onClick={() => {
                  doctorSigRef.current?.clear();
                  setIncludeDoctorInPdf(false);
                }}
                className="text-xs text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
              >
                Limpiar
              </button>
            </div>
            <SignaturePad
              ref={doctorSigRef}
              onDrawStart={() => setIncludeDoctorInPdf(true)}
            />
          </div>
            </div>
          </div>
            </div>
          </div>
        </div>

        {/* Botones de Guardado */}
        <div className="flex flex-col sm:flex-row justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-3 rounded-xl text-sm font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(false)}
            className="px-5 py-3 rounded-xl text-sm font-bold bg-emerald-100 hover:bg-emerald-200 text-navy-900 border border-emerald-300 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            <CloudUpload className="w-4 h-4 text-emerald-700" />
            <span>{saving ? 'Guardando...' : 'Guardar y Sincronizar'}</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(true)}
            className="px-6 py-3 rounded-xl text-sm font-bold bg-navy-900 hover:bg-navy-800 text-white shadow-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            <FileDown className="w-4 h-4 text-emerald-400" />
            <span>{saving ? 'Generando...' : 'Guardar y Descargar PDF A4'}</span>
          </button>
        </div>
      </div>
      )}

      {/* Últimos Certificados Registrados siempre por encima de Estadísticas de Alto Riesgo */}
      {(activeSectionTab === 'form' || activeSectionTab === 'stats') && recentCertificatesCard}

      {/* SECCIONES DE ESTADÍSTICAS, TRABAJOS POR TRABAJADOR Y GRÁFICOS */}
      {activeSectionTab !== 'form' && (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-navy-900 dark:text-white">
              Estadísticas de Trabajos de Alto Riesgo
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Filtra los trabajos realizados por mes y por área operativa o consulta el total general.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statsMonthFilter}
              onChange={(e) => setStatsMonthFilter(e.target.value)}
              aria-label="Filtrar estadísticas por mes"
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
            >
              <option value="ALL">Todos los meses (Total)</option>
              {availableStatsMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatYearMonthLabel(ym)}
                </option>
              ))}
            </select>
            <select
              value={statsAreaFilter}
              onChange={(e) => setStatsAreaFilter(e.target.value)}
              aria-label="Filtrar estadísticas por área operativa"
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
            >
              <option value="ALL">Todas las áreas operativas</option>
              {availableStatsAreas.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
            {(statsMonthFilter !== 'ALL' || statsAreaFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setStatsMonthFilter('ALL');
                  setStatsAreaFilter('ALL');
                }}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Limpiar filtros
              </button>
            )}
            <button
              type="button"
              disabled={exportingReport !== null}
              onClick={async () => {
                if (filteredStatsRecords.length === 0) {
                  onNotify('No hay certificados bajo el filtro actual para generar el informe.', 'info');
                  return;
                }
                setExportingReport('pdf');
                try {
                  const { generateHighRiskReportPdf } = await import('../utils/highRiskReportExport');
                  await generateHighRiskReportPdf({
                    records: filteredStatsRecords,
                    workers,
                    monthLabel:
                      statsMonthFilter === 'ALL'
                        ? 'Todos los meses'
                        : formatYearMonthLabel(statsMonthFilter),
                    areaLabel:
                      statsAreaFilter === 'ALL'
                        ? 'Todas las áreas'
                        : statsAreaFilter,
                    generatedBy: currentUser.fullName,
                  });
                  onNotify('Informe PDF de Alto Riesgo descargado.', 'success');
                } catch (err) {
                  console.error(err);
                  onNotify('No se pudo generar el informe PDF de Alto Riesgo.', 'error');
                } finally {
                  setExportingReport(null);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-400" />
              <span>{exportingReport === 'pdf' ? 'Generando...' : 'Informe PDF'}</span>
            </button>
            <button
              type="button"
              disabled={exportingReport !== null}
              onClick={async () => {
                if (filteredStatsRecords.length === 0) {
                  onNotify('No hay certificados bajo el filtro actual para generar el informe.', 'info');
                  return;
                }
                setExportingReport('excel');
                try {
                  const { generateHighRiskReportExcel } = await import('../utils/highRiskReportExport');
                  await generateHighRiskReportExcel({
                    records: filteredStatsRecords,
                    workers,
                    monthLabel:
                      statsMonthFilter === 'ALL'
                        ? 'Todos los meses'
                        : formatYearMonthLabel(statsMonthFilter),
                    areaLabel:
                      statsAreaFilter === 'ALL'
                        ? 'Todas las áreas'
                        : statsAreaFilter,
                    generatedBy: currentUser.fullName,
                  });
                  onNotify('Informe Excel de Alto Riesgo descargado.', 'success');
                } catch (err) {
                  console.error(err);
                  onNotify('No se pudo generar el informe Excel de Alto Riesgo.', 'error');
                } finally {
                  setExportingReport(null);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{exportingReport === 'excel' ? 'Generando...' : 'Informe Excel'}</span>
            </button>
          </div>
        </div>

        {/* Pestaña: Estadísticas de Trabajo */}
        {activeSectionTab === 'stats' && (
        <>
        {/* KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Total Evaluaciones ({statsMonthFilter === 'ALL' ? 'Global' : formatYearMonthLabel(statsMonthFilter)})
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-navy-900 dark:text-white tabular-nums">
                {kpiStats.total}
              </span>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Sincronizado
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {kpiStats.el} Eléctrico · {kpiStats.al} Alturas · {kpiStats.cf} Confinados
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Aptos Vigentes
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {kpiStats.aptos}
              </span>
              <span className="text-sm font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
                ({kpiStats.aptosPct}%)
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Habilitados sin restricción y vigentes
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">
              Restricciones / No Aptos
            </span>
            <div className="mt-2">
              <span className="text-3xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                {kpiStats.rest + kpiStats.noApto}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {kpiStats.rest} con restricciones · {kpiStats.noApto} no aptos
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800">
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Por Vencer (≤ 30 días)
            </span>
            <div className="mt-2">
              <span className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                {kpiStats.expiring + kpiStats.expired}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {kpiStats.expiring} próximos a vencer · {kpiStats.expired} vencidos
            </p>
          </div>
        </div>

        {/* Tabla Resumen de Trabajos por Mes (Primero) y por Área Operativa */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-navy-900 dark:text-white">
                  Consolidado Mensual por Área y Total
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Detalle mensual de trabajos ejecutados por área operativa
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold tabular-nums">
                {areaAndMonthAnalytics.monthRows.length} mes(es)
              </span>
            </div>
            <div className="overflow-x-auto max-h-72 overflow-y-auto custom-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-bold whitespace-nowrap">Mes</th>
                    {areaAndMonthAnalytics.activeAreaColumns.map((area) => (
                      <th
                        key={area}
                        className="py-2 px-2 font-bold text-center whitespace-nowrap"
                        title={area}
                      >
                        {area.length > 16 ? `${area.slice(0, 14)}…` : area}
                      </th>
                    ))}
                    <th className="py-2 px-3 font-bold text-center whitespace-nowrap">
                      Total Mes
                    </th>
                    <th className="py-2 px-3 font-bold text-center whitespace-nowrap">
                      Riesgos
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {areaAndMonthAnalytics.monthRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3 + areaAndMonthAnalytics.activeAreaColumns.length}
                        className="py-5 text-center text-slate-500"
                      >
                        Sin registros mensuales bajo el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    areaAndMonthAnalytics.monthRows.map((mRow) => (
                      <tr key={mRow.ym} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {mRow.label}
                        </td>
                        {areaAndMonthAnalytics.activeAreaColumns.map((area) => (
                          <td
                            key={`${mRow.ym}-${area}`}
                            className="py-2 px-2 text-center tabular-nums text-slate-600 dark:text-slate-300"
                          >
                            {mRow.byArea[area] || 0}
                          </td>
                        ))}
                        <td className="py-2 px-3 text-center font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {mRow.totalCerts}
                        </td>
                        <td className="py-2 px-3 text-center font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                          {mRow.totalRisks}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {areaAndMonthAnalytics.monthRows.length > 0 && (
                  <tfoot className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700">
                    <tr>
                      <td className="py-2 px-3 whitespace-nowrap">TOTAL GENERAL</td>
                      {areaAndMonthAnalytics.activeAreaColumns.map((area) => {
                        const areaTotal = areaAndMonthAnalytics.monthRows.reduce(
                          (acc, mr) => acc + (mr.byArea[area] || 0),
                          0
                        );
                        return (
                          <td key={`tot-${area}`} className="py-2 px-2 text-center tabular-nums">
                            {areaTotal}
                          </td>
                        );
                      })}
                      <td className="py-2 px-3 text-center text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {areaAndMonthAnalytics.grandTotalCerts}
                      </td>
                      <td className="py-2 px-3 text-center tabular-nums">
                        {areaAndMonthAnalytics.grandTotalRisks}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-navy-900 dark:text-white">
                  Trabajos Realizados por Área Operativa
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {statsMonthFilter === 'ALL'
                    ? 'Consolidado total por área'
                    : `Mes: ${formatYearMonthLabel(statsMonthFilter)}`}
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold tabular-nums">
                Total: {areaAndMonthAnalytics.grandTotalCerts}
              </span>
            </div>
            <div className="overflow-x-auto max-h-72 overflow-y-auto custom-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-bold">Área Operativa</th>
                    <th className="py-2 px-2 font-bold text-center">⚡ Eléc.</th>
                    <th className="py-2 px-2 font-bold text-center">🪜 Alt.</th>
                    <th className="py-2 px-2 font-bold text-center">🕳️ Conf.</th>
                    <th className="py-2 px-2 font-bold text-center">Certificados</th>
                    <th className="py-2 px-2 font-bold text-center">Riesgos</th>
                    <th className="py-2 px-3 font-bold text-right">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {areaAndMonthAnalytics.areaRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-5 text-center text-slate-500">
                        Sin certificados para el filtro seleccionado.
                      </td>
                    </tr>
                  ) : (
                    areaAndMonthAnalytics.areaRows.map((row) => {
                      const pct =
                        areaAndMonthAnalytics.grandTotalCerts > 0
                          ? Math.round((row.totalCerts / areaAndMonthAnalytics.grandTotalCerts) * 100)
                          : 0;
                      return (
                        <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                            {row.area}
                          </td>
                          <td className="py-2 px-2 text-center tabular-nums">{row.electrico}</td>
                          <td className="py-2 px-2 text-center tabular-nums">{row.alturas}</td>
                          <td className="py-2 px-2 text-center tabular-nums">{row.confinados}</td>
                          <td className="py-2 px-2 text-center font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {row.totalCerts}
                          </td>
                          <td className="py-2 px-2 text-center font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                            {row.totalRisks}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                            {pct}%
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {areaAndMonthAnalytics.areaRows.length > 0 && (
                  <tfoot className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700">
                    <tr>
                      <td className="py-2 px-3">TOTAL GENERAL</td>
                      <td className="py-2 px-2 text-center tabular-nums">
                        {areaAndMonthAnalytics.grandElectrico}
                      </td>
                      <td className="py-2 px-2 text-center tabular-nums">
                        {areaAndMonthAnalytics.grandAlturas}
                      </td>
                      <td className="py-2 px-2 text-center tabular-nums">
                        {areaAndMonthAnalytics.grandConfinados}
                      </td>
                      <td className="py-2 px-2 text-center text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {areaAndMonthAnalytics.grandTotalCerts}
                      </td>
                      <td className="py-2 px-2 text-center tabular-nums">
                        {areaAndMonthAnalytics.grandTotalRisks}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">100%</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
        </>
        )}

        {/* Pestaña: Trabajos por Trabajador */}
        {activeSectionTab === 'workers' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-navy-900 dark:text-white flex items-center gap-2">
                      <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Estadística de Trabajos de Alto Riesgo por Trabajador</span>
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Cantidad de trabajos evaluados por trabajador, comparativa entre quién realiza más o menos y desglose por tipo de riesgo.
                    </p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 tabular-nums self-start">
                    {workerRiskAnalytics.allDesc.length} trabajador(es) evaluado(s)
                  </span>
                </div>

                {workerRiskAnalytics.allDesc.length > 0 && (
                  <>
                    {/* Tarjetas Destacadas: Más vs Menos Trabajos */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="rounded-xl p-3.5 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 space-y-1.5">
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5" />
                          Quien realiza MÁS trabajos
                        </span>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {workerRiskAnalytics.topWorker?.workerName}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {workerRiskAnalytics.topWorker?.totalCerts} certificado(s)
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 text-[11px] tabular-nums">
                            ({workerRiskAnalytics.topWorker?.totalRiskTasks} trabajos de riesgo)
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 text-[10px] font-bold">
                          {(workerRiskAnalytics.topWorker?.electricoCount || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                              ⚡ Eléctrico: {workerRiskAnalytics.topWorker?.electricoCount}
                            </span>
                          )}
                          {(workerRiskAnalytics.topWorker?.alturasCount || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                              🪜 Alturas: {workerRiskAnalytics.topWorker?.alturasCount}
                            </span>
                          )}
                          {(workerRiskAnalytics.topWorker?.confinadosCount || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-300">
                              🕳️ Confinados: {workerRiskAnalytics.topWorker?.confinadosCount}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl p-3.5 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-1.5">
                        <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                          <TrendingDown className="w-3.5 h-3.5" />
                          Quien realiza MENOS trabajos (evaluados)
                        </span>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {workerRiskAnalytics.bottomWorker?.workerName}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                            {workerRiskAnalytics.bottomWorker?.totalCerts} certificado(s)
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 text-[11px] tabular-nums">
                            ({workerRiskAnalytics.bottomWorker?.totalRiskTasks} trabajos de riesgo)
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 text-[10px] font-bold">
                          {(workerRiskAnalytics.bottomWorker?.electricoCount || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                              ⚡ Eléctrico: {workerRiskAnalytics.bottomWorker?.electricoCount}
                            </span>
                          )}
                          {(workerRiskAnalytics.bottomWorker?.alturasCount || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                              🪜 Alturas: {workerRiskAnalytics.bottomWorker?.alturasCount}
                            </span>
                          )}
                          {(workerRiskAnalytics.bottomWorker?.confinadosCount || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-300">
                              🕳️ Confinados: {workerRiskAnalytics.bottomWorker?.confinadosCount}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          Promedio y Cobertura de Personal
                        </span>
                        <p className="text-xl font-extrabold text-navy-900 dark:text-white tabular-nums">
                          {workerRiskAnalytics.avgCerts} <span className="text-xs font-semibold text-slate-500">cert./trabajador</span>
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {workerRiskAnalytics.workersWithoutCerts > 0
                            ? `${workerRiskAnalytics.workersWithoutCerts} trabajador(es) activo(s) del directorio aún no registran trabajos de alto riesgo.`
                            : 'Todo el personal activo del directorio registra al menos un certificado.'}
                        </p>
                      </div>
                    </div>

                    {/* Controles de Filtro y Ordenamiento */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={workerStatsSearch}
                          onChange={(e) => setWorkerStatsSearch(e.target.value)}
                          placeholder="Filtrar trabajador, cédula o actividad..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        />
                      </div>
                      <select
                        value={workerStatsRiskFilter}
                        onChange={(e) =>
                          setWorkerStatsRiskFilter(e.target.value as 'all' | RiskType)
                        }
                        aria-label="Filtrar estadística por tipo de trabajo"
                        className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-semibold"
                      >
                        <option value="all">Todos los tipos de trabajo</option>
                        <option value="electrico">⚡ Con Riesgo Eléctrico</option>
                        <option value="alturas">🪜 Con Trabajo en Alturas</option>
                        <option value="confinados">🕳️ Con Espacios Confinados</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setWorkerStatsSort((prev) => (prev === 'desc' ? 'asc' : 'desc'))
                        }
                        className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl font-bold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          {workerStatsSort === 'desc'
                            ? 'Orden: Más trabajos primero'
                            : 'Orden: Menos trabajos primero'}
                        </span>
                      </button>
                    </div>

                    {/* Gráfico apilado por trabajador (Top 10 según orden actual) */}
                    {workerRiskAnalytics.filteredList.length > 0 && (
                      <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800">
                        <h5 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                          Comparativa Visual por Trabajador y Tipo de Trabajo ({workerStatsSort === 'desc' ? 'Top 10 con más trabajos' : 'Top 10 con menos trabajos'})
                        </h5>
                        <div
                          style={{
                            height: `${Math.max(180, Math.min(workerRiskAnalytics.filteredList.length, 10) * 32 + 52)}px`,
                          }}
                        >
                          <canvas ref={workerStatsCanvasRef} />
                        </div>
                      </div>
                    )}

                    {/* Tabla Detallada de Trabajos por Trabajador */}
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                      <div className="overflow-x-auto max-h-80 overflow-y-auto custom-scroll">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                            <tr>
                              <th className="py-2.5 px-3 font-bold">#</th>
                              <th className="py-2.5 px-3 font-bold">Trabajador / Cargo</th>
                              <th className="py-2.5 px-3 font-bold text-center">Certificados</th>
                              <th className="py-2.5 px-3 font-bold">Tipos de Trabajo Realizados</th>
                              <th className="py-2.5 px-3 font-bold">Actividades Evaluadas</th>
                              <th className="py-2.5 px-3 font-bold text-right">Última Aptitud</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {workerRiskAnalytics.filteredList.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="py-5 text-center text-slate-500 dark:text-slate-400"
                                >
                                  No hay trabajadores que coincidan con el filtro aplicado.
                                </td>
                              </tr>
                            ) : (
                              workerRiskAnalytics.filteredList.map((item, idx) => (
                                <tr
                                  key={item.key}
                                  className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                                >
                                  <td className="py-2 px-3 font-mono font-bold text-slate-500 tabular-nums">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="font-bold text-slate-900 dark:text-white">
                                      {item.workerName}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                      CI: {item.workerId} · <span className="font-sans">{item.workerRole}</span>
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-navy-900/10 dark:bg-emerald-950/60 text-navy-900 dark:text-emerald-300 font-extrabold tabular-nums">
                                      {item.totalCerts}
                                    </span>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                                      {item.totalRiskTasks} riesgo(s)
                                    </div>
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="flex flex-wrap gap-1 text-[11px] font-bold">
                                      {item.electricoCount > 0 && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 tabular-nums">
                                          ⚡ Eléctrico ({item.electricoCount})
                                        </span>
                                      )}
                                      {item.alturasCount > 0 && (
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 tabular-nums">
                                          🪜 Alturas ({item.alturasCount})
                                        </span>
                                      )}
                                      {item.confinadosCount > 0 && (
                                        <span className="px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/70 tabular-nums">
                                          🕳️ Confinados ({item.confinadosCount})
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-300 max-w-[240px]">
                                    {item.activities.slice(0, 2).join(' · ') || '—'}
                                    {item.activities.length > 2 && (
                                      <span className="text-slate-400">
                                        {' '}
                                        (+{item.activities.length - 2} más)
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap">
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                      {item.latestAptitude}
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                                      {item.latestIssueDate || '—'}
                                    </div>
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
        )}

        {/* Pestaña: Gráficos Estadísticos */}
        {activeSectionTab === 'charts' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/80">
                    <h4 className="text-sm font-bold text-navy-900 dark:text-white mb-3">
                      Distribución por Tipo de Trabajo de Alto Riesgo
                    </h4>
                    <div className="h-64">
                      <canvas ref={risksCanvasRef} />
                    </div>
                  </div>

                  <div className="bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/80">
                    <h4 className="text-sm font-bold text-navy-900 dark:text-white mb-3">
                      Estado de Aptitud Médica Ocupacional
                    </h4>
                    <div className="h-64">
                      <canvas ref={aptCanvasRef} />
                    </div>
                  </div>
                </div>
              </div>
        )}
      </div>
      )}
    </div>
  );
}
