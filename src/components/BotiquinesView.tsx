import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { Chart, registerables } from 'chart.js';
import {
  AlertTriangle,
  BarChart3,
  BriefcaseMedical,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Image as ImageIcon,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BOTIQUINES_DEFAULT_ITEMS,
  EMBEDDED_LOGO_B64,
} from '../data/botiquinesLogo';
import type {
  BotiquinInspection,
  BotiquinItemEntry,
  BotiquinItemStatus,
  ToastItem,
  UserAccount,
} from '../types/sso';
import {
  arrayBufferToBase64,
  buildBotiquinTSV,
  evaluateBotiquinExpiry,
  exportAllConsolidatedBotiquinesExcel,
  exportBotiquinInspectionExcel,
  generateBotiquinOfficialPdf,
} from '../utils/botiquinesExport';
import {
  BOTIQUINES_DEFAULT_LOCATIONS,
  BOTIQUINES_TEMPLATE_KEY,
  normalizeBotiquinInspection,
} from '../utils/clinicalCloudSync';

Chart.register(...registerables);

type BotiquinSubTab = 'dashboard' | 'form' | 'history' | 'config';

interface BotiquinesViewProps {
  inspections: BotiquinInspection[];
  locations: string[];
  responsables: string[];
  currentUser: UserAccount;
  canEdit: boolean;
  isDark: boolean;
  onSaveBotiquines: (
    nextInspections: BotiquinInspection[],
    nextLocations: string[],
    nextResponsables: string[]
  ) => Promise<void> | void;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (message: string, type?: ToastItem['type']) => void;
}

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function createDefaultItems(): BotiquinItemEntry[] {
  return BOTIQUINES_DEFAULT_ITEMS.map((item) => ({
    row: item.row,
    minQty: item.minQty,
    name: item.name,
    actualQty: item.minQty,
    status: 'OK',
    expiryDate: '',
    observation: '',
    isExtra: false,
  }));
}

function getTodayISO(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().split('T')[0];
}

function formatPeriodLabel(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return '';
  const [y, m] = dateStr.split('-');
  const monthIdx = parseInt(m, 10) - 1;
  return `${MONTHS_ES[monthIdx] || m} ${y}`;
}

export function BotiquinesView({
  inspections,
  locations,
  responsables,
  currentUser,
  canEdit,
  isDark,
  onSaveBotiquines,
  onRequestConfirm,
  onNotify,
}: BotiquinesViewProps) {
  const [subTab, setSubTab] = useState<BotiquinSubTab>('dashboard');

  // Dashboard filters
  const [dashLocation, setDashLocation] = useState<string>('ALL');
  const [dashMonth, setDashMonth] = useState<string>('');

  // History filters
  const [histSearch, setHistSearch] = useState<string>('');
  const [histMonth, setHistMonth] = useState<string>('');

  // Config / Catalog state
  const [newKitName, setNewKitName] = useState<string>('');
  const [hasStoredTemplate, setHasStoredTemplate] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(BOTIQUINES_TEMPLATE_KEY));
    } catch {
      return false;
    }
  });

  // Form state
  const [editingId, setEditingId] = useState<string>('');
  const [responsable, setResponsable] = useState<string>('');
  const [ubicacion, setUbicacion] = useState<string>('');
  const [fecha, setFecha] = useState<string>(getTodayISO);
  const [mantenimiento, setMantenimiento] = useState<'NO' | 'SÍ'>('NO');
  const [obsGenerales, setObsGenerales] = useState<string>('');
  const [revisadoPor, setRevisadoPor] = useState<string>(
    currentUser.fullName || 'Lcdo. Jeferson Catota'
  );
  const [formItems, setFormItems] = useState<BotiquinItemEntry[]>(createDefaultItems);
  const [firmaDataUrl, setFirmaDataUrl] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Official Preview Modal
  const [officialModalRecord, setOfficialModalRecord] =
    useState<BotiquinInspection | null>(null);

  // Charts & Signature Canvas Refs
  const locChartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const missingChartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const locChartInstanceRef = useRef<Chart | null>(null);
  const missingChartInstanceRef = useRef<Chart | null>(null);

  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef<boolean>(false);

  const mergedLocations = useMemo(() => {
    const set = new Set<string>(
      locations.length > 0 ? locations : BOTIQUINES_DEFAULT_LOCATIONS
    );
    inspections.forEach((ins) => {
      if (ins.ubicacion) set.add(ins.ubicacion);
    });
    return Array.from(set);
  }, [locations, inspections]);

  const mergedResponsables = useMemo(() => {
    const set = new Set<string>(responsables);
    inspections.forEach((ins) => {
      if (ins.responsable) set.add(ins.responsable);
    });
    return Array.from(set);
  }, [responsables, inspections]);

  // Dashboard metrics
  const dashMetrics = useMemo(() => {
    const filtered = inspections.filter((ins) => {
      if (dashLocation !== 'ALL' && ins.ubicacion !== dashLocation) return false;
      if (dashMonth && !(ins.fecha || '').startsWith(dashMonth)) return false;
      return true;
    });

    const uniqueKits = new Set(
      filtered.map((i) => i.ubicacion).filter(Boolean)
    ).size;

    const latestByLocation: Record<string, BotiquinInspection> = {};
    [...filtered]
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
      .forEach((ins) => {
        const key = ins.ubicacion || 'Sin ubicación';
        if (!latestByLocation[key]) latestByLocation[key] = ins;
      });

    let totalItems = 0;
    let okItems = 0;
    let expiringCount = 0;
    let expiredCount = 0;
    let urgentKits = 0;
    const missingCounter: Record<string, number> = {};
    const alerts: Array<{
      type: 'CADUCADO' | 'PRÓXIMO A VENCER' | 'REPOSICIÓN';
      ubicacion: string;
      item: string;
      detail: string;
    }> = [];

    Object.values(latestByLocation).forEach((ins) => {
      let kitHasIssue = ins.mantenimiento === 'SÍ';
      ins.items.forEach((item) => {
        totalItems += 1;
        if (item.status === 'OK') {
          okItems += 1;
        } else if (item.status === 'NO OK') {
          kitHasIssue = true;
          missingCounter[item.name] = (missingCounter[item.name] || 0) + 1;
        }

        const expState = evaluateBotiquinExpiry(item.expiryDate, ins.fecha);
        if (expState === 'EXPIRED') {
          expiredCount += 1;
          expiringCount += 1;
          alerts.push({
            type: 'CADUCADO',
            ubicacion: ins.ubicacion,
            item: item.name,
            detail: `Venció el ${item.expiryDate}`,
          });
        } else if (expState === 'EXPIRING_SOON') {
          expiringCount += 1;
          alerts.push({
            type: 'PRÓXIMO A VENCER',
            ubicacion: ins.ubicacion,
            item: item.name,
            detail: `Caduca el ${item.expiryDate}`,
          });
        }

        if (item.actualQty < item.minQty) {
          const diff = item.minQty - item.actualQty;
          alerts.push({
            type: 'REPOSICIÓN',
            ubicacion: ins.ubicacion,
            item: item.name,
            detail: `Faltan ${diff} unid. (Stock: ${item.actualQty}/${item.minQty})`,
          });
        }
      });
      if (kitHasIssue) urgentKits += 1;
    });

    const pctCompliance = totalItems
      ? Math.round((okItems / totalItems) * 100)
      : 0;

    return {
      totalInspections: filtered.length,
      uniqueKits,
      totalItems,
      okItems,
      pctCompliance,
      expiringCount,
      expiredCount,
      urgentKits,
      latestByLocation,
      missingCounter,
      alerts,
    };
  }, [inspections, dashLocation, dashMonth]);

  // Render Charts on Dashboard
  useEffect(() => {
    if (subTab !== 'dashboard') return;

    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark
      ? 'rgba(148,163,184,0.12)'
      : 'rgba(15,23,42,0.08)';

    const locCanvas = locChartCanvasRef.current;
    if (locCanvas) {
      if (locChartInstanceRef.current) {
        locChartInstanceRef.current.destroy();
      }
      const locLabels = Object.keys(dashMetrics.latestByLocation);
      const locValues = locLabels.map((loc) => {
        const items = dashMetrics.latestByLocation[loc].items;
        const ok = items.filter((i) => i.status === 'OK').length;
        return items.length ? Math.round((ok / items.length) * 100) : 0;
      });

      locChartInstanceRef.current = new Chart(locCanvas, {
        type: 'bar',
        data: {
          labels: locLabels.length ? locLabels : ['Sin registros'],
          datasets: [
            {
              label: '% Cumplimiento',
              data: locValues.length ? locValues : [0],
              backgroundColor: locValues.length
                ? locValues.map((v) =>
                    v >= 90 ? '#10b981' : v >= 70 ? '#f59e0b' : '#ef4444'
                  )
                : ['#94a3b8'],
              borderRadius: 8,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              beginAtZero: true,
              max: 100,
              ticks: { color: textColor },
              grid: { color: gridColor },
            },
            x: {
              ticks: { color: textColor, font: { size: 11 } },
              grid: { display: false },
            },
          },
          plugins: { legend: { display: false } },
        },
      });
    }

    const missingCanvas = missingChartCanvasRef.current;
    if (missingCanvas) {
      if (missingChartInstanceRef.current) {
        missingChartInstanceRef.current.destroy();
      }
      const sortedMissing = Object.entries(dashMetrics.missingCounter)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6);

      missingChartInstanceRef.current = new Chart(missingCanvas, {
        type: 'doughnut',
        data: {
          labels: sortedMissing.length
            ? sortedMissing.map((e) => e[0])
            : ['100% Operativo'],
          datasets: [
            {
              data: sortedMissing.length
                ? sortedMissing.map((e) => e[1])
                : [1],
              backgroundColor: sortedMissing.length
                ? [
                    '#ef4444',
                    '#f97316',
                    '#f59e0b',
                    '#eab308',
                    '#ec4899',
                    '#8b5cf6',
                  ]
                : ['#10b981'],
              borderWidth: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'right',
              labels: { color: textColor, font: { size: 11 } },
            },
          },
        },
      });
    }

    return () => {
      if (locChartInstanceRef.current) {
        locChartInstanceRef.current.destroy();
        locChartInstanceRef.current = null;
      }
      if (missingChartInstanceRef.current) {
        missingChartInstanceRef.current.destroy();
        missingChartInstanceRef.current = null;
      }
    };
  }, [subTab, dashMetrics, isDark]);

  // Paint signature onto canvas when entering form tab or uploading image
  const drawSignatureOnCanvas = useCallback((dataUrl: string) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      const scale =
        Math.min(canvas.width / img.width, canvas.height / img.height) * 0.9;
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(
        img,
        (canvas.width - w) / 2,
        (canvas.height - h) / 2,
        w,
        h
      );
    };
    img.src = dataUrl;
  }, []);

  useEffect(() => {
    if (subTab === 'form') {
      drawSignatureOnCanvas(firmaDataUrl);
    }
  }, [subTab, firmaDataUrl, drawSignatureOnCanvas]);

  const getCanvasCoords = (
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number
  ) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handleSigMouseDown = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    isDrawingRef.current = true;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const { x, y } = getCanvasCoords(canvas, e.clientX, e.clientY);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleSigMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(canvas, e.clientX, e.clientY);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleSigTouchStart = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas || !e.touches[0]) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    isDrawingRef.current = true;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const { x, y } = getCanvasCoords(
      canvas,
      e.touches[0].clientX,
      e.touches[0].clientY
    );
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleSigTouchMove = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !e.touches[0]) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(
      canvas,
      e.touches[0].clientX,
      e.touches[0].clientY
    );
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleSigEnd = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = sigCanvasRef.current;
    if (canvas) {
      setFirmaDataUrl(canvas.toDataURL('image/png'));
    }
  };

  const handleClearSignature = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setFirmaDataUrl('');
  };

  const handleUploadSignature = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = String(ev.target?.result || '');
      if (result) {
        setFirmaDataUrl(result);
        drawSignatureOnCanvas(result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Form actions
  const openNewInspection = () => {
    if (!canEdit) {
      onNotify('Tu rol es de Solo Consulta.', 'info');
      return;
    }
    setEditingId('');
    setResponsable('');
    setUbicacion('');
    setFecha(getTodayISO());
    setMantenimiento('NO');
    setObsGenerales('');
    setRevisadoPor(currentUser.fullName || 'Lcdo. Jeferson Catota');
    setFirmaDataUrl('');
    setFormItems(createDefaultItems());
    setSubTab('form');
  };

  const openEditInspection = (record: BotiquinInspection) => {
    if (!canEdit) {
      onNotify('Tu rol es de Solo Consulta.', 'info');
      return;
    }
    setEditingId(record.id);
    setResponsable(record.responsable || '');
    setUbicacion(record.ubicacion || '');
    setFecha(record.fecha || getTodayISO());
    setMantenimiento(record.mantenimiento || 'NO');
    setObsGenerales(record.obsGenerales || '');
    setRevisadoPor(record.revisadoPor || '');
    setFirmaDataUrl(record.firmaDataUrl || '');
    setFormItems(
      record.items && record.items.length > 0
        ? record.items.map((it) => ({ ...it }))
        : createDefaultItems()
    );
    setSubTab('form');
  };

  const handleFechaChange = (nextDate: string) => {
    setFecha(nextDate);
    setFormItems((prev) =>
      prev.map((item) => {
        const expState = evaluateBotiquinExpiry(item.expiryDate, nextDate);
        if (item.actualQty < item.minQty || expState === 'EXPIRED') {
          return { ...item, status: 'NO OK' };
        }
        return item;
      })
    );
  };

  const handleQtyChange = (idx: number, rawVal: string) => {
    const qty = Math.max(0, parseInt(rawVal || '0', 10) || 0);
    setFormItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const expState = evaluateBotiquinExpiry(item.expiryDate, fecha);
        let nextStatus = item.status;
        let nextObs = item.observation;
        if (qty < item.minQty || expState === 'EXPIRED') {
          nextStatus = 'NO OK';
          if (qty < item.minQty && !nextObs) {
            nextObs = `Faltan ${item.minQty - qty} unid.`;
          }
        } else if (nextStatus === 'NO OK') {
          nextStatus = 'OK';
        }
        return {
          ...item,
          actualQty: qty,
          status: nextStatus,
          observation: nextObs,
        };
      })
    );
  };

  const handleExpiryChange = (idx: number, dateVal: string) => {
    setFormItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const expState = evaluateBotiquinExpiry(dateVal, fecha);
        let nextStatus = item.status;
        let nextObs = item.observation;
        if (expState === 'EXPIRED') {
          nextStatus = 'NO OK';
          if (!nextObs) nextObs = 'Insumo caducado - Reponer';
        } else if (item.actualQty >= item.minQty && nextStatus === 'NO OK') {
          nextStatus = 'OK';
        }
        return {
          ...item,
          expiryDate: dateVal,
          status: nextStatus,
          observation: nextObs,
        };
      })
    );
  };

  const updateFormItemField = <K extends keyof BotiquinItemEntry>(
    idx: number,
    field: K,
    val: BotiquinItemEntry[K]
  ) => {
    setFormItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item))
    );
  };

  const handleMarkAllOk = () => {
    setFormItems((prev) =>
      prev.map((item) => {
        const nextActual = Math.max(item.actualQty, item.minQty);
        const expState = evaluateBotiquinExpiry(item.expiryDate, fecha);
        return {
          ...item,
          actualQty: nextActual,
          status: expState === 'EXPIRED' ? 'NO OK' : 'OK',
        };
      })
    );
    onNotify('Ítems vigentes actualizados a OK.', 'success');
  };

  const extraCount = useMemo(
    () => formItems.filter((i) => i.isExtra).length,
    [formItems]
  );

  const handleAddExtraRow = () => {
    if (extraCount >= 3) return;
    setFormItems((prev) => [
      ...prev,
      {
        row: 32 + extraCount,
        minQty: 1,
        name: '',
        actualQty: 1,
        status: 'OK',
        expiryDate: '',
        observation: '',
        isExtra: true,
      },
    ]);
  };

  const handleRemoveExtraRow = (idx: number) => {
    setFormItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const collectCurrentFormObject = (): BotiquinInspection => ({
    id: editingId || `insp_${Date.now()}`,
    responsable: responsable.trim(),
    ubicacion: ubicacion.trim(),
    fecha,
    revisadoPor: revisadoPor.trim(),
    mantenimiento,
    obsGenerales: obsGenerales.trim(),
    firmaDataUrl,
    items: formItems.map((it) => ({ ...it })),
    updatedAt: new Date().toISOString(),
  });

  const handleSaveInspection = async (andExportExcel = false) => {
    if (!canEdit) return;
    const record = collectCurrentFormObject();
    if (!record.responsable || !record.ubicacion || !record.fecha) {
      onNotify(
        'Completa Responsable, Ubicación y Fecha de inspección.',
        'error'
      );
      return;
    }

    const nextLocations = mergedLocations.includes(record.ubicacion)
      ? mergedLocations
      : [...mergedLocations, record.ubicacion];
    const nextResponsables = mergedResponsables.includes(record.responsable)
      ? mergedResponsables
      : [...mergedResponsables, record.responsable];

    const existingIdx = inspections.findIndex((i) => i.id === record.id);
    const nextInspections =
      existingIdx >= 0
        ? inspections.map((i, idx) => (idx === existingIdx ? record : i))
        : [record, ...inspections];

    await onSaveBotiquines(nextInspections, nextLocations, nextResponsables);
    onNotify('Inspección de botiquín guardada correctamente.', 'success');

    if (andExportExcel) {
      setIsExporting(true);
      try {
        await exportBotiquinInspectionExcel(record);
        onNotify('Archivo Excel PECS-RE-SSA-09 A generado.', 'success');
      } finally {
        setIsExporting(false);
      }
    }
    setSubTab('history');
  };

  const handleDeleteInspection = (ins: BotiquinInspection) => {
    if (!canEdit) return;
    onRequestConfirm(
      'Eliminar inspección',
      `¿Eliminar el registro del botiquín "${ins.ubicacion}" (${ins.fecha})?`,
      async () => {
        const next = inspections.filter((i) => i.id !== ins.id);
        await onSaveBotiquines(next, mergedLocations, mergedResponsables);
        onNotify('Inspección eliminada.', 'info');
      },
      'Eliminar'
    );
  };

  const handleCopyTSV = async (record: BotiquinInspection, msg: string) => {
    try {
      await navigator.clipboard.writeText(buildBotiquinTSV(record));
      onNotify(msg, 'success');
    } catch {
      onNotify('No se pudo copiar al portapapeles.', 'error');
    }
  };

  const handleExportSingleExcel = async (record: BotiquinInspection) => {
    setIsExporting(true);
    try {
      await exportBotiquinInspectionExcel(record);
      onNotify('Archivo Excel PECS-RE-SSA-09 A generado.', 'success');
    } catch {
      onNotify('Error al generar el archivo Excel.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportConsolidated = async () => {
    if (inspections.length === 0) {
      onNotify('No hay inspecciones para exportar.', 'error');
      return;
    }
    setIsExporting(true);
    try {
      await exportAllConsolidatedBotiquinesExcel(inspections);
      onNotify('Consolidado Excel descargado.', 'success');
    } catch {
      onNotify('Error al generar consolidado Excel.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadOfficialPdf = async (record: BotiquinInspection) => {
    setIsExporting(true);
    try {
      await generateBotiquinOfficialPdf(record);
      onNotify('PDF oficial PECS-RE-SSA-09 A descargado.', 'success');
    } catch {
      onNotify('Error al generar el PDF oficial.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintOfficial = () => {
    document.body.classList.add('printing-botiquin');
    const cleanup = () => {
      document.body.classList.remove('printing-botiquin');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 60);
  };

  // Config & Catalog Actions
  const handleTemplateUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const buf = ev.target?.result;
      if (buf instanceof ArrayBuffer) {
        try {
          localStorage.setItem(
            BOTIQUINES_TEMPLATE_KEY,
            arrayBufferToBase64(buf)
          );
          setHasStoredTemplate(true);
          onNotify(
            'Plantilla PECS-RE-SSA-09 A guardada en este navegador.',
            'success'
          );
        } catch {
          onNotify('La plantilla excede el espacio local del navegador.', 'error');
        }
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleRemoveTemplate = () => {
    try {
      localStorage.removeItem(BOTIQUINES_TEMPLATE_KEY);
    } catch {
      // ignore
    }
    setHasStoredTemplate(false);
    onNotify('Plantilla eliminada. Se usará el generador nativo.', 'info');
  };

  const handleExportJSONBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      format: 'PECS-RE-SSA-09 A',
      inspections,
      locations: mergedLocations,
      responsables: mergedResponsables,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Respaldo_Botiquines_PECS_${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Respaldo JSON descargado.', 'success');
  };

  const handleImportJSONBackup = (e: ChangeEvent<HTMLInputElement>) => {
    if (!canEdit) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(String(ev.target?.result || '{}'));
        const nextInspections = Array.isArray(data.inspections)
          ? data.inspections.map((item: unknown, i: number) =>
              normalizeBotiquinInspection(item, i)
            )
          : inspections;
        const nextLocs = Array.isArray(data.locations)
          ? data.locations.map((s: unknown) => String(s).trim()).filter(Boolean)
          : mergedLocations;
        const nextResps = Array.isArray(data.responsables)
          ? data.responsables
              .map((s: unknown) => String(s).trim())
              .filter(Boolean)
          : mergedResponsables;
        await onSaveBotiquines(nextInspections, nextLocs, nextResps);
        onNotify('Respaldo JSON restaurado con éxito.', 'success');
      } catch {
        onNotify('Archivo JSON inválido.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadDemoData = async () => {
    if (!canEdit) return;
    const today = new Date();
    const dateStr = today.toISOString().split('T')[0];
    const expiredStr = new Date(today.getTime() - 10 * 86400000)
      .toISOString()
      .split('T')[0];
    const soonStr = new Date(today.getTime() + 18 * 86400000)
      .toISOString()
      .split('T')[0];
    const validStr = new Date(today.getTime() + 240 * 86400000)
      .toISOString()
      .split('T')[0];

    const demo1: BotiquinInspection = {
      id: `demo_${Date.now()}_1`,
      responsable: 'Ing. Carlos Mendoza',
      ubicacion: 'Base El Coca - Enfermería',
      fecha: dateStr,
      revisadoPor: currentUser.fullName || 'Lcdo. Jeferson Catota',
      mantenimiento: 'NO',
      obsGenerales: 'Botiquín limpio, señalizado y de fácil acceso.',
      firmaDataUrl: '',
      items: BOTIQUINES_DEFAULT_ITEMS.map((it, i) => ({
        row: it.row,
        minQty: it.minQty,
        name: it.name,
        actualQty: i === 5 ? 6 : it.minQty,
        status: i === 5 ? 'NO OK' : 'OK',
        expiryDate: i === 1 ? soonStr : validStr,
        observation: i === 5 ? 'Faltan 4 curitas por consumo' : '',
        isExtra: false,
      })),
      updatedAt: new Date().toISOString(),
    };

    const demo2: BotiquinInspection = {
      id: `demo_${Date.now()}_2`,
      responsable: 'Tnlgo. Luis Vargas',
      ubicacion: 'Bloque 61 - Dayuma (Campamento)',
      fecha: dateStr,
      revisadoPor: currentUser.fullName || 'Lcdo. Jeferson Catota',
      mantenimiento: 'SÍ',
      obsGenerales: 'Requiere limpieza externa por polvo en área operativa.',
      firmaDataUrl: '',
      items: BOTIQUINES_DEFAULT_ITEMS.map((it, i) => ({
        row: it.row,
        minQty: it.minQty,
        name: it.name,
        actualQty: i === 19 ? 1 : it.minQty,
        status: i === 2 || i === 19 ? 'NO OK' : 'OK',
        expiryDate: i === 2 ? expiredStr : validStr,
        observation:
          i === 2
            ? 'Agua oxigenada caducada'
            : i === 19
              ? 'Faltan 2 sobres SRO'
              : '',
        isExtra: false,
      })),
      updatedAt: new Date().toISOString(),
    };

    await onSaveBotiquines(
      [demo1, demo2, ...inspections],
      mergedLocations,
      mergedResponsables
    );
    onNotify('Datos de demostración cargados.', 'success');
  };

  const handleAddKitLocation = async () => {
    if (!canEdit) return;
    const val = newKitName.trim();
    if (!val) return;
    if (!mergedLocations.includes(val)) {
      await onSaveBotiquines(
        inspections,
        [...mergedLocations, val],
        mergedResponsables
      );
      onNotify('Ubicación agregada al catálogo.', 'success');
    }
    setNewKitName('');
  };

  const handleRemoveKitLocation = async (loc: string) => {
    if (!canEdit) return;
    const next = mergedLocations.filter((l) => l !== loc);
    await onSaveBotiquines(inspections, next, mergedResponsables);
    onNotify('Ubicación removida del catálogo.', 'info');
  };

  const formOkCount = useMemo(
    () => formItems.filter((i) => i.status === 'OK').length,
    [formItems]
  );
  const formPct = formItems.length
    ? Math.round((formOkCount / formItems.length) * 100)
    : 0;

  const filteredHistory = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return inspections.filter((ins) => {
      const matchText =
        !q ||
        (ins.ubicacion || '').toLowerCase().includes(q) ||
        (ins.responsable || '').toLowerCase().includes(q) ||
        (ins.revisadoPor || '').toLowerCase().includes(q);
      const matchMonth = !histMonth || (ins.fecha || '').startsWith(histMonth);
      return matchText && matchMonth;
    });
  }, [inspections, histSearch, histMonth]);

  return (
    <div className="space-y-6">
      {/* Header del Módulo + Navegación Interna */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0">
            <BriefcaseMedical className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Inspección de Botiquines Fijos
              </h1>
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-bold">
                PECS-RE-SSA-09 A
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              PECKSAMBIENTE S.A. · Salud y Seguridad Ocupacional · Rev. 04
            </p>
          </div>
        </div>

        <nav className="flex flex-wrap bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('dashboard')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'dashboard'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Dashboard</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                if (subTab !== 'form') openNewInspection();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                subTab === 'form'
                  ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Inspección</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'history'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Historial ({inspections.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('config')}
            className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
              subTab === 'config'
                ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>Plantilla & Datos</span>
          </button>
        </nav>
      </div>

      {/* ==================== VISTA 1: DASHBOARD ANALÍTICO ==================== */}
      {subTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Ubicación Botiquín
                </label>
                <select
                  value={dashLocation}
                  onChange={(e) => setDashLocation(e.target.value)}
                  className="mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                >
                  <option value="ALL">Todas las ubicaciones</option>
                  {mergedLocations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Mes / Año
                </label>
                <input
                  type="month"
                  value={dashMonth}
                  onChange={(e) => setDashMonth(e.target.value)}
                  className="mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setDashLocation('ALL');
                  setDashMonth('');
                }}
                className="self-end px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar filtros</span>
              </button>
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={openNewInspection}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar Inspección</span>
              </button>
            )}
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Botiquines / Inspecciones
                </span>
                <span className="p-2 rounded-lg bg-blue-500/10 text-blue-500">
                  <BriefcaseMedical className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-bold tabular-nums">
                  {dashMetrics.uniqueKits}
                </span>
                <span className="text-xs text-slate-400 tabular-nums">
                  {dashMetrics.totalInspections} inspecciones
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Puntos fijos monitoreados
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Cumplimiento Global
                </span>
                <span className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {dashMetrics.pctCompliance}%
                </span>
                <span className="text-xs text-slate-400 tabular-nums">
                  {dashMetrics.okItems}/{dashMetrics.totalItems} ítems OK
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Stock mínimo y estado vigente
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Caducados / Próx. Vencer
                </span>
                <span className="p-2 rounded-lg bg-amber-500/10 text-amber-500">
                  <AlertTriangle className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-amber-500 tabular-nums">
                  {dashMetrics.expiringCount}
                </span>
                <span className="text-xs text-rose-500 font-medium tabular-nums">
                  {dashMetrics.expiredCount} vencidos
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Alerta temprana ≤ 30 días
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Mantenimiento / Reposición
                </span>
                <span className="p-2 rounded-lg bg-rose-500/10 text-rose-500">
                  <ShieldAlert className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-rose-500 tabular-nums">
                  {dashMetrics.urgentKits}
                </span>
                <span className="text-xs text-slate-400">
                  botiquines con novedad
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Requieren intervención SSO
              </p>
            </div>
          </div>

          {/* Gráficos */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="font-bold text-sm mb-1">
                % de Cumplimiento por Ubicación de Botiquín
              </h3>
              <p className="text-xs text-slate-400 mb-4">
                Basado en la última inspección registrada por punto fijo
              </p>
              <div className="h-64">
                <canvas ref={locChartCanvasRef} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
              <h3 className="font-bold text-sm mb-1">
                Top Insumos Faltantes o Caducados (NO OK)
              </h3>
              <p className="text-xs text-slate-400 mb-4">
                Insumos críticos para gestión de compra y reposición
              </p>
              <div className="h-64">
                <canvas ref={missingChartCanvasRef} />
              </div>
            </div>
          </div>

          {/* Centro de Alertas */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  Centro de Alertas: Reposición Inmediata y Caducidades
                </h3>
                <p className="text-xs text-slate-400">
                  Detalle exacto de unidades faltantes, ítems caducados o próximos a vencer (≤ 30 días)
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-500">
                {dashMetrics.alerts.length} alertas
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1 custom-scroll">
              {dashMetrics.alerts.length === 0 ? (
                <div className="col-span-full text-center py-6 text-xs text-slate-400">
                  No hay novedades pendientes de reposición o caducidad en el periodo seleccionado.
                </div>
              ) : (
                dashMetrics.alerts.map((a, idx) => {
                  const badgeColor =
                    a.type === 'CADUCADO'
                      ? 'bg-rose-500 text-white'
                      : a.type === 'REPOSICIÓN'
                        ? 'bg-orange-500 text-white'
                        : 'bg-amber-400 text-slate-950';
                  return (
                    <div
                      key={`${a.ubicacion}_${a.item}_${idx}`}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-col justify-between gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badgeColor}`}
                        >
                          {a.type}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                          {a.ubicacion}
                        </span>
                      </div>
                      <div className="font-bold text-xs mt-1">{a.item}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {a.detail}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== VISTA 2: FORMULARIO DE INSPECCIÓN ==================== */}
      {subTab === 'form' && canEdit && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <span className="text-xs font-mono uppercase text-emerald-500 font-semibold">
                PECKSAMBIENTE S.A. · FORMATO PECS-RE-SSA-09 A (REV. 04)
              </span>
              <h2 className="text-xl font-bold mt-0.5">
                {editingId
                  ? `Editando Inspección · ${ubicacion || 'Botiquín'}`
                  : 'Nueva Inspección Mensual de Botiquín Fijo'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMarkAllOk}
                className="px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Marcar todo OK</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopyTSV(
                    collectCurrentFormObject(),
                    '22 filas TSV copiadas al portapapeles.'
                  )
                }
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
                <span>Copiar TSV</span>
              </button>
              <button
                type="button"
                onClick={() => setOfficialModalRecord(collectCurrentFormObject())}
                className="px-3 py-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF Formato Excel</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Responsable del Botiquín *
              </label>
              <input
                type="text"
                list="botiquines-list-responsables"
                value={responsable}
                onChange={(e) => setResponsable(e.target.value)}
                placeholder="Ej. Ing. Carlos Mendoza"
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
              <datalist id="botiquines-list-responsables">
                {mergedResponsables.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Ubicación del Botiquín *
              </label>
              <input
                type="text"
                list="botiquines-list-ubicaciones"
                value={ubicacion}
                onChange={(e) => setUbicacion(e.target.value)}
                placeholder="Ej. Base El Coca - Enfermería"
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
              <datalist id="botiquines-list-ubicaciones">
                {mergedLocations.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Fecha de Inspección *
              </label>
              <input
                type="date"
                value={fecha}
                onChange={(e) => handleFechaChange(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Periodo (Automático)
              </label>
              <input
                type="text"
                readOnly
                value={formatPeriodLabel(fecha)}
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-500 dark:text-slate-400 font-mono"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>* Criterio Normativo:</strong> Marcar <strong>&quot;OK&quot;</strong> si la cantidad disponible es igual o mayor al inventario mínimo requerido, que no estén caducados y se encuentren en buen estado (limpieza, sellado).
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800/90 text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 w-12 text-center">#</th>
                  <th className="py-2.5 px-3 w-20 text-center">Cant. Mín.</th>
                  <th className="py-2.5 px-3 min-w-[210px]">Contenido</th>
                  <th className="py-2.5 px-3 w-28 text-center">Cant. Física</th>
                  <th className="py-2.5 px-3 w-32 text-center">Revisión Mensual *</th>
                  <th className="py-2.5 px-3 w-36">Fecha Vencimiento</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Observación</th>
                  <th className="py-2.5 px-2 w-10 text-center" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {formItems.map((item, idx) => {
                  const expState = evaluateBotiquinExpiry(
                    item.expiryDate,
                    fecha
                  );
                  const isLowQty = Number(item.actualQty) < Number(item.minQty);
                  let rowClass = '';
                  if (item.status === 'NO OK' || expState === 'EXPIRED') {
                    rowClass = 'bg-rose-500/10 dark:bg-rose-950/30';
                  } else if (expState === 'EXPIRING_SOON') {
                    rowClass = 'bg-amber-500/10 dark:bg-amber-950/25';
                  }

                  return (
                    <tr
                      key={`${item.row}_${idx}`}
                      className={`${rowClass} hover:bg-slate-50/70 dark:hover:bg-slate-800/40`}
                    >
                      <td className="py-2 px-3 text-center font-mono text-xs text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {item.isExtra ? (
                          <input
                            type="number"
                            min={0}
                            value={item.minQty}
                            onChange={(e) =>
                              updateFormItemField(
                                idx,
                                'minQty',
                                Math.max(0, Number(e.target.value) || 0)
                              )
                            }
                            className="w-16 text-center rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 py-1 text-xs font-bold"
                          />
                        ) : (
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {item.minQty}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {item.isExtra ? (
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) =>
                              updateFormItemField(idx, 'name', e.target.value)
                            }
                            placeholder="Nombre del insumo extra..."
                            className="w-full rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs"
                          />
                        ) : (
                          <span className="font-medium">{item.name}</span>
                        )}
                        {expState === 'EXPIRED' && (
                          <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500 text-white">
                            CADUCADO
                          </span>
                        )}
                        {expState === 'EXPIRING_SOON' && (
                          <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                            VENCE ≤30D
                          </span>
                        )}
                        {isLowQty && (
                          <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-500">
                            FALTAN {item.minQty - item.actualQty}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="number"
                          min={0}
                          value={item.actualQty}
                          onChange={(e) => handleQtyChange(idx, e.target.value)}
                          className={`w-20 text-center rounded-lg bg-white dark:bg-slate-800 border py-1 text-sm ${
                            isLowQty
                              ? 'border-rose-500 text-rose-500 font-bold'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3 text-center">
                        <select
                          value={item.status}
                          onChange={(e) =>
                            updateFormItemField(
                              idx,
                              'status',
                              e.target.value as BotiquinItemStatus
                            )
                          }
                          className={`rounded-lg px-2 py-1 text-xs font-bold border ${
                            item.status === 'OK'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
                              : item.status === 'NO OK'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-400/40'
                          }`}
                        >
                          <option value="OK">OK</option>
                          <option value="NO OK">NO OK</option>
                          <option value="N/A">N/A</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="date"
                          value={item.expiryDate || ''}
                          onChange={(e) =>
                            handleExpiryChange(idx, e.target.value)
                          }
                          className={`w-full rounded-lg bg-white dark:bg-slate-800 border px-2 py-1 text-xs ${
                            expState === 'EXPIRED'
                              ? 'border-rose-500 text-rose-500'
                              : expState === 'EXPIRING_SOON'
                                ? 'border-amber-500'
                                : 'border-slate-300 dark:border-slate-700'
                          }`}
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          value={item.observation || ''}
                          onChange={(e) =>
                            updateFormItemField(
                              idx,
                              'observation',
                              e.target.value
                            )
                          }
                          placeholder="Observación..."
                          className="w-full rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        {item.isExtra && (
                          <button
                            type="button"
                            onClick={() => handleRemoveExtraRow(idx)}
                            className="text-rose-500 hover:text-rose-400 text-xs font-bold cursor-pointer"
                            title="Quitar fila"
                          >
                            ✕
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={extraCount >= 3}
              onClick={handleAddExtraRow}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer"
            >
              + Agregar ítem adicional (máx. 3 filas extras del formato)
            </button>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Cumplimiento actual: {formOkCount}/{formItems.length} ({formPct}%)
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-5 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-bold">
                  Estado general del botiquín (¿Requiere mantenimiento?)
                </label>
                <select
                  value={mantenimiento}
                  onChange={(e) =>
                    setMantenimiento(e.target.value === 'SÍ' ? 'SÍ' : 'NO')
                  }
                  className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm font-semibold"
                >
                  <option value="NO">NO - Buen estado operativo</option>
                  <option value="SÍ">
                    SÍ - Requiere mantenimiento / limpieza / reparación
                  </option>
                </select>
              </div>
              <textarea
                rows={4}
                value={obsGenerales}
                onChange={(e) => setObsGenerales(e.target.value)}
                placeholder="Detalle aquí el estado físico de la caja/gabinete, cerradura, señalética, limpieza interna u observaciones generales de la inspección..."
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-sm font-bold mb-1">
                  Revisado por (Inspector SSO / Paramédico) *
                </label>
                <input
                  type="text"
                  value={revisadoPor}
                  onChange={(e) => setRevisadoPor(e.target.value)}
                  placeholder="Ej. Lcdo. Jeferson Catota - Paramédico SSO"
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Firma Digital del Inspector
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="cursor-pointer text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-medium inline-flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Subir imagen</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadSignature}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleClearSignature}
                      className="text-xs text-rose-500 hover:underline cursor-pointer"
                    >
                      Limpiar firma
                    </button>
                  </div>
                </div>
                <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white overflow-hidden relative">
                  <canvas
                    ref={sigCanvasRef}
                    width={500}
                    height={120}
                    onMouseDown={handleSigMouseDown}
                    onMouseMove={handleSigMouseMove}
                    onMouseUp={handleSigEnd}
                    onMouseLeave={handleSigEnd}
                    onTouchStart={handleSigTouchStart}
                    onTouchMove={handleSigTouchMove}
                    onTouchEnd={handleSigEnd}
                    className="sig-pad w-full h-28 block"
                  />
                  <span className="absolute bottom-1 right-2 text-[10px] text-slate-400 pointer-events-none">
                    Firme con el mouse o pantalla táctil
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setSubTab('dashboard')}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleSaveInspection(true)}
              className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold shadow-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Guardar y Descargar Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleSaveInspection(false)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-md shadow-emerald-600/20 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>Guardar Inspección</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== VISTA 3: HISTORIAL DE INSPECCIONES ==================== */}
      {subTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">
                Historial de Inspecciones Mensuales
              </h2>
              <p className="text-xs text-slate-400">
                Consulta, edita, exporta a Excel oficial PECS-RE-SSA-09 A o genera PDF con formato original
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={histSearch}
                  onChange={(e) => setHistSearch(e.target.value)}
                  placeholder="Buscar ubicación o responsable..."
                  className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 pl-8 pr-3 py-1.5 text-sm"
                />
              </div>
              <input
                type="month"
                value={histMonth}
                onChange={(e) => setHistMonth(e.target.value)}
                className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleExportConsolidated()}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Exportar Consolidado (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Ubicación Botiquín</th>
                  <th className="py-3 px-4">Responsable</th>
                  <th className="py-3 px-4 text-center">Cumplimiento</th>
                  <th className="py-3 px-4 text-center">Mantenimiento</th>
                  <th className="py-3 px-4">Revisado por</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-8 text-center text-xs text-slate-400"
                    >
                      No se encontraron inspecciones registradas.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((ins) => {
                    const okCount = ins.items.filter(
                      (i) => i.status === 'OK'
                    ).length;
                    const total = ins.items.length || 1;
                    const pct = Math.round((okCount / total) * 100);
                    const badgeClass =
                      pct === 100
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : pct >= 80
                          ? 'bg-amber-500/15 text-amber-500'
                          : 'bg-rose-500/15 text-rose-500';

                    return (
                      <tr
                        key={ins.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                          {ins.fecha}
                        </td>
                        <td className="py-3 px-4 font-semibold">
                          {ins.ubicacion}
                        </td>
                        <td className="py-3 px-4 text-xs">{ins.responsable}</td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2.5 py-1 rounded-full text-xs font-bold ${badgeClass}`}
                          >
                            {okCount}/{ins.items.length} ({pct}%)
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold ${
                              ins.mantenimiento === 'SÍ'
                                ? 'bg-rose-500/20 text-rose-500'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {ins.mantenimiento}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {ins.revisadoPor || '-'}
                        </td>
                        <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setOfficialModalRecord(ins)}
                            title="PDF con formato original Excel"
                            className="px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-500 hover:bg-indigo-500/25 text-xs font-semibold cursor-pointer"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            disabled={isExporting}
                            onClick={() => void handleExportSingleExcel(ins)}
                            title="Descargar Excel PECS-RE-SSA-09 A"
                            className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 text-xs font-semibold cursor-pointer"
                          >
                            Excel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyTSV(
                                ins,
                                'Filas TSV copiadas al portapapeles.'
                              )
                            }
                            title="Copiar TSV"
                            className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-xs cursor-pointer"
                          >
                            TSV
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditInspection(ins)}
                                title="Editar"
                                className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 text-xs inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteInspection(ins)}
                                title="Eliminar"
                                className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 text-xs cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 inline" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== VISTA 4: PLANTILLA EXCEL & RESPALDO ==================== */}
      {subTab === 'config' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="font-bold text-base">
                Plantilla Institucional Excel (PECS-RE-SSA-09 A)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Sube una sola vez{' '}
                <code>PECS-RE-SSA-09 A Inspección de Botiquín Fijo.xlsx</code>{' '}
                para que el generador Excel conserve cualquier logotipo o estilo propio del archivo al exportar <code>.xlsx</code>.
              </p>
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-mono">
                {hasStoredTemplate
                  ? 'Estado: Plantilla institucional PECS-RE-SSA-09 A cargada y activa'
                  : 'Estado: Usando generador estructural nativo (sin plantilla subida)'}
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <label className="cursor-pointer px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Cargar Plantilla .xlsx</span>
                    <input
                      type="file"
                      accept=".xlsx"
                      onChange={handleTemplateUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleRemoveTemplate}
                    className="px-3 py-2 rounded-xl border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
                  >
                    Quitar Plantilla Guardada
                  </button>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="font-bold text-base">
                Respaldo de Base de Datos (JSON)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Todos los registros, firmas y ubicaciones se sincronizan automáticamente en la nube y en tu navegador. Exporta o importa respaldos{' '}
                <code>.json</code> cuando lo necesites.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleExportJSONBackup}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar Respaldo (.json)</span>
                </button>
                {canEdit && (
                  <>
                    <label className="cursor-pointer px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Importar Respaldo (.json)</span>
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleImportJSONBackup}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleLoadDemoData()}
                      className="px-3 py-2 rounded-xl border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 text-xs font-semibold cursor-pointer"
                    >
                      Cargar Datos Demo
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-base">
                  Catálogo de Ubicaciones de Botiquines Fijos
                </h3>
                <p className="text-xs text-slate-400">
                  Puntos registrados en PECKSAMBIENTE S.A. para autocompletado rápido
                </p>
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newKitName}
                    onChange={(e) => setNewKitName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddKitLocation();
                      }
                    }}
                    placeholder="Nueva ubicación (ej. Taller Bloque 61)"
                    className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddKitLocation()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    + Agregar
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {mergedLocations.map((loc) => (
                <span
                  key={loc}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  <BriefcaseMedical className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{loc}</span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveKitLocation(loc)}
                      className="text-rose-500 hover:text-rose-400 font-bold cursor-pointer"
                      title="Quitar ubicación"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL VISTA OFICIAL A4 / PDF (FORMATO EXCEL EXACTO) ==================== */}
      {officialModalRecord && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-5">
          <div className="max-w-4xl mx-auto bg-white text-slate-900 rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
              <span className="font-bold text-sm">
                Formato Original Excel · PECS-RE-SSA-09 A (Hoja &quot;Fijo&quot;)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() =>
                    void handleDownloadOfficialPdf(officialModalRecord)
                  }
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar PDF (Formato Excel)</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintOfficial}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir A4</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOfficialModalRecord(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cerrar</span>
                </button>
              </div>
            </div>

            <div id="botiquines-print-area" className="p-4 sm:p-6 bg-white">
              <div className="excel-sheet">
                <table className="excel-grid">
                  <colgroup>
                    <col style={{ width: '10.5%' }} />
                    <col style={{ width: '11.0%' }} />
                    <col style={{ width: '19.5%' }} />
                    <col style={{ width: '13.5%' }} />
                    <col style={{ width: '14.0%' }} />
                    <col style={{ width: '14.0%' }} />
                    <col style={{ width: '9.5%' }} />
                    <col style={{ width: '8.0%' }} />
                  </colgroup>

                  <tbody>
                    {/* Filas 1 a 3: Encabezado Institucional */}
                    <tr style={{ height: '24px' }}>
                      <td
                        colSpan={3}
                        rowSpan={3}
                        className="b-med-t b-med-b b-med-l b-med-r text-center align-middle"
                        style={{ padding: '3px' }}
                      >
                        <img
                          src={`data:image/png;base64,${EMBEDDED_LOGO_B64}`}
                          alt="PECKSAMBIENTE S.A."
                          style={{
                            maxHeight: '46px',
                            width: 'auto',
                            maxWidth: '100%',
                            margin: '0 auto',
                            display: 'block',
                          }}
                        />
                      </td>
                      <td
                        colSpan={5}
                        className="b-med-t b-med-b b-med-l b-med-r text-center font-bold text-[12px]"
                      >
                        Inspección mensual de botiquín fijo
                      </td>
                    </tr>
                    <tr style={{ height: '22px' }}>
                      <td
                        colSpan={3}
                        className="b-med-t b-med-l b-med-r text-center font-bold text-[8.8px]"
                      >
                        Documento No.
                      </td>
                      <td className="b-med-t b-med-b b-med-l b-med-r text-center font-bold text-[8px]">
                        Última Actualización:
                      </td>
                      <td className="b-med-t b-med-b b-med-l b-med-r text-center text-[8.5px]">
                        25/01/2022
                      </td>
                    </tr>
                    <tr style={{ height: '22px' }}>
                      <td
                        colSpan={3}
                        className="b-med-b b-med-l b-med-r text-center font-bold text-[9.5px]"
                      >
                        PECS-RE-SSA-09 A
                      </td>
                      <td className="b-med-t b-med-b b-med-l b-med-r text-center font-bold text-[8.5px]">
                        Revisión: 04
                      </td>
                      <td className="b-med-t b-med-b b-med-l b-med-r text-center text-[8.2px]">
                        Página: 1 de 1
                      </td>
                    </tr>

                    {/* Fila 4: Separador */}
                    <tr className="row-spacer">
                      <td colSpan={8} />
                    </tr>

                    {/* Filas 5 a 7: Datos generales */}
                    <tr style={{ height: '21px' }}>
                      <td colSpan={2} className="font-bold text-[9px] b-none">
                        Responsable:
                      </td>
                      <td
                        colSpan={3}
                        className="b-thin-b text-center font-semibold text-[9px]"
                      >
                        {officialModalRecord.responsable || ''}
                      </td>
                      <td colSpan={3} className="b-none" />
                    </tr>
                    <tr style={{ height: '21px' }}>
                      <td colSpan={2} className="font-bold text-[9px] b-none">
                        Ubicación botiquín:
                      </td>
                      <td
                        colSpan={3}
                        className="b-thin-b b-thin-t text-center font-semibold text-[9px]"
                      >
                        {officialModalRecord.ubicacion || ''}
                      </td>
                      <td colSpan={3} className="b-none" />
                    </tr>
                    <tr style={{ height: '21px' }}>
                      <td colSpan={2} className="font-bold text-[9px] b-none">
                        Fecha inspección:
                      </td>
                      <td
                        colSpan={3}
                        className="b-thin-b b-thin-t text-center font-semibold text-[9px]"
                      >
                        {officialModalRecord.fecha || ''}
                      </td>
                      <td colSpan={3} className="b-none" />
                    </tr>

                    {/* Fila 8: Separador */}
                    <tr className="row-spacer">
                      <td colSpan={8} />
                    </tr>

                    {/* Fila 9: Cabecera de tabla */}
                    <tr
                      style={{ height: '28px' }}
                      className="font-bold text-[8.8px] text-center"
                    >
                      <td className="b-med-t b-med-b b-med-l b-med-r">
                        Cantidad
                      </td>
                      <td
                        colSpan={3}
                        className="b-med-t b-med-b b-med-l b-med-r"
                      >
                        Contenido
                      </td>
                      <td className="b-med-t b-med-b b-med-l b-med-r">
                        Revisión Mensual *
                      </td>
                      <td className="b-med-t b-med-b b-med-l b-med-r">
                        Fecha Vencimiento
                      </td>
                      <td
                        colSpan={2}
                        className="b-med-t b-med-b b-med-l b-med-r"
                      >
                        Observación
                      </td>
                    </tr>

                    {/* Filas 10 a 34 (25 filas exactas) */}
                    {Array.from({ length: 25 }).map((_, idx) => {
                      const item = officialModalRecord.items[idx];
                      const topClass = idx === 0 ? 'b-med-t' : 'b-thin-t';
                      const botClass = idx === 24 ? 'b-med-b' : 'b-thin-b';
                      const qtyVal = item ? item.minQty : '';
                      const nameVal = item ? item.name : '';
                      const statusVal = item ? item.status : '';
                      const expVal =
                        item && item.expiryDate ? item.expiryDate : '';
                      const qtyNote =
                        item && item.actualQty !== item.minQty
                          ? `[Físico: ${item.actualQty}] `
                          : '';
                      const obsVal = item
                        ? `${qtyNote}${item.observation || ''}`.trim()
                        : '';
                      const expState = item
                        ? evaluateBotiquinExpiry(
                            item.expiryDate,
                            officialModalRecord.fecha
                          )
                        : 'VALID';
                      const isHighlight =
                        statusVal === 'NO OK' || expState === 'EXPIRED';
                      const hlStyle = isHighlight
                        ? {
                            backgroundColor: '#fee2e2',
                            color: '#991b1b',
                            fontWeight: 700,
                          }
                        : undefined;

                      return (
                        <tr key={idx} style={{ height: '17.5px' }}>
                          <td
                            className={`${topClass} ${botClass} b-med-l b-thin-r text-center font-semibold`}
                          >
                            {qtyVal}
                          </td>
                          <td
                            colSpan={3}
                            className={`${topClass} ${botClass} b-thin-l b-thin-r text-left`}
                          >
                            {nameVal}
                          </td>
                          <td
                            className={`${topClass} ${botClass} b-thin-l b-thin-r text-center`}
                            style={hlStyle}
                          >
                            {statusVal}
                          </td>
                          <td
                            className={`${topClass} ${botClass} b-thin-l b-thin-r text-center`}
                            style={hlStyle}
                          >
                            {expVal}
                          </td>
                          <td
                            colSpan={2}
                            className={`${topClass} ${botClass} b-thin-l b-med-r text-left`}
                            style={hlStyle}
                          >
                            {obsVal}
                          </td>
                        </tr>
                      );
                    })}

                    {/* Fila 35: Nota normativa */}
                    <tr style={{ height: '30px' }}>
                      <td
                        colSpan={8}
                        className="b-thin-t b-med-b b-med-l b-med-r text-[8px] italic"
                      >
                        * Marcar &quot;OK&quot; si la cantidad disponible es igual o mayor al inventario mínimo requerido, que no estén caducados y se encuentren en buen estado (limpieza, sellado).
                      </td>
                    </tr>

                    {/* Filas 36 a 41: Estado general, Revisado por, Firma */}
                    <tr style={{ height: '17px' }}>
                      <td
                        colSpan={5}
                        className="b-med-l b-med-r font-bold text-[8.5px]"
                      >
                        Estado general del botiquín (requiere mantenimiento):{' '}
                        <span className="underline">
                          {officialModalRecord.mantenimiento || 'NO'}
                        </span>
                      </td>
                      <td
                        colSpan={3}
                        className="b-med-l b-med-r font-bold text-[8.5px]"
                      >
                        Revisado por:{' '}
                        <span className="font-normal">
                          {officialModalRecord.revisadoPor || ''}
                        </span>
                      </td>
                    </tr>
                    <tr style={{ height: '17px' }}>
                      <td
                        colSpan={5}
                        rowSpan={4}
                        className="b-med-b b-med-l b-med-r align-top text-[8.5px] pt-1"
                      >
                        {officialModalRecord.obsGenerales || ''}
                      </td>
                      <td
                        colSpan={3}
                        rowSpan={3}
                        className="b-med-l b-med-r b-thin-b text-center align-middle relative"
                      >
                        {officialModalRecord.firmaDataUrl && (
                          <img
                            src={officialModalRecord.firmaDataUrl}
                            alt="Firma inspector"
                            className="max-h-11 mx-auto"
                          />
                        )}
                      </td>
                    </tr>
                    <tr style={{ height: '17px' }} />
                    <tr style={{ height: '17px' }} />
                    <tr style={{ height: '18px' }}>
                      <td
                        colSpan={3}
                        className="b-med-b b-med-l b-med-r text-center font-bold text-[8.5px]"
                      >
                        Firma
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
