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
  ArrowRightLeft,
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
  QrCode,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EditableText } from './EditableText';
import { SegmentedTabs } from './SegmentedTabs';
import { BOTIQUINES_DEFAULT_ITEMS } from '../data/botiquinesLogo';
import {
  getBrandConfig,
  getEffectiveLogoDataUrl,
} from '../utils/brandingConfig';
import { useProjectTitles } from '../context/ProjectTitlesContext';
import {
  BOTIQUIN_CLASSES,
  type BotiquinCatalogItem,
  type BotiquinClass,
  type BotiquinInspection,
  type BotiquinItemEntry,
  type BotiquinItemStatus,
  type InventoryItem,
  type ToastItem,
  type UserAccount,
} from '../types/sso';
import {
  BotiquinReplenishModal,
  type ReplenishLineRequest,
} from './BotiquinReplenishModal';
import {
  buildBotiquinQrUrl,
  downloadQrLabelsPdf,
  generateQrDataUrl,
  normalizeBotiquinQrKey,
} from '../utils/qrCodeHelper';
import {
  arrayBufferToBase64,
  buildBotiquinTSV,
  evaluateBotiquinExpiry,
  exportAllConsolidatedBotiquinesExcel,
  exportBotiquinAlertsExcel,
  exportBotiquinInspectionExcel,
  formatBotiquinDateDMY,
  generateBotiquinAlertsPdf,
  generateBotiquinOfficialPdf,
  groupAlertsByBotiquin,
  type BotiquinAlertRecord,
} from '../utils/botiquinesExport';
import {
  BOTIQUINES_DEFAULT_LOCATIONS,
  BOTIQUINES_TEMPLATE_KEY,
  normalizeBotiquinCatalogList,
  normalizeBotiquinClass,
  normalizeBotiquinInspection,
} from '../utils/clinicalCloudSync';
import {
  adaptItemsToClass,
  buildMatchedBotiquinRows,
  createDefaultItemsForClass,
  getBotiquinFormSpec,
} from '../utils/botiquinesExactForms';

Chart.register(...registerables);

type BotiquinSubTab = 'dashboard' | 'form' | 'history' | 'config';

interface BotiquinesViewProps {
  inspections: BotiquinInspection[];
  locations: string[];
  responsables: string[];
  kitCatalog: BotiquinCatalogItem[];
  currentUser: UserAccount;
  canEdit: boolean;
  isDark: boolean;
  onSaveBotiquines: (
    nextInspections: BotiquinInspection[],
    nextLocations: string[],
    nextResponsables: string[],
    nextCatalog?: BotiquinCatalogItem[]
  ) => Promise<void> | void;
  onRequestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  onNotify: (message: string, type?: ToastItem['type']) => void;
  inventoryItems?: InventoryItem[];
  onReplenishFromInventory?: (
    inspection: BotiquinInspection,
    requests: ReplenishLineRequest[],
    markAsOk: boolean
  ) => Promise<void> | void;
  initialBotiquinFilter?: string;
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

function getEffectiveClass(cls?: string): BotiquinClass {
  return normalizeBotiquinClass(cls) || 'BOTIQUINES FIJOS';
}

function isVehicularClass(cls?: BotiquinClass): boolean {
  return (
    cls === 'CABEZALES' ||
    cls === 'CAMIONETAS' ||
    cls === 'CAMIONES' ||
    cls === 'M. PESADA' ||
    cls === 'VEHICULARES ENAP'
  );
}

function getClassPlacaPlaceholder(cls?: BotiquinClass): string {
  if (!cls) return 'Ej. Botiquín N° 1 o Placa PBA-1234';
  switch (cls) {
    case 'CABEZALES':
      return 'Ej. Placa Cabezal / Cód. C-01';
    case 'CAMIONETAS':
      return 'Ej. Placa Camioneta (PBA-1234)';
    case 'CAMIONES':
      return 'Ej. Placa Camión / Botiquín CAM-01';
    case 'M. PESADA':
      return 'Ej. Cód. Maquinaria / Placa MP-01';
    case 'VEHICULARES ENAP':
      return 'Ej. Placa Vehículo ENAP / N° Botiquín';
    case 'SHELTER':
      return 'Ej. Shelter N° 1 / Botiquín SH-01';
    case 'PROYECTOS':
      return 'Ej. Proyecto / Botiquín PRY-01';
    default:
      return 'Ej. Botiquín N° 1 o BOT-001';
  }
}

function getClassBadgeClasses(cls: BotiquinClass): string {
  switch (cls) {
    case 'BOTIQUINES FIJOS':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'SHELTER':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
    case 'PROYECTOS':
      return 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30';
    case 'CABEZALES':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case 'CAMIONETAS':
      return 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30';
    case 'CAMIONES':
      return 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30';
    case 'M. PESADA':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    case 'VEHICULARES ENAP':
      return 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';
  }
}

export function BotiquinesView({
  inspections,
  locations,
  responsables,
  kitCatalog,
  currentUser,
  canEdit,
  isDark,
  onSaveBotiquines,
  onRequestConfirm,
  onNotify,
  inventoryItems = [],
  onReplenishFromInventory,
  initialBotiquinFilter,
}: BotiquinesViewProps) {
  const { branding } = useProjectTitles();
  const qrEnabled = branding.qrEnabled !== false;
  const [subTab, setSubTab] = useState<BotiquinSubTab>('dashboard');
  const [replenishTarget, setReplenishTarget] =
    useState<BotiquinInspection | null>(null);
  const [modalQrDataUrl, setModalQrDataUrl] = useState<string>('');

  // Dashboard filters
  const [dashClass, setDashClass] = useState<'ALL' | BotiquinClass>('ALL');
  const [dashLocation, setDashLocation] = useState<string>('ALL');
  const [dashKitPlaca, setDashKitPlaca] = useState<string>('ALL');
  const [dashMonth, setDashMonth] = useState<string>('');

  // History filters
  const [histClass, setHistClass] = useState<'ALL' | BotiquinClass>('ALL');
  const [histSearch, setHistSearch] = useState<string>('');
  const [qrExactKey, setQrExactKey] = useState<string>('');
  const [histMonth, setHistMonth] = useState<string>('');

  // Config / Catalog state
  const [newKitName, setNewKitName] = useState<string>('');
  const [catalogClassFilter, setCatalogClassFilter] = useState<
    'ALL' | BotiquinClass
  >('ALL');
  const [catalogClassInput, setCatalogClassInput] =
    useState<BotiquinClass>('BOTIQUINES FIJOS');
  const [catalogPlacaInput, setCatalogPlacaInput] = useState<string>('');
  const [catalogUbicacionInput, setCatalogUbicacionInput] = useState<string>('');
  const [catalogResponsableInput, setCatalogResponsableInput] = useState<string>('');
  const [editingCatalogId, setEditingCatalogId] = useState<string>('');
  const [hasStoredTemplate, setHasStoredTemplate] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(BOTIQUINES_TEMPLATE_KEY));
    } catch {
      return false;
    }
  });

  // Form state
  const [editingId, setEditingId] = useState<string>('');
  const [clasificacion, setClasificacion] =
    useState<BotiquinClass>('BOTIQUINES FIJOS');
  const [registroPlaca, setRegistroPlaca] = useState<string>('');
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

  useEffect(() => {
    if (!initialBotiquinFilter) return;
    const clean = initialBotiquinFilter.trim();
    setHistClass('ALL');
    setHistMonth('');
    setHistSearch(clean);
    setQrExactKey(normalizeBotiquinQrKey(clean));
    setSubTab('history');
  }, [initialBotiquinFilter]);

  useEffect(() => {
    let active = true;
    if (!officialModalRecord || !qrEnabled) {
      setModalQrDataUrl('');
      return;
    }
    // QR fijo vinculado únicamente a la placa o nombre (independiente de la ubicación actual)
    const qrLabel = (
      officialModalRecord.registroPlaca ||
      officialModalRecord.ubicacion ||
      officialModalRecord.id
    ).trim();
    void generateQrDataUrl(buildBotiquinQrUrl(qrLabel), 140)
      .then((url) => {
        if (active) setModalQrDataUrl(url);
      })
      .catch(() => {
        if (active) setModalQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [officialModalRecord, qrEnabled]);

  const handlePrintSingleBotiquinQr = useCallback(
    async (ins: BotiquinInspection) => {
      try {
        const label = (ins.registroPlaca || ins.ubicacion || 'Botiquín').trim();
        const codeKey = normalizeBotiquinQrKey(label);
        await downloadQrLabelsPdf(
          [
            {
              title: `BOTIQUÍN: ${label}`,
              subtitle: ins.ubicacion
                ? `Ubicación actual: ${ins.ubicacion}`
                : getEffectiveClass(ins.clasificacion),
              code: codeKey,
              footer: `Última rev.: ${formatBotiquinDateDMY(ins.fecha)} · Resp.: ${ins.responsable || 'N/A'}`,
              qrValue: buildBotiquinQrUrl(codeKey),
            },
          ],
          `Etiqueta_QR_Botiquin_${codeKey.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
        );
        onNotify(`Etiqueta QR única generada para ${label} (no cambia al moverlo ni actualizar inspecciones).`, 'success');
      } catch {
        onNotify('No se pudo generar la etiqueta QR.', 'error');
      }
    },
    [onNotify]
  );

  const handlePrintCatalogBotiquinQr = useCallback(
    async (kit: BotiquinCatalogItem, latestInsp?: BotiquinInspection | null) => {
      try {
        const label = (kit.registroPlaca || kit.ubicacion || 'Botiquín').trim();
        const codeKey = normalizeBotiquinQrKey(label);
        const currentLoc = latestInsp?.ubicacion || kit.ubicacion || '';
        const currentResp = latestInsp?.responsable || kit.responsable || '';
        await downloadQrLabelsPdf(
          [
            {
              title: `BOTIQUÍN: ${label}`,
              subtitle: currentLoc
                ? `Ubicación actual: ${currentLoc}`
                : getEffectiveClass(kit.clasificacion),
              code: codeKey,
              footer: latestInsp
                ? `Última rev.: ${formatBotiquinDateDMY(latestInsp.fecha)} · Resp.: ${currentResp || 'N/A'}`
                : `QR permanente por placa/nombre${currentResp ? ` · Resp.: ${currentResp}` : ''}`,
              qrValue: buildBotiquinQrUrl(codeKey),
            },
          ],
          `Etiqueta_QR_Botiquin_${codeKey.replace(/[^a-zA-Z0-9_-]+/g, '_')}`
        );
        onNotify(`Etiqueta QR única generada para ${label}.`, 'success');
      } catch {
        onNotify('No se pudo generar la etiqueta QR.', 'error');
      }
    },
    [onNotify]
  );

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
    kitCatalog.forEach((k) => {
      if (k.ubicacion) set.add(k.ubicacion);
    });
    inspections.forEach((ins) => {
      if (ins.ubicacion) set.add(ins.ubicacion);
    });
    return Array.from(set);
  }, [locations, kitCatalog, inspections]);

  const mergedResponsables = useMemo(() => {
    const set = new Set<string>(responsables);
    kitCatalog.forEach((k) => {
      if (k.responsable) set.add(k.responsable);
    });
    inspections.forEach((ins) => {
      if (ins.responsable) set.add(ins.responsable);
    });
    return Array.from(set);
  }, [responsables, kitCatalog, inspections]);

  const findExistingInspectionForKit = useCallback(
    (
      cls: BotiquinClass,
      placa?: string,
      loc?: string,
      excludeId?: string
    ): BotiquinInspection | null => {
      const cleanPlaca = String(placa || '').trim().toLowerCase();
      const cleanLoc = String(loc || '').trim().toLowerCase();
      if (!cleanPlaca && !cleanLoc) return null;

      const matches = inspections.filter((ins) => {
        if (excludeId && ins.id === excludeId) return false;
        if (getEffectiveClass(ins.clasificacion) !== cls) return false;
        const insPlaca = String(ins.registroPlaca || '').trim().toLowerCase();
        if (cleanPlaca) {
          return insPlaca === cleanPlaca;
        }
        const insLoc = String(ins.ubicacion || '').trim().toLowerCase();
        return !insPlaca && Boolean(cleanLoc) && insLoc === cleanLoc;
      });
      if (matches.length === 0) return null;
      return [...matches].sort((a, b) =>
        (b.fecha || '').localeCompare(a.fecha || '')
      )[0];
    },
    [inspections]
  );

  const duplicateInspectionInForm = useMemo(
    () =>
      findExistingInspectionForKit(
        clasificacion,
        registroPlaca,
        ubicacion,
        editingId || undefined
      ),
    [findExistingInspectionForKit, clasificacion, registroPlaca, ubicacion, editingId]
  );

  const catalogForSelectedClass = useMemo(
    () =>
      kitCatalog
        .filter((k) => getEffectiveClass(k.clasificacion) === clasificacion)
        .sort((a, b) =>
          (a.registroPlaca || '').localeCompare(b.registroPlaca || '', undefined, {
            numeric: true,
            sensitivity: 'base',
          })
        ),
    [kitCatalog, clasificacion]
  );

  const allPlacaOptions = useMemo(() => {
    const set = new Set<string>();
    kitCatalog.forEach((k) => {
      if (getEffectiveClass(k.clasificacion) === clasificacion && k.registroPlaca) {
        set.add(k.registroPlaca);
      }
    });
    inspections.forEach((ins) => {
      if (
        getEffectiveClass(ins.clasificacion) === clasificacion &&
        ins.registroPlaca
      ) {
        set.add(ins.registroPlaca);
      }
    });
    return Array.from(set);
  }, [kitCatalog, inspections, clasificacion]);

  const dashPlacaOptions = useMemo(() => {
    const set = new Set<string>();
    kitCatalog.forEach((k) => {
      if (dashClass !== 'ALL' && getEffectiveClass(k.clasificacion) !== dashClass) {
        return;
      }
      if (k.registroPlaca) set.add(k.registroPlaca);
    });
    inspections.forEach((ins) => {
      if (
        dashClass !== 'ALL' &&
        getEffectiveClass(ins.clasificacion) !== dashClass
      ) {
        return;
      }
      if (ins.registroPlaca) set.add(ins.registroPlaca);
    });
    return Array.from(set);
  }, [kitCatalog, inspections, dashClass]);

  // Dashboard metrics
  const dashMetrics = useMemo(() => {
    const filtered = inspections.filter((ins) => {
      if (
        dashClass !== 'ALL' &&
        getEffectiveClass(ins.clasificacion) !== dashClass
      ) {
        return false;
      }
      if (dashLocation !== 'ALL' && ins.ubicacion !== dashLocation) return false;
      if (dashKitPlaca !== 'ALL' && (ins.registroPlaca || '') !== dashKitPlaca) {
        return false;
      }
      if (dashMonth && !(ins.fecha || '').startsWith(dashMonth)) return false;
      return true;
    });

    const latestByLocation: Record<string, BotiquinInspection> = {};
    [...filtered]
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
      .forEach((ins) => {
        const cls = getEffectiveClass(ins.clasificacion);
        const placa = (ins.registroPlaca || '').trim();
        const loc = (ins.ubicacion || 'Sin ubicación').trim();
        const baseLabel = placa ? `${placa} · ${loc}` : loc;
        const key =
          dashClass === 'ALL' ? `${baseLabel} [${cls}]` : baseLabel;
        if (!latestByLocation[key]) latestByLocation[key] = ins;
      });

    const uniqueKits = Object.keys(latestByLocation).length;

    let totalItems = 0;
    let okItems = 0;
    let expiringCount = 0;
    let expiredCount = 0;
    let urgentKits = 0;
    const missingCounter: Record<string, number> = {};
    const alerts: BotiquinAlertRecord[] = [];

    Object.values(latestByLocation).forEach((ins) => {
      const cls = getEffectiveClass(ins.clasificacion);
      let kitHasIssue = ins.mantenimiento === 'SÍ';
      let kitAlertCount = 0;
      let okInKit = 0;
      ins.items.forEach((item) => {
        totalItems += 1;
        if (item.status === 'OK') {
          okItems += 1;
          okInKit += 1;
        } else if (item.status === 'NO OK') {
          kitHasIssue = true;
          missingCounter[item.name] = (missingCounter[item.name] || 0) + 1;
        }

        const expState = evaluateBotiquinExpiry(item.expiryDate, ins.fecha);
        if (expState === 'EXPIRED') {
          expiredCount += 1;
          expiringCount += 1;
          kitAlertCount += 1;
          alerts.push({
            type: 'CADUCADO',
            clasificacion: cls,
            placa: ins.registroPlaca || '',
            ubicacion: ins.ubicacion,
            responsable: ins.responsable || '',
            fechaInspeccion: ins.fecha || '',
            item: item.name,
            minQty: item.minQty,
            actualQty: item.actualQty,
            missingQty: Math.max(0, item.minQty - item.actualQty),
            expiryDate: item.expiryDate || '',
            detail: `Venció el ${item.expiryDate}`,
            observation: item.observation || '',
          });
        } else if (expState === 'EXPIRING_SOON') {
          expiringCount += 1;
          kitAlertCount += 1;
          alerts.push({
            type: 'PRÓXIMO A VENCER',
            clasificacion: cls,
            placa: ins.registroPlaca || '',
            ubicacion: ins.ubicacion,
            responsable: ins.responsable || '',
            fechaInspeccion: ins.fecha || '',
            item: item.name,
            minQty: item.minQty,
            actualQty: item.actualQty,
            missingQty: Math.max(0, item.minQty - item.actualQty),
            expiryDate: item.expiryDate || '',
            detail: `Caduca el ${item.expiryDate}`,
            observation: item.observation || '',
          });
        }

        if (item.actualQty < item.minQty) {
          const diff = item.minQty - item.actualQty;
          kitAlertCount += 1;
          const extraManualObs = String(item.observation || '')
            .replace(
              /^(?:Faltan\s+\d+\s+unid\.(?:\s*\(Físico:\s*\d+\/\d+\))?|Excedente:\s*\+\d+\s+unid\.\s*\(Físico:\s*\d+\/\d+\)|Stock físico:\s*\d+\/\d+\s*unid\.|Físico:\s*\d+\/\d+\s*unid\.|Stock completo\s*\(\d+\/\d+\))(?:\s*[·-]\s*)?/i,
              ''
            )
            .trim();
          alerts.push({
            type: 'REPOSICIÓN',
            clasificacion: cls,
            placa: ins.registroPlaca || '',
            ubicacion: ins.ubicacion,
            responsable: ins.responsable || '',
            fechaInspeccion: ins.fecha || '',
            item: item.name,
            minQty: item.minQty,
            actualQty: item.actualQty,
            missingQty: diff,
            expiryDate: item.expiryDate || '',
            detail: `Faltan ${diff} unid.`,
            observation: extraManualObs,
          });
        }
      });

      if (kitAlertCount === 0) {
        alerts.push({
          type: 'SIN NOVEDAD',
          clasificacion: cls,
          placa: ins.registroPlaca || '',
          ubicacion: ins.ubicacion,
          responsable: ins.responsable || '',
          fechaInspeccion: ins.fecha || '',
          item: 'Revisión general completa',
          minQty: ins.items.length,
          actualQty: okInKit,
          missingQty: 0,
          expiryDate: '',
          detail:
            ins.mantenimiento === 'SÍ'
              ? 'Sin faltantes ni caducidades (requiere mantenimiento físico)'
              : 'Botiquín completo, vigente y operativo',
          observation: ins.obsGenerales || '',
        });
      }
      if (kitHasIssue) urgentKits += 1;
    });

    const pctCompliance = totalItems
      ? Math.round((okItems / totalItems) * 100)
      : 0;

    const filterParts: string[] = [];
    if (dashClass !== 'ALL') filterParts.push(`Clasificación: ${dashClass}`);
    if (dashKitPlaca !== 'ALL') filterParts.push(`Placa/N°: ${dashKitPlaca}`);
    if (dashLocation !== 'ALL') filterParts.push(`Ubicación: ${dashLocation}`);
    if (dashMonth) filterParts.push(`Periodo: ${dashMonth}`);
    const activeFilterLabel = filterParts.join(' · ') || 'Todos los botiquines';

    const groupedAlerts = groupAlertsByBotiquin(alerts);
    const issueAlertsCount = alerts.filter((a) => a.type !== 'SIN NOVEDAD').length;
    const cleanKitsCount = groupedAlerts.filter(
      (g) => g.expiredCount + g.expiringCount + g.restockCount === 0
    ).length;
    const kitMetaByKey: Record<
      string,
      { mantenimiento: 'NO' | 'SÍ'; obsGenerales: string }
    > = {};
    Object.values(latestByLocation).forEach((ins) => {
      const cls = getEffectiveClass(ins.clasificacion);
      const k = `${cls.toLowerCase()}__${(ins.registroPlaca || '').trim().toLowerCase()}__${(ins.ubicacion || '').trim().toLowerCase()}`;
      kitMetaByKey[k] = {
        mantenimiento: ins.mantenimiento,
        obsGenerales: ins.obsGenerales || '',
      };
    });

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
      issueAlertsCount,
      cleanKitsCount,
      groupedAlerts,
      kitMetaByKey,
      activeFilterLabel,
    };
  }, [inspections, dashClass, dashLocation, dashKitPlaca, dashMonth]);

  const dashboardKitRows = useMemo(() => {
    const latestValues = Object.values(dashMetrics.latestByLocation);
    const seenKeys = new Set<string>();
    const rows: Array<{
      key: string;
      clasificacion: BotiquinClass;
      placa: string;
      ubicacion: string;
      fecha: string;
      responsable: string;
      pct: number | null;
      okCount: number;
      totalCount: number;
      mantenimiento: 'NO' | 'SÍ' | null;
      latestRecord: BotiquinInspection | null;
    }> = [];

    latestValues.forEach((ins) => {
      const cls = getEffectiveClass(ins.clasificacion);
      const placa = (ins.registroPlaca || '').trim();
      if (placa) seenKeys.add(`${cls.toLowerCase()}__${placa.toLowerCase()}`);
      const okCount = ins.items.filter((i) => i.status === 'OK').length;
      const totalCount = ins.items.length || 0;
      const pct = totalCount ? Math.round((okCount / totalCount) * 100) : 0;
      rows.push({
        key: ins.id,
        clasificacion: cls,
        placa: placa || 'Sin #/placa',
        ubicacion: ins.ubicacion,
        fecha: ins.fecha,
        responsable: ins.responsable,
        pct,
        okCount,
        totalCount,
        mantenimiento: ins.mantenimiento,
        latestRecord: ins,
      });
    });

    if (dashMonth === '') {
      kitCatalog.forEach((kit) => {
        const cls = getEffectiveClass(kit.clasificacion);
        if (dashClass !== 'ALL' && cls !== dashClass) return;
        if (dashKitPlaca !== 'ALL' && kit.registroPlaca !== dashKitPlaca) return;
        if (
          dashLocation !== 'ALL' &&
          kit.ubicacion &&
          kit.ubicacion !== dashLocation
        ) {
          return;
        }
        if (!seenKeys.has(`${cls.toLowerCase()}__${kit.registroPlaca.toLowerCase()}`)) {
          rows.push({
            key: `cat_${kit.id}`,
            clasificacion: cls,
            placa: kit.registroPlaca,
            ubicacion: kit.ubicacion || 'Sin ubicación asignada',
            fecha: '',
            responsable: kit.responsable || '-',
            pct: null,
            okCount: 0,
            totalCount: 0,
            mantenimiento: null,
            latestRecord: null,
          });
        }
      });
    }

    return rows;
  }, [
    dashMetrics.latestByLocation,
    kitCatalog,
    dashClass,
    dashKitPlaca,
    dashLocation,
    dashMonth,
  ]);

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
  const openNewInspection = (presetKit?: BotiquinCatalogItem) => {
    if (!canEdit) {
      onNotify('Tu rol es de Solo Consulta.', 'info');
      return;
    }
    if (presetKit) {
      const existing = findExistingInspectionForKit(
        getEffectiveClass(presetKit.clasificacion),
        presetKit.registroPlaca,
        presetKit.ubicacion
      );
      if (existing) {
        openEditInspection(existing);
        onNotify(
          'Este botiquín ya cuenta con una inspección registrada. Se abrió en modo edición.',
          'info'
        );
        return;
      }
    }
    const initialClass: BotiquinClass = presetKit
      ? getEffectiveClass(presetKit.clasificacion)
      : dashClass !== 'ALL'
        ? dashClass
        : 'BOTIQUINES FIJOS';
    setEditingId('');
    setClasificacion(initialClass);
    setRegistroPlaca(presetKit?.registroPlaca || '');
    setResponsable(presetKit?.responsable || '');
    setUbicacion(presetKit?.ubicacion || '');
    setFecha(getTodayISO());
    setMantenimiento('NO');
    setObsGenerales('');
    setRevisadoPor(currentUser.fullName || 'Lcdo. Jeferson Catota');
    setFirmaDataUrl('');
    setFormItems(createDefaultItemsForClass(initialClass));
    setSubTab('form');
  };

  const openEditInspection = (record: BotiquinInspection) => {
    if (!canEdit) {
      onNotify('Tu rol es de Solo Consulta.', 'info');
      return;
    }
    setEditingId(record.id);
    setClasificacion(getEffectiveClass(record.clasificacion));
    setRegistroPlaca(record.registroPlaca || '');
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

  const handleSelectCatalogKitInForm = (selectedId: string) => {
    if (!selectedId) return;
    const found = kitCatalog.find((k) => k.id === selectedId);
    if (!found) return;
    const foundClass = getEffectiveClass(found.clasificacion);
    const existing = findExistingInspectionForKit(
      foundClass,
      found.registroPlaca,
      found.ubicacion,
      editingId || undefined
    );
    if (existing && !editingId) {
      openEditInspection(existing);
      onNotify(
        'Este botiquín ya tiene una inspección registrada. Se abrió para editar.',
        'info'
      );
      return;
    }
    setClasificacion(foundClass);
    if (!editingId) {
      setFormItems((prev) => adaptItemsToClass(prev, foundClass));
    }
    setRegistroPlaca(found.registroPlaca);
    if (found.ubicacion) setUbicacion(found.ubicacion);
    if (found.responsable) setResponsable(found.responsable);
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

  const syncPhysicalQtyObservation = (
    currentObs: string | undefined,
    actualQty: number,
    minQty: number
  ): string => {
    const cleanManual = String(currentObs || '')
      .replace(
        /^(?:Faltan\s+\d+\s+unid\.(?:\s*\(Físico:\s*\d+\/\d+\))?|Excedente:\s*\+\d+\s+unid\.\s*\(Físico:\s*\d+\/\d+\)|Stock físico:\s*\d+\/\d+\s*unid\.|Físico:\s*\d+\/\d+\s*unid\.|Stock completo\s*\(\d+\/\d+\))(?:\s*[·-]\s*)?/i,
        ''
      )
      .trim();

    let autoNote = '';
    if (actualQty < minQty) {
      autoNote = `Faltan ${minQty - actualQty} unid.`;
    } else if (actualQty > minQty) {
      autoNote = `Stock físico: ${actualQty}/${minQty} unid.`;
    }

    if (autoNote && cleanManual) return `${autoNote} · ${cleanManual}`;
    if (autoNote) return autoNote;
    return cleanManual;
  };

  const handleQtyChange = (idx: number, rawVal: string) => {
    const qty = Math.max(0, parseInt(rawVal || '0', 10) || 0);
    setFormItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const expState = evaluateBotiquinExpiry(item.expiryDate, fecha);
        let nextStatus = item.status;
        if (qty < item.minQty || expState === 'EXPIRED') {
          nextStatus = 'NO OK';
        } else if (nextStatus === 'NO OK') {
          nextStatus = 'OK';
        }
        const nextObs = syncPhysicalQtyObservation(
          item.observation,
          qty,
          item.minQty
        );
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
      prev.map((item, i) => {
        if (i !== idx) return item;
        const updated = { ...item, [field]: val };
        if (field === 'minQty') {
          const nextMin = Number(val) || 0;
          const expState = evaluateBotiquinExpiry(updated.expiryDate, fecha);
          updated.observation = syncPhysicalQtyObservation(
            updated.observation,
            updated.actualQty,
            nextMin
          );
          if (updated.actualQty < nextMin || expState === 'EXPIRED') {
            updated.status = 'NO OK';
          } else if (updated.status === 'NO OK') {
            updated.status = 'OK';
          }
        }
        return updated;
      })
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
          observation: syncPhysicalQtyObservation(
            item.observation,
            nextActual,
            item.minQty
          ),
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
    clasificacion,
    ...(registroPlaca.trim() ? { registroPlaca: registroPlaca.trim() } : {}),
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

    const existingConflict = findExistingInspectionForKit(
      getEffectiveClass(record.clasificacion),
      record.registroPlaca,
      record.ubicacion,
      editingId || undefined
    );
    if (existingConflict) {
      onNotify(
        'Este botiquín ya cuenta con una inspección registrada. Solo puedes editar la inspección existente.',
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

    await onSaveBotiquines(
      nextInspections,
      nextLocations,
      nextResponsables,
      kitCatalog
    );
    onNotify('Inspección de botiquín guardada correctamente.', 'success');

    if (andExportExcel) {
      setIsExporting(true);
      try {
        await exportBotiquinInspectionExcel(record);
        onNotify(`Archivo Excel ${getBotiquinFormSpec(record).docCode} generado.`, 'success');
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
        await onSaveBotiquines(
          next,
          mergedLocations,
          mergedResponsables,
          kitCatalog
        );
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
      onNotify(`Archivo Excel ${getBotiquinFormSpec(record).docCode} generado.`, 'success');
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
      onNotify(`PDF oficial ${getBotiquinFormSpec(record).docCode} descargado.`, 'success');
    } catch {
      onNotify('Error al generar el PDF oficial.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAlertsExcel = async () => {
    if (dashMetrics.groupedAlerts.length === 0) {
      onNotify('No hay botiquines inspeccionados para exportar.', 'info');
      return;
    }
    setIsExporting(true);
    try {
      await exportBotiquinAlertsExcel(dashMetrics.alerts, {
        filterLabel: dashMetrics.activeFilterLabel,
      });
      onNotify('Excel de Alertas de Botiquines descargado.', 'success');
    } catch {
      onNotify('Error al generar el Excel de alertas.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAlertsPdf = async () => {
    if (dashMetrics.groupedAlerts.length === 0) {
      onNotify('No hay botiquines inspeccionados para exportar.', 'info');
      return;
    }
    setIsExporting(true);
    try {
      await generateBotiquinAlertsPdf(dashMetrics.alerts, {
        filterLabel: dashMetrics.activeFilterLabel,
      });
      onNotify('PDF de Alertas de Botiquines descargado.', 'success');
    } catch {
      onNotify('Error al generar el PDF de alertas.', 'error');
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
      kitCatalog,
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
        const nextCat = Array.isArray(data.kitCatalog)
          ? normalizeBotiquinCatalogList(data.kitCatalog)
          : kitCatalog;
        await onSaveBotiquines(nextInspections, nextLocs, nextResps, nextCat);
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
      clasificacion: 'BOTIQUINES FIJOS',
      registroPlaca: 'Botiquín N° 1',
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
      clasificacion: 'SHELTER',
      registroPlaca: 'Botiquín N° 2',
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

    const seededCatalog = normalizeBotiquinCatalogList([
      ...kitCatalog,
      {
        id: 'kit_demo_1',
        clasificacion: 'BOTIQUINES FIJOS',
        registroPlaca: 'Botiquín N° 1',
        ubicacion: 'Base El Coca - Enfermería',
        responsable: 'Ing. Carlos Mendoza',
      },
      {
        id: 'kit_demo_2',
        clasificacion: 'SHELTER',
        registroPlaca: 'Botiquín N° 2',
        ubicacion: 'Bloque 61 - Dayuma (Campamento)',
        responsable: 'Tnlgo. Luis Vargas',
      },
    ]);

    await onSaveBotiquines(
      [demo1, demo2, ...inspections],
      mergedLocations,
      mergedResponsables,
      seededCatalog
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
        mergedResponsables,
        kitCatalog
      );
      onNotify('Ubicación agregada al catálogo.', 'success');
    }
    setNewKitName('');
  };

  const handleRemoveKitLocation = async (loc: string) => {
    if (!canEdit) return;
    const next = mergedLocations.filter((l) => l !== loc);
    await onSaveBotiquines(inspections, next, mergedResponsables, kitCatalog);
    onNotify('Ubicación removida del catálogo.', 'info');
  };

  const handleSaveCatalogKit = async () => {
    if (!canEdit) return;
    const cls = catalogClassInput;
    const placa = catalogPlacaInput.trim();
    const ubi = catalogUbicacionInput.trim();
    const resp = catalogResponsableInput.trim();
    if (!placa) {
      onNotify('Ingresa el número de botiquín o placa.', 'error');
      return;
    }

    const dup = kitCatalog.find(
      (k) =>
        getEffectiveClass(k.clasificacion) === cls &&
        k.registroPlaca.toLowerCase() === placa.toLowerCase() &&
        k.id !== editingCatalogId
    );
    if (dup) {
      onNotify(
        `Ya existe un botiquín en "${cls}" registrado con "${placa}".`,
        'error'
      );
      return;
    }

    let nextCatalog: BotiquinCatalogItem[];
    if (editingCatalogId) {
      nextCatalog = kitCatalog.map((k) =>
        k.id === editingCatalogId
          ? {
              ...k,
              clasificacion: cls,
              registroPlaca: placa,
              ...(ubi ? { ubicacion: ubi } : { ubicacion: undefined }),
              ...(resp ? { responsable: resp } : { responsable: undefined }),
            }
          : k
      );
      onNotify('Botiquín actualizado en el catálogo.', 'success');
    } else {
      nextCatalog = [
        ...kitCatalog,
        {
          id: `kit_${Date.now()}`,
          clasificacion: cls,
          registroPlaca: placa,
          ...(ubi ? { ubicacion: ubi } : {}),
          ...(resp ? { responsable: resp } : {}),
        },
      ];
      onNotify('Botiquín agregado al catálogo.', 'success');
    }

    const nextLocs =
      ubi && !mergedLocations.includes(ubi)
        ? [...mergedLocations, ubi]
        : mergedLocations;
    const nextResps =
      resp && !mergedResponsables.includes(resp)
        ? [...mergedResponsables, resp]
        : mergedResponsables;

    await onSaveBotiquines(inspections, nextLocs, nextResps, nextCatalog);
    setEditingCatalogId('');
    setCatalogPlacaInput('');
    setCatalogUbicacionInput('');
    setCatalogResponsableInput('');
  };

  const handleEditCatalogKit = (item: BotiquinCatalogItem) => {
    setEditingCatalogId(item.id);
    setCatalogClassInput(getEffectiveClass(item.clasificacion));
    setCatalogPlacaInput(item.registroPlaca);
    setCatalogUbicacionInput(item.ubicacion || '');
    setCatalogResponsableInput(item.responsable || '');
  };

  const handleCancelEditCatalogKit = () => {
    setEditingCatalogId('');
    setCatalogPlacaInput('');
    setCatalogUbicacionInput('');
    setCatalogResponsableInput('');
  };

  const handleDeleteCatalogKit = (item: BotiquinCatalogItem) => {
    if (!canEdit) return;
    onRequestConfirm(
      'Eliminar del catálogo',
      `¿Eliminar el botiquín "${item.registroPlaca}" (${getEffectiveClass(item.clasificacion)}) del catálogo?`,
      async () => {
        const nextCat = kitCatalog.filter((k) => k.id !== item.id);
        await onSaveBotiquines(
          inspections,
          mergedLocations,
          mergedResponsables,
          nextCat
        );
        if (editingCatalogId === item.id) handleCancelEditCatalogKit();
        onNotify('Botiquín eliminado del catálogo.', 'info');
      },
      'Eliminar'
    );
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
      const cls = getEffectiveClass(ins.clasificacion);
      if (histClass !== 'ALL' && cls !== histClass) return false;
      const matchText = qrExactKey
        ? normalizeBotiquinQrKey(ins.registroPlaca || ins.ubicacion || ins.id) === qrExactKey
        : !q ||
          cls.toLowerCase().includes(q) ||
          (ins.registroPlaca || '').toLowerCase().includes(q) ||
          (ins.ubicacion || '').toLowerCase().includes(q) ||
          (ins.responsable || '').toLowerCase().includes(q) ||
          (ins.revisadoPor || '').toLowerCase().includes(q);
      const matchMonth = !histMonth || (ins.fecha || '').startsWith(histMonth);
      return matchText && matchMonth;
    });
  }, [inspections, histClass, histSearch, histMonth, qrExactKey]);

  const handlePrintAllBotiquinQrs = useCallback(async () => {
    const source = filteredHistory.length > 0 ? filteredHistory : inspections;
    if (source.length === 0) {
      onNotify('No hay inspecciones de botiquines para generar etiquetas QR.', 'info');
      return;
    }
    // Agrupar estrictamente por placa/nombre (independiente de la ubicación o clasificación)
    // y conservar la inspección más reciente para mostrar datos actuales en el pie de la etiqueta.
    const unique = new Map<string, BotiquinInspection>();
    const sorted = [...source].sort((a, b) =>
      (b.fecha || '').localeCompare(a.fecha || '') ||
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
    sorted.forEach((ins) => {
      const label = (ins.registroPlaca || ins.ubicacion || ins.id).trim();
      const key = normalizeBotiquinQrKey(label);
      if (!unique.has(key)) unique.set(key, ins);
    });
    const labels = Array.from(unique.entries()).map(([codeKey, ins]) => {
      const label = (ins.registroPlaca || ins.ubicacion || 'Botiquín').trim();
      return {
        title: `BOTIQUÍN: ${label}`,
        subtitle: ins.ubicacion
          ? `Ubicación actual: ${ins.ubicacion}`
          : getEffectiveClass(ins.clasificacion),
        code: codeKey,
        footer: `Rev.: ${formatBotiquinDateDMY(ins.fecha)} · ${ins.responsable || 'Sin resp.'}`,
        qrValue: buildBotiquinQrUrl(codeKey),
      };
    });
    try {
      await downloadQrLabelsPdf(labels, 'Etiquetas_QR_Botiquines_SSO');
      onNotify(`Hoja PDF generada con ${labels.length} etiquetas QR únicas por placa/nombre.`, 'success');
    } catch {
      onNotify('No se pudo generar la hoja de etiquetas QR.', 'error');
    }
  }, [filteredHistory, inspections, onNotify]);

  const filteredCatalog = useMemo(() => {
    if (catalogClassFilter === 'ALL') return kitCatalog;
    return kitCatalog.filter(
      (k) => getEffectiveClass(k.clasificacion) === catalogClassFilter
    );
  }, [kitCatalog, catalogClassFilter]);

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
              <EditableText
                id="botiquines.title"
                defaultText="Gestión e Inspección de Botiquines"
                as="h1"
                className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white"
              />
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-bold">
                {getBrandConfig().codes.botiquines}
              </span>
            </div>
            <EditableText
              id="botiquines.subtitle"
              defaultText={`${getBrandConfig().companyName} · Fijos, Shelter, Proyectos y Vehiculares${getBrandConfig().codes.botiquinesRev ? ` · ${getBrandConfig().codes.botiquinesRev}` : ''}`}
              as="p"
              className="text-xs text-slate-500 dark:text-slate-400"
            />
          </div>
        </div>

        <SegmentedTabs
          ariaLabel="Vistas de Botiquines"
          value={subTab}
          onChange={(next) => {
            if (next === 'form' && subTab !== 'form') {
              openNewInspection();
            } else {
              setSubTab(next);
            }
          }}
          gridClassName={canEdit ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'}
          className="w-full xl:w-auto xl:min-w-[560px]"
          items={[
            {
              id: 'dashboard' as BotiquinSubTab,
              label: 'Dashboard',
              icon: <BarChart3 className="w-4 h-4" />,
            },
            ...(canEdit
              ? [
                  {
                    id: 'form' as BotiquinSubTab,
                    label: 'Nueva Inspección',
                    icon: <Plus className="w-4 h-4" />,
                  },
                ]
              : []),
            {
              id: 'history' as BotiquinSubTab,
              label: 'Historial',
              count: inspections.length,
              icon: <History className="w-4 h-4" />,
            },
            {
              id: 'config' as BotiquinSubTab,
              label: 'Plantilla & Datos',
              icon: <Database className="w-4 h-4" />,
            },
          ]}
        />
      </div>

      {/* ==================== VISTA 1: DASHBOARD ANALÍTICO ==================== */}
      {subTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Clasificación
                </label>
                <select
                  value={dashClass}
                  onChange={(e) => {
                    setDashClass(e.target.value as 'ALL' | BotiquinClass);
                    setDashKitPlaca('ALL');
                  }}
                  className="mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-medium"
                >
                  <option value="ALL">Todas las clases</option>
                  {BOTIQUIN_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  # Botiquín / Placa
                </label>
                <select
                  value={dashKitPlaca}
                  onChange={(e) => setDashKitPlaca(e.target.value)}
                  className="mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                >
                  <option value="ALL">Todos los registros</option>
                  {dashPlacaOptions.map((placa) => (
                    <option key={placa} value={placa}>
                      {placa}
                    </option>
                  ))}
                </select>
              </div>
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
                  setDashClass('ALL');
                  setDashLocation('ALL');
                  setDashKitPlaca('ALL');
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
                onClick={() => openNewInspection()}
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
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  Centro de Alertas: Reposición Inmediata y Caducidades
                </h3>
                <p className="text-xs text-slate-400">
                  Detalle de unidades faltantes, ítems caducados, próximos a vencer (≤ 30 días) y botiquines sin novedad
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportAlertsPdf()}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition shadow-sm"
                >
                  <FileText className="w-3.5 h-3.5" />
                  PDF Alertas
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportAlertsExcel()}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition shadow-sm"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel Alertas
                </button>
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-500">
                  {dashMetrics.groupedAlerts.length} botiquines · {dashMetrics.issueAlertsCount} alertas
                  {dashMetrics.cleanKitsCount > 0
                    ? ` · ${dashMetrics.cleanKitsCount} sin novedad`
                    : ''}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 max-h-[34rem] overflow-y-auto pr-1 custom-scroll">
              {dashMetrics.groupedAlerts.length === 0 ? (
                <div className="col-span-full text-center py-6 text-xs text-slate-400">
                  No hay botiquines inspeccionados en el periodo o filtro seleccionado.
                </div>
              ) : (
                dashMetrics.groupedAlerts.map((group) => {
                  const kitMeta = dashMetrics.kitMetaByKey[group.kitKey];
                  const isCleanKit =
                    group.expiredCount +
                      group.expiringCount +
                      group.restockCount ===
                    0;
                  return (
                    <div
                      key={group.kitKey}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 overflow-hidden flex flex-col"
                    >
                      <div
                        className={`px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2 ${
                          isCleanKit
                            ? 'bg-emerald-900 dark:bg-emerald-950'
                            : 'bg-slate-900'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              {group.clasificacion}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                              <BriefcaseMedical className="w-4 h-4 text-teal-400 shrink-0" />
                              {group.placa}
                            </span>
                            <span className="text-xs text-slate-300 truncate">
                              · {group.ubicacion}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">
                            Resp.: {group.responsable} · Insp.:{' '}
                            {formatBotiquinDateDMY(group.fechaInspeccion) || '-'}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isCleanKit && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500 text-white">
                              Sin novedad
                            </span>
                          )}
                          {group.expiredCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                              {group.expiredCount} caduc.
                            </span>
                          )}
                          {group.restockCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500 text-white">
                              {group.restockCount} repos. ({group.totalMissingUnits} unid.)
                            </span>
                          )}
                          {group.expiringCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-slate-950">
                              {group.expiringCount} próx.
                            </span>
                          )}
                          {kitMeta?.mantenimiento === 'SÍ' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-500 text-white">
                              Mant. físico
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-slate-200 dark:divide-slate-700/70">
                        {group.alerts.map((a, idx) => {
                          const isCleanRow = a.type === 'SIN NOVEDAD';
                          const badgeColor =
                            a.type === 'CADUCADO'
                              ? 'bg-rose-500 text-white'
                              : a.type === 'REPOSICIÓN'
                                ? 'bg-orange-500 text-white'
                                : isCleanRow
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-amber-400 text-slate-950';
                          return (
                            <div
                              key={`${group.kitKey}_${a.type}_${a.item}_${idx}`}
                              className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${badgeColor}`}
                                  >
                                    {a.type}
                                  </span>
                                  <span className="font-bold text-slate-800 dark:text-slate-100">
                                    {a.item}
                                  </span>
                                </div>
                                <div className="text-slate-600 dark:text-slate-300">
                                  {a.detail}
                                  {a.observation ? ` · Obs: ${a.observation}` : ''}
                                </div>
                              </div>
                              <div className="text-right shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                <div>
                                  {isCleanRow
                                    ? `Ítems OK: ${a.actualQty}/${a.minQty}`
                                    : `Stock: ${a.actualQty}/${a.minQty}`}
                                </div>
                                {a.expiryDate && (
                                  <div className="text-[10px]">
                                    Venc: {formatBotiquinDateDMY(a.expiryDate)}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {kitMeta?.obsGenerales && (
                        <div className="px-4 py-2 bg-slate-100 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-700/70 text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="font-semibold">Obs. generales:</span>{' '}
                          {kitMeta.obsGenerales}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Estado por Botiquín (# Registro/Placa) */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-base">
                  Estado por Botiquín (N° Registro / Placa)
                </h3>
                <p className="text-xs text-slate-400">
                  Seguimiento individual por placa/código del catálogo y última inspección registrada
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                {dashboardKitRows.length} botiquines
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3">Clasificación</th>
                    <th className="py-2.5 px-3"># Botiquín / Placa</th>
                    <th className="py-2.5 px-3">Ubicación</th>
                    <th className="py-2.5 px-3">Última Inspección</th>
                    <th className="py-2.5 px-3">Responsable</th>
                    <th className="py-2.5 px-3 text-center">Cumplimiento</th>
                    <th className="py-2.5 px-3 text-center">Mantenimiento</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {dashboardKitRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-6 text-center text-xs text-slate-400"
                      >
                        Sin botiquines para mostrar. Registra botiquines en &quot;Plantilla &amp; Datos&quot; o crea una inspección.
                      </td>
                    </tr>
                  ) : (
                    dashboardKitRows.map((row) => (
                      <tr
                        key={row.key}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 px-3 text-[11px] font-bold whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-lg border ${getClassBadgeClasses(row.clasificacion)}`}
                          >
                            {row.clasificacion}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-xs whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                            {row.placa}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-xs font-medium">
                          {row.ubicacion}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap">
                          {row.fecha ? formatBotiquinDateDMY(row.fecha) : 'Pendiente'}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {row.responsable}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {row.pct !== null ? (
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                                row.pct === 100
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : row.pct >= 80
                                    ? 'bg-amber-500/15 text-amber-500'
                                    : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {row.okCount}/{row.totalCount} ({row.pct}%)
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Sin inspección
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center text-xs">
                          {row.mantenimiento ? (
                            <span
                              className={`px-2 py-0.5 rounded font-semibold ${
                                row.mantenimiento === 'SÍ'
                                  ? 'bg-rose-500/20 text-rose-500'
                                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                              }`}
                            >
                              {row.mantenimiento}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                          {row.latestRecord ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setOfficialModalRecord(row.latestRecord)
                                }
                                className="px-2 py-1 rounded-lg bg-indigo-500/15 text-indigo-500 hover:bg-indigo-500/25 text-xs font-semibold cursor-pointer"
                              >
                                Ver / PDF
                              </button>
                              <button
                                type="button"
                                disabled={isExporting}
                                onClick={() =>
                                  row.latestRecord &&
                                  void handleExportSingleExcel(row.latestRecord)
                                }
                                className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 text-xs font-semibold cursor-pointer"
                              >
                                Excel
                              </button>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    row.latestRecord &&
                                    openEditInspection(row.latestRecord)
                                  }
                                  className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25 text-xs font-semibold cursor-pointer"
                                >
                                  Editar
                                </button>
                              )}
                            </>
                          ) : (
                            canEdit && (
                              <button
                                type="button"
                                onClick={() =>
                                  openNewInspection({
                                    id: row.key,
                                    clasificacion: row.clasificacion,
                                    registroPlaca: row.placa,
                                    ubicacion:
                                      row.ubicacion !== 'Sin ubicación asignada'
                                        ? row.ubicacion
                                        : undefined,
                                    responsable:
                                      row.responsable !== '-'
                                        ? row.responsable
                                        : undefined,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                              >
                                Inspeccionar
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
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
                {getBrandConfig().companyName} · FORMATO {getBrandConfig().codes.botiquines}
                {getBrandConfig().codes.botiquinesRev ? ` (${getBrandConfig().codes.botiquinesRev.toUpperCase()})` : ''}
              </span>
              <h2 className="text-xl font-bold mt-0.5">
                {editingId
                  ? `Editando Inspección · ${clasificacion} · ${registroPlaca ? `${registroPlaca} · ` : ''}${ubicacion || 'Botiquín'}`
                  : `Nueva Inspección Mensual · ${clasificacion}`}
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

          {duplicateInspectionInForm && (
            <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Este botiquín ya tiene una inspección registrada (
                    {formatBotiquinDateDMY(duplicateInspectionInForm.fecha) ||
                      duplicateInspectionInForm.fecha}
                    ).
                  </p>
                  <p className="text-[11px] opacity-90">
                    No está permitido crear una nueva inspección para un botiquín ya inspeccionado; únicamente puedes editar su registro existente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openEditInspection(duplicateInspectionInForm)}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Editar inspección existente</span>
              </button>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-1">
                Clasificación Principal *
              </label>
              <select
                value={clasificacion}
                onChange={(e) => {
                  const nextCls = e.target.value as BotiquinClass;
                  setClasificacion(nextCls);
                  if (!editingId) {
                    const prevSpec = getBotiquinFormSpec(clasificacion);
                    const nextSpec = getBotiquinFormSpec(nextCls);
                    if (prevSpec.variant !== nextSpec.variant) {
                      setFormItems((prev) => adaptItemsToClass(prev, nextCls));
                      onNotify(
                        `Lista ajustada al formato ${nextSpec.docCode} (${nextSpec.shortLabel}, ${nextSpec.templateItems.length} ítems).`,
                        'info'
                      );
                    }
                  }
                }}
                className="w-full rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/30 px-3 py-2 text-sm font-bold focus:outline-none focus:border-emerald-500"
              >
                {BOTIQUIN_CLASSES.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
              <p className="text-[10.5px] font-medium text-emerald-800/80 dark:text-emerald-300/80 mt-1">
                Formato oficial: {getBotiquinFormSpec(clasificacion).docCode} ({getBotiquinFormSpec(clasificacion).shortLabel} · {getBotiquinFormSpec(clasificacion).templateItems.length} ítems)
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  Seleccionar del Catálogo
                </label>
                <button
                  type="button"
                  onClick={() => setSubTab('config')}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Gestionar catálogo →
                </button>
              </div>
              <select
                value={
                  catalogForSelectedClass.find(
                    (k) =>
                      k.registroPlaca.toLowerCase() ===
                      registroPlaca.trim().toLowerCase()
                  )?.id || ''
                }
                onChange={(e) => handleSelectCatalogKitInForm(e.target.value)}
                className="w-full rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/30 px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
              >
                <option value="">
                  {catalogForSelectedClass.length > 0
                    ? `-- Seleccionar de ${clasificacion} (${catalogForSelectedClass.length}) --`
                    : `-- Sin botiquines en ${clasificacion} --`}
                </option>
                {catalogForSelectedClass.map((kit) => {
                  const alreadyInspected = Boolean(
                    !editingId &&
                      findExistingInspectionForKit(
                        getEffectiveClass(kit.clasificacion),
                        kit.registroPlaca,
                        kit.ubicacion
                      )
                  );
                  return (
                    <option
                      key={kit.id}
                      value={kit.id}
                      disabled={alreadyInspected}
                    >
                      {kit.registroPlaca}
                      {kit.ubicacion ? ` — ${kit.ubicacion}` : ''}
                      {alreadyInspected ? ' (Ya inspeccionado · solo editar)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-1">
                {isVehicularClass(clasificacion)
                  ? 'Placa o # de Botiquín (impreso en Excel)'
                  : '# de Botiquín o Placa (impreso en Excel)'}
              </label>
              <input
                type="text"
                list="botiquines-list-placas"
                value={registroPlaca}
                onChange={(e) => setRegistroPlaca(e.target.value)}
                placeholder={getClassPlacaPlaceholder(clasificacion)}
                className="w-full rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/30 px-3 py-2 text-sm font-semibold focus:outline-none focus:border-emerald-500"
              />
              <datalist id="botiquines-list-placas">
                {allPlacaOptions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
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
              disabled={isExporting || Boolean(duplicateInspectionInForm)}
              onClick={() => void handleSaveInspection(true)}
              className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold shadow-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Guardar y Descargar Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={isExporting || Boolean(duplicateInspectionInForm)}
              onClick={() => void handleSaveInspection(false)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold shadow-md shadow-emerald-600/20 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
              <select
                value={histClass}
                onChange={(e) =>
                  setHistClass(e.target.value as 'ALL' | BotiquinClass)
                }
                className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm font-medium"
              >
                <option value="ALL">Todas las clasificaciones</option>
                {BOTIQUIN_CLASSES.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={histSearch}
                  onChange={(e) => {
                    setQrExactKey('');
                    setHistSearch(e.target.value);
                  }}
                  placeholder="Buscar #, placa, ubicación..."
                  className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 pl-8 pr-3 py-1.5 text-sm"
                />
              </div>
              <input
                type="month"
                value={histMonth}
                onChange={(e) => setHistMonth(e.target.value)}
                className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm"
              />
              {qrEnabled && (
                <button
                  type="button"
                  onClick={() => void handlePrintAllBotiquinQrs()}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Etiquetas QR (PDF)</span>
                </button>
              )}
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
                  <th className="py-3 px-4">Clasificación</th>
                  <th className="py-3 px-4"># Botiquín / Placa</th>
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
                      colSpan={9}
                      className="py-8 text-center text-xs text-slate-400"
                    >
                      No se encontraron inspecciones registradas.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((ins) => {
                    const cls = getEffectiveClass(ins.clasificacion);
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
                        <td className="py-3 px-4 text-[11px] font-bold whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-lg border ${getClassBadgeClasses(cls)}`}
                          >
                            {cls}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-bold whitespace-nowrap">
                          {ins.registroPlaca ? (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              {ins.registroPlaca}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-normal">-</span>
                          )}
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
                          {qrEnabled && (
                            <button
                              type="button"
                              onClick={() => void handlePrintSingleBotiquinQr(ins)}
                              title="Descargar etiqueta QR imprimible"
                              className="px-2 py-1 rounded-lg bg-slate-800/10 dark:bg-slate-200/10 text-slate-700 dark:text-slate-200 hover:bg-slate-800/20 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <QrCode className="w-3 h-3" />
                              <span>QR</span>
                            </button>
                          )}
                          {canEdit && onReplenishFromInventory && ins.items.some((i) => i.status === 'NO OK' || i.actualQty < i.minQty) && (
                            <button
                              type="button"
                              onClick={() => setReplenishTarget(ins)}
                              title="Reponer faltantes directamente desde Inventario"
                              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Reponer</span>
                            </button>
                          )}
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

          {/* Catálogo de Botiquines (# Registro / Placa) */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <BriefcaseMedical className="w-4 h-4 text-emerald-500" />
                  <span>
                    Catálogo por Clasificación (# de Botiquín o Placa)
                  </span>
                </h3>
                <p className="text-xs text-slate-400">
                  Registra cada botiquín dentro de su clasificación principal (Fijos, Shelter, Proyectos, Vehiculares o Maquinaria)
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                {filteredCatalog.length} de {kitCatalog.length} registrados
              </span>
            </div>

            {canEdit && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Clasificación Principal *
                  </label>
                  <select
                    value={catalogClassInput}
                    onChange={(e) =>
                      setCatalogClassInput(e.target.value as BotiquinClass)
                    }
                    className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm font-semibold"
                  >
                    {BOTIQUIN_CLASSES.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {isVehicularClass(catalogClassInput)
                      ? 'Placa o # de Botiquín *'
                      : '# de Botiquín o Placa *'}
                  </label>
                  <input
                    type="text"
                    value={catalogPlacaInput}
                    onChange={(e) => setCatalogPlacaInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveCatalogKit();
                      }
                    }}
                    placeholder={getClassPlacaPlaceholder(catalogClassInput)}
                    className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Ubicación asignada (opcional)
                  </label>
                  <input
                    type="text"
                    list="botiquines-cat-ubicaciones"
                    value={catalogUbicacionInput}
                    onChange={(e) => setCatalogUbicacionInput(e.target.value)}
                    placeholder="Ej. CSSFD ZDC / Bloque 61"
                    className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm"
                  />
                  <datalist id="botiquines-cat-ubicaciones">
                    {mergedLocations.map((loc) => (
                      <option key={loc} value={loc} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Responsable habitual (opcional)
                  </label>
                  <input
                    type="text"
                    list="botiquines-cat-responsables"
                    value={catalogResponsableInput}
                    onChange={(e) => setCatalogResponsableInput(e.target.value)}
                    placeholder="Ej. Ana Gabriela Galván"
                    className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm"
                  />
                  <datalist id="botiquines-cat-responsables">
                    {mergedResponsables.map((r) => (
                      <option key={r} value={r} />
                    ))}
                  </datalist>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveCatalogKit()}
                    className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    {editingCatalogId ? 'Guardar Cambios' : '+ Agregar Botiquín'}
                  </button>
                  {editingCatalogId && (
                    <button
                      type="button"
                      onClick={handleCancelEditCatalogKit}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Filtro rápido por clasificación en el catálogo */}
            <SegmentedTabs
              ariaLabel="Filtrar catálogo de botiquines por clasificación"
              compact
              align="between"
              gridClassName="grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
              value={catalogClassFilter}
              onChange={(cls) => {
                setCatalogClassFilter(cls);
                if (cls !== 'ALL' && !editingCatalogId) {
                  setCatalogClassInput(cls);
                }
              }}
              items={[
                { id: 'ALL' as const, label: 'TODAS', count: kitCatalog.length },
                ...BOTIQUIN_CLASSES.map((cls) => ({
                  id: cls,
                  label: cls,
                  count: kitCatalog.filter(
                    (k) => getEffectiveClass(k.clasificacion) === cls
                  ).length,
                })),
              ]}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filteredCatalog.length === 0 ? (
                <div className="col-span-full py-5 text-center text-xs text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                  {kitCatalog.length === 0
                    ? 'Aún no hay botiquines ingresados en el catálogo. Agrega la clasificación y su número o placa arriba.'
                    : `No hay botiquines registrados en la clasificación "${catalogClassFilter}".`}
                </div>
              ) : (
                filteredCatalog.map((kit) => {
                  const cls = getEffectiveClass(kit.clasificacion);
                  const existingKitInsp = findExistingInspectionForKit(
                    cls,
                    kit.registroPlaca,
                    kit.ubicacion
                  );
                  return (
                    <div
                      key={kit.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${getClassBadgeClasses(cls)}`}
                          >
                            {cls}
                          </span>
                          <span className="font-bold text-sm text-emerald-700 dark:text-emerald-300 truncate">
                            {kit.registroPlaca}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {kit.ubicacion || 'Sin ubicación fija'}
                          {kit.responsable ? ` · ${kit.responsable}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {qrEnabled && (
                          <button
                            type="button"
                            onClick={() => void handlePrintCatalogBotiquinQr(kit, existingKitInsp)}
                            title="Descargar QR único por placa/nombre (no cambia si cambia de ubicación)"
                            className="p-1.5 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canEdit && (
                          <>
                            {existingKitInsp ? (
                              <button
                                type="button"
                                onClick={() => openEditInspection(existingKitInsp)}
                                title="Ya inspeccionado: editar inspección existente"
                                className="px-2 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Editar insp.
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openNewInspection(kit)}
                                title="Inspeccionar este botiquín"
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Insp.
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEditCatalogKit(kit)}
                              title="Editar botiquín"
                              className="p-1.5 rounded-lg bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCatalogKit(kit)}
                              title="Eliminar botiquín"
                              className="p-1.5 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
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

      {/* ==================== MODAL VISTA OFICIAL A4 / PDF / EXCEL EXACTO (09 A / 09 B) ==================== */}
      {officialModalRecord && (() => {
        const spec = getBotiquinFormSpec(officialModalRecord);
        const matchedRows = buildMatchedBotiquinRows(officialModalRecord, spec);
        const logoUrl = getEffectiveLogoDataUrl(getBrandConfig(), true);
        const colPcts = spec.colWidthsPt.map(
          (w) => `${((w / spec.totalWidthPt) * 100).toFixed(3)}%`
        );
        const totalCols = spec.colWidthsPt.length;
        const spanLen = ([s, e]: [number, number]) => e - s;
        const loc09A = (() => {
          const loc = (officialModalRecord.ubicacion || '').trim();
          const placa = (officialModalRecord.registroPlaca || '').trim();
          if (!placa) return loc;
          if (!loc) return placa;
          if (loc.toLowerCase().includes(placa.toLowerCase())) return loc;
          return `${loc} (${placa})`;
        })();

        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-5">
            <div className="max-w-4xl mx-auto bg-white text-slate-900 rounded-2xl shadow-2xl overflow-hidden">
              <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
                <span className="font-bold text-sm">
                  Formato Oficial · {spec.docCode} ({spec.shortLabel})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {qrEnabled && modalQrDataUrl && (
                    <img
                      src={modalQrDataUrl}
                      alt="QR botiquín"
                      className="w-8 h-8 rounded bg-white p-0.5"
                      title="Código QR de consulta rápida"
                    />
                  )}
                  {qrEnabled && (
                    <button
                      type="button"
                      onClick={() => void handlePrintSingleBotiquinQr(officialModalRecord)}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Etiqueta QR</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() =>
                      void handleExportSingleExcel(officialModalRecord)
                    }
                    className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Descargar Excel</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() =>
                      void handleDownloadOfficialPdf(officialModalRecord)
                    }
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar PDF</span>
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
                      {colPcts.map((pct, i) => (
                        <col key={i} style={{ width: pct }} />
                      ))}
                    </colgroup>

                    <tbody>
                      {/* Filas 1 a 3: Encabezado Institucional exacto */}
                      <tr style={{ height: `${Math.round(spec.rowHeightsPt.hdr1 * 1.333)}px` }}>
                        <td
                          colSpan={spanLen(spec.cols.logo)}
                          rowSpan={3}
                          className="b-med-t b-med-b b-med-l b-med-r text-center align-middle"
                          style={{ padding: '4px' }}
                        >
                          {logoUrl ? (
                            <img
                              src={logoUrl}
                              alt={getBrandConfig().companyName}
                              style={{
                                maxHeight: spec.variant === '09B' ? '64px' : '50px',
                                width: 'auto',
                                maxWidth: '94%',
                                margin: '0 auto',
                                display: 'block',
                              }}
                            />
                          ) : (
                            <div className="font-bold text-[10px] text-slate-700">
                              {getBrandConfig().companyName}
                            </div>
                          )}
                        </td>
                        <td
                          colSpan={spanLen(spec.cols.title)}
                          className="b-med-t b-med-b b-med-l b-med-r text-center font-bold text-[13px]"
                        >
                          {spec.title}
                        </td>
                      </tr>
                      <tr style={{ height: `${Math.round(spec.rowHeightsPt.hdr2 * 1.333)}px` }}>
                        <td
                          colSpan={spanLen(spec.cols.docNo)}
                          rowSpan={2}
                          className="b-med-t b-med-b b-med-l b-med-r text-center align-middle text-[9.5px] leading-snug"
                        >
                          <div className="font-bold">Documento No.</div>
                          <div>{spec.docCode}</div>
                        </td>
                        <td
                          colSpan={spanLen(spec.cols.lastUpdateLabel)}
                          className="b-med-t b-med-b b-med-l b-med-r text-center font-bold text-[8.8px] whitespace-nowrap"
                        >
                          Última Actualización:
                        </td>
                        <td
                          colSpan={spanLen(spec.cols.lastUpdateVal)}
                          className="b-med-t b-med-b b-med-l b-med-r text-center text-[9px] whitespace-nowrap"
                        >
                          {spec.lastUpdated}
                        </td>
                      </tr>
                      <tr style={{ height: `${Math.round(spec.rowHeightsPt.hdr3 * 1.333)}px` }}>
                        <td
                          colSpan={spanLen(spec.cols.lastUpdateLabel)}
                          className="b-med-t b-med-b b-med-l b-med-r text-center font-bold text-[9px] whitespace-nowrap"
                        >
                          Revisión:&nbsp;&nbsp;&nbsp;{spec.revision}
                        </td>
                        <td
                          colSpan={spanLen(spec.cols.lastUpdateVal)}
                          className="b-med-t b-med-b b-med-l b-med-r text-center text-[9px] whitespace-nowrap"
                        >
                          Página: 1 de 1
                        </td>
                      </tr>

                      {/* Metadatos exactos: 3 líneas en 09 A vs 2x2 en 09 B */}
                      {spec.variant === '09A' ? (
                        <>
                          <tr style={{ height: '32px' }}>
                            <td colSpan={spanLen(spec.cols.metaLeftLabel)} className="text-[9.5px] b-none align-bottom pb-0.5">
                              Responsable:
                            </td>
                            <td colSpan={spanLen(spec.cols.metaLeftVal)} className="b-thin-b text-center text-[9.5px] align-bottom pb-0.5">
                              {officialModalRecord.responsable || ''}
                            </td>
                            <td colSpan={totalCols - spec.cols.metaLeftVal[1]} className="b-none" />
                          </tr>
                          <tr style={{ height: '23px' }}>
                            <td colSpan={spanLen(spec.cols.metaLeftLabel)} className="text-[9.5px] b-none align-bottom pb-0.5">
                              Ubicación botiquín:
                            </td>
                            <td colSpan={spanLen(spec.cols.metaLeftVal)} className="b-thin-b text-center text-[9.5px] align-bottom pb-0.5">
                              {loc09A}
                            </td>
                            <td colSpan={totalCols - spec.cols.metaLeftVal[1]} className="b-none" />
                          </tr>
                          <tr style={{ height: '23px' }}>
                            <td colSpan={spanLen(spec.cols.metaLeftLabel)} className="text-[9.5px] b-none align-bottom pb-0.5">
                              Fecha inspección:
                            </td>
                            <td colSpan={spanLen(spec.cols.metaLeftVal)} className="b-thin-b text-center text-[9.5px] align-bottom pb-0.5">
                              {formatBotiquinDateDMY(officialModalRecord.fecha)}
                            </td>
                            <td colSpan={totalCols - spec.cols.metaLeftVal[1]} className="b-none" />
                          </tr>
                        </>
                      ) : (
                        <>
                          <tr style={{ height: '36px' }}>
                            <td colSpan={spanLen(spec.cols.metaLeftLabel)} className="text-[9.5px] b-none align-bottom pb-0.5 whitespace-nowrap">
                              Responsable:
                            </td>
                            <td colSpan={spanLen(spec.cols.metaLeftVal)} className="b-thin-b text-center text-[9.5px] align-bottom pb-0.5">
                              {officialModalRecord.responsable || ''}
                            </td>
                            <td colSpan={spanLen(spec.cols.metaRightLabel)} className="text-[9px] b-none align-bottom pb-0.5 pl-1.5 whitespace-nowrap">
                              Fecha inspección:
                            </td>
                            <td colSpan={spanLen(spec.cols.metaRightVal)} className="b-thin-b text-center text-[9.5px] align-bottom pb-0.5">
                              {formatBotiquinDateDMY(officialModalRecord.fecha)}
                            </td>
                          </tr>
                          <tr style={{ height: '23px' }}>
                            <td colSpan={spanLen(spec.cols.metaLeftLabel)} className="text-[9.5px] b-none align-bottom pb-0.5 whitespace-nowrap">
                              Ubicación botiquín:
                            </td>
                            <td colSpan={spanLen(spec.cols.metaLeftVal)} className="b-thin-b text-center text-[9.5px] align-bottom pb-0.5">
                              {officialModalRecord.ubicacion || ''}
                            </td>
                            <td colSpan={spanLen(spec.cols.metaRightLabel)} className="text-[9px] b-none align-bottom pb-0.5 pl-1.5 whitespace-nowrap">
                              N° Registro/Placa:
                            </td>
                            <td colSpan={spanLen(spec.cols.metaRightVal)} className="b-thin-b text-center text-[9.5px] align-bottom pb-0.5">
                              {(officialModalRecord.registroPlaca || '').trim()}
                            </td>
                          </tr>
                        </>
                      )}

                      {/* Separador exacto */}
                      <tr style={{ height: `${Math.round(spec.rowHeightsPt.spacer * 1.15)}px` }}>
                        <td colSpan={totalCols} className="b-none" />
                      </tr>

                      {/* Cabecera de tabla */}
                      <tr
                        style={{
                          height: '32px',
                          backgroundColor: spec.headerFillHex,
                        }}
                        className="font-bold text-[9.2px] text-center"
                      >
                        <td colSpan={spanLen(spec.cols.cantidad)} className="b-med-t b-med-b b-med-l b-med-r">
                          Cantidad
                        </td>
                        <td colSpan={spanLen(spec.cols.contenido)} className="b-med-t b-med-b b-med-l b-med-r">
                          Contenido
                        </td>
                        <td colSpan={spanLen(spec.cols.revision)} className="b-med-t b-med-b b-med-l b-med-r leading-tight">
                          Revisión<br />Mensual *
                        </td>
                        <td colSpan={spanLen(spec.cols.vencimiento)} className="b-med-t b-med-b b-med-l b-med-r leading-tight">
                          Fecha<br />Vencimiento
                        </td>
                        <td colSpan={spanLen(spec.cols.observacion)} className="b-med-t b-med-b b-med-l b-med-r">
                          Observación
                        </td>
                      </tr>

                      {/* Filas exactas (25 en 09 A, 31 en 09 B, o más si hay extras) */}
                      {matchedRows.map((row, idx) => {
                        const topClass = idx === 0 ? 'b-med-t' : 'b-thin-t';
                        const botClass = idx === matchedRows.length - 1 ? 'b-med-b' : 'b-thin-b';
                        const hlStyle = row.isHighlight
                          ? {
                              backgroundColor: '#fee2e2',
                              color: '#991b1b',
                              fontWeight: 700,
                            }
                          : undefined;

                        return (
                          <tr key={idx} style={{ height: '20px' }}>
                            <td
                              colSpan={spanLen(spec.cols.cantidad)}
                              className={`${topClass} ${botClass} b-med-l b-thin-r text-center text-[9px]`}
                            >
                              {row.isEmpty ? '' : row.minQty}
                            </td>
                            <td
                              colSpan={spanLen(spec.cols.contenido)}
                              className={`${topClass} ${botClass} b-thin-l b-thin-r text-left text-[9px] px-1.5`}
                            >
                              {row.name}
                            </td>
                            <td
                              colSpan={spanLen(spec.cols.revision)}
                              className={`${topClass} ${botClass} b-thin-l b-thin-r text-center text-[8.5px]`}
                              style={hlStyle}
                            >
                              {row.status}
                            </td>
                            <td
                              colSpan={spanLen(spec.cols.vencimiento)}
                              className={`${topClass} ${botClass} b-thin-l b-thin-r text-center text-[8.2px]`}
                              style={hlStyle}
                            >
                              {row.expiryDate}
                            </td>
                            <td
                              colSpan={spanLen(spec.cols.observacion)}
                              className={`${topClass} ${botClass} b-thin-l b-med-r text-left text-[8.2px] px-1.5`}
                              style={hlStyle}
                            >
                              {row.observation}
                            </td>
                          </tr>
                        );
                      })}

                      {/* Nota normativa */}
                      <tr style={{ height: '42px' }}>
                        <td
                          colSpan={totalCols}
                          className="b-med-t b-med-b b-med-l b-med-r text-[8.8px] px-1.5"
                        >
                          {spec.footnoteText}
                        </td>
                      </tr>

                      {/* Estado general + Revisado por + Firma */}
                      <tr style={{ height: '82px' }}>
                        <td
                          colSpan={spanLen(spec.cols.footerLeft)}
                          rowSpan={2}
                          className="b-med-t b-med-b b-med-l b-med-r align-top text-[9px] p-1.5"
                        >
                          <div>
                            <span className="font-bold">Estado general del botiquín</span>{' '}
                            (requiere mantenimiento):{' '}
                            <span className="font-bold">
                              {officialModalRecord.mantenimiento || 'NO'}
                            </span>
                          </div>
                          {officialModalRecord.obsGenerales && (
                            <div className="mt-2 whitespace-pre-wrap text-[8.8px]">
                              {officialModalRecord.obsGenerales}
                            </div>
                          )}
                        </td>
                        <td
                          colSpan={spanLen(spec.cols.footerRight)}
                          className="b-med-t b-med-l b-med-r b-med-b align-top text-[9px] p-1.5 relative"
                        >
                          <div>
                            <span className="font-bold">Revisado por:</span>{' '}
                            <span>{officialModalRecord.revisadoPor || ''}</span>
                          </div>
                          {officialModalRecord.firmaDataUrl && (
                            <img
                              src={officialModalRecord.firmaDataUrl}
                              alt="Firma inspector"
                              className="max-h-12 mx-auto mt-1"
                            />
                          )}
                        </td>
                      </tr>
                      <tr style={{ height: '18px' }}>
                        <td
                          colSpan={spanLen(spec.cols.footerRight)}
                          className="b-med-t b-med-b b-med-l b-med-r text-center font-bold text-[9px]"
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
        );
      })()}

      {onReplenishFromInventory && (
        <BotiquinReplenishModal
          open={Boolean(replenishTarget)}
          inspection={replenishTarget}
          inventoryItems={inventoryItems}
          onClose={() => setReplenishTarget(null)}
          onConfirm={async (ins, requests, markAsOk) => {
            await onReplenishFromInventory(ins, requests, markAsOk);
            setReplenishTarget(null);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
